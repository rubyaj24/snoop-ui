import { randomBytes } from 'node:crypto';
import { mkdir, open, readFile, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { WRITE_LIMITS, WriteJournalSchema } from '../schema/edits.js';
import type { WriteEntry, WriteJournal, WriteStatus } from '../schema/edits.js';
import { sha256Hex } from './hash.js';

/**
 * The undo journal under `.snoop/writes/`:
 *
 * ```
 * journal.json          ordered entries, no timestamps
 * blobs/<sha256>.bin    exact original bytes, content-addressed
 * ```
 *
 * Everything here reads and writes only below `<root>/.snoop/writes`. Nothing
 * in this module touches a project source file; applying and undoing a write
 * is a later slice that builds on these helpers.
 */

export class JournalError extends Error {
  constructor(
    readonly code: 'journal-corrupt' | 'blob-missing' | 'blob-corrupt' | 'file-too-large',
    message: string,
  ) {
    super(message);
    this.name = 'JournalError';
  }
}

export interface JournalPaths {
  dir: string;
  journal: string;
  blobs: string;
}

export function journalPaths(root: string): JournalPaths {
  const dir = join(root, '.snoop', 'writes');
  return { dir, journal: join(dir, 'journal.json'), blobs: join(dir, 'blobs') };
}

export function emptyJournal(): WriteJournal {
  return { version: 1, nextId: 1, entries: [] };
}

export function formatEntryId(number: number): string {
  return `w${String(number).padStart(4, '0')}`;
}

// ---------------------------------------------------------------------------
// Pure journal operations.
// ---------------------------------------------------------------------------

export type NewEntry = Omit<WriteEntry, 'id' | 'status'> & { status?: WriteStatus };

/** Append an entry with the next monotonic id. Ids are never reused. */
export function appendEntry(
  journal: WriteJournal,
  input: NewEntry,
): { journal: WriteJournal; entry: WriteEntry } {
  const entry: WriteEntry = {
    ...input,
    id: formatEntryId(journal.nextId),
    status: input.status ?? 'applied',
  };
  return {
    journal: { ...journal, nextId: journal.nextId + 1, entries: [...journal.entries, entry] },
    entry,
  };
}

/** Replace the status of one entry. Returns the journal unchanged if absent. */
export function setEntryStatus(
  journal: WriteJournal,
  id: string,
  status: WriteStatus,
): WriteJournal {
  return {
    ...journal,
    entries: journal.entries.map((entry) => (entry.id === id ? { ...entry, status } : entry)),
  };
}

/** Bytes held by blobs. One blob is shared by entries with the same before hash. */
export function blobBytes(journal: WriteJournal): number {
  const sizes = new Map<string, number>();
  for (const entry of journal.entries) {
    sizes.set(entry.beforeHash, entry.beforeSize);
  }
  let total = 0;
  for (const size of sizes.values()) {
    total += size;
  }
  return total;
}

/**
 * An entry is live while it can still be undone: it was applied and no later
 * applied entry changed the same file. Live entries are evicted last.
 */
export function isLiveEntry(journal: WriteJournal, entry: WriteEntry): boolean {
  if (entry.status !== 'applied') {
    return false;
  }
  const index = journal.entries.indexOf(entry);
  return !journal.entries
    .slice(index + 1)
    .some((later) => later.file === entry.file && later.status === 'applied');
}

export interface PruneResult {
  journal: WriteJournal;
  evicted: WriteEntry[];
  /** Blob hashes no remaining entry refers to. Safe to delete. */
  orphanBlobs: string[];
}

/**
 * Enforce the entry and blob-size limits. Oldest entries go first, and entries
 * that can no longer be undone (undone, failed or superseded) go before any
 * that still can.
 */
export function pruneJournal(
  journal: WriteJournal,
  limits: { maxEntries: number; maxBlobBytes: number } = WRITE_LIMITS,
): PruneResult {
  let current = journal;
  const evicted: WriteEntry[] = [];

  while (
    current.entries.length > limits.maxEntries ||
    (current.entries.length > 1 && blobBytes(current) > limits.maxBlobBytes)
  ) {
    const victim =
      current.entries.find((entry) => !isLiveEntry(current, entry)) ?? current.entries[0]!;
    evicted.push(victim);
    current = { ...current, entries: current.entries.filter((entry) => entry !== victim) };
  }

  const kept = new Set(current.entries.map((entry) => entry.beforeHash));
  const orphanBlobs = [...new Set(evicted.map((entry) => entry.beforeHash))]
    .filter((hash) => !kept.has(hash))
    .sort();
  return { journal: current, evicted, orphanBlobs };
}

// ---------------------------------------------------------------------------
// I/O helpers. Only ever touch `<root>/.snoop/writes`.
// ---------------------------------------------------------------------------

/** Read the journal. A missing file is an empty journal; a bad one is an error. */
export async function readJournal(root: string): Promise<WriteJournal> {
  let text: string;
  try {
    text = await readFile(journalPaths(root).journal, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return emptyJournal();
    }
    throw error;
  }
  try {
    return WriteJournalSchema.parse(JSON.parse(text));
  } catch {
    throw new JournalError(
      'journal-corrupt',
      'The write journal in .snoop/writes/journal.json is unreadable. Undo is unavailable until it is removed.',
    );
  }
}

/** Write a file atomically: temp file in the same directory, fsync, rename. */
export async function writeFileAtomic(path: string, data: string | Uint8Array): Promise<void> {
  const temp = `${path}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  try {
    const handle = await open(temp, 'w');
    try {
      await handle.writeFile(data);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temp, path);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}

export async function writeJournal(root: string, journal: WriteJournal): Promise<void> {
  const paths = journalPaths(root);
  await mkdir(paths.dir, { recursive: true });
  await writeFileAtomic(
    paths.journal,
    `${JSON.stringify(WriteJournalSchema.parse(journal), null, 2)}\n`,
  );
}

function blobPath(root: string, hash: string): string {
  // The schema only admits lowercase hex, so a hash can never carry a path.
  if (!/^[0-9a-f]{64}$/.test(hash)) {
    throw new JournalError('blob-corrupt', 'Invalid blob reference.');
  }
  return join(journalPaths(root).blobs, `${hash}.bin`);
}

/** Store the original bytes under their SHA-256. Idempotent. Returns the hash. */
export async function writeBlob(root: string, bytes: Uint8Array): Promise<string> {
  if (bytes.byteLength > WRITE_LIMITS.maxFileBytes) {
    throw new JournalError('file-too-large', 'File is too large to edit from Snoop.');
  }
  const hash = sha256Hex(bytes);
  const path = blobPath(root, hash);
  try {
    await stat(path);
    return hash;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error;
    }
  }
  await mkdir(journalPaths(root).blobs, { recursive: true });
  await writeFileAtomic(path, bytes);
  return hash;
}

/** Read a blob and verify it still hashes to its name. */
export async function readBlob(root: string, hash: string): Promise<Buffer> {
  let bytes: Buffer;
  try {
    bytes = await readFile(blobPath(root, hash));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new JournalError(
        'blob-missing',
        `The saved original (${hash}) is missing from .snoop/writes/blobs/.`,
      );
    }
    throw error;
  }
  if (sha256Hex(bytes) !== hash) {
    throw new JournalError(
      'blob-corrupt',
      `The saved original (${hash}) no longer matches its hash.`,
    );
  }
  return bytes;
}

export async function removeBlobs(root: string, hashes: string[]): Promise<void> {
  for (const hash of hashes) {
    await rm(blobPath(root, hash), { force: true });
  }
}

const queues = new Map<string, Promise<unknown>>();

/** Serialise journal read-modify-write cycles per project root in this process. */
function withJournalLock<T>(root: string, task: () => Promise<T>): Promise<T> {
  const previous = queues.get(root) ?? Promise.resolve();
  const next = previous.then(task, task);
  queues.set(
    root,
    next.catch(() => undefined),
  );
  return next;
}

export interface RecordWriteInput extends Omit<NewEntry, 'beforeHash' | 'beforeSize'> {
  /** The exact original bytes, stored as a blob before the entry exists. */
  before: Uint8Array;
}

/**
 * Journal a write that is about to happen. Order matters: the blob is durable
 * first, then the journal entry, and only then may the caller write the file.
 * A crash after this returns and before the file write leaves an entry whose
 * `afterHash` does not match the file, which undo treats as "not applied".
 */
export function recordWrite(
  root: string,
  input: RecordWriteInput,
  limits: { maxEntries: number; maxBlobBytes: number } = WRITE_LIMITS,
): Promise<WriteEntry> {
  return withJournalLock(root, async () => {
    const beforeHash = await writeBlob(root, input.before);
    const { before, ...rest } = input;
    const journal = await readJournal(root);
    const added = appendEntry(journal, { ...rest, beforeHash, beforeSize: before.byteLength });
    const pruned = pruneJournal(added.journal, limits);
    await writeJournal(root, pruned.journal);
    await removeBlobs(root, pruned.orphanBlobs);
    return added.entry;
  });
}

/** Change the status of one entry on disk, for example `failed` or `undone`. */
export function markEntry(root: string, id: string, status: WriteStatus): Promise<WriteJournal> {
  return withJournalLock(root, async () => {
    const journal = setEntryStatus(await readJournal(root), id, status);
    await writeJournal(root, journal);
    return journal;
  });
}

import { randomBytes } from 'node:crypto';
import { link, mkdir, open, readdir, readFile, realpath, rename, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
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
 *
 * Locking: read-modify-write cycles are serialised in process by a promise
 * chain and across processes by a best-effort lock file (`.lock`, exclusive
 * create, stale after 30 s). The lock file is advisory. A process that stalls
 * for longer than the stale timeout can lose it, so concurrent dev servers on
 * one root are supported, but not against adversarial timing.
 */

export class JournalError extends Error {
  constructor(
    readonly code:
      'journal-corrupt' | 'journal-locked' | 'blob-missing' | 'blob-corrupt' | 'file-too-large',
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
 *
 * Undo is a stack per file: a superseded entry becomes undoable again only
 * after the later entry is undone. Eviction under the caps may therefore drop
 * a superseded entry, and the later entry's undo then restores the state
 * between the two writes, not the original. This is deliberate and bounded by
 * the 50-entry cap.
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

/** Flush a directory entry so a rename survives a crash. Best effort. */
async function syncDirectory(dir: string): Promise<void> {
  try {
    const handle = await open(dir, 'r');
    try {
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch {
    // Some platforms (Windows) cannot fsync a directory.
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
    await syncDirectory(dirname(path));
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
    // Reuse an existing blob only if it still hashes to its name.
    if (sha256Hex(await readFile(path)) === hash) {
      return hash;
    }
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
const LOCK_STALE_MS = 30_000;
const LOCK_WAIT_MS = 10_000;

async function lockKey(root: string): Promise<string> {
  try {
    return await realpath(root);
  } catch {
    return resolve(root);
  }
}

/**
 * Take the cross-process lock. The lock file holds a random token; release and
 * takeover compare it, so a holder whose stale lock was taken over never
 * deletes the new holder's lock. Exported for tests.
 */
export async function acquireFileLock(dir: string): Promise<() => Promise<void>> {
  const lock = join(dir, '.lock');
  await mkdir(dir, { recursive: true });
  const token = randomBytes(8).toString('hex');
  const started = Date.now();
  for (;;) {
    try {
      const handle = await open(lock, 'wx');
      try {
        await handle.writeFile(token);
      } finally {
        await handle.close();
      }
      return async () => {
        const current = await readFile(lock, 'utf8').catch(() => undefined);
        if (current === token) {
          await rm(lock, { force: true });
        }
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
        throw error;
      }
    }
    try {
      if (Date.now() - (await stat(lock)).mtimeMs > LOCK_STALE_MS) {
        await takeOverStaleLock(lock);
        continue;
      }
    } catch {
      continue;
    }
    if (Date.now() - started > LOCK_WAIT_MS) {
      throw new JournalError('journal-locked', 'The write journal is locked by another process.');
    }
    await new Promise((done) => setTimeout(done, 25));
  }
}

/**
 * Move the stale lock to a unique name before deleting it, then check what was
 * moved. If a fresh lock was moved by mistake, link it back (fails if someone
 * else already created a new lock, which is then the rightful holder's).
 */
async function takeOverStaleLock(lock: string): Promise<void> {
  const moved = `${lock}.${process.pid}.${randomBytes(4).toString('hex')}.stale`;
  try {
    await rename(lock, moved);
  } catch {
    return;
  }
  try {
    if (Date.now() - (await stat(moved)).mtimeMs > LOCK_STALE_MS) {
      return;
    }
    await link(moved, lock).catch(() => undefined);
  } finally {
    await rm(moved, { force: true });
  }
}

/** Serialise journal read-modify-write cycles per project root, across processes. */
async function withJournalLock<T>(root: string, task: () => Promise<T>): Promise<T> {
  const key = await lockKey(root);
  const run = async () => {
    const release = await acquireFileLock(journalPaths(root).dir);
    try {
      return await task();
    } finally {
      await release();
    }
  };
  const previous = queues.get(key) ?? Promise.resolve();
  const next = previous.then(run, run);
  queues.set(
    key,
    next.catch(() => undefined),
  );
  return next;
}

/** Delete blobs that no journal entry refers to, including leaked temp files. */
export async function sweepOrphanBlobs(root: string, journal: WriteJournal): Promise<void> {
  const kept = new Set(journal.entries.map((entry) => `${entry.beforeHash}.bin`));
  let names: string[];
  try {
    names = await readdir(journalPaths(root).blobs);
  } catch {
    return;
  }
  for (const name of names) {
    if (!kept.has(name)) {
      await rm(join(journalPaths(root).blobs, name), { force: true });
    }
  }
}

export interface RecordWriteInput extends Omit<NewEntry, 'beforeHash' | 'beforeSize'> {
  /** The exact original bytes, stored as a blob before the entry exists. */
  before: Uint8Array;
}

/**
 * Journal a write that is about to happen. Order matters: the blob is written and
 * fsynced first, then the journal entry, and only then may the caller write the file.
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
    let journal: WriteJournal | undefined;
    let recorded = false;
    try {
      journal = await readJournal(root);
      const added = appendEntry(journal, { ...rest, beforeHash, beforeSize: before.byteLength });
      const pruned = pruneJournal(added.journal, limits);
      await writeJournal(root, pruned.journal);
      recorded = true;
      // The entry exists now. Cleanup failures must not fail the record or
      // remove its blob; a leftover blob is swept by a later record.
      await removeBlobs(root, pruned.orphanBlobs).catch(() => undefined);
      await sweepOrphanBlobs(root, pruned.journal).catch(() => undefined);
      return added.entry;
    } catch (error) {
      // No entry was recorded, so do not leave the new blob behind. If the
      // journal is unreadable nothing is deleted; the next successful record
      // sweeps any unreferenced blob.
      if (
        !recorded &&
        journal &&
        !journal.entries.some((entry) => entry.beforeHash === beforeHash)
      ) {
        await removeBlobs(root, [beforeHash]).catch(() => undefined);
      }
      throw error;
    }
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

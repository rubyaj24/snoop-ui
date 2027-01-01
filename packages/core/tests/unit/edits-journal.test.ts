import { mkdir, mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  acquireFileLock,
  appendEntry,
  blobBytes,
  emptyJournal,
  isLiveEntry,
  JournalError,
  journalPaths,
  markEntry,
  pruneJournal,
  readBlob,
  readJournal,
  recordWrite,
  removeBlobs,
  setEntryStatus,
  writeBlob,
  writeFileAtomic,
} from '../../src/edits/journal.js';
import { sha256Hex } from '../../src/edits/hash.js';
import { EditRequestSchema, WRITE_LIMITS, WriteJournalSchema } from '../../src/schema/edits.js';
import type { WriteEntry } from '../../src/schema/edits.js';

const hash = (n: number) => sha256Hex(`blob-${n}`);
const base = (n: number, file = 'src/A.tsx') => ({
  file,
  beforeHash: hash(n),
  afterHash: hash(n + 1000),
  beforeSize: 10,
  edits: [{ kind: 'className' as const, name: 'className', from: 'a', to: 'b', line: 3 }],
});

describe('journal schema', () => {
  it('rejects file paths that could leave the project', () => {
    const { journal } = appendEntry(emptyJournal(), base(1));
    for (const file of [
      '/etc/passwd',
      '../x.tsx',
      'a/../../x',
      'a\\b.tsx',
      'C:/x.tsx',
      'a/./b',
      'a//b',
      'a\0b',
    ]) {
      expect(() =>
        WriteJournalSchema.parse({ ...journal, entries: [{ ...journal.entries[0], file }] }),
      ).toThrow();
    }
    expect(() =>
      EditRequestSchema.parse({
        id: 'e',
        file: '../x',
        target: { src: 'a:1:1' },
        kind: 'style',
        name: 'c',
        from: null,
        to: 1,
      }),
    ).toThrow();
  });

  it('accepts a journal and rejects unknown keys, bad hashes and timestamps', () => {
    const { journal } = appendEntry(emptyJournal(), base(1));
    expect(WriteJournalSchema.parse(journal)).toEqual(journal);
    expect(() => WriteJournalSchema.parse({ ...journal, extra: 1 })).toThrow();
    expect(() =>
      WriteJournalSchema.parse({
        ...journal,
        entries: [{ ...journal.entries[0], beforeHash: '../x' }],
      }),
    ).toThrow();
    expect(() =>
      WriteJournalSchema.parse({
        ...journal,
        entries: [{ ...journal.entries[0], at: '2026-01-01' }],
      }),
    ).toThrow();
    expect(() => WriteJournalSchema.parse({ ...journal, version: 2 })).toThrow();
  });

  it('pins the documented limits', () => {
    expect(WRITE_LIMITS).toEqual({
      maxEntries: 50,
      maxBlobBytes: 20 * 1024 * 1024,
      maxFileBytes: 2 * 1024 * 1024,
    });
  });
});

describe('pure journal operations', () => {
  it('assigns monotonic ids that are never reused after eviction', () => {
    let journal = emptyJournal();
    const ids: string[] = [];
    for (let i = 1; i <= 3; i += 1) {
      const added = appendEntry(journal, base(i));
      journal = added.journal;
      ids.push(added.entry.id);
    }
    expect(ids).toEqual(['w0001', 'w0002', 'w0003']);
    journal = { ...journal, entries: journal.entries.slice(1) };
    expect(appendEntry(journal, base(4)).entry.id).toBe('w0004');
  });

  it('sets a status without mutating the input', () => {
    const { journal, entry } = appendEntry(emptyJournal(), base(1));
    const next = setEntryStatus(journal, entry.id, 'undone');
    expect(next.entries[0]!.status).toBe('undone');
    expect(journal.entries[0]!.status).toBe('applied');
    expect(setEntryStatus(journal, 'w9999', 'failed')).toEqual(journal);
  });

  it('counts a shared blob once', () => {
    let journal = appendEntry(emptyJournal(), base(1)).journal;
    journal = appendEntry(journal, base(1, 'src/B.tsx')).journal;
    journal = appendEntry(journal, base(2)).journal;
    expect(blobBytes(journal)).toBe(20);
  });

  it('treats only the newest applied entry of a file as live', () => {
    let journal = appendEntry(emptyJournal(), base(1)).journal;
    journal = appendEntry(journal, base(2)).journal;
    journal = appendEntry(journal, base(3, 'src/B.tsx')).journal;
    journal = appendEntry(journal, { ...base(4, 'src/C.tsx'), status: 'failed' }).journal;
    expect(journal.entries.map((entry) => isLiveEntry(journal, entry))).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });

  it('evicts the oldest non-live entry first, then the oldest live one', () => {
    let journal = emptyJournal();
    for (let i = 1; i <= 4; i += 1) {
      journal = appendEntry(journal, base(i, `src/F${i}.tsx`)).journal;
    }
    journal = setEntryStatus(journal, 'w0003', 'undone');

    const first = pruneJournal(journal, { maxEntries: 3, maxBlobBytes: 1e9 });
    expect(first.evicted.map((e) => e.id)).toEqual(['w0003']);
    expect(first.orphanBlobs).toEqual([hash(3)]);

    const second = pruneJournal(journal, { maxEntries: 2, maxBlobBytes: 1e9 });
    expect(second.evicted.map((e) => e.id)).toEqual(['w0003', 'w0001']);
  });

  it('keeps a blob that a remaining entry still uses', () => {
    let journal = appendEntry(emptyJournal(), base(1)).journal;
    journal = appendEntry(journal, base(1, 'src/B.tsx')).journal;
    const result = pruneJournal(journal, { maxEntries: 1, maxBlobBytes: 1e9 });
    expect(result.evicted).toHaveLength(1);
    expect(result.orphanBlobs).toEqual([]);
  });

  it('prunes by blob size but always keeps the newest entry', () => {
    let journal = emptyJournal();
    for (let i = 1; i <= 3; i += 1) {
      journal = appendEntry(journal, { ...base(i, `src/F${i}.tsx`), beforeSize: 100 }).journal;
    }
    const result = pruneJournal(journal, { maxEntries: 50, maxBlobBytes: 150 });
    expect(result.journal.entries.map((e) => e.id)).toEqual(['w0003']);
    const tiny = pruneJournal(journal, { maxEntries: 50, maxBlobBytes: 1 });
    expect(tiny.journal.entries).toHaveLength(1);
  });

  it('evicts the 51st entry of a full journal with the default limits', () => {
    let journal = emptyJournal();
    for (let i = 1; i <= 51; i += 1) {
      journal = appendEntry(journal, base(i, `src/F${i}.tsx`)).journal;
    }
    journal = setEntryStatus(journal, 'w0007', 'undone');
    const result = pruneJournal(journal);
    expect(result.journal.entries).toHaveLength(50);
    expect(result.evicted.map((e) => e.id)).toEqual(['w0007']);
  });
});

describe('journal I/O under .snoop/writes', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'snoop-journal-'));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('reads a missing journal as empty', async () => {
    expect(await readJournal(root)).toEqual(emptyJournal());
  });

  it('refuses a corrupt journal with a plain message', async () => {
    await mkdir(journalPaths(root).dir, { recursive: true });
    for (const text of [
      '{not json',
      '{"version":1}',
      '{"version":1,"nextId":1,"entries":[{"id":"x"}]}',
    ]) {
      await writeFile(journalPaths(root).journal, text);
      await expect(readJournal(root)).rejects.toMatchObject({ code: 'journal-corrupt' });
    }
  });

  it('stores blobs by content hash, idempotently, and verifies them on read', async () => {
    const bytes = Buffer.from('\uFEFFexact\r\nbytes', 'utf8');
    const id = await writeBlob(root, bytes);
    expect(id).toBe(sha256Hex(bytes));
    expect(await writeBlob(root, bytes)).toBe(id);
    expect((await readBlob(root, id)).equals(bytes)).toBe(true);
    expect(await readdir(journalPaths(root).blobs)).toEqual([`${id}.bin`]);

    await writeFile(join(journalPaths(root).blobs, `${id}.bin`), 'tampered');
    await expect(readBlob(root, id)).rejects.toMatchObject({ code: 'blob-corrupt' });
    await rm(join(journalPaths(root).blobs, `${id}.bin`));
    await expect(readBlob(root, id)).rejects.toMatchObject({ code: 'blob-missing' });
  });

  it('rewrites an existing blob whose content no longer matches its hash', async () => {
    const bytes = Buffer.from('original');
    const id = await writeBlob(root, bytes);
    const path = join(journalPaths(root).blobs, `${id}.bin`);
    await writeFile(path, 'trunc');
    expect(await writeBlob(root, bytes)).toBe(id);
    expect((await readBlob(root, id)).equals(bytes)).toBe(true);
  });

  it('sweeps orphan blobs and cleans up a blob when the journal cannot be written', async () => {
    const stray = await writeBlob(root, Buffer.from('stray'));
    await recordWrite(root, {
      file: 'src/A.tsx',
      afterHash: hash(1),
      before: Buffer.from('kept'),
      edits: base(1).edits,
    });
    const names = await readdir(journalPaths(root).blobs);
    expect(names).toEqual([`${sha256Hex('kept')}.bin`]);
    expect(names).not.toContain(`${stray}.bin`);

    // A corrupt journal fails the record and leaves nothing beyond a blob the
    // next successful record sweeps.
    await writeFile(journalPaths(root).journal, 'nope');
    await expect(
      recordWrite(root, {
        file: 'src/A.tsx',
        afterHash: hash(2),
        before: Buffer.from('second'),
        edits: base(1).edits,
      }),
    ).rejects.toMatchObject({ code: 'journal-corrupt' });
    await rm(journalPaths(root).journal);
    await recordWrite(root, {
      file: 'src/A.tsx',
      afterHash: hash(3),
      before: Buffer.from('third'),
      edits: base(1).edits,
    });
    expect(await readdir(journalPaths(root).blobs)).toEqual([`${sha256Hex('third')}.bin`]);
  });

  it('keeps the live blob and the record when cleanup fails after the journal write', async () => {
    // A directory inside blobs/ makes the orphan sweep throw (rm without recursive).
    await mkdir(join(journalPaths(root).blobs, 'junk'), { recursive: true });
    await writeFile(join(journalPaths(root).blobs, 'junk', 'x'), 'x');
    const entry = await recordWrite(root, {
      file: 'src/A.tsx',
      afterHash: hash(1),
      before: Buffer.from('live'),
      edits: base(1).edits,
    });
    expect((await readJournal(root)).entries.map((e) => e.id)).toEqual([entry.id]);
    expect((await readBlob(root, entry.beforeHash)).toString()).toBe('live');
  });

  it('reports a lock timeout as journal-locked, not journal-corrupt', async () => {
    await mkdir(journalPaths(root).dir, { recursive: true });
    await writeFile(join(journalPaths(root).dir, '.lock'), 'someone-else');
    vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] });
    try {
      const pending = recordWrite(root, {
        file: 'src/A.tsx',
        afterHash: hash(1),
        before: Buffer.from('a'),
        edits: base(1).edits,
      });
      let settled = false;
      const assertion = expect(pending).rejects.toMatchObject({ code: 'journal-locked' });
      void pending.then(
        () => (settled = true),
        () => (settled = true),
      );
      // Real fs calls finish between ticks, so advance in small steps until it settles.
      for (let i = 0; i < 600 && !settled; i++) {
        await vi.advanceTimersByTimeAsync(25);
        await new Promise((done) => setImmediate(done));
      }
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  }, 30_000);

  it('only releases the lock it still owns, and takes over a stale one', async () => {
    const dir = journalPaths(root).dir;
    const lock = join(dir, '.lock');
    const release = await acquireFileLock(dir);
    // Simulate a takeover by another process: the lock now holds a foreign token.
    await writeFile(lock, 'foreign-token');
    await release();
    expect(await readFile(lock, 'utf8')).toBe('foreign-token');

    // A stale lock is taken over and the journal still works.
    const old = new Date(Date.now() - 60_000);
    await utimes(lock, old, old);
    await recordWrite(root, {
      file: 'src/A.tsx',
      afterHash: hash(1),
      before: Buffer.from('a'),
      edits: base(1).edits,
    });
    expect((await readJournal(root)).entries).toHaveLength(1);
    expect((await readdir(dir)).filter((n) => n.includes('stale') || n === '.lock')).toEqual([]);
  });

  it('refuses a blob reference that is not a SHA-256', async () => {
    for (const bad of ['../../etc/passwd', 'abc', `${'a'.repeat(63)}/`]) {
      await expect(readBlob(root, bad)).rejects.toBeInstanceOf(JournalError);
      await expect(removeBlobs(root, [bad])).rejects.toBeInstanceOf(JournalError);
    }
  });

  it('refuses a file over 2 MB', async () => {
    await expect(
      writeBlob(root, Buffer.alloc(WRITE_LIMITS.maxFileBytes + 1)),
    ).rejects.toMatchObject({
      code: 'file-too-large',
    });
    expect(await readdir(root)).toEqual([]);
  });

  it('writes files atomically and leaves no temp file behind', async () => {
    const path = join(root, 'out.txt');
    await writeFileAtomic(path, 'one');
    await writeFileAtomic(path, 'two');
    expect(await readFile(path, 'utf8')).toBe('two');
    expect(await readdir(root)).toEqual(['out.txt']);
    await expect(writeFileAtomic(join(root, 'missing', 'x'), 'x')).rejects.toThrow();
  });

  it('records a write: blob first, then journal, nothing outside .snoop', async () => {
    const before = Buffer.from('original\r\n');
    const entry = await recordWrite(root, { ...base(1), afterHash: sha256Hex('after'), before });
    expect(entry).toMatchObject({
      id: 'w0001',
      status: 'applied',
      beforeHash: sha256Hex(before),
      beforeSize: before.byteLength,
    });

    const journal = await readJournal(root);
    expect(journal.entries).toEqual([entry]);
    expect((await readBlob(root, entry.beforeHash)).equals(before)).toBe(true);
    expect(await readdir(root)).toEqual(['.snoop']);
    expect(await readdir(join(root, '.snoop'))).toEqual(['writes']);
    expect((await readdir(journalPaths(root).dir)).sort()).toEqual(['blobs', 'journal.json']);
  });

  it('leaves a journal entry but no data loss if the caller never writes the file', async () => {
    const entry = await recordWrite(root, { ...base(1), before: Buffer.from('keep me') });
    await markEntry(root, entry.id, 'failed');
    const journal = await readJournal(root);
    expect(journal.entries[0]!.status).toBe('failed');
    expect((await readBlob(root, entry.beforeHash)).toString()).toBe('keep me');
  });

  it('serialises concurrent records so no entry is lost', async () => {
    const entries = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        recordWrite(root, { ...base(i), file: `src/F${i}.tsx`, before: Buffer.from(`file ${i}`) }),
      ),
    );
    expect(new Set(entries.map((e) => e.id)).size).toBe(10);
    expect((await readJournal(root)).entries).toHaveLength(10);
  });

  it('evicts the oldest undone entry and its blob past the entry limit', async () => {
    const limits = { maxEntries: 2, maxBlobBytes: 1e9 };
    const a = await recordWrite(
      root,
      { ...base(1, 'src/A.tsx'), before: Buffer.from('a') },
      limits,
    );
    await recordWrite(root, { ...base(2, 'src/B.tsx'), before: Buffer.from('b') }, limits);
    await markEntry(root, a.id, 'undone');
    await recordWrite(root, { ...base(3, 'src/C.tsx'), before: Buffer.from('c') }, limits);

    const journal = await readJournal(root);
    expect(journal.entries.map((e: WriteEntry) => e.id)).toEqual(['w0002', 'w0003']);
    expect(await readdir(journalPaths(root).blobs)).toHaveLength(2);
    await expect(readBlob(root, a.beforeHash)).rejects.toMatchObject({ code: 'blob-missing' });
  });
});

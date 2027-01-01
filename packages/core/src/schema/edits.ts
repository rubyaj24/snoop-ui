import { z } from 'zod';

/** Hard limits for source write-back and its undo journal. */
export const WRITE_LIMITS = {
  /** Journal entries kept in `.snoop/writes/journal.json`. */
  maxEntries: 50,
  /** Total bytes of original-file blobs kept in `.snoop/writes/blobs/`. */
  maxBlobBytes: 20 * 1024 * 1024,
  /** Source files larger than this are never edited from Snoop. */
  maxFileBytes: 2 * 1024 * 1024,
} as const;

/**
 * A POSIX path relative to the project root. Absolute paths, drive letters,
 * backslashes, NUL and `.`/`..` segments are rejected so a request or a
 * tampered journal cannot point outside the project. Consumers must still
 * resolve against the root and assert containment before touching a file.
 */
export const RelativePathSchema = z
  .string()
  .min(1)
  .max(1024)
  .refine(
    (value) =>
      !value.includes('\\') &&
      !value.includes('\0') &&
      !value.startsWith('/') &&
      !/^[A-Za-z]:/.test(value) &&
      value.split('/').every((part) => part !== '' && part !== '.' && part !== '..'),
    'expected a relative POSIX path inside the project',
  );

const Sha256Schema = z.string().regex(/^[0-9a-f]{64}$/, 'expected a lowercase SHA-256 hex digest');

export const EditValueSchema = z.union([z.string(), z.number(), z.boolean()]);
export type EditValue = z.infer<typeof EditValueSchema>;

export const EditKindSchema = z.enum(['className', 'prop', 'style']);
export type EditKind = z.infer<typeof EditKindSchema>;

/**
 * One pending edit, client to server. `from` is a check against the source,
 * never the source of truth: a mismatch refuses the edit with `value-changed`.
 */
export const EditRequestSchema = z.strictObject({
  /** Client-generated id, stable for one pending edit. */
  id: z.string().min(1).max(128),
  /** POSIX path relative to the project root. */
  file: RelativePathSchema,
  /** `data-snoop-src` value of the target element (`file:line:col`). */
  target: z.strictObject({ src: z.string().min(1).max(1100) }),
  kind: EditKindSchema,
  /** Prop name, or the CSS property in camelCase for `style`. */
  name: z.string().min(1).max(256),
  from: EditValueSchema.nullable(),
  to: EditValueSchema,
});
export type EditRequest = z.infer<typeof EditRequestSchema>;

export const WriteStatusSchema = z.enum(['applied', 'undone', 'failed']);
export type WriteStatus = z.infer<typeof WriteStatusSchema>;

/**
 * One source write. The journal holds no timestamps so it stays deterministic;
 * order is the array order and the monotonic `id`.
 */
export const WriteEntrySchema = z.strictObject({
  /** Monotonic id such as `w0001`. Never reused, even after eviction. */
  id: z.string().regex(/^w\d{4,}$/),
  /** POSIX path relative to the project root. */
  file: RelativePathSchema,
  /** SHA-256 of the exact original bytes. Names the blob that undo restores. */
  beforeHash: Sha256Schema,
  /** SHA-256 of the exact bytes Snoop wrote. Undo requires the file to match. */
  afterHash: Sha256Schema,
  /** Size in bytes of the original file, which is the size of its blob. */
  beforeSize: z.number().int().nonnegative(),
  edits: z.array(
    z.strictObject({
      kind: EditKindSchema,
      name: z.string(),
      from: EditValueSchema.nullable(),
      to: EditValueSchema,
      line: z.number().int().positive(),
    }),
  ),
  status: WriteStatusSchema,
});
export type WriteEntry = z.infer<typeof WriteEntrySchema>;

export const WriteJournalSchema = z.strictObject({
  version: z.literal(1),
  /** The number the next entry id will use. */
  nextId: z.number().int().positive(),
  entries: z.array(WriteEntrySchema),
});
export type WriteJournal = z.infer<typeof WriteJournalSchema>;

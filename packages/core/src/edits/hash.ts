import { createHash } from 'node:crypto';

/** SHA-256 hex digest of a string (as UTF-8) or of raw bytes. */
export function sha256Hex(input: string | Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

/**
 * Decode file bytes to a string only when the decode is lossless. Invalid
 * UTF-8 would be rewritten with replacement characters on the way back out,
 * which would silently corrupt the file, so the caller must refuse instead.
 * A leading BOM is kept in the string.
 */
export function decodeSourceBytes(bytes: Uint8Array): string | null {
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = buffer.toString('utf8');
  return Buffer.from(text, 'utf8').equals(buffer) ? text : null;
}

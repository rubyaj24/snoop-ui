import { describe, expect, it } from 'vitest';
import { decodeSourceBytes, sha256Hex } from '../../src/edits/hash.js';

describe('sha256Hex', () => {
  it('matches the known digest for a string and for equal bytes', () => {
    const expected = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
    expect(sha256Hex('abc')).toBe(expected);
    expect(sha256Hex(Buffer.from('abc'))).toBe(expected);
  });

  it('is sensitive to every byte, including BOM and line endings', () => {
    const hashes = new Set(['a\n', 'a\r\n', 'a', '\uFEFFa\n'].map((text) => sha256Hex(text)));
    expect(hashes.size).toBe(4);
  });
});

describe('decodeSourceBytes', () => {
  it('keeps a BOM, CRLF and non-ASCII text', () => {
    const text = '\uFEFFconst a = "é日本";\r\n';
    expect(decodeSourceBytes(Buffer.from(text))).toBe(text);
  });

  it('rejects invalid UTF-8 and truncated sequences', () => {
    expect(decodeSourceBytes(Buffer.from([0xc3]))).toBeNull();
    expect(decodeSourceBytes(Buffer.from([0x61, 0x80]))).toBeNull();
  });

  it('accepts a view into a larger buffer', () => {
    const big = Buffer.from('xxhixx');
    expect(decodeSourceBytes(big.subarray(2, 4))).toBe('hi');
  });
});

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ConfigSchema, ExtractCandidateSchema, SweepSchema } from '../../src/schema/config.js';

// Every key a user can put in snoop.config.ts must change something. A key
// that nothing reads is either removed or explicitly reserved, in both the
// schema and docs/config.md, so users are not told an option works.
const RESERVED = ['providers', 'baseline'];

const repo = resolve(import.meta.dirname, '..', '..', '..', '..');
const schemaFile = join(repo, 'packages/core/src/schema/config.ts');
const docs = readFileSync(join(repo, 'docs/config.md'), 'utf8');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      return ['node_modules', 'dist', 'tests', 'schema'].includes(entry) ? [] : sourceFiles(path);
    }
    return /\.tsx?$/.test(entry) ? [path] : [];
  });
}

const sources = [
  ...readdirSync(join(repo, 'packages')).flatMap((name) => {
    const src = join(repo, 'packages', name, 'src');
    try {
      return sourceFiles(src);
    } catch {
      return [];
    }
  }),
  ...sourceFiles(join(repo, 'src/client')),
].map((file) => ({ file: relative(repo, file), text: readFileSync(file, 'utf8') }));

const keys = [
  ...Object.keys(ConfigSchema.shape),
  ...Object.keys(ExtractCandidateSchema.shape),
  ...Object.keys(SweepSchema.shape),
];

function readers(key: string): string[] {
  // Property access (`config.key`, `sweep?.key`) or destructuring (`{ key }`).
  const pattern = new RegExp(`(?:\\?\\.|\\.)${key}\\b|[{,]\\s*${key}\\s*[,}=]`);
  return sources.filter(({ text }) => pattern.test(text)).map(({ file }) => file);
}

describe('config keys', () => {
  it.each(keys.filter((key) => !RESERVED.includes(key)))('%s is read by Snoop', (key) => {
    expect(
      readers(key),
      `"${key}" is accepted by the config schema but nothing reads it`,
    ).not.toEqual([]);
  });

  it.each(RESERVED)('%s is reserved in the schema and the docs, and still unused', (key) => {
    const schema = readFileSync(schemaFile, 'utf8');
    const declaration = new RegExp(`Reserved[^]*?\\*/\\s*${key}:`);
    expect(schema, `config.ts must mark "${key}" as Reserved`).toMatch(declaration);
    const row = docs.split('\n').find((line) => line.startsWith(`| \`${key}\``));
    expect(row, `docs/config.md must have a row for "${key}"`).toBeDefined();
    expect(row, `docs/config.md must mark "${key}" as Reserved`).toMatch(/Reserved/);
    expect(
      readers(key),
      `"${key}" is now read by code; remove it from RESERVED and update the docs`,
    ).toEqual([]);
  });
});

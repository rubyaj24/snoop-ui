import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const CLIENT = join(import.meta.dirname, '../../src/client');

// Preact writes attributes as named, so React-style camelCase SVG attributes
// reach the DOM unrecognised and the browser falls back to its defaults.
const CAMEL_SVG_ATTRIBUTES =
  /\s(strokeWidth|strokeLinecap|strokeLinejoin|strokeDasharray|strokeOpacity|fillRule|fillOpacity|clipRule|clipPath|stopColor)=/;

describe('dashboard SVG markup', () => {
  it('uses SVG attribute names, not React camelCase', () => {
    const offenders = readdirSync(CLIENT)
      .filter((file) => file.endsWith('.tsx'))
      .flatMap((file) =>
        readFileSync(join(CLIENT, file), 'utf8')
          .split('\n')
          .map((line, index) => ({ file, line: index + 1, text: line }))
          .filter(({ text }) => !text.trim().startsWith('//') && CAMEL_SVG_ATTRIBUTES.test(text)),
      )
      .map(({ file, line, text }) => `${file}:${line} ${text.trim()}`);
    expect(offenders).toEqual([]);
  });
});

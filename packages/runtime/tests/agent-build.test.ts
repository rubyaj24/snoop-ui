import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

// The Vite adapter serves `dist/agent.js` to the app page as-is, through
// `import.meta.resolve('@snoopui/runtime')`. These tests pin that contract on
// the built file. Browser behaviour is covered by the core browser parity tests.
const agentPath = resolve(import.meta.dirname, '..', 'dist', 'agent.js');

function agentSource(): string {
  if (!existsSync(agentPath)) {
    throw new Error('dist/agent.js is missing. Run `pnpm --filter @snoopui/runtime build` first.');
  }
  return readFileSync(agentPath, 'utf8');
}

describe('built runtime agent', () => {
  it('is the file the package entry resolves to', () => {
    const manifest = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '..', 'package.json'), 'utf8'),
    ) as { exports: { '.': { import: string } } };
    expect(resolve(import.meta.dirname, '..', manifest.exports['.'].import)).toBe(agentPath);
  });

  it('is self-contained: no import the app would have to resolve', () => {
    const source = agentSource();
    expect(source).not.toMatch(/^\s*import\s[^;]*from\s*["']/m);
    expect(source).not.toMatch(/^\s*import\s*["']/m);
    expect(source).not.toMatch(/\bimport\(\s*["'][^"'./]/);
    expect(source).not.toMatch(/\brequire\(/);
  });

  it('talks to the Snoop endpoints', () => {
    const source = agentSource();
    expect(source).toContain('/__snoop/ws');
    expect(source).toContain('/__snoop/session');
  });

  it('exports startAgent and does nothing when there is no browser', async () => {
    expect('window' in globalThis).toBe(false);
    const agent = (await import(pathToFileURL(agentPath).href)) as {
      startAgent: (options?: object) => void;
    };
    expect(typeof agent.startAgent).toBe('function');
    expect(() => agent.startAgent()).not.toThrow();
  });
});

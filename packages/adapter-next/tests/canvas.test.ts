import ts from 'typescript';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IsolationReport } from '@snoopui/core/server/isolation.js';
import {
  CANVAS_MAP,
  CANVAS_MODULE,
  CANVAS_MODULE_SOURCE,
  buildComponentMap,
  canvasExclusion,
  devPageExtensions,
  ensureCanvasFiles,
  findCanvasRoute,
  writeComponentMap,
} from '../src/canvas.js';

const dirs: string[] = [];
const originalEnv = process.env.NODE_ENV;

function project(files: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'snoop-next-canvas-'));
  dirs.push(dir);
  writeFileSync(join(dir, 'package.json'), '{"name":"app","private":true}\n');
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, name, '..'), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
}

afterEach(() => {
  vi.restoreAllMocks();
  process.env.NODE_ENV = originalEnv;
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const card = {
  id: 'cmp:src/components/Card.tsx#Card',
  name: 'Card',
  file: 'src/components/Card.tsx',
  exportName: 'Card',
};

describe('Next.js canvas map', () => {
  it('imports each component statically, relative to .snoop/next-canvas, sorted by id', () => {
    const map = buildComponentMap(
      '/repo',
      [
        { id: 'cmp:src/zeta.tsx#Zeta', name: 'Zeta', file: 'src/zeta.tsx', exportName: 'default' },
        card,
      ],
      () => 'export function Card() { return null; }',
    );
    expect(map).toContain(
      `"cmp:src/components/Card.tsx#Card": { name: "Card", exportName: "Card", load: () => import("../../src/components/Card.tsx") },`,
    );
    expect(map.indexOf('Card.tsx#Card')).toBeLessThan(map.indexOf('zeta.tsx#Zeta'));
    expect(map).not.toContain('webpackIgnore');
    expect(buildComponentMap('/repo', [card], () => '')).toBe(
      buildComponentMap('/repo', [card], () => ''),
    );
  });

  it('leaves out route files, server-only modules and files outside the project', () => {
    const page = {
      id: 'cmp:src/app/page.tsx#Home',
      name: 'Home',
      file: 'src/app/page.tsx',
      exportName: 'default',
    };
    const server = { id: 'cmp:src/Profile.tsx#Profile', name: 'Profile', file: 'src/Profile.tsx' };
    const outside = { id: 'cmp:../x.tsx#X', name: 'X', file: '../x.tsx' };
    const map = buildComponentMap('/repo', [page, server, outside], (file) =>
      file === 'src/Profile.tsx' ? "import { cookies } from 'next/headers';\n" : '',
    );
    expect(map).not.toContain('import("');
    expect(map).toContain('is a Next.js route file');
    expect(map).toContain('uses server-only code');
    expect(map).not.toContain('x.tsx');
    expect(canvasExclusion(card, "'use client';\nexport function Card() {}")).toBeUndefined();
    expect(canvasExclusion(card, "'use server';\n")).toMatch(/server-only/);
    expect(canvasExclusion(card, "import 'server-only';\n")).toMatch(/server-only/);
  });

  it('adds the canvas page extensions to the app or Next defaults', () => {
    expect(devPageExtensions(undefined)).toEqual([
      'tsx',
      'ts',
      'jsx',
      'js',
      'snoop.tsx',
      'snoop.jsx',
    ]);
    expect(devPageExtensions(['mdx', 'tsx'])).toEqual(['mdx', 'tsx', 'snoop.tsx', 'snoop.jsx']);
  });

  it('finds the route only where snoop init puts it', () => {
    expect(findCanvasRoute(project())).toBeUndefined();
    const src = project({ 'src/app/snoop-canvas/page.snoop.tsx': '' });
    expect(findCanvasRoute(src)).toBe(join(src, 'src/app/snoop-canvas/page.snoop.tsx'));
    expect(findCanvasRoute(project({ 'app/__snoop/canvas/page.tsx': '' }))).toBeUndefined();
  });

  it('imports wrapper and fixture modules statically and lists a plan per component', () => {
    const isolation = {
      providers: [],
      summary: { supported: 1, wrappers: 0, limited: 0 },
      unmatchedKeys: [],
      components: {
        [card.id]: {
          status: 'supported',
          needs: [],
          fixtures: { title: { value: 'Hello' } },
          providers: [
            {
              module: './src/context.tsx',
              export: 'ThemeProvider',
              name: 'ThemeProvider',
              props: { theme: 'light' },
            },
            { module: 'my-pkg/providers', export: 'default', name: 'providers', props: {} },
          ],
        },
      },
    } as unknown as IsolationReport;
    const root = project({
      'src/context.tsx': 'export const ThemeProvider = () => null;',
      'node_modules/my-pkg/providers.js': 'export default () => null;',
    });
    const map = buildComponentMap(root, [card], () => '', isolation);
    expect(map).toContain('import * as isolation0 from "../../src/context.tsx";');
    expect(map).toContain('import * as isolation1 from "my-pkg/providers";');
    expect(map).toContain('"./src/context.tsx": isolation0,');
    expect(map).toContain(`"${card.id}": {"providers":[{"name":"ThemeProvider"`);
    expect(map).toContain('"fixtures":{"title":{"value":"Hello"}}');
    // Without isolation config the map has no imports and no plans.
    const bare = buildComponentMap(root, [card], () => '');
    expect(bare).not.toContain('import * as');
    expect(bare).toContain('export const isolationPlans = {\n\n};');
  });

  it('skips a wrapper or fixture module that does not resolve and reports it', () => {
    const root = project({ 'src/context.tsx': 'export const ThemeProvider = () => null;' });
    const isolation = {
      providers: [],
      summary: { supported: 1, wrappers: 0, limited: 0 },
      unmatchedKeys: [],
      components: {
        [card.id]: {
          status: 'supported',
          needs: [],
          fixtures: { user: { module: './src/nope-fixture', export: 'user' } },
          providers: [
            { module: './src/context', export: 'ThemeProvider', name: 'ThemeProvider', props: {} },
            { module: './src/typo.tsx', export: 'Gone', name: 'Gone', props: {} },
            { module: 'not-installed-pkg/x', export: 'default', name: 'x', props: {} },
          ],
        },
      },
    } as unknown as IsolationReport;
    const map = buildComponentMap(root, [card], () => '', isolation);
    expect(map).toContain('import * as isolation0 from "../../src/context";');
    expect(map).not.toMatch(/import \* as isolation\d+ from "[^"]*nope-fixture/);
    expect(map).toMatch(/isolationMissing = \{[^}]*"\.\/src\/typo\.tsx": "Module/);
    expect(map).toContain('"./src/nope-fixture": "Module');
    // The plan keeps the wrapper, so the canvas reports it as failed instead of dropping it.
    expect(map).toContain('"name":"Gone"');
    expect(CANVAS_MODULE_SOURCE).toContain('isolationMissing[specifier]');
  });

  it('keeps tsconfig alias and baseUrl specifiers for Next to resolve', () => {
    const root = project({ 'src/providers/index.tsx': 'export const P = () => null;' });
    const isolation = {
      providers: [],
      summary: { supported: 1, wrappers: 0, limited: 0 },
      unmatchedKeys: [],
      components: {
        [card.id]: {
          status: 'supported',
          needs: [],
          fixtures: {},
          providers: [
            { module: '@/providers', export: 'P', name: 'P', props: {} },
            { module: 'src/providers', export: 'P', name: 'R', props: {} },
            { module: '@components/x', export: 'P', name: 'C', props: {} },
          ],
        },
      },
    } as unknown as IsolationReport;
    const map = buildComponentMap(root, [card], () => '', isolation);
    expect(map).toContain('from "@/providers"');
    expect(map).toContain('from "src/providers"');
    expect(map).toContain('from "@components/x"');
    expect(map).not.toContain('"Package');
  });

  it('applies the wrappers in the generated canvas module', () => {
    expect(CANVAS_MODULE_SOURCE).toContain(
      'snoopApplyIsolation(React, Object.hasOwn(isolationPlans, id)',
    );
    // Ids come from the URL, so lookups must not see inherited names like `constructor`.
    expect(CANVAS_MODULE_SOURCE).toContain('Object.hasOwn(components, id)');
    expect(CANVAS_MODULE_SOURCE).toContain('Object.hasOwn(unavailable, id)');
    expect(CANVAS_MODULE_SOURCE).toContain('Object.hasOwn(isolationModules, specifier)');
    expect(CANVAS_MODULE_SOURCE).toContain('snoopReportIsolation(id, result)');
  });

  it('wires live prop overrides without reloading the canvas', () => {
    expect(CANVAS_MODULE_SOURCE).toContain('snoopPropsChannel(id,');
    expect(CANVAS_MODULE_SOURCE).toContain('channel.dispose()');
    expect(CANVAS_MODULE_SOURCE).toContain('getDerivedStateFromProps');
    const { diagnostics } = ts.transpileModule(CANVAS_MODULE_SOURCE, {
      reportDiagnostics: true,
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    expect(diagnostics).toEqual([]);
  });

  it('writes only under .snoop/ and skips unchanged maps', () => {
    const cwd = project({ 'src/components/Card.tsx': 'export function Card() { return null; }\n' });
    const files = ensureCanvasFiles(cwd);
    expect(files.module).toBe(join(cwd, CANVAS_MODULE));
    expect(readFileSync(files.map, 'utf8')).toContain('export const components = {}');
    expect(readFileSync(files.module, 'utf8')).toMatch(
      /^\/\/ Generated by Snoop[\s\S]*'use client';/,
    );

    expect(writeComponentMap(cwd, [card])).toBe(true);
    const written = statSync(join(cwd, CANVAS_MAP)).mtimeMs;
    expect(writeComponentMap(cwd, [card])).toBe(false);
    expect(statSync(join(cwd, CANVAS_MAP)).mtimeMs).toBe(written);
    expect(existsSync(join(cwd, 'src/components/Card.tsx'))).toBe(true);
  });
});

describe('withSnoop and the canvas', () => {
  async function withSnoopIn(cwd: string, env: string, config: Record<string, unknown> = {}) {
    process.env.NODE_ENV = env;
    vi.spyOn(process, 'cwd').mockReturnValue(cwd);
    vi.resetModules();
    const { withSnoop } = await import('../src/index.js');
    return withSnoop(config);
  }

  it('in dev with the route: dev-only page extensions and aliases for both bundlers', async () => {
    const cwd = project({ 'src/app/snoop-canvas/page.snoop.tsx': '' });
    const result = await withSnoopIn(cwd, 'development');
    expect(result.pageExtensions).toEqual(['tsx', 'ts', 'jsx', 'js', 'snoop.tsx', 'snoop.jsx']);
    const alias = (result.turbopack as { resolveAlias: Record<string, string> }).resolveAlias;
    expect(alias['snoop-ui/next/canvas']).toMatch(/^\.{1,2}\/.*\.snoop\/next-canvas\/canvas\.mjs$/);
    const webpack = result.webpack as (
      c: Record<string, unknown>,
      o: unknown,
    ) => {
      resolve: { alias: Record<string, string> };
    };
    const config = webpack({}, { dev: true, isServer: false });
    expect(config.resolve.alias['snoop-ui/next/canvas$']).toBe(join(cwd, CANVAS_MODULE));
    expect(existsSync(join(cwd, CANVAS_MAP))).toBe(true);
  });

  it('changes nothing without the route, and nothing in production', async () => {
    const none = project();
    const dev = await withSnoopIn(none, 'development');
    expect(dev.pageExtensions).toBeUndefined();
    expect(existsSync(join(none, '.snoop'))).toBe(false);

    const withRoute = project({ 'src/app/snoop-canvas/page.snoop.tsx': '' });
    const prod = await withSnoopIn(withRoute, 'production');
    expect(prod.pageExtensions).toBeUndefined();
    expect(JSON.stringify(prod.turbopack)).not.toContain('next-canvas');
    expect(existsSync(join(withRoute, '.snoop'))).toBe(false);
  });

  it("passes Next's options, not Snoop's, to the app's own webpack hook", async () => {
    const seen: unknown[] = [];
    const result = await withSnoopIn(project(), 'development', {
      webpack: (config: unknown, options: unknown) => {
        seen.push(options);
        return config;
      },
    });
    const nextOptions = { dev: true, isServer: true, nextRuntime: 'nodejs' };
    (result.webpack as (c: unknown, o: unknown) => unknown)({}, nextOptions);
    expect(seen).toEqual([nextOptions]);
  });
});

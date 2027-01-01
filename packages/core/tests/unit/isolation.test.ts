import { describe, expect, it } from 'vitest';
import { analyzeFile } from '../../src/scanner/analyze.js';
import { ConfigSchema } from '../../src/schema/config.js';
import { ManifestSchema, type ComponentNode } from '../../src/schema/manifest.js';
import { resolveIsolation } from '../../src/server/isolation.js';

const HASH = 'a'.repeat(64);

function analyze(file: string, source: string) {
  const result = analyzeFile({
    absolutePath: `/p/${file}`,
    cwd: '/p',
    file,
    hash: HASH,
    source,
  });
  expect(result.error).toBeUndefined();
  return result.analysis!.components;
}

describe('isolation detection', () => {
  it('extracts useContext and Consumer needs with evidence', () => {
    const [card] = analyze(
      'src/Card.tsx',
      `import { useContext } from 'react';
import { ThemeContext } from './theme';
export function Card() {
  const theme = useContext(ThemeContext);
  return <ThemeContext.Consumer>{() => <div>{theme}</div>}</ThemeContext.Consumer>;
}
`,
    );
    expect(card?.isolationNeeds).toEqual([
      {
        symbol: 'ThemeContext',
        kind: 'theme',
        confidence: 'EXTRACTED',
        evidence: 'ThemeContext · Card.tsx:4',
        provider: 'ThemeProvider',
      },
    ]);
    expect(card?.isolationLimitation).toBeUndefined();
  });

  it('marks known library hooks EXTRACTED and local name matches INFERRED', () => {
    const [panel] = analyze(
      'src/TrendsPanel.tsx',
      `import { useQuery } from '@tanstack/react-query';
import { useAuth } from './auth';
import { useThing } from './thing';
export function TrendsPanel() {
  const q = useQuery({ queryKey: ['a'] });
  const auth = useAuth();
  const thing = useThing();
  return <div>{q.data}{auth}{thing}</div>;
}
`,
    );
    expect(panel?.isolationNeeds.map((n) => [n.symbol, n.confidence, n.provider])).toEqual([
      ['useAuth', 'INFERRED', undefined],
      ['useQuery', 'EXTRACTED', 'QueryClientProvider'],
    ]);
    expect(panel?.isolationNeeds[1]?.evidence).toBe('useQuery() · TrendsPanel.tsx:5');
  });

  it('finds router components and attributes needs to the right component', () => {
    const components = analyze(
      'src/Nav.tsx',
      `import { Link } from 'react-router-dom';
export function Nav() { return <Link to="/">Home</Link>; }
export function Plain() { return <a href="/">Home</a>; }
`,
    );
    expect(components.find((c) => c.name === 'Nav')?.isolationNeeds[0]).toMatchObject({
      symbol: 'Link',
      kind: 'router',
      provider: 'Router',
      confidence: 'EXTRACTED',
    });
    expect(components.find((c) => c.name === 'Plain')?.isolationNeeds).toEqual([]);
  });

  it('reports nothing for a plain component and ignores hooks that only look similar', () => {
    const [plain] = analyze(
      'src/Plain.tsx',
      `import { useState } from 'react';
import { useWidget } from './widget';
export function Plain() { const [a] = useState(0); return <p>{a}</p>; }
`,
    );
    expect(plain?.isolationNeeds).toEqual([]);
    expect(plain?.isolationLimitation).toBeUndefined();
  });

  it('flags async server components, server-only modules, and Next route files', () => {
    const [asyncFn] = analyze(
      'src/ProfileHeader.tsx',
      `export async function ProfileHeader() { const d = await fetch('/x'); return <h1>{String(d)}</h1>; }\n`,
    );
    expect(asyncFn?.isolationLimitation).toMatchObject({
      kind: 'async-server-component',
      confidence: 'EXTRACTED',
      evidence: 'async ProfileHeader · ProfileHeader.tsx:1',
    });

    const [asyncArrow] = analyze('src/A.tsx', `export const A = async () => <p>x</p>;\n`);
    expect(asyncArrow?.isolationLimitation?.kind).toBe('async-server-component');

    const [serverOnly] = analyze(
      'src/S.tsx',
      `import 'server-only';\nexport function S() { return <p>x</p>; }\n`,
    );
    expect(serverOnly?.isolationLimitation?.kind).toBe('server-only');

    const [route] = analyze(
      'app/blog/page.tsx',
      `export default function Page() { return <p>x</p>; }\n`,
    );
    expect(route?.isolationLimitation).toMatchObject({
      kind: 'route-file',
      confidence: 'INFERRED',
    });

    const [notRoute] = analyze(
      'src/pages/Home.tsx',
      `export default function Home() { return <p>x</p>; }\n`,
    );
    expect(notRoute?.isolationLimitation).toBeUndefined();
  });
});

describe('isolation config and resolution', () => {
  const node = (name: string, isolation?: ComponentNode['isolation']): ComponentNode => ({
    id: `cmp:src/${name}.tsx#${name}`,
    kind: 'component',
    name,
    file: `src/${name}.tsx`,
    props: [],
    ...(isolation ? { isolation } : {}),
  });
  const need = {
    symbol: 'useQuery',
    kind: 'store' as const,
    confidence: 'EXTRACTED' as const,
    evidence: 'useQuery() · T.tsx:1',
    provider: 'QueryClientProvider',
  };

  const manifest = ManifestSchema.parse({
    version: 1,
    nodes: [
      node('Plain'),
      node('Trends', { needs: [need] }),
      node('Header', {
        needs: [],
        limitation: {
          kind: 'async-server-component',
          confidence: 'EXTRACTED',
          reason: 'r',
          evidence: 'e',
        },
      }),
    ],
  });

  it('applies defaults when isolation is omitted', () => {
    expect(ConfigSchema.parse({}).isolation).toEqual({ providers: [], components: {} });
  });

  it('rejects a provider without a module', () => {
    expect(() => ConfigSchema.parse({ isolation: { providers: [{ export: 'X' }] } })).toThrow();
  });

  it('applies providers in order, matches needs by name, and counts statuses', () => {
    const config = ConfigSchema.parse({
      isolation: {
        providers: [
          { module: './src/test/providers', export: 'QueryClientProvider' },
          {
            module: './src/test/providers',
            export: 'Wrapper',
            name: 'ThemeProvider',
            props: { mode: 'light' },
          },
        ],
        components: {
          Plain: { providers: 'none' },
          'src/Trends.tsx#Trends': {
            fixtures: { limit: { value: 5 }, rows: { module: './fixtures', export: 'rows' } },
          },
          Missing: {},
        },
      },
    }).isolation;

    const report = resolveIsolation(manifest, config);
    expect(report.summary).toEqual({ supported: 1, wrappers: 1, limited: 1 });
    expect(report.unmatchedKeys).toEqual(['Missing']);
    expect(report.providers.map((p) => p.name)).toEqual(['QueryClientProvider', 'ThemeProvider']);

    const trends = report.components['cmp:src/Trends.tsx#Trends']!;
    expect(trends.status).toBe('wrappers');
    expect(trends.needs[0]?.covered).toBe(true);
    expect(trends.fixtures.limit).toEqual({ value: 5 });
    expect(trends.configKey).toBe('src/Trends.tsx#Trends');
    expect(report.components['cmp:src/Plain.tsx#Plain']?.providers).toEqual([]);
    expect(report.components['cmp:src/Header.tsx#Header']?.status).toBe('limited');
  });

  it('reports uncovered needs when no wrapper matches', () => {
    const report = resolveIsolation(manifest, ConfigSchema.parse({}).isolation);
    expect(report.components['cmp:src/Trends.tsx#Trends']?.needs[0]?.covered).toBe(false);
  });

  it('supports a provider subset and extra providers per component', () => {
    const config = ConfigSchema.parse({
      isolation: {
        providers: [
          { module: 'a', export: 'A' },
          { module: 'b', export: 'B' },
        ],
        components: {
          Trends: {
            providers: ['B'],
            extraProviders: [{ module: 'c', export: 'QueryClientProvider' }],
          },
        },
      },
    }).isolation;
    const trends = resolveIsolation(manifest, config).components['cmp:src/Trends.tsx#Trends']!;
    expect(trends.providers.map((p) => p.name)).toEqual(['B', 'QueryClientProvider']);
    expect(trends.needs[0]?.covered).toBe(true);
  });

  it('warns about an unknown provider name in a list-valued override', () => {
    const config = ConfigSchema.parse({
      isolation: {
        providers: [
          { module: 'a', export: 'A' },
          { module: 'b', export: 'B' },
        ],
        components: { Trends: { providers: ['B', 'Typo'] } },
      },
    }).isolation;
    const report = resolveIsolation(manifest, config);
    const trends = report.components['cmp:src/Trends.tsx#Trends']!;
    expect(trends.providers.map((p) => p.name)).toEqual(['B']);
    expect(trends.unknownProviders).toEqual(['Typo']);
    expect(trends.knownProviders).toEqual(['A', 'B']);
    expect(report.warnings).toEqual([
      'isolation.components["Trends"].providers names "Typo", which is not in isolation.providers. Known providers: A, B.',
    ]);
    expect(report.components['cmp:src/Plain.tsx#Plain']?.unknownProviders).toBeUndefined();
  });

  it('has no warnings for known names, "none", or no override', () => {
    const config = ConfigSchema.parse({
      isolation: {
        providers: [{ module: 'a', export: 'A' }],
        components: { Trends: { providers: ['A'] }, Plain: { providers: 'none' } },
      },
    }).isolation;
    expect(resolveIsolation(manifest, config).warnings).toEqual([]);
  });

  it('does not match a component named like an inherited object property', () => {
    const names = ['constructor', 'toString', 'hasOwnProperty'];
    const inherited = ManifestSchema.parse({ version: 1, nodes: names.map((name) => node(name)) });
    const config = ConfigSchema.parse({ isolation: { providers: [{ module: 'a', export: 'A' }] } });
    const report = resolveIsolation(inherited, config.isolation);
    for (const component of Object.values(report.components)) {
      expect(component.configKey).toBeUndefined();
      expect(component.providers.map((p) => p.name)).toEqual(['A']);
    }
    expect(report.unmatchedKeys).toEqual([]);
  });
});

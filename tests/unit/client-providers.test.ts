import { describe, expect, it } from 'vitest';
import {
  canvasStatus,
  isolationFooter,
  parseCanvasIsolation,
  providerCards,
  routerNeeded,
  uncoveredNeeds,
  type ComponentIsolation,
} from '../../src/client/providers-model.js';
import { INSPECTOR_SECTIONS } from '../../src/client/workspace-layout.js';
import { tabLabel } from '../../src/client/inspector-tabs.js';

const provider = (name: string) => ({ module: `./${name}`, export: name, name, props: {} });

const wrapped: ComponentIsolation = {
  status: 'wrappers',
  providers: [provider('QueryClientProvider'), provider('ThemeProvider')],
  needs: [
    {
      symbol: 'useQuery',
      kind: 'hook',
      confidence: 'EXTRACTED',
      evidence: 'useQuery() · TrendsPanel.tsx:12',
      provider: 'QueryClientProvider',
      covered: true,
    },
    {
      symbol: 'AuthContext',
      kind: 'context',
      confidence: 'INFERRED',
      evidence: 'AuthContext · Card.tsx:6',
      provider: 'AuthProvider',
      covered: false,
    },
  ],
  fixtures: {},
};

describe('canvasStatus', () => {
  it('reports wrappers with their chain and the stage badge', () => {
    expect(canvasStatus(wrapped)).toEqual({
      tone: 'ok',
      label: 'Isolated with wrappers',
      chain: ['QueryClientProvider', 'ThemeProvider'],
      stageBadge: 'Wrappers applied',
    });
  });

  it('reports plain and limited components', () => {
    const plain: ComponentIsolation = {
      status: 'supported',
      providers: [],
      needs: [],
      fixtures: {},
    };
    expect(canvasStatus(plain)).toMatchObject({ label: 'Isolated', stageBadge: null });
    expect(canvasStatus({ ...plain, status: 'limited' })).toMatchObject({
      tone: 'warn',
      label: 'Cannot be isolated',
    });
    expect(canvasStatus(undefined)).toBeNull();
  });
});

describe('providerCards', () => {
  it('numbers wrappers by chain position and attaches evidence', () => {
    const cards = providerCards(wrapped, null);
    expect(cards.map((card) => card.badge)).toEqual(['Applied · 1/2', 'Applied · 2/2']);
    expect(cards[0]?.evidence).toEqual(['useQuery() · TrendsPanel.tsx:12']);
    expect(cards[1]?.evidence).toEqual([]);
  });

  it('marks a wrapper the canvas could not load', () => {
    const cards = providerCards(wrapped, {
      component: 'x',
      applied: ['QueryClientProvider'],
      errors: [{ kind: 'provider', name: 'ThemeProvider', message: 'not found' }],
    });
    expect(cards[1]).toMatchObject({ state: 'failed', badge: 'Failed', message: 'not found' });
  });

  it('finds uncovered needs and router need', () => {
    expect(uncoveredNeeds(wrapped).map((need) => need.symbol)).toEqual(['AuthContext']);
    expect(routerNeeded(wrapped)).toBe(false);
  });
});

describe('footer and messages', () => {
  it('formats the footer counts', () => {
    expect(isolationFooter({ supported: 15, wrappers: 1, limited: 1 })).toBe(
      'Isolation: 15 supported · 1 with wrappers · 1 limited',
    );
  });

  it('parses only canvas isolation messages', () => {
    expect(
      parseCanvasIsolation({
        source: 'snoop-canvas',
        type: 'isolation',
        component: 'a',
        applied: ['X', 3],
        errors: [{ kind: 'fixture', name: 'p', message: 'm' }, null],
      }),
    ).toEqual({
      component: 'a',
      applied: ['X'],
      errors: [{ kind: 'fixture', name: 'p', message: 'm' }],
    });
    expect(parseCanvasIsolation({ source: 'other' })).toBeNull();
    expect(parseCanvasIsolation('x')).toBeNull();
  });

  it('places Providers under Properties', () => {
    expect(INSPECTOR_SECTIONS[0]?.tabs).toContain('providers');
    expect(tabLabel('providers')).toBe('Providers');
  });
});

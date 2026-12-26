import { describe, expect, it } from 'vitest';
import {
  AGENT_ROLE,
  DASHBOARD_ROLE,
  isAgentMessage,
  isDashboardMessage,
  isRecord,
  isRelayEnvelope,
  parseRole,
  type ElementDetail,
  type Rect,
} from '../../src/runtime/protocol.js';

const rect: Rect = {
  x: 10,
  y: 20,
  width: 100,
  height: 40,
  top: 20,
  left: 10,
  right: 110,
  bottom: 60,
};

const detail: ElementDetail = {
  src: 'src/App.tsx:12:4',
  tag: 'button',
  rect,
  style: { color: 'rgb(1, 2, 3)' },
  classes: ['button'],
  inlineStyle: { padding: '4px' },
  matchedRules: [
    {
      selector: '.button',
      order: 0,
      atRules: [],
      declarations: [{ property: 'color', value: 'red', important: false }],
    },
  ],
};

describe('isAgentMessage', () => {
  it('accepts every agent message with a valid payload', () => {
    const messages = [
      { kind: 'ready' },
      { kind: 'presence', connected: true },
      {
        kind: 'elements',
        elements: [{ src: 'src/App.tsx:12:4', tag: 'button', rect }],
      },
      { kind: 'detail', detail },
      { kind: 'click', src: 'src/App.tsx:12:4' },
      { kind: 'hover', src: null },
    ];

    for (const message of messages) {
      expect(isAgentMessage(message)).toBe(true);
    }
  });

  it('accepts detail-missing with and without an instance index', () => {
    expect(isAgentMessage({ kind: 'detail-missing', src: 'src/App.tsx:1:1' })).toBe(true);
    expect(isAgentMessage({ kind: 'detail-missing', src: 'src/App.tsx:1:1', nth: 2 })).toBe(true);
  });

  it('rejects malformed or unknown messages', () => {
    const messages = [
      null,
      'ready',
      { kind: 'unknown' },
      { kind: 'presence', connected: 'yes' },
      { kind: 'elements', elements: [{ src: 'src/App.tsx:1:1', tag: 'div', rect: { top: 0 } }] },
      { kind: 'detail', detail: { ...detail, classes: ['button', 1] } },
      { kind: 'detail', detail: { ...detail, matchedRules: [{ selector: '.button' }] } },
      { kind: 'click', src: '' },
      { kind: 'hover', src: 42 },
      { kind: 'detail-missing', src: '' },
      { kind: 'detail-missing', src: 'src/App.tsx:1:1', nth: -1 },
    ];

    for (const message of messages) {
      expect(isAgentMessage(message)).toBe(false);
    }
  });
});

describe('isDashboardMessage', () => {
  it('accepts every dashboard message with a valid payload', () => {
    const messages = [
      { kind: 'measure', enabled: true },
      { kind: 'inspect', enabled: false },
      { kind: 'isolate', enabled: true },
      { kind: 'select', srcs: ['src/App.tsx:12:4'], reveal: false },
      { kind: 'select', srcs: ['src/App.tsx:12:4'], reveal: true, nth: 2 },
      { kind: 'sync' },
    ];

    for (const message of messages) {
      expect(isDashboardMessage(message)).toBe(true);
    }
  });

  it('rejects malformed or unknown messages', () => {
    const messages = [
      undefined,
      { kind: 'measure' },
      { kind: 'select', srcs: 'src/App.tsx:12:4' },
      { kind: 'select', srcs: [1] },
      { kind: 'select', srcs: [], reveal: 'yes' },
      { kind: 'select', srcs: ['src/App.tsx:12:4'], nth: -1 },
      { kind: 'select', srcs: ['src/App.tsx:12:4'], nth: 1.5 },
      { kind: 'select', srcs: ['src/App.tsx:12:4'], nth: '1' },
      { kind: 'unknown' },
    ];

    for (const message of messages) {
      expect(isDashboardMessage(message)).toBe(false);
    }
  });
});

describe('isRelayEnvelope', () => {
  it('accepts a known payload from either side', () => {
    expect(isRelayEnvelope({ type: 'relay', payload: { kind: 'ready' } })).toBe(true);
    expect(isRelayEnvelope({ type: 'relay', payload: { kind: 'sync' } })).toBe(true);
  });

  it('rejects the wrong envelope type and unknown payloads', () => {
    expect(isRelayEnvelope({ type: 'message', payload: { kind: 'ready' } })).toBe(false);
    expect(isRelayEnvelope({ type: 'relay', payload: { kind: 'unknown' } })).toBe(false);
    expect(isRelayEnvelope({ type: 'relay' })).toBe(false);
  });
});

describe('bridge helpers', () => {
  it('defaults unknown roles to the dashboard', () => {
    expect(parseRole(AGENT_ROLE)).toBe(AGENT_ROLE);
    expect(parseRole('dashboard')).toBe(DASHBOARD_ROLE);
    expect(parseRole(null)).toBe(DASHBOARD_ROLE);
    expect(parseRole('admin')).toBe(DASHBOARD_ROLE);
  });

  it('only treats plain objects as records', () => {
    expect(isRecord({})).toBe(true);
    expect(isRecord([])).toBe(true);
    expect(isRecord(null)).toBe(false);
    expect(isRecord('value')).toBe(false);
  });
});

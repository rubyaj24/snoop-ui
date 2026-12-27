import { describe, expect, it } from 'vitest';
import type { Diagnostic } from '@snoopui/core/schema/diagnostics.js';
import { formatAgentHandoff } from '../../src/client/agent-handoff.js';

const hardcoded: Diagnostic = {
  code: 'token/hardcoded-match',
  severity: 'warning',
  confidence: 'EXTRACTED',
  file: 'src/components/Card.module.css',
  range: { start: { line: 3, col: 3 }, end: { line: 3, col: 23 } },
  message: 'border-radius: 1rem matches token --radius-2xl (1rem).',
  fix: { kind: 'replace', text: 'var(--radius-2xl)' },
  fingerprint: 'token/hardcoded-match:src/components/Card.module.css:border-radius:1rem',
};

const contrast: Diagnostic = {
  code: 'a11y/contrast',
  severity: 'warning',
  confidence: 'INFERRED',
  file: 'src/components/Card.tsx',
  range: { start: { line: 17, col: 9 }, end: { line: 17, col: 10 } },
  message: 'Text contrast 2.54:1 fails WCAG AA (4.5:1).',
  fingerprint: 'a11y/contrast:src/components/Card.tsx:17:9:2.54',
};

describe('formatAgentHandoff', () => {
  it('lists every finding with code, severity, confidence, location and fix', () => {
    const text = formatAgentHandoff(
      { name: 'Card', file: 'src/components/Card.tsx', line: 12 },
      [hardcoded, contrast],
      (d) => (d === contrast ? ['/', '/pricing'] : undefined),
    );

    expect(text).toBe(
      [
        'Fix the following 2 findings reported by Snoop for the `Card` component (src/components/Card.tsx:12).',
        '',
        '1. token/hardcoded-match (warning, EXTRACTED) at src/components/Card.module.css:3:3',
        '   border-radius: 1rem matches token --radius-2xl (1rem).',
        '   Suggested fix: replace the value with `var(--radius-2xl)`.',
        '2. a11y/contrast (warning, INFERRED) at src/components/Card.tsx:17:9',
        '   Text contrast 2.54:1 fails WCAG AA (4.5:1).',
        '   Seen on routes: /, /pricing',
        '',
        'EXTRACTED findings were read directly from source or the browser. INFERRED findings are indirect, so confirm them before changing code.',
        'Keep the change limited to these findings, then rescan in Snoop to confirm they are gone.',
      ].join('\n'),
    );
  });

  it('uses the singular form and omits a missing line', () => {
    const text = formatAgentHandoff({ name: 'Card', file: 'src/components/Card.tsx' }, [hardcoded]);
    expect(text.split('\n')[0]).toBe(
      'Fix the following 1 finding reported by Snoop for the `Card` component (src/components/Card.tsx).',
    );
    expect(text).not.toContain('Seen on routes');
  });
});

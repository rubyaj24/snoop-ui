import type { CSSProperties } from 'react';
import { Card } from '../Card';
import '../../styles/tokens-demo.css';

// INTENTIONAL: values below exist to trigger Snoop token rules.
const inlineHardcoded: CSSProperties = { color: '#0066cc', padding: '15px' };
const inlineUndefined = { background: 'var(--accent-colour)' } as CSSProperties;

export function TokenDemo() {
  return (
    <div className="token-demo">
      <Card title="Hardcoded value equal to a token">
        <p className="token-demo__hardcoded">Global CSS: color #0066cc equals --accent.</p>
        <p style={inlineHardcoded}>Inline style: same color, so it shows as inline provenance.</p>
      </Card>
      <Card title="Near match">
        <p className="token-demo__near">margin 15px is 1px from --space-4 (16px).</p>
      </Card>
      <Card title="Undefined variable">
        <p className="token-demo__undefined">var(--accent-colour) is not defined.</p>
        <p style={inlineUndefined}>Same typo set inline.</p>
      </Card>
      <Card title="Redundant rules and duplicate token">
        <p className="token-demo__twin-a">Twin rule A</p>
        <p className="token-demo__twin-b">Twin rule B</p>
      </Card>
    </div>
  );
}

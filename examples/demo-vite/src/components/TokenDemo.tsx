import React from 'react';
import { Card } from './Card';
import { Badge } from './Badge';
import { Button } from './Button';

export function TokenDemo() {
  // These hardcoded values should trigger "token/hardcoded-match" rule
  const hardcodedStyles: React.CSSProperties = {
    color: '#3b82f6', // matches --color-primary-500
    backgroundColor: '#eff6ff', // matches --color-primary-50
    padding: '1rem',
    borderRadius: '0.75rem', // matches --radius-xl
  };

  // These near-match values should trigger "token/near-match" rule (within 2px tolerance)
  const nearMatchStyles: React.CSSProperties = {
    marginTop: '15.5px', // close to 16px (1rem)
    paddingLeft: '11.8px', // close to 12px (0.75rem)
  };

  // This undefined CSS variable should trigger "token/undefined-var" rule
  const undefinedVarStyles: React.CSSProperties = {
    color: 'var(--color-nonexistent-token)',
  } as React.CSSProperties;

  return (
    <section aria-labelledby="token-demo-heading">
      <h2 id="token-demo-heading" className="text-2xl font-bold text-gray-900 mb-6">
        Token Rules Demo
      </h2>

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        <Card
          title="Hardcoded Token Match"
          description="Values matching design tokens should use var() instead"
        >
          <div style={hardcodedStyles} className="p-4 rounded-lg border border-primary-200 bg-primary-50">
            <p className="font-medium text-primary-900">Hardcoded primary blue</p>
            <p className="text-sm text-primary-700 mt-1">
              color: #3b82f6 → should be var(--color-primary-500)
            </p>
            <p className="text-sm text-primary-700">
              background: #eff6ff → should be var(--color-primary-50)
            </p>
            <p className="text-sm text-primary-700">
              border-radius: 0.75rem → should be var(--radius-xl)
            </p>
          </div>
          <div className="mt-4 flex gap-2">
            <Badge variant="primary">token/hardcoded-match</Badge>
            <Badge variant="warning">warning</Badge>
          </div>
        </Card>

        <Card
          title="Near Token Match"
          description="Values close to tokens within tolerance"
        >
          <div style={nearMatchStyles} className="p-4 rounded-lg border border-warning-200 bg-warning-50">
            <p className="font-medium text-warning-900">Near-match values</p>
            <p className="text-sm text-warning-700 mt-1">
              margin-top: 15.5px (≈ 16px / 1rem)
            </p>
            <p className="text-sm text-warning-700">
              padding-left: 11.8px (≈ 12px / 0.75rem)
            </p>
          </div>
          <div className="mt-4 flex gap-2">
            <Badge variant="warning">token/near-match</Badge>
            <Badge variant="warning">info</Badge>
          </div>
        </Card>

        <Card
          title="Undefined CSS Variable"
          description="References to non-existent tokens"
        >
          <div style={undefinedVarStyles} className="p-4 rounded-lg border border-error-200 bg-error-50">
            <p className="font-medium text-error-900">Undefined token reference</p>
            <code className="text-sm text-error-700 block mt-1 font-mono">
              color: var(--color-nonexistent-token)
            </code>
            <p className="text-sm text-error-600 mt-2">
              Did you mean --color-primary-500?
            </p>
          </div>
          <div className="mt-4 flex gap-2">
            <Badge variant="error">token/undefined-var</Badge>
            <Badge variant="error">error</Badge>
          </div>
        </Card>

        <Card
          title="Token Overridden"
          description="Local values shadowing token definitions"
        >
          <div
            style={{
              color: '#3b82f6', // Same as --color-primary-500 but hardcoded
              fontWeight: 600,
            }}
            className="p-4 rounded-lg border border-primary-200 bg-primary-50"
          >
            <p className="font-medium text-primary-900">Overridden token value</p>
            <p className="text-sm text-primary-700 mt-1">
              This hardcoded #3b82f6 overrides --color-primary-500
            </p>
          </div>
          <div className="mt-4 flex gap-2">
            <Badge variant="warning">token/overridden</Badge>
            <Badge variant="warning">warning</Badge>
          </div>
        </Card>

        <Card
          title="Duplicate Token Definitions"
          description="Same token defined in multiple places"
        >
          <div className="p-4 rounded-lg border border-gray-200 bg-gray-50">
            <p className="font-medium text-gray-900">Check styles.css @theme</p>
            <p className="text-sm text-gray-600 mt-1">
              Tokens defined in @theme block should not be redefined elsewhere
            </p>
            <div className="mt-3 flex gap-2">
              <Badge variant="primary">--color-primary-500</Badge>
              <Badge variant="success">--color-success-500</Badge>
              <Badge variant="warning">--color-warning-500</Badge>
              <Badge variant="error">--color-error-500</Badge>
            </div>
          </div>
          <div className="mt-4 flex gap-2">
            <Badge variant="warning">token/duplicate</Badge>
            <Badge variant="warning">warning</Badge>
          </div>
        </Card>

        <Card
          title="Component Variants (Detected)"
          description="Variant classes auto-detected for States panel"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" size="sm">Primary</Button>
              <Button variant="secondary" size="sm">Secondary</Button>
              <Button variant="ghost" size="sm">Ghost</Button>
              <Button variant="error" size="sm">Error</Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge variant="primary">variant-primary</Badge>
              <Badge variant="secondary">variant-secondary</Badge>
              <Badge variant="outline">variant-ghost</Badge>
              <Badge variant="error">variant-error</Badge>
            </div>
            <p className="text-sm text-gray-600">
              Snoop detects variant-* classes automatically in States panel
            </p>
          </div>
        </Card>
      </div>
    </section>
  );
}
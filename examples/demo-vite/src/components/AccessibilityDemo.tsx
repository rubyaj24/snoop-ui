import React from 'react';
import { Card } from './Card';
import { Badge } from './Badge';
import { Button } from './Button';

export function AccessibilityDemo() {
  // Low contrast - should trigger a11y/contrast
  const lowContrastStyle: React.CSSProperties = {
    color: '#9ca3af', // gray-400 on white = ~2.5:1 (fails AA)
    backgroundColor: 'white',
    padding: '1rem',
    borderRadius: '0.5rem',
  };

  // Good contrast
  const goodContrastStyle: React.CSSProperties = {
    color: '#1f2937', // gray-800 on white = ~12:1 (passes AA)
    backgroundColor: 'white',
    padding: '1rem',
    borderRadius: '0.5rem',
  };

  return (
    <section aria-labelledby="a11y-demo-heading">
      <h2 id="a11y-demo-heading" className="text-2xl font-bold text-gray-900 mb-6">
        Accessibility Rules Demo
      </h2>

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        <Card
          title="Low Contrast Text"
          description="Text below WCAG AA 4.5:1 threshold"
        >
          <div style={lowContrastStyle} className="border border-gray-200">
            <p className="font-medium">Low contrast gray text</p>
            <p className="text-sm mt-1">#9ca3af on white ≈ 2.5:1 ratio</p>
            <p className="text-xs text-gray-500 mt-2">Fails WCAG AA (needs 4.5:1)</p>
          </div>
          <div className="mt-4 flex gap-2">
            <Badge variant="error">a11y/contrast</Badge>
            <Badge variant="error">error</Badge>
          </div>
        </Card>

        <Card
          title="Good Contrast Text"
          description="Text meeting WCAG AA requirements"
        >
          <div style={goodContrastStyle} className="border border-gray-200">
            <p className="font-medium">Good contrast dark text</p>
            <p className="text-sm mt-1">#1f2937 on white ≈ 12:1 ratio</p>
            <p className="text-xs text-success-600 mt-2">Passes WCAG AA ✓</p>
          </div>
          <div className="mt-4 flex gap-2">
            <Badge variant="success">Passes AA</Badge>
          </div>
        </Card>

        <Card
          title="Missing Alt Text (axe)"
          description="Images without alt attributes"
        >
          <div className="space-y-3">
            <div className="relative aspect-video bg-gray-100 rounded-lg flex items-center justify-center overflow-hidden">
              <img
                src="https://picsum.photos/seed/demo/400/300"
                alt=""
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-black/50 flex items-center justify-center text-white text-sm">
                Missing alt text
              </div>
            </div>
            <p className="text-sm text-gray-600">
              Empty alt="" on informative image triggers a11y/axe
            </p>
            <div className="flex gap-2">
              <Badge variant="warning">a11y/axe</Badge>
              <Badge variant="warning">warning</Badge>
            </div>
          </div>
        </Card>

        <Card
          title="Low Contrast Button"
          description="Interactive elements with insufficient contrast"
        >
          <div className="space-y-3">
            <button
              style={{
                backgroundColor: '#d1d5db', // gray-300
                color: '#9ca3af', // gray-400
                padding: '0.5rem 1rem',
                borderRadius: '0.5rem',
                border: 'none',
                cursor: 'not-allowed',
              }}
              disabled
            >
              Low contrast button
            </button>
            <p className="text-sm text-gray-600">
              gray-400 text on gray-300 background ≈ 1.5:1
            </p>
            <div className="flex gap-2">
              <Badge variant="error">a11y/contrast</Badge>
              <Badge variant="error">error</Badge>
            </div>
          </div>
        </Card>

        <Card
          title="Form Label Association (axe)"
          description="Inputs without proper labels"
        >
          <div className="space-y-3">
            <div className="p-3 bg-gray-50 rounded-lg">
              <input
                type="text"
                placeholder="Email address"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>
            <p className="text-sm text-gray-600">
              Input without associated &lt;label&gt; triggers a11y/axe
            </p>
            <div className="flex gap-2">
              <Badge variant="warning">a11y/axe</Badge>
              <Badge variant="warning">warning</Badge>
            </div>
          </div>
        </Card>

        <Card
          title="Proper Form Label"
          description="Correctly associated label and input"
        >
          <div className="space-y-3">
            <div className="p-3 bg-gray-50 rounded-lg">
              <label htmlFor="email-demo" className="block text-sm font-medium text-gray-700 mb-1">
                Email address
              </label>
              <input
                id="email-demo"
                type="email"
                placeholder="you@example.com"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>
            <p className="text-sm text-gray-600">
              Proper label association passes axe checks
            </p>
            <div className="flex gap-2">
              <Badge variant="success">Passes</Badge>
            </div>
          </div>
        </Card>
      </div>
    </section>
  );
}
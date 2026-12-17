import React from 'react';
import { Card } from './Card';
import { Badge } from './Badge';

export function LayoutDemo() {
  return (
    <section aria-labelledby="layout-demo-heading">
      <h2 id="layout-demo-heading" className="text-2xl font-bold text-gray-900 mb-6">
        Layout Rules Demo
      </h2>

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        <Card
          title="Element Proximity"
          description="Elements too close without proper spacing"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-lg bg-primary-100 flex items-center justify-center">
                <span className="text-primary-700 font-medium text-sm">A</span>
              </div>
              <div className="w-12 h-12 rounded-lg bg-success-100 flex items-center justify-center ml-[2px]">
                <span className="text-success-700 font-medium text-sm">B</span>
              </div>
            </div>
            <p className="text-sm text-gray-600">
              Only 2px gap — triggers layout/proximity (threshold: 10px)
            </p>
            <div className="flex gap-2">
              <Badge variant="warning">layout/proximity</Badge>
              <Badge variant="warning">info</Badge>
            </div>
          </div>
        </Card>

        <Card
          title="Zero Size Element"
          description="Elements with 0×0 dimensions"
        >
          <div className="space-y-3">
            <div className="relative h-16 bg-gray-100 rounded-lg flex items-center justify-center">
              <div
                className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-0 h-0 bg-primary-500"
                style={{ width: 0, height: 0 }}
                aria-hidden="true"
              />
              <span className="text-sm text-gray-500">Zero-size element (0×0)</span>
            </div>
            <p className="text-sm text-gray-600">
              Hidden or collapsed element triggers layout/zero-size
            </p>
            <div className="flex gap-2">
              <Badge variant="warning">layout/zero-size</Badge>
              <Badge variant="warning">warning</Badge>
            </div>
          </div>
        </Card>

        <Card
          title="Unintended Overflow"
          description="Scrollable overflow that may be unintentional"
        >
          <div className="space-y-3">
            <div className="h-24 overflow-auto bg-gray-50 rounded-lg p-3 border border-gray-200">
              <p className="text-sm text-gray-700 whitespace-nowrap">
                This container has overflow: auto but content fits. May be unintended
                overflow detection.
              </p>
            </div>
            <p className="text-sm text-gray-600">
              Element with scrollable overflow triggers layout/overflow
            </p>
            <div className="flex gap-2">
              <Badge variant="warning">layout/overflow</Badge>
              <Badge variant="warning">info</Badge>
            </div>
          </div>
        </Card>

        <Card
          title="Redundant CSS Rules"
          description="Duplicate declaration blocks across rules"
        >
          <div className="space-y-3">
            <pre className="bg-gray-900 text-gray-100 p-4 rounded-lg text-sm overflow-x-auto">
{`/* Rule 1 */ .btn-primary { background: #3b82f6; color: white; }
/* Rule 2 */ .btn-submit { background: #3b82f6; color: white; }`}
            </pre>
            <p className="text-sm text-gray-600">
              Identical declarations trigger style/redundant-rules
            </p>
            <div className="flex gap-2">
              <Badge variant="warning">style/redundant-rules</Badge>
              <Badge variant="warning">info</Badge>
            </div>
          </div>
        </Card>

        <Card
          title="Selector Leak"
          description="Global selectors that may leak into components"
        >
          <div className="space-y-3">
            <pre className="bg-gray-900 text-gray-100 p-4 rounded-lg text-sm overflow-x-auto">
{`/* Global selector - may leak */
button { padding: 8px 16px; }
div.card { border: 1px solid #ccc; }`}
            </pre>
            <p className="text-sm text-gray-600">
              Unscoped element selectors trigger selector/leak
            </p>
            <div className="flex gap-2">
              <Badge variant="warning">selector/leak</Badge>
              <Badge variant="warning">info</Badge>
            </div>
          </div>
        </Card>

        <Card
          title="Proper Spacing Example"
          description="Correctly spaced elements (no proximity issue)"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-lg bg-primary-100 flex items-center justify-center">
                <span className="text-primary-700 font-medium text-sm">A</span>
              </div>
              <div className="w-12 h-12 rounded-lg bg-success-100 flex items-center justify-center">
                <span className="text-success-700 font-medium text-sm">B</span>
              </div>
            </div>
            <p className="text-sm text-gray-600">
              16px (1rem) gap — no proximity issue
            </p>
            <div className="flex gap-2">
              <Badge variant="success">No issue</Badge>
            </div>
          </div>
        </Card>
      </div>
    </section>
  );
}
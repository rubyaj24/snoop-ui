'use client';

import { Badge } from '@/components/Badge';
import { Card } from '@/components/Card';
import { Layout } from '@/components/Layout';

export default function TokensPage() {
  return (
    <Layout>
      <header className="flex items-center gap-3 py-6">
        <h1 className="text-2xl font-semibold text-ink">Token Analysis</h1>
        <Badge label="M3" />
      </header>

      <Card title="Hardcoded Token Detection">
        <p className="text-sm">
          <code>color: #0066cc;</code> matches token <code>--primary</code>-{' '}
          <code>token/hardcoded-match</code> rule flags exact matches
        </p>
      </Card>

      <Card title="Near Token Match">
        <p className="text-sm">
          <code>margin: 14px;</code> is within tolerance of <code>--space-4: 16px</code>-{' '}
          <code>token/near-match</code> flags length values close to tokens
        </p>
      </Card>

      <Card title="Undefined CSS Variable">
        <p className="text-sm">
          <code>background: var(--unknown-var)</code>- <code>token/undefined-var</code> suggests
          closest match via Levenshtein distance
        </p>
      </Card>

      <Card title="Token Config">
        <p className="text-sm">
          <code>layout.proximity.px</code>: 10 (default tolerance for proximity rule)
        </p>
      </Card>

      <Card title="Rules Status">
        <ul className="list-disc list-inside text-sm">
          <li>
            token/hardcoded-match: <span className="font-medium">enabled</span>
          </li>
          <li>
            token/near-match: <span className="font-medium">enabled</span>
          </li>
          <li>
            token/undefined-var: <span className="font-medium">enabled</span>
          </li>
          <li>
            layout/proximity: <span className="font-medium">enabled</span>
          </li>
          <li>
            style/redundant-rules: <span className="font-medium">enabled</span>
          </li>
        </ul>
      </Card>
    </Layout>
  );
}

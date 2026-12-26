import Link from 'next/link';
import { Badge } from '../../components/Badge';
import { Card } from '../../components/Card';
import { Layout } from '../../components/Layout';

// Index of the nested /rules/* routes.
export default function RulesIndex() {
  return (
    <Layout>
      <header className="flex items-center gap-3 py-6">
        <h1 className="text-2xl font-semibold text-ink">Rules</h1>
        <Badge label="nested routes" />
      </header>
      <Card title="Rule demos">
        <ul>
          <li>
            <Link href="/rules/layout">/rules/layout</Link>
          </li>
          <li>
            <Link href="/rules/errors">/rules/errors</Link>
          </li>
          <li>
            <Link href="/rules/a11y">/rules/a11y</Link>
          </li>
        </ul>
      </Card>
    </Layout>
  );
}

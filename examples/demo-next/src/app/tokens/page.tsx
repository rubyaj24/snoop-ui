import { Badge } from '../../components/Badge';
import { Layout } from '../../components/Layout';
import { TokenDemo } from '../../components/demo/TokenDemo';

export default function TokensPage() {
  return (
    <Layout>
      <header className="flex items-center gap-3 py-6">
        <h1 className="text-2xl font-semibold text-ink">Token Analysis</h1>
        <Badge label="intentional token bugs" />
      </header>
      <TokenDemo />
    </Layout>
  );
}

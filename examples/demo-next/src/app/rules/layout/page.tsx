import { Layout } from '../../../components/Layout';
import { LayoutDemo } from '../../../components/demo/LayoutDemo';

export default function LayoutRulesPage() {
  return (
    <Layout>
      <h1 className="text-2xl font-semibold text-ink">Layout rules</h1>
      <LayoutDemo />
    </Layout>
  );
}

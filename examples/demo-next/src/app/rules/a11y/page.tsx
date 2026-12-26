import { Layout } from '../../../components/Layout';
import { A11yDemo } from '../../../components/demo/A11yDemo';

export default function A11yRulesPage() {
  return (
    <Layout>
      <h1 className="text-2xl font-semibold text-ink">Accessibility rules</h1>
      <A11yDemo />
    </Layout>
  );
}

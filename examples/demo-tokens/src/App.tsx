import { Alert } from './components/Alert';
import { Avatar } from './components/Avatar';
import { Badge } from './components/Badge';
import { Button } from './components/Button';
import { Card } from './components/Card';
import { Layout } from './components/Layout';
import { Stat } from './components/Stat';
import { Tabs } from './components/Tabs';

export default function App() {
  return (
    <Layout>
      <header className="page-header">
        <Avatar name="Snoop Demo" />
        <h1 className="page-title">Design tokens</h1>
        <Badge label="Tokens" />
        <Badge label="v0.1" tone="neutral" />
      </header>

      <Tabs tabs={['Overview', 'Spacing', 'Color']} />

      <section className="stat-grid">
        <Stat label="Color tokens" value={7} hint="--color-*" />
        <Stat label="Spacing tokens" value={6} hint="--space-*" />
        <Stat label="Radius tokens" value={3} hint="--radius-*" />
      </section>

      <Card
        eyebrow="Built to compose"
        title="Build something great."
        actions={
          <>
            <Button>Get started</Button>
            <Button variant="ghost">Documentation</Button>
          </>
        }
      >
        <p>A flexible surface for your content. Start with a solid foundation.</p>
        <Alert title="Hardcoded spacing on .footer" detail="15 px is close to --space-4 (16 px)" />
      </Card>
    </Layout>
  );
}

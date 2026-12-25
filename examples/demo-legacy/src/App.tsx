import { Badge } from './components/Badge';
import { Button } from './components/Button';
import { Card } from './components/Card';
import { Layout } from './components/Layout';
import { Stat } from './components/Stat';
import { ZeroSizeDemo } from './components/ZeroSizeDemo';
import { OverflowDemo } from './components/OverflowDemo';
import { ContrastDemo } from './components/ContrastDemo';
import { FailedImageDemo } from './components/FailedImageDemo';
import { MissingRequiredPropDemo } from './components/MissingRequiredPropDemo';
import { RenderErrorDemo } from './components/RenderErrorDemo';
import { ConsoleErrorDemo } from './components/ConsoleErrorDemo';
import { AxeDemo } from './components/AxeDemo';

export default function App() {
  return (
    <Layout>
      <header className="flex items-center gap-3">
        <h1 className="text-2xl font-semibold text-ink">Snoop demo</h1>
        <Badge label="M1" />
      </header>

      <Card title="Components">
        <Stat label="Components" value={5} hint="Mirrored across both demos" />
        <div className="flex gap-3">
          <Button onClick={() => console.log('clicked')}>Primary action</Button>
          <Button variant="ghost" disabled>
            Disabled action
          </Button>
        </div>
      </Card>

      <Card title="0.3 Layout Rules" className="mt-4">
        <ZeroSizeDemo />
        <OverflowDemo />
      </Card>

      <Card title="0.3 Accessibility" className="mt-4">
        <ContrastDemo />
        <FailedImageDemo />
      </Card>

      <Card title="0.3 Layout Rules" className="mt-4">
        <ZeroSizeDemo />
        <OverflowDemo />
      </Card>

      <Card title="0.3 Accessibility" className="mt-4">
        <ContrastDemo />
        <FailedImageDemo />
      </Card>

      <Card title="0.3 Component Rules" className="mt-4">
        <MissingRequiredPropDemo />
        <RenderErrorDemo />
      </Card>

      <Card title="0.3 Runtime Rules" className="mt-4">
        <ConsoleErrorDemo />
        <AxeDemo />
      </Card>

    </Layout>
  );
}

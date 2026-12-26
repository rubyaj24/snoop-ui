'use client';

import { Card } from '../../../components/Card';
import { Layout } from '../../../components/Layout';
import {
  BrokenImageDemo,
  ConsoleErrorDemo,
  MissingPropDemo,
  RenderErrorDemo,
} from '../../../components/demo/ErrorDemo';

export default function ErrorRulesPage() {
  return (
    <Layout>
      <h1 className="text-2xl font-semibold text-ink">Error rules</h1>
      <Card title="console/error">
        <ConsoleErrorDemo />
      </Card>
      <Card title="image/failed">
        <BrokenImageDemo />
      </Card>
      <Card title="render/error (click the button)">
        <RenderErrorDemo />
      </Card>
      <Card title="prop/missing-required">
        <MissingPropDemo />
      </Card>
    </Layout>
  );
}

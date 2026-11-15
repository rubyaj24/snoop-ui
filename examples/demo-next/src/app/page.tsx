'use client';

import { Badge } from '@/components/Badge';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Layout } from '@/components/Layout';
import { Stat } from '@/components/Stat';

export default function Home() {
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
    </Layout>
  );
}
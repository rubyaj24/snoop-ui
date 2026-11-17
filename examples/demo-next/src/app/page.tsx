'use client';

import { Badge } from '@/components/Badge';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { GroupButton } from '@/components/GroupButton';
import { Input } from '@/components/Input';
import { Layout } from '@/components/Layout';
import { Stat } from '@/components/Stat';

export default function Home() {
  return (
    <Layout>
      <header className="flex items-center gap-3">
        <h1 className="text-2xl font-semibold text-ink">Snoop Next.js Demo</h1>
        <Badge label="M1" />
      </header>

      <Card title="Components">
        <Stat label="Components" value="12" hint="Mirrored across both demos" />
        <div className="grid grid-cols-2 gap-4 my-6">
          {/* Buttons placed close together - will trigger proximity rule */}
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Primary buttons (close):</span>
            <div className="flex gap-2">
              <Button onClick={() => console.log('clicked')}>Primary</Button>
              <Button variant="ghost" disabled>
                Ghost disabled
              </Button>
              <Button onClick={() => console.log('clicked')}>Primary 2</Button>
              <Button variant="ghost">Ghost 2</Button>
            </div>
          </div>

          {/* Spaced buttons - should not trigger proximity rule */}
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Spaced buttons:</span>
            <GroupButton spaced>
              <Button onClick={() => console.log('clicked')}>Spaced Primary</Button>
              <Button variant="ghost" disabled>
                Spaced Ghost disabled
              </Button>
              <Button onClick={() => console.log('clicked')}>Spaced Primary 2</Button>
              <Button variant="ghost">Spaced Ghost 2</Button>
            </GroupButton>
          </div>

          {/* Other components */}
          <Card title="Input">
            <Input placeholder="Type something" />
          </Card>

          <Card title="Badge">
            <Badge label="New" />
            <Badge label="Feature" />
            <Badge label="Beta" />
          </Card>

          <Card title="Stat">
            <Stat label="Total" value={42} hint="The answer" />
            <Stat label="Active" value={24} hint="Current session" />
          </Card>

          <Card title="Layout">
            <div className="layout-preview">
              <div className="item item-1">1</div>
              <div className="item item-2">2</div>
              <div className="item item-3">3</div>
            </div>
          </Card>
        </div>
      </Card>
    </Layout>
  );
}
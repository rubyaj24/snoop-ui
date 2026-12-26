'use client';

import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { GroupButton } from '../../components/GroupButton';
import { Layout } from '../../components/Layout';
{
  /* @Input */
}
{
  /* @Stat */
}
{
  /* @GroupButton */
}
import { Input } from '../../components/Input';
import { Stat } from '../../components/Stat';

export default function ComponentsPage() {
  return (
    <Layout>
      <header className="flex items-center gap-3 py-6">
        <h1 className="text-2xl font-semibold text-ink">Components Library</h1>
        <Badge label="M2" />
      </header>

      <Card title="Input Form">
        <Input
          placeholder="Enter your name"
          value="John Doe"
          onChange={(v) => console.log('changed', v)}
        />
      </Card>

      <Card title="Status Display">
        <Stat label="Total Items" value={24} hint="In current session" />
        <Stat label="Active Users" value={7} hint="Online now" />
      </Card>

      <Card title="Button Variations">
        <div className="grid grid-cols-3 gap-3">
          <Button onClick={() => console.log('action')}>Primary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button disabled>Disabled</Button>
          <Button onClick={() => console.log('action')}>Primary 2</Button>
          <Button variant="ghost">Ghost 2</Button>
          <Button variant="ghost" disabled>
            Ghost Disabled
          </Button>
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          ⚠ Primary buttons are close together - layout/proximity rule active
        </p>
      </Card>

      <Card title="Grouped Buttons">
        <GroupButton spaced>
          <Button variant="primary">Grouped Primary</Button>
          <Button variant="ghost">Grouped Ghost</Button>
          <Button variant="primary">Grouped Primary 2</Button>
          <Button variant="ghost">Grouped Ghost 2</Button>
        </GroupButton>
      </Card>

      <Card title="Badge Cluster">
        <Badge label="New" />
        <Badge label="Feature" />
        <Badge label="Beta" />
        <Badge label="Experimental" />
      </Card>
    </Layout>
  );
}

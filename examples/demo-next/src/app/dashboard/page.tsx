'use client';

import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { GroupButton } from '../../components/GroupButton';
import { Layout } from '../../components/Layout';
import { Stat } from '../../components/Stat';

export default function Dashboard() {
  return (
    <Layout>
      <header className="flex items-center gap-3 py-6 border-b border-border">
        <h1 className="text-2xl font-semibold text-ink">Snoop Dashboard</h1>
        <Badge label="v2" />
      </header>

      <Card title="Quick Stats">
        <Stat label="Components Scanned" value={42} hint="Total inspected" />
        <Stat label="Issues Found" value={12} hint="Active problems" />
        <Stat label="Rules Enabled" value={4} hint="Token, Proximity, etc." />
      </Card>

      <div className="grid grid-cols-2 gap-4 my-6">
        <Card title="Button Group (close)">
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Close buttons:</span>
            <div className="flex gap-2">
              <Button onClick={() => console.log('clicked')}>Primary</Button>
              <Button variant="ghost">Ghost</Button>
              <Button onClick={() => console.log('clicked')}>Primary 2</Button>
              <Button variant="ghost">Ghost 2</Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            ⚠ Buttons are close together - layout/proximity rule will flag
          </p>
        </Card>

        <Card title="Spaced Group">
          <GroupButton spaced>
            <Button variant="primary">Spaced Primary</Button>
            <Button variant="ghost" disabled>
              Spaced Ghost
            </Button>
          </GroupButton>
          <p className="text-xs text-muted-foreground mt-2">
            ✅ Spaced properly - no proximity warning
          </p>
        </Card>

        <Card title="Token Issues">
          <div className="space-y-4">
            <Card title="Hardcoded Color">
              <p className="text-sm">
                <code>color: #ff0000;</code> matches token <code>--primary-color</code>-
                token/hardcoded-match rule will flag this
              </p>
            </Card>

            <Card title="Undefined Var">
              <p className="text-sm">
                <code>background: var(--missing-var, red)</code>- token/undefined-var rule suggests
                closest match
              </p>
            </Card>

            <Card title="Near Match">
              <p className="text-sm">
                <code>margin: 14px</code> is close to token <code>--space-4: 16px</code>-
                token/near-match rule flags within tolerance
              </p>
            </Card>
          </div>
        </Card>

        <Card title="Redundant Styles">
          <p className="text-sm">
            Multiple CSS rules with identical declarations - style/redundant-rules will suggest
            merging
          </p>
        </Card>
      </div>
    </Layout>
  );
}

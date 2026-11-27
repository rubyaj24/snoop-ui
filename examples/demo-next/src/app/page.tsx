'use client';

import Link from 'next/link';
import { Card } from '@/components/Card';
import { Layout } from '@/components/Layout';
import { Badge } from '@/components/Badge';

export default function Home() {
  return (
    <Layout>
      <header className="flex items-center gap-3 py-6 border-b border-border">
        <h1 className="text-2xl font-semibold text-ink">Snoop Next.js Demo</h1>
        <Badge label="App Router" />
      </header>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
        <Card title="Components Library" className="h-full">
          <p className="text-sm text-muted-foreground mb-4">
            Interactive components with live Snoop inspection.
          </p>
          <Link href="/components">
            <button className="w-full btn-primary">View Components</button>
          </Link>
        </Card>

        <Card title="Dashboard" className="h-full">
          <p className="text-sm text-muted-foreground mb-4">
            Token analysis, proximity checks, and rule status.
          </p>
          <Link href="/dashboard">
            <button className="w-full btn-primary">View Dashboard</button>
          </Link>
        </Card>

        <Card title="Token Analysis" className="h-full">
          <p className="text-sm text-muted-foreground mb-4">
            Hardcoded matches, near matches, undefined variables.
          </p>
          <Link href="/tokens">
            <button className="w-full btn-primary">View Tokens</button>
          </Link>
        </Card>
      </div>

      <style jsx>{`
        .btn-primary {
          @apply px-4 py-2 bg-accent text-white rounded-md font-medium hover:opacity-90 transition-opacity;
        }
      `}</style>
    </Layout>
  );
}
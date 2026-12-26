import Link from 'next/link';
import { Badge } from '../components/Badge';
import { FeatureGrid } from '../components/FeatureGrid';
import { FeatureTile } from '../components/FeatureTile';
import { Layout } from '../components/Layout';

// Every link here is same-origin, so the route sweep can discover the pages by
// following links. /old-dashboard redirects to /dashboard on purpose.
const tiles = [
  { href: '/components', title: 'Components', tag: 'props, states', text: 'Buttons, inputs, stats.' },
  { href: '/dashboard', title: 'Dashboard', tag: 'proximity', text: 'Close and spaced buttons.' },
  { href: '/tokens', title: 'Tokens', tag: 'token rules', text: 'Hardcoded, near, undefined.' },
  { href: '/rules', title: 'Rules', tag: 'nested routes', text: 'Layout, errors, contrast.' },
  { href: '/extract', title: 'Extract', tag: 'extract-candidate', text: 'Large and repeated JSX.' },
  { href: '/old-dashboard', title: 'Redirect', tag: 'redirect', text: 'Redirects to /dashboard.' },
];

export default function Home() {
  return (
    <Layout>
      <header className="flex items-center gap-3 py-6 border-b border-border">
        <h1 className="text-2xl font-semibold text-ink">Snoop Next.js Demo</h1>
        <Badge label="App Router" />
      </header>

      <FeatureGrid>
        {tiles.map((tile) => (
          <FeatureTile key={tile.href} title={tile.title} tag={tile.tag}>
            <p className="text-sm text-muted-foreground mb-4">{tile.text}</p>
            <Link href={tile.href} className="btn-primary">
              Open {tile.title}
            </Link>
          </FeatureTile>
        ))}
      </FeatureGrid>
    </Layout>
  );
}

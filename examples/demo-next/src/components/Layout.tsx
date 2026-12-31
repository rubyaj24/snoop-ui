import Link from 'next/link';
import type { ReactNode } from 'react';

export type Page = 'home' | 'profile';

export interface LayoutProps {
  children: ReactNode;
  aside?: ReactNode;
  page: Page;
  /** Handle of the signed-in user, used for the Profile link. */
  me: string;
}

export function Layout({ children, aside, page, me }: LayoutProps) {
  const tab = (target: Page, label: string, href: string) => (
    <Link
      href={href}
      aria-current={page === target ? 'page' : undefined}
      className={`btn ${page === target ? 'btn-primary' : 'btn-ghost'}`}
    >
      {label}
    </Link>
  );

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-mark">S</span>
            <span className="brand-name">Snoop Social</span>
          </div>
          <nav className="nav" aria-label="Main">
            {tab('home', 'Home', '/')}
            {tab('profile', 'Profile', `/u/${me}`)}
          </nav>
        </div>
      </header>
      <div className="columns">
        <main className="stack">{children}</main>
        <aside className="stack">{aside}</aside>
      </div>
    </div>
  );
}

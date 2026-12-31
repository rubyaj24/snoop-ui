import React from 'react';

export type Page = 'home' | 'profile';

interface LayoutProps {
  children: React.ReactNode;
  aside?: React.ReactNode;
  page: Page;
  onNavigate: (page: Page) => void;
}

export function Layout({ children, aside, page, onNavigate }: LayoutProps) {
  const tab = (target: Page, label: string) => (
    <button
      type="button"
      aria-current={page === target ? 'page' : undefined}
      className={`btn ${page === target ? 'btn-primary' : 'btn-ghost'}`}
      onClick={() => onNavigate(target)}
    >
      {label}
    </button>
  );

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="sticky top-0 z-10 border-b border-gray-200 bg-white">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary-600 text-sm font-bold text-white">
              S
            </span>
            <span className="text-lg font-bold text-gray-900">Snoop Social</span>
          </div>
          <nav className="flex gap-2" aria-label="Main">
            {tab('home', 'Home')}
            {tab('profile', 'Profile')}
          </nav>
        </div>
      </header>
      <div className="mx-auto grid max-w-5xl gap-6 px-4 py-6 md:grid-cols-[1fr_18rem]">
        <main className="space-y-4">{children}</main>
        <aside className="space-y-4">{aside}</aside>
      </div>
    </div>
  );
}

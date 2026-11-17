'use client';

import { memo, type ReactNode } from 'react';
import './Layout.css';

export const Layout = memo(function Layout({ children }: { children: ReactNode }) {
  return <div className="container">{children}</div>;
});

'use client';

import { createContext, useContext, type ReactNode } from 'react';

// Two small contexts the TrendsPanel reads. Without their providers the panel
// throws, so the Snoop canvas needs the wrappers listed in snoop.config.ts.

export type Theme = 'light' | 'dark';

const ThemeContext = createContext<Theme | null>(null);

export function ThemeProvider({
  theme = 'light',
  children,
}: {
  theme?: Theme;
  children: ReactNode;
}) {
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('useTheme must be used inside <ThemeProvider>');
  return theme;
}

export interface AppData {
  region: string;
}

const DataContext = createContext<AppData | null>(null);

export function DataProvider({
  region = 'you',
  children,
}: {
  region?: string;
  children: ReactNode;
}) {
  return <DataContext.Provider value={{ region }}>{children}</DataContext.Provider>;
}

export function useDataContext(): AppData {
  const data = useContext(DataContext);
  if (!data) throw new Error('useDataContext must be used inside <DataProvider>');
  return data;
}

/** The real app wraps the sidebar in both providers; the Snoop canvas does the same from snoop.config.ts. */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <DataProvider>{children}</DataProvider>
    </ThemeProvider>
  );
}

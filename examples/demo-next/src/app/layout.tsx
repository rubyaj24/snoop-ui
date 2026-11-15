import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Snoop Next.js Demo',
  description: 'Snoop Next.js adapter demo',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
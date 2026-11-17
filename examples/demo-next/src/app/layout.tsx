import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Snoop Next.js Demo - Multi-Page Dashboard',
  description: 'Snoop Next.js adapter with rich demo pages and components',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {process.env.NODE_ENV === 'development' && (
          <script type="module" src="http://127.0.0.1:4123/__snoop/agent.js" />
        )}
        {children}
      </body>
    </html>
  );
}

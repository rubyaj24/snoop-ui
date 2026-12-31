import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Snoop Social',
  description: 'A small social app used to try the Snoop Next.js adapter',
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

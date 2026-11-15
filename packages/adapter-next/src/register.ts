/**
 * Snoop Next.js runtime agent registration.
 * This is called from the Next.js instrumentation hook to start the Snoop server.
 */

let registered = false;

export function register(): void {
  if (registered) return;
  registered = true;

  // Only run in development
  if (process.env.NODE_ENV === 'production') {
    return;
  }

  // Start the Snoop server (HTTP + WS) for dashboard and agent
  void startSnoopServerIfNeeded();
}

export function unregister(): void {
  registered = false;
}

// Dynamically import to avoid circular dependency
async function startSnoopServerIfNeeded(): Promise<void> {
  const { startSnoopServer } = await import('./index.js');
  await startSnoopServer({
    basePath: '/ui',
    appUrl: '/',
    cache: true,
    runtime: true,
    port: 0,
  });
}

/**
 * Snoop Next.js runtime agent registration.
 * This is called from the Next.js instrumentation hook to start the Snoop server.
 */

let registered = false;

export function register(): void {
  if (registered) return;
  registered = true;

  // Only run in development on the Node.js runtime. The instrumentation hook
  // is also compiled for the Edge runtime, where Node built-ins are unavailable.
  if (process.env.NODE_ENV === 'production' || process.env.NEXT_RUNTIME === 'edge') {
    return;
  }

  // Start the Snoop server (HTTP + WS) for dashboard and agent
  startSnoopServerIfNeeded().catch((error: unknown) => {
    console.error(`[snoop] ${error instanceof Error ? error.message : String(error)}`);
  });
}

export function unregister(): void {
  registered = false;
}

// Dynamically import to avoid circular dependency
async function startSnoopServerIfNeeded(): Promise<void> {
  const { startSnoopServer, getSnoopOptions } = await import('./index.js');
  await startSnoopServer(getSnoopOptions());
}

/**
 * Snoop Next.js runtime agent registration.
 * This is called from the Next.js instrumentation hook to register the agent.
 */

let registered = false;

export function register(): void {
  if (registered) return;
  registered = true;

  // Only run in development
  if (process.env.NODE_ENV === 'production') {
    return;
  }

  console.log('[snoop] Next.js instrumentation hook registered');
}

export function unregister(): void {
  registered = false;
}

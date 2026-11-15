/**
 * Next.js instrumentation hook for Snoop agent injection.
 *
 * Add to next.config.ts:
 *
 * ```ts
 * import { withSnoop } from '@snoopui/adapter-next';
 *
 * export default withSnoop({
 *   experimental: {
 *     instrumentationHook: true,
 *   },
 * });
 *
 * // In instrumentation.ts (or instrumentation.ts in the root)
 * export function register() {
 *   require('@snoopui/adapter-next/register');
 * }
 * ```
 */
let registered = false;

export function register(): void {
  if (registered) return;
  registered = true;

  // Only run in development
  if (process.env.NODE_ENV === 'production') {
    return;
  }

  // Register the Snoop runtime agent injection
  console.log('[snoop] Next.js instrumentation hook registered');
}

export function registerInstrumentation(): void {
  register();
}

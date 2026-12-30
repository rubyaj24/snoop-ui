/**
 * Production stand-in for `snoop-ui/next` and `@snoopui/adapter-next`.
 *
 * `withSnoop()` aliases those imports to this module in production Turbopack
 * builds, so an instrumentation hook that imports Snoop pulls in nothing: no
 * dev server, Babel or react-docgen is bundled or traced into the deployment,
 * and `register()` does nothing even without a NODE_ENV guard.
 */
export function register(): void {}

export function withSnoop<T>(config: T): T {
  return config;
}

export default withSnoop;

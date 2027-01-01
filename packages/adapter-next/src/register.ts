/**
 * Snoop Next.js runtime agent registration.
 * This is called from the Next.js instrumentation hook to start the Snoop server.
 */

import type * as SnoopServer from './index.js';

type SnoopServerModule = Pick<typeof SnoopServer, 'startSnoopServer' | 'getSnoopOptions'>;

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

// Load the server entry with a native `import()` that bundlers leave alone.
// `register()` is re-exported from `index.ts`, so Next bundles this file into
// the instrumentation chunk when `snoop-ui` is a workspace link (its real path
// is outside node_modules, so `serverExternalPackages` does not apply). A
// bundled server cannot load `snoop.config.ts`: jiti's dynamic require fails
// with "Cannot find module as expression is too dynamic". Importing the built
// file by URL runs the server as plain Node modules in every case. The shared
// state (single-start guard, resolved options) lives on `globalThis`, so the
// native copy and any bundled copy agree.
async function startSnoopServerIfNeeded(): Promise<void> {
  const { startSnoopServer, getSnoopOptions } = await loadServerModule();
  await startSnoopServer(getSnoopOptions());
}

// Next 15.0 Turbopack (`experimental.turbo`) evaluates the instrumentation
// chunk in a `vm` context without `importModuleDynamically`, so a native
// `import()` rejects with "A dynamic import callback was not specified".
// Fall back to `require()` of the same ESM file (Node >= 22.12 loads ESM that
// way). `process.getBuiltinModule` keeps the call invisible to bundlers.
async function loadServerModule(): Promise<SnoopServerModule> {
  const url = serverEntryUrl();
  try {
    return (await import(
      /* webpackIgnore: true */
      /* turbopackIgnore: true */
      url
    )) as SnoopServerModule;
  } catch (importError) {
    try {
      return requireServerEntry(url) as SnoopServerModule;
    } catch (requireError) {
      throw new Error(
        'Snoop could not start its server, so /ui will not load (the proxy may answer 500 or ECONNREFUSED). ' +
          `Import failed: ${messageOf(importError)}. Require failed: ${messageOf(requireError)}. ` +
          'See docs/troubleshooting.md ("/ui returns 500 or ECONNREFUSED on Next.js").',
        { cause: requireError },
      );
    }
  }
}

/** Exported for tests only. */
export function requireServerEntry(url: string): unknown {
  const nodeModule = process.getBuiltinModule('node:module');
  const nodeUrl = process.getBuiltinModule('node:url');
  const file = nodeUrl.fileURLToPath(url);
  return nodeModule.createRequire(file)(file) as unknown;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function serverEntryUrl(): string {
  // A literal `new URL('./index.js', import.meta.url)` makes Turbopack copy the
  // file into `.next/server/assets` as a static asset. Keep the specifier out
  // of the literal so the URL resolves against this module's real location.
  const entry = ['.', 'index.js'].join('/');
  return new URL(entry, import.meta.url).href;
}

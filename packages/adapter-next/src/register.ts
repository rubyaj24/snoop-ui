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
  // Warn only after the server loads: a wrong cwd that also fails to load
  // already gets the error with the same advice.
  const { startSnoopServer, getSnoopOptions } = await loadServerModule();
  warnIfNotAppDir(process.cwd());
  await startSnoopServer(getSnoopOptions());
}

// Next 15.0 Turbopack (`experimental.turbo`) evaluates the instrumentation
// chunk in a `vm` context without `importModuleDynamically`, so a native
// `import()` rejects with "A dynamic import callback was not specified".
// Fall back to `require()` of the same ESM file (Node >= 22.12 loads ESM that
// way). `process.getBuiltinModule` keeps the call invisible to bundlers.
//
// When Turbopack bundles this file, `import.meta.url` is a project-relative
// virtual path, not the file's real location. The server entry is therefore
// located by package resolution from the app directory (`process.cwd()`, which
// Next requires to be the app dir), and `import.meta.url` is only the last
// candidate for unbundled use.
async function loadServerModule(): Promise<SnoopServerModule> {
  const metaFile = metaUrlEntryFile();
  const files = serverEntryCandidates(process.cwd(), metaFile);
  const foundByName = files.some((file) => file !== metaFile);
  const failures: string[] = [];
  let lastError: unknown;
  for (const file of files) {
    const url = process.getBuiltinModule('node:url').pathToFileURL(file).href;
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
        lastError = requireError;
        failures.push(
          `${file}: import failed: ${messageOf(importError)}; require failed: ${messageOf(requireError)}`,
        );
      }
    }
  }
  throw new Error(
    'Snoop could not start its server, so /ui will not load (the proxy may answer 500 or ECONNREFUSED). ' +
      (foundByName ? '' : notFoundHint() + (failures.length > 0 ? ' ' : '')) +
      failures.join(' | ') +
      ' See docs/troubleshooting.md ("/ui returns 500 or ECONNREFUSED on Next.js").',
    { cause: lastError },
  );
}

/**
 * Warn once when Next runs from a folder that is not the Snoop app, because
 * snoop.config.ts is read from there and would be ignored. Quiet when the
 * folder's package.json depends on snoop-ui or @snoopui/adapter-next.
 * Exported for tests only.
 */
export function warnIfNotAppDir(cwd: string): boolean {
  const fs = process.getBuiltinModule('node:fs');
  const nodePath = process.getBuiltinModule('node:path');
  let dependsOnSnoop = false;
  try {
    const pkg = JSON.parse(fs.readFileSync(nodePath.join(cwd, 'package.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    for (const field of [
      'dependencies',
      'devDependencies',
      'optionalDependencies',
      'peerDependencies',
    ]) {
      const deps = pkg[field];
      if (deps && typeof deps === 'object') {
        const names = Object.keys(deps);
        if (names.includes('snoop-ui') || names.includes('@snoopui/adapter-next')) {
          dependsOnSnoop = true;
        }
      }
    }
  } catch {
    // No readable package.json: treat as not the app directory.
  }
  if (!dependsOnSnoop) {
    // A workspace app may get snoop-ui from a parent package.json.
    try {
      const nodeModule = process.getBuiltinModule('node:module');
      const found = nodeModule
        .createRequire(nodePath.join(cwd, 'package.json'))
        .resolve('snoop-ui/package.json');
      // Only an install under cwd counts; a hoisted root install must not hide a wrong cwd.
      const rel = nodePath.relative(cwd, found);
      dependsOnSnoop = !rel.startsWith('..') && !nodePath.isAbsolute(rel);
    } catch {
      // Not resolvable from here.
    }
  }
  if (dependsOnSnoop) return false;
  console.warn(
    `[snoop] The current directory (${cwd}) is not an app that depends on snoop-ui, so snoop.config.ts there is not read and defaults are used. Run Next from the app directory (for example cd examples/demo-next && next dev).`,
  );
  return true;
}

function notFoundHint(): string {
  return `Could not find snoop-ui or @snoopui/adapter-next from ${process.cwd()}. Run Next from the app directory.`;
}

/**
 * Real on-disk paths of the server entry, best first. Exported for tests only.
 * Resolves `@snoopui/adapter-next` through `snoop-ui` first (its dependency,
 * not hoisted under pnpm), then from the app dir, then falls back to
 * `metaUrlFile`.
 */
export function serverEntryCandidates(appDir: string, metaUrlFile?: string): string[] {
  const nodeModule = process.getBuiltinModule('node:module');
  const nodePath = process.getBuiltinModule('node:path');
  const found: string[] = [];
  const add = (file: string | undefined): void => {
    if (file && !found.includes(file)) found.push(file);
  };
  const tryResolve = (from: string, specifier: string): string | undefined => {
    try {
      return nodeModule.createRequire(from).resolve(specifier);
    } catch {
      return undefined;
    }
  };
  const appPackageJson = nodePath.join(appDir, 'package.json');
  // The copy `snoop-ui` depends on wins over a hoisted or direct copy, so the
  // server always matches the wrapper's version.
  const snoopPackageJson = tryResolve(appPackageJson, 'snoop-ui/package.json');
  if (snoopPackageJson) add(tryResolve(snoopPackageJson, '@snoopui/adapter-next'));
  add(tryResolve(appPackageJson, '@snoopui/adapter-next'));
  const resolved = found.filter(existsSync);
  // Kept even when missing: tests and unbundled runs may map it (e.g. `.ts`).
  if (metaUrlFile && !resolved.includes(metaUrlFile)) resolved.push(metaUrlFile);
  return resolved;
}

/** Exported for tests only. */
export function requireServerEntry(url: string): unknown {
  const nodeModule = process.getBuiltinModule('node:module');
  const nodeUrl = process.getBuiltinModule('node:url');
  const file = nodeUrl.fileURLToPath(url);
  return nodeModule.createRequire(file)(file) as unknown;
}

function existsSync(file: string): boolean {
  return process.getBuiltinModule('node:fs').existsSync(file);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function metaUrlEntryFile(): string | undefined {
  try {
    // A literal `new URL('./index.js', import.meta.url)` makes Turbopack copy the
    // file into `.next/server/assets` as a static asset. Keep the specifier out
    // of the literal.
    const entry = ['.', 'index.js'].join('/');
    return process.getBuiltinModule('node:url').fileURLToPath(new URL(entry, import.meta.url).href);
  } catch {
    return undefined;
  }
}

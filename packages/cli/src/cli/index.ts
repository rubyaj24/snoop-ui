#!/usr/bin/env node
import { resolve } from 'node:path';
import { cac } from 'cac';
import { readFileSync } from 'node:fs';
import { relativePosix } from '@snoopui/core/utils/paths.js';
import { initConfig, injectNextLayout, NEXT_AGENT_PATH, DEFAULT_SNOOP_PORT } from './init.js';
import { DEFAULT_MANIFEST_PATH, runScan } from './scan.js';

// Built to dist/cli.js, so the package manifest is one level up.
const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, '..', 'package.json'), 'utf8'));

interface InitCliOptions {
  cwd?: string;
  force?: boolean;
}

interface ScanCliOptions {
  cwd?: string;
  out?: string;
  config?: string;
  cache?: boolean;
}

const cli = cac('snoop');

cli
  .command('init', 'Create a snoop.config.ts file')
  .option('--force', 'Overwrite an existing config')
  .option('--cwd <path>', 'Project directory')
  .option('--port <number>', 'Snoop server port for the agent script')
  .action(async (options: InitCliOptions & { port?: string }) => {
    const cwd = resolve(options.cwd ?? process.cwd());
    try {
      const result = await initConfig({ cwd, force: options.force });
      console.log(`Created ${displayPath(cwd, result.path)}.`);
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    }

    const port = options.port ? parseInt(options.port, 10) : undefined;
    const layout = await injectNextLayout({ cwd, port });
    if (layout.status === 'injected') {
      console.log(`Added the dev-only Snoop agent script to ${displayPath(cwd, layout.path)}.`);
    } else if (layout.status === 'already-present') {
      console.log(`${displayPath(cwd, layout.path)} already includes the Snoop agent script.`);
    } else if (layout.status === 'manual') {
      const agentSrc = `http://127.0.0.1:${port ?? DEFAULT_SNOOP_PORT}${NEXT_AGENT_PATH}`;
      console.log(
        `${layout.reason} Add this inside <body> of ${displayPath(cwd, layout.path)}:\n` +
          `  {process.env.NODE_ENV === 'development' && <script type="module" src="${agentSrc}" />}`,
      );
    }
  });

cli
  .command('scan', 'Scan the project and write .snoop/manifest.json')
  .option('--out <path>', 'Output path', { default: DEFAULT_MANIFEST_PATH })
  .option('--cwd <path>', 'Project directory')
  .option('--config <path>', 'Config file to load')
  .option('--no-cache', 'Disable the content-hash scan cache')
  .action(async (options: ScanCliOptions) => {
    const cwd = resolve(options.cwd ?? process.cwd());
    const { result, outPath } = await runScan({
      cwd,
      out: options.out,
      ...(options.config ? { configFile: options.config } : {}),
      cache: options.cache,
    });
    const { stats } = result;
    const output = displayPath(cwd, outPath);

    if (stats.components === 0) {
      console.log(`No components found in ${stats.files} file(s).`);
    } else {
      console.log(`Scanned ${stats.components} component(s) in ${stats.files} file(s).`);
    }

    if (stats.cachedFiles > 0) {
      console.log(`Reused ${stats.cachedFiles} cached file(s).`);
    }

    if (stats.errors > 0) {
      console.log(`${stats.errors} file(s) had warnings; see ${output}.`);
    }

    console.log(`Wrote ${output}.`);
  });

cli.help();
cli.version(pkg.version);

async function main(): Promise<void> {
  if (process.argv.slice(2).length === 0) {
    cli.outputHelp();
    return;
  }

  const wantsHelp = process.argv.includes('--help') || process.argv.includes('-h');
  const wantsVersion = process.argv.includes('--version') || process.argv.includes('-v');

  cli.parse(process.argv, { run: false });

  if (!cli.matchedCommand) {
    if (!wantsHelp && !wantsVersion && cli.args[0]) {
      console.error(`Unknown command: ${cli.args[0]}`);
      cli.outputHelp();
      process.exitCode = 1;
    }
    return;
  }

  try {
    await cli.runMatchedCommand();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

function displayPath(cwd: string, path: string): string {
  return relativePosix(cwd, path) || '.';
}

await main();

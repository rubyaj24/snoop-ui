#!/usr/bin/env node
import { resolve } from 'node:path';
import { cac } from 'cac';
import { existsSync, readFileSync } from 'node:fs';
import { relativePosix } from '@snoopui/core/utils/paths.js';
import { createInterface } from 'node:readline/promises';
import { detectProject } from './detect.js';
import {
  addCanvasRoute,
  initConfig,
  injectNextLayout,
  NEXT_AGENT_PATH,
  DEFAULT_SNOOP_PORT,
} from './init.js';
import { automaticSteps, buildPlan, formatPlan } from './plan.js';
import { DEFAULT_MANIFEST_PATH, runScan } from './scan.js';

const manifestPath = [
  resolve(import.meta.dirname, '..', 'package.json'),
  resolve(import.meta.dirname, '..', '..', 'package.json'),
].find((path) => existsSync(path));
const pkg = JSON.parse(readFileSync(manifestPath ?? '', 'utf8')) as { version: string };

interface InitCliOptions {
  cwd?: string;
  force?: boolean;
  yes?: boolean;
  dryRun?: boolean;
  port?: string | number;
}

interface ScanCliOptions {
  cwd?: string;
  out?: string;
  config?: string;
  cache?: boolean;
  updateBaseline?: boolean;
}

const cli = cac('snoop');

cli
  .command('init', 'Detect the framework, show a setup plan, and apply it after you confirm')
  .option('--yes', 'Apply the plan without asking')
  .option('--dry-run', 'Show the plan and change nothing')
  .option('--force', 'Overwrite an existing snoop.config.ts')
  .option('--cwd <path>', 'Project directory')
  .option('--port <number>', 'Snoop server port for the Next.js agent script')
  .action(async (options: InitCliOptions) => {
    const cwd = resolve(options.cwd ?? process.cwd());
    const port = options.port ? parseInt(String(options.port), 10) : undefined;
    const plan = buildPlan(detectProject(cwd), {
      ...(port ? { port } : {}),
      ...(options.force ? { force: true } : {}),
    });
    console.log(formatPlan(plan));
    if (!plan.supported) return;

    const automatic = automaticSteps(plan);
    if (automatic.length === 0) {
      printNext(plan);
      return;
    }
    if (options.dryRun) {
      console.log('\nDry run: no changes made.');
      return;
    }

    let apply = options.yes === true;
    if (!apply) {
      if (!process.stdin.isTTY) {
        console.log('\nNo changes made. Run `snoop init --yes` to apply the [snoop] steps.');
        return;
      }
      apply = await confirm(
        `\nApply ${automatic.length} [snoop] ${automatic.length === 1 ? 'step' : 'steps'}? [y/N] `,
      );
    }
    if (!apply) {
      console.log('No changes made.');
      return;
    }

    for (const step of automatic) {
      if (step.kind === 'create-config') {
        const result = await initConfig({ cwd, force: step.overwrite });
        console.log(
          `${step.overwrite ? 'Overwrote' : 'Created'} ${displayPath(cwd, result.path)}.`,
        );
      } else if (step.kind === 'canvas-route') {
        const appDir = plan.project.files.appDir ?? 'app';
        const route = await addCanvasRoute({ cwd, appDir });
        console.log(
          route.status === 'created'
            ? `Added the dev-only isolated canvas at ${displayPath(cwd, route.path)}.`
            : `${displayPath(cwd, route.path)} already exists; left it unchanged.`,
        );
      } else if (step.kind === 'layout-agent') {
        const layout = await injectNextLayout({ cwd, ...(port ? { port } : {}) });
        if (layout.status === 'injected') {
          console.log(`Added the dev-only Snoop agent script to ${displayPath(cwd, layout.path)}.`);
        } else if (layout.status === 'manual') {
          const agentSrc = `http://127.0.0.1:${port ?? DEFAULT_SNOOP_PORT}${NEXT_AGENT_PATH}`;
          console.log(
            `${layout.reason} Add this inside <body> of ${displayPath(cwd, layout.path)}:\n` +
              `  {process.env.NODE_ENV === 'development' && <script type="module" src="${agentSrc}" />}`,
          );
        }
      }
    }
    printNext(plan);
  });

cli
  .command('scan', 'Scan the project and write .snoop/manifest.json')
  .option('--out <path>', 'Output path', { default: DEFAULT_MANIFEST_PATH })
  .option('--cwd <path>', 'Project directory')
  .option('--config <path>', 'Config file to load')
  .option('--no-cache', 'Disable the content-hash scan cache')
  .option('--update-baseline', 'Write or update .snoop/baseline.json with current diagnostics')
  .action(async (options: ScanCliOptions) => {
    const cwd = resolve(options.cwd ?? process.cwd());
    const { result, outPath, baselinePath, newFindings, knownFindings, baselineProblem } =
      await runScan({
        cwd,
        out: options.out,
        ...(options.config ? { configFile: options.config } : {}),
        cache: options.cache,
        updateBaseline: options.updateBaseline,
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

    if (baselinePath) {
      console.log(
        `Updated baseline at ${displayPath(cwd, baselinePath)} with ${knownFindings} known finding(s).`,
      );
    } else {
      if (baselineProblem) console.warn(`Warning: ${baselineProblem}`);
      console.log(
        knownFindings > 0
          ? `${newFindings} new finding(s); ${knownFindings} known finding(s) hidden by the baseline.`
          : `${newFindings} finding(s).`,
      );
    }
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

async function confirm(question: string): Promise<boolean> {
  const readline = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await readline.question(question)).trim().toLowerCase();
    return answer === 'y' || answer === 'yes';
  } finally {
    readline.close();
  }
}

function printNext(plan: ReturnType<typeof buildPlan>): void {
  const manual = plan.steps.filter((step) => step.kind === 'manual');
  console.log('');
  if (manual.length > 0) {
    console.log(
      `Next: finish the ${manual.length} [you] ${manual.length === 1 ? 'step' : 'steps'} above, then:`,
    );
  } else {
    console.log('Next:');
  }
  for (const line of plan.start) console.log(`  ${line}`);
}

await main();

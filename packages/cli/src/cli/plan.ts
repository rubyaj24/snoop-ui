import { FRAMEWORK_LABELS, type DetectedProject, type PackageManager } from './detect.js';
import { CANVAS_ROUTE_FILE, DEFAULT_SNOOP_PORT, NEXT_AGENT_PATH } from './init.js';

/**
 * One setup step. `create-config`, `layout-agent` and `canvas-route` are the
 * only changes `snoop init` may make (safe writes: Snoop only writes under `.snoop/` by default); everything that
 * touches the project's own build config is shown as a manual step with the
 * exact code.
 */
export type PlanStep =
  | { kind: 'create-config'; file: string; summary: string; overwrite: boolean }
  | { kind: 'layout-agent'; file: string; summary: string }
  | { kind: 'canvas-route'; file: string; summary: string }
  | { kind: 'manual'; file: string; summary: string; snippet: string }
  | { kind: 'done'; summary: string };

export interface SetupPlan {
  project: DetectedProject;
  supported: boolean;
  /** Plain-language notes: why a framework is unsupported, what was found. */
  notes: string[];
  steps: PlanStep[];
  /** What to run once the steps are done. */
  start: string[];
}

export interface PlanOptions {
  port?: number;
  force?: boolean;
}

function run(pm: PackageManager, script: string): string {
  return pm === 'npm' ? `npm run ${script}` : `${pm} ${script}`;
}

function configStep(project: DetectedProject, force: boolean): PlanStep {
  const existing = project.files.snoopConfig;
  if (existing && !force) return { kind: 'done', summary: `${existing} already exists` };
  return {
    kind: 'create-config',
    file: existing ?? 'snoop.config.ts',
    summary: existing
      ? `Overwrite ${existing} with the default config (--force)`
      : 'Create snoop.config.ts with commented defaults',
    overwrite: Boolean(existing),
  };
}

function vitePlan(project: DetectedProject, force: boolean): SetupPlan {
  const viteConfig = project.files.viteConfig ?? 'vite.config.ts';
  const steps: PlanStep[] = [configStep(project, force)];
  steps.push(
    project.wired.vitePlugin
      ? { kind: 'done', summary: `${viteConfig} already uses snoop-ui/vite` }
      : {
          kind: 'manual',
          file: viteConfig,
          summary: `Add the Snoop plugin to ${viteConfig}`,
          snippet: [
            "import snoop from 'snoop-ui/vite';",
            '',
            'export default defineConfig({',
            '  plugins: [react(), snoop()],',
            '});',
          ].join('\n'),
        },
  );
  return {
    project,
    supported: true,
    notes: [],
    steps,
    start: [
      `Start the dev server: ${run(project.packageManager, 'dev')}`,
      'Open the dashboard at /ui on the dev server, for example http://localhost:5173/ui',
    ],
  };
}

function nextPlan(project: DetectedProject, options: PlanOptions): SetupPlan {
  const port = options.port ?? DEFAULT_SNOOP_PORT;
  const notes: string[] = [];
  const steps: PlanStep[] = [configStep(project, options.force ?? false)];
  const appDir = project.files.appDir ?? 'app';

  if (project.wired.layoutAgent) {
    steps.push({ kind: 'done', summary: `${project.files.layout} already loads the Snoop agent` });
  } else if (project.files.layout) {
    steps.push({
      kind: 'layout-agent',
      file: project.files.layout,
      summary: `Add a development-only agent <script> to <body> in ${project.files.layout}`,
    });
  } else {
    steps.push({
      kind: 'manual',
      file: `${appDir}/layout.tsx`,
      summary: `No root layout found in ${appDir}/. Add this inside <body> of your root layout`,
      snippet: `{process.env.NODE_ENV === 'development' && <script type="module" src="http://127.0.0.1:${port}${NEXT_AGENT_PATH}" />}`,
    });
  }

  const canvasFile = `${appDir}/${CANVAS_ROUTE_FILE}`;
  steps.push(
    project.wired.canvasRoute
      ? { kind: 'done', summary: `${canvasFile} already adds the isolated canvas` }
      : {
          kind: 'canvas-route',
          file: canvasFile,
          summary: `Add ${canvasFile}, the dev-only isolated canvas (a page only in next dev; delete the folder to remove it)`,
        },
  );

  const instrumentation =
    project.files.instrumentation ??
    `${appDir.startsWith('src/') ? 'src/' : ''}instrumentation.${project.typescript ? 'ts' : 'js'}`;
  if (project.wired.instrumentation) {
    steps.push({ kind: 'done', summary: `${instrumentation} already starts the Snoop server` });
  } else {
    steps.push({
      kind: 'manual',
      file: instrumentation,
      summary: project.files.instrumentation
        ? `Start the Snoop server from your existing ${instrumentation}`
        : `Create ${instrumentation} to start the Snoop server`,
      snippet: [
        'export async function register() {',
        "  if (process.env.NODE_ENV === 'production') return;",
        "  if (process.env.NEXT_RUNTIME === 'nodejs') {",
        "    const { register: registerSnoop } = await import('snoop-ui/next');",
        '    registerSnoop();',
        '  }',
        '}',
      ].join('\n'),
    });
  }

  const nextConfig = project.files.nextConfig ?? `next.config.${project.typescript ? 'ts' : 'mjs'}`;
  steps.push(
    project.wired.withSnoop
      ? { kind: 'done', summary: `${nextConfig} already uses withSnoop` }
      : {
          kind: 'manual',
          file: nextConfig,
          summary: `Wrap the config in ${nextConfig} with withSnoop`,
          snippet: [
            "import { withSnoop } from 'snoop-ui/next';",
            '',
            'export default withSnoop({',
            '  // your existing Next.js config',
            '});',
          ].join('\n'),
        },
  );

  notes.push(
    'The isolated canvas renders client components only. Next.js route files and server-only components open in the live App view.',
  );
  return {
    project,
    supported: true,
    notes,
    steps,
    start: [
      `Start the dev server: ${run(project.packageManager, 'dev')}`,
      `Open the dashboard at http://127.0.0.1:${port}/ui`,
    ],
  };
}

function unsupported(project: DetectedProject, reason: string): SetupPlan {
  return { project, supported: false, notes: [reason], steps: [], start: [] };
}

/** Build the setup plan for a detected project. Pure: it reads nothing and writes nothing. */
export function buildPlan(project: DetectedProject, options: PlanOptions = {}): SetupPlan {
  switch (project.framework) {
    case 'vite-react':
      return vitePlan(project, options.force ?? false);
    case 'next-app':
      return nextPlan(project, options);
    case 'next-pages':
      return unsupported(
        project,
        'Snoop supports the Next.js App Router. This project only has a pages/ directory, so there is no root layout to load the agent from.',
      );
    case 'tanstack-start':
    case 'react-router':
    case 'remix':
      return unsupported(
        project,
        `${FRAMEWORK_LABELS[project.framework]} renders its HTML on the server, so the Snoop Vite plugin cannot inject its agent yet. Support is planned; plain Vite + React and the Next.js App Router work today.`,
      );
    case 'create-react-app':
      return unsupported(
        project,
        'Create React App is not supported. Snoop runs inside a Vite or Next.js dev server.',
      );
    case 'workspace-root': {
      const apps = project.workspaceApps ?? [];
      return unsupported(
        project,
        apps.length > 0
          ? `This is a monorepo root. Run init in the app package, for example:\n${apps.map((app) => `  snoop init --cwd ${app}`).join('\n')}`
          : 'This is a monorepo root. Run init inside the app package, for example: snoop init --cwd apps/web',
      );
    }
    default:
      return unsupported(
        project,
        'No supported setup found. Snoop needs React with Vite or the Next.js App Router in this directory (looked for react, vite and next in package.json).',
      );
  }
}

/** The steps `snoop init` would apply itself. */
export function automaticSteps(plan: SetupPlan): PlanStep[] {
  return plan.steps.filter(
    (step) =>
      step.kind === 'create-config' || step.kind === 'layout-agent' || step.kind === 'canvas-route',
  );
}

function indent(text: string, by = '      '): string {
  return text
    .split('\n')
    .map((line) => (line ? by + line : line))
    .join('\n');
}

/** Human-readable plan, printed before anything is written. */
export function formatPlan(plan: SetupPlan): string {
  const { project } = plan;
  const facts = [
    `Framework:        ${FRAMEWORK_LABELS[project.framework]}`,
    `Package manager:  ${project.packageManager}`,
    `React:            ${project.react ?? 'not found'}`,
    `TypeScript:       ${project.typescript ? 'yes' : 'no'}`,
    `Tailwind:         ${project.tailwind ?? 'no'}`,
    `Test runner:      ${project.testRunner ?? 'none found'}`,
  ];
  const lines = ['Snoop setup', '', 'Detected', ...facts.map((fact) => `  ${fact}`), ''];

  if (!plan.supported) {
    lines.push(...plan.notes, '', 'No changes were made.');
    return lines.join('\n');
  }

  lines.push('Plan');
  plan.steps.forEach((step, index) => {
    const n = `${index + 1}.`;
    if (step.kind === 'done') lines.push(`  ${n} [done]   ${step.summary}`);
    else if (step.kind === 'manual') {
      lines.push(`  ${n} [you]    ${step.summary}:`, indent(step.snippet), '');
    } else lines.push(`  ${n} [snoop]  ${step.summary}`);
  });
  if (plan.notes.length > 0) lines.push('', ...plan.notes);
  lines.push(
    '',
    '[snoop] steps are done by snoop init. [you] steps change your own config, so Snoop shows the code instead.',
  );
  return lines.join('\n');
}

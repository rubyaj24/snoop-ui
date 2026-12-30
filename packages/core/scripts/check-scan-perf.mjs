// Scan performance budget (AGENTS.md section 11): a synthetic project with 500
// components, generated in a temp directory, scanned cold and again after one
// file changes (the incremental path that the content-hash cache serves).
// Prints both timings and fails when either exceeds its budget.
//
// Budgets are set well above measured times so a slower CI runner does not
// fail, while a real regression (for example the cache stopping working) does.
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const COMPONENTS = 500;
const FILES = 100;
const BUDGET_COLD_MS = Number(process.env.SNOOP_PERF_COLD_MS ?? 6_000);
const BUDGET_INCREMENTAL_MS = Number(process.env.SNOOP_PERF_INCREMENTAL_MS ?? 1_000);

const root = resolve(import.meta.dirname, '..');
const { scanProject } = await import(pathToFileURL(join(root, 'dist', 'scanner', 'index.js')).href);

const dir = mkdtempSync(join(tmpdir(), 'snoop-perf-'));
try {
  mkdirSync(join(dir, 'src', 'components'), { recursive: true });
  mkdirSync(join(dir, 'src', 'pages'), { recursive: true });

  // 100 files with 5 exported components each, using props, CSS and each other.
  const perFile = COMPONENTS / FILES;
  for (let file = 0; file < FILES; file += 1) {
    const names = Array.from({ length: perFile }, (_, i) => `Widget${file * perFile + i}`);
    const previous = file > 0 ? `Widget${(file - 1) * perFile}` : null;
    const body = names
      .map(
        (name, i) => `export interface ${name}Props {
  title: string;
  tone?: 'neutral' | 'brand';
  count?: number;
}

export function ${name}({ title, tone = 'neutral', count = ${i} }: ${name}Props) {
  return (
    <section className="widget widget-${file}" data-tone={tone}>
      <header>
        <h3>{title}</h3>
        <span style={{ padding: 8, color: 'var(--ink)' }}>{count}</span>
      </header>
      <ul>
        <li>One</li>
        <li>Two</li>
      </ul>
      ${previous && i === 0 ? `<${previous} title="nested" />` : ''}
    </section>
  );
}
`,
      )
      .join('\n');
    const imports = previous ? `import { ${previous} } from './Widgets${file - 1}';\n` : '';
    writeFileSync(join(dir, 'src', 'components', `Widgets${file}.tsx`), `${imports}${body}`);
    writeFileSync(
      join(dir, 'src', 'components', `Widgets${file}.css`),
      `.widget-${file} { padding: 16px; color: var(--ink); }\n`,
    );
  }

  writeFileSync(join(dir, 'src', 'tokens.css'), ':root { --ink: #111827; }\n');
  writeFileSync(
    join(dir, 'src', 'pages', 'Home.tsx'),
    `import { Widget${COMPONENTS - perFile} } from '../components/Widgets${FILES - 1}';
export default function Home() {
  return <main><Widget${COMPONENTS - perFile} title="Home" /></main>;
}
`,
  );
  writeFileSync(join(dir, 'package.json'), '{"name":"snoop-perf","private":true}\n');

  const cold = performance.now();
  const first = await scanProject({ cwd: dir });
  const coldMs = performance.now() - cold;

  appendFileSync(join(dir, 'src', 'components', 'Widgets42.tsx'), '\nexport const changed = 1;\n');
  const incremental = performance.now();
  const second = await scanProject({ cwd: dir });
  const incrementalMs = performance.now() - incremental;

  const components = first.manifest.nodes.length;
  console.log(
    `Scan performance: ${components} components in ${FILES + 1} files. ` +
      `Cold ${Math.round(coldMs)} ms (budget ${BUDGET_COLD_MS}), ` +
      `incremental ${Math.round(incrementalMs)} ms with ${second.stats.parsedFiles} of ${second.stats.files} files parsed (budget ${BUDGET_INCREMENTAL_MS}).`,
  );

  const problems = [];
  if (components < COMPONENTS)
    problems.push(`expected ${COMPONENTS}+ components, found ${components}`);
  if (second.stats.parsedFiles !== 1) {
    problems.push(`incremental scan parsed ${second.stats.parsedFiles} files, expected 1 (cache)`);
  }
  if (coldMs > BUDGET_COLD_MS) problems.push(`cold scan took ${Math.round(coldMs)} ms`);
  if (incrementalMs > BUDGET_INCREMENTAL_MS) {
    problems.push(`incremental scan took ${Math.round(incrementalMs)} ms`);
  }
  if (problems.length > 0) {
    console.error(`Scan performance check failed: ${problems.join('; ')}.`);
    process.exitCode = 1;
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

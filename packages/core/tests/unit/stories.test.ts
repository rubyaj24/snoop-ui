import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ManifestSchema } from '../../src/schema/index.js';
import { scanProject } from '../../src/scanner/index.js';
import { analyzeStoryFile, readStorybookConfig } from '../../src/scanner/stories.js';

const directories: string[] = [];

async function project(files: Record<string, string>): Promise<string> {
  const cwd = await mkdtemp(join(tmpdir(), 'snoop-stories-'));
  directories.push(cwd);
  for (const [path, contents] of Object.entries(files)) {
    const target = join(cwd, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, contents, 'utf8');
  }
  return cwd;
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

const HASH = 'a'.repeat(64);
function analyze(source: string, file = 'src/Button.stories.tsx') {
  const result = analyzeStoryFile({ cwd: '/x', file, hash: HASH, source });
  if (!result.analysis) throw new Error(result.error?.message ?? 'no analysis');
  return result.analysis;
}

const button = `export function Button({ label, variant = 'primary' }: { label: string; variant?: string }) {
  return <button className={variant}>{label}</button>;
}
`;

describe('analyzeStoryFile', () => {
  it('reads CSF3 meta and literal args, merging meta args under story args', () => {
    const a = analyze(`
import type { Meta, StoryObj } from '@storybook/react';
import { Button } from './Button';
const meta = { title: 'UI/Button', component: Button, args: { label: 'Go', variant: 'primary' }, argTypes: { variant: { control: 'select' } } } satisfies Meta<typeof Button>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Primary: Story = {};
export const Secondary: Story = { args: { variant: 'secondary', count: 2, nested: { a: [1, true, null] } } };
export const WithHandler: Story = { args: { onClick: () => {}, label: 'Hi' } };
`);
    expect(a.format).toBe('csf3');
    expect(a.title).toBe('UI/Button');
    expect(a.componentLocal).toBe('Button');
    expect(a.argTypes).toEqual({ variant: { control: 'select' } });
    expect(a.stories.map((s) => s.exportName)).toEqual(['Primary', 'Secondary', 'WithHandler']);
    expect(a.stories[0]?.args).toEqual({ label: 'Go', variant: 'primary' });
    expect(a.stories[1]?.args).toEqual({
      label: 'Go',
      variant: 'secondary',
      count: 2,
      nested: { a: [1, true, null] },
    });
    expect(a.stories[2]?.args).toEqual({ label: 'Hi', variant: 'primary' });
    expect(a.stories[2]?.skippedArgs).toEqual(['onClick']);
    expect(a.stories[2]?.limitations).toEqual([]);
  });

  it('marks render, decorators, loaders and play as needing Storybook, with reasons', () => {
    const a = analyze(`
import { Button } from './Button';
export default { component: Button, decorators: [withTheme] };
export const Custom = { render: (args) => <div><Button {...args} /></div> };
export const Plain = { render: (args) => <Button {...args} /> };
export const Loaded = { loaders: [async () => ({})], play: async () => {} };
`);
    const [custom, plain, loaded] = a.stories;
    expect(custom?.limitations.map((l) => l.kind)).toEqual(['decorators', 'render']);
    expect(plain?.limitations.map((l) => l.kind)).toEqual(['decorators']);
    expect(loaded?.limitations.map((l) => l.kind)).toEqual(['decorators', 'loaders', 'play']);
    for (const limitation of custom?.limitations ?? []) expect(limitation.reason).not.toBe('');
  });

  it('reads CSF2 templates, assignments and storyName', () => {
    const a = analyze(`
import { Button } from './Button';
export default { title: 'Button', component: Button };
const Template = (args) => <Button {...args} />;
export const Primary = Template.bind({});
Primary.args = { label: 'One' };
Primary.storyName = 'The primary';
export const Fancy = (args) => <section><Button {...args} /></section>;
export const Decorated = Template.bind({});
Decorated.decorators = [x];
`);
    expect(a.format).toBe('csf2');
    expect(a.stories[0]).toMatchObject({
      name: 'The primary',
      args: { label: 'One' },
      limitations: [],
    });
    expect(a.stories[1]?.name).toBe('Fancy');
    expect(a.stories[1]?.limitations.map((l) => l.kind)).toEqual(['render']);
    expect(a.stories[2]?.limitations.map((l) => l.kind)).toEqual(['decorators']);
  });

  it('follows story spreads and honours excludeStories', () => {
    const a = analyze(`
import { Button } from './Button';
export default { component: Button, excludeStories: /^helper/ };
export const Primary = { args: { label: 'A', variant: 'p' } };
export const Secondary = { ...Primary, args: { ...Primary.args, variant: 's' } };
export const helperData = { args: {} };
export const WithIcon_Left = { name: 'Icon left' };
`);
    expect(a.stories.map((s) => s.exportName)).toEqual(['Primary', 'Secondary', 'WithIcon_Left']);
    expect(a.stories[1]?.args).toEqual({ label: 'A', variant: 's' });
    expect(a.stories[2]?.name).toBe('Icon left');
  });

  it('survives cyclic args spreads and reports them', () => {
    const self = analyzeStoryFile({
      cwd: '/x',
      file: 'src/L.stories.tsx',
      hash: HASH,
      source: `
import { Button } from './Button';
const a = { ...a, label: 'x' };
export default { component: Button };
export const N = { args: a };
export const M = { ...M };
`,
    });
    expect(self.analysis?.stories.map((s) => s.exportName)).toEqual(['N', 'M']);
    expect(self.analysis?.stories[0]?.skippedArgs).toContain('...');
    expect(self.analysis?.stories[0]?.limitations[0]?.kind).toBe('unsupported');
    expect(self.analysis?.warnings.some((w) => /cycl/i.test(w))).toBe(true);

    const mutual = analyzeStoryFile({
      cwd: '/x',
      file: 'src/L.stories.tsx',
      hash: HASH,
      source: `
const a = { ...b, x: 1 };
const b = { ...a, y: 2 };
export default {};
export const N = { args: a };
`,
    });
    expect(mutual.analysis?.stories[0]?.skippedArgs).toContain('...');
    expect(mutual.analysis?.stories[0]?.args).toEqual({ y: 2, x: 1 });
    expect(mutual.analysis?.warnings.length).toBeGreaterThan(0);
  });

  it('does not hang on a catastrophic story filter regex', () => {
    const started = Date.now();
    const a = analyze(`
export default { excludeStories: /^(a+)+$/ };
export const aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaab = {};
export const Fine = {};
`);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(a.stories.map((s) => s.exportName)).toEqual([
      'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaab',
      'Fine',
    ]);
    expect(a.warnings.some((w) => /took too long/.test(w))).toBe(true);
  });

  it('lists a literal "__proto__" arg as skipped without touching prototypes', () => {
    const a = analyze(`
export default {};
export const P = { args: { x: 1, "__proto__": { polluted: true }, nested: { "__proto__": 1 } } };
`);
    const story = a.stories[0];
    expect(story?.skippedArgs).toEqual(['__proto__', 'nested']);
    expect(story?.args).toEqual({ x: 1 });
    expect(Object.getPrototypeOf(story?.args)).toBe(Object.prototype);
    expect(story?.limitations.some((l) => /__proto__/.test(l.reason))).toBe(true);
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });

  it('warns that re-exported stories are not followed', () => {
    const a = analyze(`
export { default } from './Other.stories';
export * from './Other.stories';
`);
    expect(a.stories).toEqual([]);
    expect(a.warnings.filter((w) => /not followed/.test(w))).toHaveLength(1);
  });

  it('derives a display name from the export name', () => {
    const a = analyze(`export default {}; export const LongLabelButton = {};`);
    expect(a.stories[0]?.name).toBe('Long Label Button');
  });

  it('reads exponentially shared spreads once', () => {
    const lines = ['const d0 = { a: 1 };'];
    for (let level = 1; level <= 9; level += 1) {
      lines.push(
        `const d${level} = { ${Array(10)
          .fill(`...d${level - 1}`)
          .join(', ')} };`,
      );
    }
    const started = Date.now();
    const a = analyze(
      `export default {};\n${lines.join('\n')}\nexport const D = { args: { ...d9 } };`,
    );
    expect(Date.now() - started).toBeLessThan(2000);
    expect(a.stories[0]?.args).toEqual({ a: 1 });
  });

  it('stops reading args that exceed the work budget', () => {
    const width = 40;
    const lines: string[] = [];
    for (let i = 0; i < width; i += 1) lines.push(`const l0_${i} = { k${i}: ${i} };`);
    for (let level = 1; level <= 6; level += 1) {
      for (let i = 0; i < width; i += 1) {
        const spreads = Array.from({ length: width }, (_, j) => `...l${level - 1}_${j}`);
        lines.push(`const l${level}_${i} = { own${level}_${i}: 1, ${spreads.join(', ')} };`);
      }
    }
    const started = Date.now();
    const a = analyze(
      `export default {};\n${lines.join('\n')}\nexport const D = { args: { ...l6_0 } };`,
    );
    expect(Date.now() - started).toBeLessThan(5000);
    expect(a.stories[0]?.skippedArgs).toContain('...');
    expect(a.warnings.some((w) => /too large/.test(w))).toBe(true);
  });

  it('runs a timed-out story filter once per scan and warns', () => {
    const name = `${'a'.repeat(34)}_`;
    const source = `export default { excludeStories: /^(a+)+$/ };\nexport const ${name} = {};\nexport const Ok = {};\n`;
    const slowFilters = new Map<string, 'slow' | 'invalid'>();
    const run = (file: string) => {
      const result = analyzeStoryFile({ cwd: '/x', file, hash: HASH, source, slowFilters });
      if (!result.analysis) throw new Error('no analysis');
      return result.analysis;
    };
    const first = run('a.stories.tsx');
    expect(slowFilters.size).toBe(1);
    const started = Date.now();
    const others = Array.from({ length: 30 }, (_, i) => run(`f${i}.stories.tsx`));
    expect(Date.now() - started).toBeLessThan(500);
    for (const analysis of [first, ...others]) {
      expect(analysis.stories).toHaveLength(2);
      expect(analysis.warnings.some((w) => /too long to evaluate/.test(w))).toBe(true);
    }
  });

  it('warns about a story name too long for a filter', () => {
    const a = analyze(
      `export default { excludeStories: /^x/ };\nexport const ${'x'.repeat(300)} = {};\n`,
    );
    expect(a.stories).toHaveLength(1);
    expect(a.warnings.some((w) => /too long to test/.test(w))).toBe(true);
  });

  it('reports a syntax error instead of throwing', () => {
    const result = analyzeStoryFile({
      cwd: '/x',
      file: 'a.stories.tsx',
      hash: HASH,
      source: 'export const = ;',
    });
    expect(result.analysis).toBeUndefined();
    expect(result.error?.code).toBe('storybook/parse');
  });
});

describe('readStorybookConfig', () => {
  it('reads string and object entries relative to .storybook', async () => {
    const cwd = await project({
      '.storybook/main.ts': `
import type { StorybookConfig } from '@storybook/react-vite';
const config: StorybookConfig = {
  stories: ['../src/**/*.stories.@(ts|tsx)', { directory: '../lib', files: '*.story.tsx' }, '!../src/skip/**'],
  framework: '@storybook/react-vite',
};
export default config;
`,
    });
    const config = await readStorybookConfig(cwd);
    expect(config).toMatchObject({
      status: 'read',
      configFile: '.storybook/main.ts',
      globs: ['lib/*.story.tsx', 'src/**/*.stories.@(ts|tsx)'],
      ignore: ['src/skip/**'],
    });
  });

  it('reads module.exports in main.cjs and defineMain wrappers', async () => {
    const cjs = await project({
      '.storybook/main.cjs': `module.exports = { stories: ['../a/*.stories.js'] };`,
    });
    expect((await readStorybookConfig(cjs)).globs).toEqual(['a/*.stories.js']);
    const mts = await project({
      '.storybook/main.ts': `export default defineMain({ stories: ['../b/*.stories.tsx'] });`,
    });
    expect((await readStorybookConfig(mts)).globs).toEqual(['b/*.stories.tsx']);
  });

  it('falls back with a warning when stories are computed or the file does not parse', async () => {
    const computed = await project({
      '.storybook/main.js': `export default { stories: [join(process.cwd(), 'x')] };`,
    });
    const a = await readStorybookConfig(computed);
    expect(a.status).toBe('unparseable');
    expect(a.warning).toMatch(/default story file patterns/);
    const broken = await project({ '.storybook/main.ts': `export default {{{` });
    expect((await readStorybookConfig(broken)).status).toBe('unparseable');
  });

  it('reports none when there is no config', async () => {
    expect((await readStorybookConfig(await project({ 'a.txt': '' }))).status).toBe('none');
  });
});

describe('scanProject storybook', () => {
  const stories = `import { Button } from './Button';
export default { title: 'Button', component: Button, args: { label: 'Go' } };
export const Primary = {};
export const Secondary = { args: { variant: 'secondary' } };
`;

  it('links EXTRACTED through the meta.component import and is deterministic', async () => {
    const cwd = await project({
      'src/components/Button.tsx': button,
      'src/components/Button.stories.tsx': stories,
    });
    const first = await scanProject({ cwd, cache: false });
    const second = await scanProject({ cwd, cache: true });
    const third = await scanProject({ cwd, cache: true });
    expect(ManifestSchema.safeParse(first.manifest).success).toBe(true);
    expect(third.stats.cachedFiles).toBeGreaterThan(0);
    expect(JSON.stringify(second.manifest)).toBe(JSON.stringify(first.manifest));
    expect(JSON.stringify(third.manifest)).toBe(JSON.stringify(first.manifest));

    const buttonNode = first.manifest.nodes.find((n) => n.name === 'Button');
    const file = first.manifest.storybook?.files[0];
    expect(first.manifest.storybook?.configStatus).toBe('none');
    expect(file).toMatchObject({
      file: 'src/components/Button.stories.tsx',
      componentId: buttonNode?.id,
      confidence: 'EXTRACTED',
    });
    expect(file?.stories.map((s) => s.name)).toEqual(['Primary', 'Secondary']);
    // Story files are not components.
    expect(first.manifest.nodes.every((n) => !n.file.includes('.stories.'))).toBe(true);
  });

  it('does not scan *.story.* files as components by default', async () => {
    const cwd = await project({
      'src/Button.tsx': button,
      'src/Button.story.tsx': `import { Button } from './Button';
export default { component: Button };
export const Demo = () => <div><Button label="x" /></div>;
`,
    });
    const { manifest } = await scanProject({ cwd, cache: false });
    expect(manifest.nodes.map((n) => n.name)).toEqual(['Button']);
    expect(manifest.storybook?.files.map((f) => f.file)).toEqual(['src/Button.story.tsx']);
  });

  it('links EXTRACTED through a barrel and a namespace import', async () => {
    const cwd = await project({
      'src/ui/Tag.tsx': `export function Tag() { return <i />; }\n`,
      'src/ui/Chip.tsx': `export default function Chip() { return <b />; }\n`,
      'src/ui/index.ts': `export { Tag } from './Tag';\nexport { default as Chip } from './Chip';\n`,
      'src/stories/Barrel.stories.tsx': `import { Tag } from '../ui';\nexport default { component: Tag };\nexport const S = {};\n`,
      'src/stories/Chip.stories.tsx': `import { Chip } from '../ui';\nexport default { component: Chip };\nexport const S = {};\n`,
      'src/stories/Ns.stories.tsx': `import * as UI from '../ui';\nexport default { component: UI.Tag };\nexport const S = {};\n`,
    });
    const { manifest } = await scanProject({ cwd, cache: false });
    const id = (name: string) => manifest.nodes.find((n) => n.name === name)?.id;
    const byFile = Object.fromEntries(
      (manifest.storybook?.files ?? []).map((f) => [f.file, f] as const),
    );
    expect(byFile['src/stories/Barrel.stories.tsx']).toMatchObject({
      componentId: id('Tag'),
      confidence: 'EXTRACTED',
    });
    expect(byFile['src/stories/Chip.stories.tsx']).toMatchObject({
      componentId: id('Chip'),
      confidence: 'EXTRACTED',
    });
    expect(byFile['src/stories/Ns.stories.tsx']).toMatchObject({
      componentName: 'UI.Tag',
      componentId: id('Tag'),
      confidence: 'EXTRACTED',
    });
  });

  it('leaves stories unlinked when two star re-exports export the same name', async () => {
    const cwd = await project({
      'src/a/Tag.tsx': `export function Tag() { return <i />; }\n`,
      'src/b/Tag.tsx': `export function Tag() { return <b />; }\n`,
      'src/a/index.ts': `export * from './Tag';\n`,
      'src/b/index.ts': `export * from './Tag';\n`,
      'src/both/index.ts': `export * from '../a';\nexport * from '../b';\n`,
      'src/x.stories.tsx': `import { Tag } from './both';\nexport default { component: Tag };\nexport const S = {};\n`,
      'src/y.stories.tsx': `import { Tag } from './a';\nexport default { component: Tag };\nexport const S = {};\n`,
    });
    const { manifest } = await scanProject({ cwd, cache: false });
    const byFile = Object.fromEntries(
      (manifest.storybook?.files ?? []).map((f) => [f.file, f] as const),
    );
    expect(byFile['src/x.stories.tsx']?.componentId).toBeUndefined();
    expect(byFile['src/x.stories.tsx']?.confidence).toBeUndefined();
    expect(byFile['src/y.stories.tsx']?.confidence).toBe('EXTRACTED');
  });

  it('does not list story files without stories', async () => {
    const cwd = await project({
      'src/Button.tsx': button,
      'src/Button.stories.tsx': `import { Button } from './Button';\nexport default { component: Button };\n`,
      'src/Other.stories.tsx': `export { default } from './Button.stories';\n`,
    });
    const { manifest } = await scanProject({ cwd, cache: false });
    expect(manifest.storybook).toBeUndefined();
    expect(manifest.errors.filter((e) => e.code === 'storybook/limitation')).toHaveLength(1);
  });

  it('links INFERRED by file name when meta has no component', async () => {
    const cwd = await project({
      'src/components/Button.tsx': button,
      'src/components/Button.stories.tsx': `export default { title: 'UI/Button' };\nexport const Primary = { args: { label: 'x' } };\n`,
    });
    const { manifest } = await scanProject({ cwd, cache: false });
    expect(manifest.storybook?.files[0]).toMatchObject({ confidence: 'INFERRED' });
    expect(manifest.storybook?.files[0]?.componentId).toBe(
      manifest.nodes.find((n) => n.name === 'Button')?.id,
    );
  });

  it('leaves unmatched story files unlinked', async () => {
    const cwd = await project({
      'src/components/Button.tsx': button,
      'src/Other.stories.tsx': `export default { title: 'Other' };\nexport const A = {};\n`,
    });
    const { manifest } = await scanProject({ cwd, cache: false });
    expect(manifest.storybook?.files[0]?.componentId).toBeUndefined();
  });

  it('uses the main.ts globs and ignores node_modules', async () => {
    const cwd = await project({
      '.storybook/main.ts': `export default { stories: ['../src/**/*.stories.tsx'] };`,
      'src/components/Button.tsx': button,
      'src/components/Button.stories.tsx': stories,
      'stories/Other.stories.tsx': `export default {}; export const A = {};`,
      'node_modules/pkg/Bad.stories.tsx': `export default {}; export const A = {};`,
    });
    const { manifest, diagnostics: _d } = await scanProject({ cwd, cache: false });
    expect(manifest.storybook?.configStatus).toBe('read');
    expect(manifest.storybook?.configFile).toBe('.storybook/main.ts');
    expect(manifest.storybook?.files.map((f) => f.file)).toEqual([
      'src/components/Button.stories.tsx',
    ]);
  });

  it('warns and falls back to file patterns when main.ts is not static', async () => {
    const cwd = await project({
      '.storybook/main.ts': `export default { stories: getStories() };`,
      'src/components/Button.tsx': button,
      'src/components/Button.stories.tsx': stories,
    });
    const { manifest } = await scanProject({ cwd, cache: false });
    expect(manifest.storybook?.configStatus).toBe('unparseable');
    expect(manifest.storybook?.files).toHaveLength(1);
    expect(manifest.errors.some((e) => e.code === 'storybook/config')).toBe(true);
  });

  it('turns one broken story file into a warning and keeps the rest', async () => {
    const cwd = await project({
      'src/components/Button.tsx': button,
      'src/components/Button.stories.tsx': stories,
      'src/Broken.stories.tsx': 'export const = ;',
    });
    const { manifest } = await scanProject({ cwd, cache: false });
    expect(manifest.storybook?.files.map((f) => f.file)).toEqual([
      'src/components/Button.stories.tsx',
    ]);
    expect(manifest.errors).toContainEqual(
      expect.objectContaining({ code: 'storybook/parse', file: 'src/Broken.stories.tsx' }),
    );
  });

  it('reports a slow or invalid story filter once per scan with the file count', async () => {
    const files: Record<string, string> = { 'src/components/Button.tsx': button };
    for (let i = 0; i < 6; i++) {
      files[`src/s${i}.stories.tsx`] =
        `export default { title: 'S${i}', excludeStories: /(/ };\nexport const One = {};\n`;
    }
    files['src/ok.stories.tsx'] = `export default { title: 'Ok' };\nexport const One = {};\n`;
    const cwd = await project(files);
    for (const cache of [false, true, true]) {
      const { manifest } = await scanProject({ cwd, cache });
      const filter = manifest.errors.filter(
        (e) => e.code === 'storybook/limitation' && /story filter/.test(e.message),
      );
      expect(filter).toHaveLength(1);
      expect(filter[0]?.message).toMatch(/not a valid pattern.*\(6 story files are affected\)/);
      expect(filter[0]?.file).toBe('src/s0.stories.tsx');
    }
  });

  it('omits the storybook block when the project has none', async () => {
    const cwd = await project({ 'src/components/Button.tsx': button });
    const { manifest } = await scanProject({ cwd, cache: false });
    expect('storybook' in manifest).toBe(false);
  });
});

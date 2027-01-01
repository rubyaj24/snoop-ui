import { describe, expect, it } from 'vitest';
import type { ComponentNode } from '@snoopui/core/schema/manifest.js';
import type { Story, StorybookInfo } from '@snoopui/core/schema/stories.js';
import {
  STORYBOOK_INIT_COMMANDS,
  canRenderStory,
  skippedArgsNotice,
  storiesForComponent,
  storyAvailability,
  storyCanvasUrl,
  argsTooLargeKb,
  MAX_STORY_ARGS_BYTES,
  canvasFailureNotice,
  CANVAS_SLOW_NOTICE,
  classifyCanvasLoad,
  isCanvasReadyMessage,
  limitationText,
  storyCountLabel,
  storybookFooter,
  storybookSummary,
} from '../../src/client/stories-model.js';

const range = { start: { line: 1, col: 1 }, end: { line: 1, col: 2 } };
const story = (name: string, extra: Partial<Story> = {}): Story => ({
  id: `story:src/Button.stories.tsx#${name}`,
  exportName: name,
  name,
  loc: range,
  args: {},
  skippedArgs: [],
  limitations: [],
  ...extra,
});
const node = (name: string): ComponentNode => ({
  id: `cmp:src/${name}.tsx#${name}`,
  kind: 'component',
  name,
  file: `src/${name}.tsx`,
  props: [],
});

const info: StorybookInfo = {
  configFile: '.storybook/main.ts',
  configStatus: 'read',
  globs: [],
  files: [
    {
      file: 'src/Button.stories.tsx',
      format: 'csf3',
      componentId: node('Button').id,
      confidence: 'EXTRACTED',
      argTypes: {},
      stories: [
        story('Primary', { args: { label: 'Post' } }),
        story('Custom', {
          limitations: [{ kind: 'render', reason: 'Has a custom render function.' }],
        }),
      ],
    },
    { file: 'src/Loose.stories.tsx', format: 'csf3', argTypes: {}, stories: [story('Only')] },
  ],
};

describe('stories model', () => {
  it('lists the stories linked to a component, with their file', () => {
    const linked = storiesForComponent(info, node('Button').id);
    expect(linked.map((entry) => entry.story.name)).toEqual(['Primary', 'Custom']);
    expect(linked[0]?.file).toBe('src/Button.stories.tsx');
    expect(storiesForComponent(info, node('Card').id)).toEqual([]);
    expect(storiesForComponent(undefined, node('Button').id)).toEqual([]);
  });

  it('separates stories Snoop renders from ones that need Storybook', () => {
    const [primary, custom] = storiesForComponent(info, node('Button').id);
    expect(canRenderStory(primary!.story)).toBe(true);
    expect(canRenderStory(custom!.story)).toBe(false);
  });

  it('builds a canvas URL that carries only the story id', () => {
    const url = storyCanvasUrl(
      '/__snoop/canvas.html',
      'cmp:a#B',
      story('P', { args: { label: 'Go', n: 2 } }),
    );
    const params = new URL(url ?? '', 'http://x').searchParams;
    expect(params.get('component')).toBe('cmp:a#B');
    expect(params.get('story')).toBe(story('P').id);
    expect(params.has('props')).toBe(false);
  });

  it('keeps the URL short however large the args are', () => {
    const big = story('B', { args: { label: 'x'.repeat(50_000) } });
    expect(canRenderStory(big)).toBe(true);
    const url = storyCanvasUrl('/c', 'x', big) ?? '';
    expect(url.length).toBeLessThan(500);
  });

  it('refuses args over the server preview limit', () => {
    const huge = story('H', { args: { label: 'x'.repeat(MAX_STORY_ARGS_BYTES + 1) } });
    expect(argsTooLargeKb(huge)).toBeGreaterThan(1000);
    expect(storyCanvasUrl('/c', 'x', huge)).toBeNull();
    expect(canRenderStory(huge)).toBe(false);
    expect(limitationText(huge)).toMatch(/Args too large to preview \(\d+ KB\)\./);
    expect(argsTooLargeKb(story('S', { args: { label: 'x'.repeat(2_000) } }))).toBeNull();
  });

  it('classifies a canvas load from positive signals only', () => {
    const page = { contentType: 'text/html', text: '', hasContent: true };
    const load = (input: Partial<Parameters<typeof classifyCanvasLoad>[0]>) =>
      classifyCanvasLoad({ ready: false, sameOrigin: true, doc: page, ...input });
    // The canvas said it is ready: fine, whatever it shows.
    expect(
      load({
        ready: true,
        doc: { ...page, contentType: 'text/html', text: '{"error":"form invalid"}' },
      }),
    ).toBe('ok');
    expect(load({ ready: true, doc: null })).toBe('ok');
    // A same-origin frame the browser replaced with an error page cannot be read.
    expect(load({ doc: null })).toBe('load-failed');
    expect(load({ doc: null, sameOrigin: false })).toBe('pending');
    expect(load({ doc: null, sameOrigin: false, phase: 'timeout' })).toBe('slow');
    expect(load({ doc: null, phase: 'timeout' })).toBe('load-failed');
    // A JSON error body from an old plugin.
    expect(
      load({ doc: { contentType: 'application/json', text: '{"error":"no"}', hasContent: true } }),
    ).toBe('stale-plugin');
    // Other non-HTML or empty documents are a generic failure.
    expect(load({ doc: { contentType: 'text/plain', text: 'oops', hasContent: true } })).toBe(
      'load-failed',
    );
    expect(load({ doc: { contentType: 'text/html', text: '', hasContent: false } })).toBe(
      'load-failed',
    );
    // A normal document is pending until ready. The timeout alone is never a
    // failure: it is `slow` (keep waiting), and a late ready still wins.
    expect(load({})).toBe('pending');
    expect(load({ phase: 'timeout' })).toBe('slow');
    expect(load({ phase: 'timeout', ready: true })).toBe('ok');
    expect(CANVAS_SLOW_NOTICE).toMatch(/Still loading/);
    expect(canvasFailureNotice('load-failed')).not.toBe(CANVAS_SLOW_NOTICE);
    // HTML whose text looks like a JSON error is only stale after the timeout.
    const lookalike = { contentType: 'text/html', text: '{"error":"x"}', hasContent: true };
    expect(load({ doc: lookalike })).toBe('pending');
    expect(load({ doc: lookalike, phase: 'timeout' })).toBe('stale-plugin');
  });

  it('words the failure notices so a rejected request is not blamed on the plugin', () => {
    expect(canvasFailureNotice('load-failed')).toMatch(/failed to load/);
    expect(canvasFailureNotice('load-failed')).not.toMatch(/plugin|adapter/i);
    expect(canvasFailureNotice('stale-plugin')).toMatch(/Rebuild the Snoop Vite plugin/);
  });

  it('recognizes only the canvas ready message', () => {
    expect(isCanvasReadyMessage({ source: 'snoop-canvas', type: 'ready' })).toBe(true);
    expect(isCanvasReadyMessage({ source: 'snoop-canvas', type: 'isolation' })).toBe(false);
    expect(isCanvasReadyMessage({ source: 'other', type: 'ready' })).toBe(false);
    expect(isCanvasReadyMessage(null)).toBe(false);
    expect(isCanvasReadyMessage('ready')).toBe(false);
  });

  it('explains args that were left out', () => {
    expect(skippedArgsNotice(story('A'))).toBeNull();
    expect(skippedArgsNotice(story('A', { skippedArgs: ['onClick'] }))).toMatch(
      /statically: onClick\./,
    );
    expect(skippedArgsNotice(story('A', { skippedArgs: ['...'] }))).toMatch(
      /statically: a spread\./,
    );
  });

  it('summarises Storybook for the footer and the not-found state', () => {
    const summary = storybookSummary(info);
    expect(summary).toEqual({
      state: 'found',
      storyCount: 3,
      componentCount: 1,
    });
    expect(storybookFooter(summary)).toBe('Storybook: 3 stories · 1 component');
    expect(storybookSummary(undefined).state).toBe('not-found');
    expect(storybookFooter(storybookSummary(undefined))).toBe('Storybook: not found');
    expect(
      storybookSummary({ configStatus: 'read', globs: [], files: [], configFile: 'x' }).state,
    ).toBe('empty');
  });

  it('marks components without stories and lists those with stories first', () => {
    const rows = storyAvailability(
      info,
      [node('Card'), node('Button'), node('Avatar')],
      node('Avatar').id,
    );
    expect(rows).toEqual([
      { id: node('Button').id, name: 'Button', stories: 2 },
      { id: node('Card').id, name: 'Card', stories: 0 },
    ]);
  });

  it('labels story counts', () => {
    expect(storyCountLabel(0)).toBe('No stories');
    expect(storyCountLabel(1)).toBe('1 story');
    expect(storyCountLabel(3)).toBe('3 stories');
  });

  it('offers the init command for each package manager without running anything', () => {
    expect(STORYBOOK_INIT_COMMANDS.pnpm).toBe('pnpm dlx storybook@latest init');
    expect(STORYBOOK_INIT_COMMANDS.npm).toBe('npx storybook@latest init');
  });
});

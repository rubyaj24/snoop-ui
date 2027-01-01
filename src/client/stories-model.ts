import type { ComponentNode } from '@snoopui/core/schema/manifest.js';
import type { Story, StoryFile, StorybookInfo } from '@snoopui/core/schema/stories.js';

/** A story with the file it came from and how that file links to the component. */
export interface LinkedStory {
  story: Story;
  file: string;
  confidence: StoryFile['confidence'];
}

/** Stories linked to one component, in file then source order. */
export function storiesForComponent(
  info: StorybookInfo | undefined,
  componentId: string | null | undefined,
): LinkedStory[] {
  if (!info || !componentId) return [];
  return info.files
    .filter((file) => file.componentId === componentId)
    .flatMap((file) =>
      file.stories.map((story) => ({ story, file: file.file, confidence: file.confidence })),
    );
}

/**
 * Largest encoded `props` query Snoop puts in a canvas URL. Node rejects request
 * headers over ~16 KB with a 431, so stay well under it.
 * Seam: the prop-controls work adds a postMessage channel for large props; when
 * it lands, this cap can go and oversized args can travel that way instead.
 */
export const MAX_CANVAS_QUERY_BYTES = 6000;

function canvasQuery(componentId: string, story: Story): string {
  const params = new URLSearchParams({ component: componentId });
  if (Object.keys(story.args).length > 0) params.set('props', JSON.stringify(story.args));
  return params.toString();
}

/** Encoded size of the story's args in KB when they are too large for a URL, else null. */
export function argsTooLargeKb(story: Story): number | null {
  const bytes = canvasQuery('', story).length;
  return bytes > MAX_CANVAS_QUERY_BYTES ? Math.ceil(bytes / 1024) : null;
}

/** Whether Snoop can render the story from the component and its literal args alone. */
export function canRenderStory(story: Story): boolean {
  return story.limitations.length === 0 && argsTooLargeKb(story) === null;
}

/** Why a story cannot be previewed, as one sentence list. */
export function limitationText(story: Story): string {
  const kb = argsTooLargeKb(story);
  return [
    ...story.limitations.map((limitation) => limitation.reason),
    ...(kb === null ? [] : [`Args too large to preview (${kb} KB).`]),
  ].join(' ');
}

/** Status line for a story that cannot be previewed. */
export function blockedStoryText(story: Story): string {
  return `${story.limitations.length > 0 ? 'Needs Storybook to render. ' : ''}${limitationText(story)}`;
}

/** Canvas URL for a story, or null when its args are too large to carry in a URL. */
export function storyCanvasUrl(base: string, componentId: string, story: Story): string | null {
  if (argsTooLargeKb(story) !== null) return null;
  return `${base}?${canvasQuery(componentId, story)}`;
}

export type CanvasLoadFailure = 'stale-plugin' | 'http-error' | null;

/**
 * Classify the document the canvas iframe loaded. A JSON error body or non-HTML
 * type means an adapter without canvas support; the browser's own error page
 * (for example after a 431) is a failed request, not a stale plugin.
 */
export function classifyCanvasDocument(doc: {
  url: string;
  contentType: string;
  text: string;
}): CanvasLoadFailure {
  if (doc.url.startsWith('chrome-error:') || /^(This page isn|HTTP ERROR \d)/.test(doc.text)) {
    return 'http-error';
  }
  if (!doc.contentType.includes('text/html') || /^\{"error":/.test(doc.text)) return 'stale-plugin';
  return null;
}

/** Note shown over the canvas when args were left out because they are not literals. */
export function skippedArgsNotice(story: Story): string | null {
  const names = story.skippedArgs.map((name) => (name === '...' ? 'a spread' : name));
  return names.length > 0
    ? `Rendered without args Snoop cannot read statically: ${names.join(', ')}.`
    : null;
}

export interface StorybookSummary {
  /** `found`: story files exist. `empty`: config but no story files. `not-found`: neither. */
  state: 'found' | 'empty' | 'not-found';
  storyCount: number;
  /** Components with at least one linked story. */
  componentCount: number;
}

export function storybookSummary(info: StorybookInfo | undefined): StorybookSummary {
  if (!info) return { state: 'not-found', storyCount: 0, componentCount: 0 };
  const linked = new Set(
    info.files.flatMap((file) => (file.componentId ? [file.componentId] : [])),
  );
  return {
    state: info.files.length === 0 ? 'empty' : 'found',
    storyCount: info.files.reduce((total, file) => total + file.stories.length, 0),
    componentCount: linked.size,
  };
}

const plural = (count: number, word: string, many = `${word}s`) =>
  `${count} ${count === 1 ? word : many}`;

/** Footer text: `Storybook: 12 stories · 5 components`. */
export function storybookFooter(summary: StorybookSummary): string {
  return summary.state === 'not-found'
    ? 'Storybook: not found'
    : `Storybook: ${plural(summary.storyCount, 'story', 'stories')} · ${plural(summary.componentCount, 'component')}`;
}

/** `3 stories` or `No stories`. */
export function storyCountLabel(count: number): string {
  return count > 0 ? plural(count, 'story', 'stories') : 'No stories';
}

export interface Availability {
  id: string;
  name: string;
  stories: number;
}

/** Story counts for every other component, components with stories first, then by name. */
export function storyAvailability(
  info: StorybookInfo | undefined,
  nodes: readonly ComponentNode[],
  selectedId: string | null,
): Availability[] {
  const counts = new Map<string, number>();
  for (const file of info?.files ?? []) {
    if (file.componentId) {
      counts.set(file.componentId, (counts.get(file.componentId) ?? 0) + file.stories.length);
    }
  }
  return nodes
    .filter((node) => node.id !== selectedId)
    .map((node) => ({ id: node.id, name: node.name, stories: counts.get(node.id) ?? 0 }))
    .sort(
      (a, b) =>
        Number(b.stories > 0) - Number(a.stories > 0) ||
        (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : 1),
    );
}

export type PackageManager = 'pnpm' | 'npm' | 'yarn';

/** The official Storybook installer. Snoop shows it for copying and never runs it. */
export const STORYBOOK_INIT_COMMANDS: Record<PackageManager, string> = {
  pnpm: 'pnpm dlx storybook@latest init',
  npm: 'npx storybook@latest init',
  yarn: 'yarn dlx storybook@latest init',
};

/** What `storybook init` usually writes, shown before the user runs it. */
export const STORYBOOK_INIT_FILES: readonly (readonly [path: string, note: string])[] = [
  ['.storybook/main.ts', 'new: story globs, addons, framework'],
  ['.storybook/preview.ts', 'new: global decorators and parameters'],
  ['src/stories/', 'new: example stories'],
  ['package.json', 'changed: storybook devDependencies and scripts'],
];

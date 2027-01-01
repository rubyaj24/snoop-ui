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
 * Largest serialized story args the server returns for a preview. Mirrors
 * `MAX_STORY_ARGS_BYTES` in `@snoopui/core/server/stories.js` (a value import
 * would pull server code into the dashboard bundle). The canvas URL carries
 * only the story id, so the limit bounds the server response, never the URL.
 */
export const MAX_STORY_ARGS_BYTES = 1024 * 1024;

/** Serialized size of the story's args in KB when they are over the preview limit, else null. */
export function argsTooLargeKb(story: Story): number | null {
  const bytes = JSON.stringify(story.args).length;
  return bytes > MAX_STORY_ARGS_BYTES ? Math.ceil(bytes / 1024) : null;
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

/**
 * Canvas URL for a story: the component and the story id only. The canvas
 * fetches the args from `/__snoop/stories`, so the URL stays short. Null when
 * the args are over the preview limit.
 */
export function storyCanvasUrl(base: string, componentId: string, story: Story): string | null {
  if (argsTooLargeKb(story) !== null) return null;
  return `${base}?${new URLSearchParams({ component: componentId, story: story.id }).toString()}`;
}

/** How long the canvas has to report it is ready after its document loads. */
export const CANVAS_READY_TIMEOUT_MS = 10_000;

export interface CanvasDocumentInfo {
  contentType: string;
  /** Visible text of the body, trimmed. */
  text: string;
  /** Whether the body has any element (an empty document has none). */
  hasContent: boolean;
}

export type CanvasLoadState = 'ok' | 'pending' | 'slow' | 'stale-plugin' | 'load-failed';

/**
 * Decide what a loaded canvas iframe is, from positive signals only (never from
 * the browser's own error-page text, which varies by browser and language):
 *
 * - `ready`: the canvas posted its ready message. Always fine, whatever it shows.
 * - `doc` is null for an iframe that should be same-origin: the browser replaced
 *   it with an error page (for example after a 431), so the load failed.
 * - a JSON `{"error":...}` body from a non-HTML response is an adapter without
 *   canvas support (a stale plugin build).
 * - a non-HTML or empty document is a failed load.
 * - anything else is `pending` until the canvas reports ready. At
 *   `CANVAS_READY_TIMEOUT_MS` the caller asks again with `phase: 'timeout'`
 *   and gets `slow`: a timeout alone is never a failure, because a slow module
 *   or a cold compile legitimately takes longer. The caller shows a calm status
 *   and keeps waiting. Older adapters never send `ready`; their canvas stays
 *   usable and only shows that status.
 */
export function classifyCanvasLoad(input: {
  ready: boolean;
  sameOrigin: boolean;
  doc: CanvasDocumentInfo | null;
  phase?: 'load' | 'timeout';
}): CanvasLoadState {
  if (input.ready) return 'ok';
  const { doc } = input;
  if (!doc)
    return input.sameOrigin ? 'load-failed' : input.phase === 'timeout' ? 'slow' : 'pending';
  const html = doc.contentType.includes('text/html');
  const jsonError = /^\{"error":/.test(doc.text);
  if (jsonError && (!html || input.phase === 'timeout')) return 'stale-plugin';
  if (!html || !doc.hasContent) return 'load-failed';
  return input.phase === 'timeout' ? 'slow' : 'pending';
}

/** The status shown, without switching views, when the canvas has not reported ready in time. */
export const CANVAS_SLOW_NOTICE = 'Still loading the canvas…';

/** The message for a canvas that failed to load. */
export function canvasFailureNotice(state: 'stale-plugin' | 'load-failed'): string {
  return state === 'stale-plugin'
    ? 'Isolated canvas is unavailable from this adapter. Rebuild the Snoop Vite plugin to enable it; showing the live app inspector instead.'
    : 'The canvas failed to load (the server rejected the request or returned an error). Showing the live app inspector instead; open Canvas to try again.';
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

/** Whether a `message` payload is the canvas saying its document loaded and ran. */
export function isCanvasReadyMessage(data: unknown): boolean {
  if (typeof data !== 'object' || data === null) return false;
  const record = data as Record<string, unknown>;
  return record.source === 'snoop-canvas' && record.type === 'ready';
}

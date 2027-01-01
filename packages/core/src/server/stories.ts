import type { Manifest } from '../schema/manifest.js';

/**
 * Largest serialized story args `GET /__snoop/stories` returns. The canvas
 * fetches args by story id, so this only bounds the response, not the URL.
 * The dashboard applies the same limit before offering a preview.
 */
export const MAX_STORY_ARGS_BYTES = 1024 * 1024;

export type StoryArgsResult =
  | { status: 200; body: { args: Record<string, unknown> } }
  | { status: 404 | 413; body: { error: string } };

/** The literal args of one story, from the scanned manifest. Nothing is executed. */
export function resolveStoryArgs(
  manifest: Pick<Manifest, 'storybook'>,
  componentId: string,
  storyId: string,
): StoryArgsResult {
  for (const file of manifest.storybook?.files ?? []) {
    if (file.componentId !== componentId) continue;
    const story = file.stories.find((entry) => entry.id === storyId);
    if (!story) continue;
    const bytes = Buffer.byteLength(JSON.stringify(story.args), 'utf8');
    if (bytes > MAX_STORY_ARGS_BYTES) {
      return {
        status: 413,
        body: {
          error: `The args of story "${story.name}" are ${Math.ceil(bytes / 1024)} KB, over the ${MAX_STORY_ARGS_BYTES / 1024} KB preview limit.`,
        },
      };
    }
    return { status: 200, body: { args: story.args } };
  }
  return {
    status: 404,
    body: { error: 'Story not found for this component. Rescan, then reload.' },
  };
}

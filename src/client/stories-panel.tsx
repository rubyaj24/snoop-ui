import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { ComponentNode } from '@snoopui/core/schema/manifest.js';
import type { StorybookInfo } from '@snoopui/core/schema/stories.js';
import {
  STORYBOOK_INIT_COMMANDS,
  STORYBOOK_INIT_FILES,
  argsTooLargeKb,
  blockedStoryText,
  canRenderStory,
  limitationText,
  skippedArgsNotice,
  storyAvailability,
  storyCountLabel,
  storybookSummary,
  type LinkedStory,
  type PackageManager,
} from './stories-model.js';

const Note = ({ children }: { children: ComponentChildren }) => (
  <span class="provider-evidence">{children}</span>
);

/** The setup command and the files it creates. Snoop only shows and copies them. */
export function StorybookSetup() {
  const [manager, setManager] = useState<PackageManager>('pnpm');
  const [copied, setCopied] = useState(false);
  const command = STORYBOOK_INIT_COMMANDS[manager];
  return (
    <div class="story-setup" data-testid="storybook-setup">
      <strong>Set up Storybook…</strong>
      <Note>
        Snoop never runs this and never writes these files. Copy the command, review what it
        creates, then run it yourself in the project root.
      </Note>
      <div class="segmented" role="group" aria-label="Package manager">
        {(Object.keys(STORYBOOK_INIT_COMMANDS) as PackageManager[]).map((id) => (
          <button
            key={id}
            type="button"
            class={manager === id ? 'segmented-item is-active' : 'segmented-item'}
            aria-pressed={manager === id}
            onClick={() => {
              setManager(id);
              setCopied(false);
            }}
          >
            {id}
          </button>
        ))}
      </div>
      <div class="story-command">
        <code data-testid="storybook-command">{command}</code>
        <button
          type="button"
          class="chip"
          onClick={() => {
            navigator.clipboard?.writeText(command).then(
              () => setCopied(true),
              () => undefined,
            );
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <span class="section-title">It usually creates or changes</span>
      <ul class="story-files">
        {STORYBOOK_INIT_FILES.map(([path, note]) => (
          <li key={path}>
            <code>{path}</code> <Note>{note}</Note>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface StorybookHeaderProps {
  info: StorybookInfo | undefined;
  linked: readonly LinkedStory[];
  active: LinkedStory | undefined;
  onPick(id: string): void;
  editorHref: string | null;
}

/** The story chips, source link and stage heading above the story preview. */
export function StorybookHeader({
  info,
  linked,
  active,
  onPick,
  editorHref,
}: StorybookHeaderProps) {
  const source = active && `Source: ${active.file.split('/').pop()}`;
  return (
    <div class="story-header">
      <div class="story-bar">
        <span class="story-bar-label">Story</span>
        <div class="story-chips" role="tablist" aria-label="Stories">
          {linked.map(({ story }) => {
            const limited = !canRenderStory(story);
            return (
              <button
                key={story.id}
                type="button"
                role="tab"
                aria-selected={story.id === active?.story.id}
                class={story.id === active?.story.id ? 'story-chip is-active' : 'story-chip'}
                title={limited ? blockedStoryText(story) : undefined}
                onClick={() => onPick(story.id)}
              >
                {story.name}
                {limited && <span class="story-chip-mark"> ⚠</span>}
              </button>
            );
          })}
        </div>
        {source &&
          (editorHref ? (
            <a class="story-source" href={editorHref} data-testid="story-source">
              {source}
            </a>
          ) : (
            <span class="story-source" data-testid="story-source">
              {source}
            </span>
          ))}
      </div>
      <div class="story-stage-head">
        <strong>Story preview</strong>
        {info && (
          <span class="badge badge-accent">
            {info.configFile ? 'Storybook detected' : 'Story files found'}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * What replaces the canvas when there is nothing to render: no Storybook, no
 * stories for this component, or a story that needs Storybook. Null shows the canvas.
 */
export function storybookStage(
  info: StorybookInfo | undefined,
  selected: ComponentNode | null,
  active: LinkedStory | undefined,
  onUseCanvas: () => void,
): ComponentChildren | null {
  const state = storybookSummary(info).state;
  const useCanvas = (
    <button type="button" class="chip" onClick={onUseCanvas}>
      Use Canvas
    </button>
  );
  if (state === 'not-found') {
    return (
      <div class="story-empty" data-testid="storybook-not-found">
        <strong>Storybook not found</strong>
        <Note>
          No .storybook/ folder and no *.stories.* files. The Canvas tab renders components without
          Storybook.
        </Note>
        <StorybookSetup />
      </div>
    );
  }
  if (!selected || !active) {
    return (
      <div class="story-empty" data-testid="storybook-no-stories">
        <strong>{selected ? `No stories for ${selected.name}` : 'Select a component'}</strong>
        <Note>
          {state === 'empty'
            ? `${info?.configFile ?? 'Storybook'} was found, but no story files matched its stories globs.`
            : `Add a ${selected?.name ?? 'Component'}.stories.tsx file and Snoop lists it on the next scan.`}
        </Note>
        {useCanvas}
      </div>
    );
  }
  if (!canRenderStory(active.story)) {
    return (
      <div class="story-empty" data-testid="story-needs-storybook">
        <strong>
          {selected.name} / {active.story.name}{' '}
          {argsTooLargeKb(active.story) === null
            ? 'needs Storybook to render'
            : 'cannot be previewed'}
        </strong>
        <Note>{limitationText(active.story)}</Note>
        <Note>
          {argsTooLargeKb(active.story) === null
            ? 'Snoop reproduces stories that render the component with literal args. Run your Storybook for this one.'
            : 'Snoop passes args in the canvas URL, which has a size limit. Use the Canvas tab or run your Storybook for this one.'}
        </Note>
        {useCanvas}
      </div>
    );
  }
  return null;
}

export interface StorybookInspectorProps {
  info: StorybookInfo | undefined;
  nodes: readonly ComponentNode[];
  selected: ComponentNode | null;
  active: LinkedStory | undefined;
  onSelectComponent(id: string): void;
}

const AVAILABILITY_LIMIT = 8;

/** Right panel for the Storybook tab: current story, args, story availability. */
export function StorybookInspectorPanel({
  info,
  nodes,
  selected,
  active,
  onSelectComponent,
}: StorybookInspectorProps) {
  const availability = storyAvailability(info, nodes, selected?.id ?? null);
  const notice = active && skippedArgsNotice(active.story);
  return (
    <div class="style-declarations" data-testid="storybook-panel">
      {!info ? (
        <Note>Storybook not found. See the stage for the setup command.</Note>
      ) : (
        <>
          {active && selected ? (
            <>
              <div class="provider-card">
                <div class="provider-head">
                  <strong>Current story</strong>
                  <Note>{active.confidence === 'INFERRED' ? 'Inferred' : 'Extracted'}</Note>
                </div>
                <span class="story-current-name">
                  {selected.name} / {active.story.name}
                </span>
                <span class="decl-file">{active.file}</span>
                <Note>
                  {canRenderStory(active.story)
                    ? 'Rendered by Snoop, without Storybook.'
                    : blockedStoryText(active.story)}
                </Note>
              </div>
              <div class="provider-card">
                <strong>Args</strong>
                {Object.entries(active.story.args).map(([name, value]) => (
                  <div class="decl-header" key={name}>
                    <span class="decl-source">{name}</span>
                    <span class="decl-value">{JSON.stringify(value)}</span>
                  </div>
                ))}
                {Object.keys(active.story.args).length === 0 && <Note>No literal args.</Note>}
                {notice && <Note>{notice}</Note>}
              </div>
            </>
          ) : (
            selected && (
              <div class="provider-card">
                <strong>{selected.name}</strong>
                <Note>No stories</Note>
              </div>
            )
          )}
          <div class="provider-card">
            <strong>Story availability</strong>
            {availability.slice(0, AVAILABILITY_LIMIT).map((entry) => (
              <button
                key={entry.id}
                type="button"
                class="story-availability-row"
                onClick={() => onSelectComponent(entry.id)}
              >
                <span>{entry.name}</span>
                <Note>{storyCountLabel(entry.stories)}</Note>
              </button>
            ))}
            {availability.length > AVAILABILITY_LIMIT && (
              <Note>+{availability.length - AVAILABILITY_LIMIT} more components</Note>
            )}
          </div>
          {info.configStatus === 'unparseable' && (
            <div class="provider-card limitation-card" role="note">
              <strong>{info.configFile} was not read</strong>
              <Note>Its stories list is not static, so the default file patterns were used.</Note>
            </div>
          )}
        </>
      )}
      <span class="muted-note">
        Existing stories are reused. Snoop reads .storybook/ and never edits it.
      </span>
    </div>
  );
}

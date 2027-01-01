import { useState } from 'preact/hooks';
import { MAX_NAME_LENGTH, renameProblem } from './scenarios-model.js';
import type { ScenariosApi } from './use-scenarios.js';

export interface ScenariosProps {
  scenarios: ScenariosApi;
}

/** Unreadable-file message, error and notice shared by both views. */
function ScenarioStatus({ scenarios }: ScenariosProps) {
  return (
    <>
      {scenarios.unreadable && (
        <span class="scenario-error" role="alert">
          {scenarios.unreadable}{' '}
          <button
            type="button"
            class="link-button"
            disabled={scenarios.saving}
            onClick={() => void scenarios.moveAside()}
          >
            Move aside and start fresh
          </button>
        </span>
      )}
      {scenarios.error && (
        <span class="scenario-error" role="alert">
          {scenarios.error}
        </span>
      )}
      {scenarios.notice && (
        <span class="muted-note" role="status">
          {scenarios.notice}
        </span>
      )}
    </>
  );
}

/** Canvas sub-bar: Default, one chip per saved scenario, and + Save current. */
export function ScenarioBar({ scenarios }: ScenariosProps) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const done = (save: boolean) => {
    if (save) void scenarios.save(name);
    setNaming(false);
    setName('');
  };
  return (
    <div class="scenario-bar" role="group" aria-label="Scenarios" data-testid="scenario-bar">
      <button
        type="button"
        class={scenarios.modified ? 'story-chip' : 'story-chip is-active'}
        onClick={scenarios.applyDefault}
      >
        Default
      </button>
      {scenarios.list.map((entry) => (
        <button
          key={entry.name}
          type="button"
          class={scenarios.active === entry.name ? 'story-chip is-active' : 'story-chip'}
          aria-pressed={scenarios.active === entry.name}
          onClick={() => scenarios.apply(entry.name)}
        >
          {entry.name}
        </button>
      ))}
      {naming ? (
        <form
          class="scenario-name"
          onSubmit={(event) => {
            event.preventDefault();
            done(true);
          }}
        >
          <input
            type="text"
            value={name}
            maxLength={MAX_NAME_LENGTH}
            placeholder="Name (optional)"
            aria-label="Scenario name"
            autoFocus
            onInput={(event) => setName((event.currentTarget as HTMLInputElement).value)}
            onKeyDown={(event) => event.key === 'Escape' && done(false)}
          />
          <button type="submit" class="btn" disabled={scenarios.saving}>
            Save
          </button>
          <button type="button" class="btn" onClick={() => done(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <button
          type="button"
          class="story-chip scenario-save"
          disabled={!scenarios.canSave}
          title={
            scenarios.canSave
              ? 'Save the current prop overrides as a scenario'
              : 'Change a prop in the Properties tab first'
          }
          onClick={() => setNaming(true)}
        >
          + Save current
        </button>
      )}
      <ScenarioStatus scenarios={scenarios} />
    </div>
  );
}

/** "Saved scenarios" card of the Scenarios tab: apply, rename, delete. */
export function ScenariosCard({ scenarios }: ScenariosProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const stop = () => {
    setEditing(null);
    setRenameError(null);
  };
  const commit = () => {
    if (editing === null) return;
    const problem = renameProblem(scenarios.list, editing, draft);
    if (problem) {
      setRenameError(problem);
      return;
    }
    void scenarios.rename(editing, draft);
    stop();
  };
  return (
    <div class="states-section" data-testid="scenarios-card">
      <div class="scenario-card-head">
        <h3>Saved scenarios</h3>
        <span class="scenario-count" data-testid="scenarios-count">
          {scenarios.list.length} saved
        </span>
      </div>
      <p class="states-description">
        Named sets of prop overrides, applied on top of fixtures and story args. Mock data stays
        local in .snoop/.
      </p>
      {scenarios.list.length === 0 ? (
        <p class="muted-note">
          None yet. Change props in the Properties tab, then choose + Save current above the canvas.
        </p>
      ) : (
        <ul class="state-list">
          {scenarios.list.map((entry) => (
            <li key={entry.name} class="scenario-row">
              {editing === entry.name ? (
                <form
                  class="scenario-name"
                  onSubmit={(event) => {
                    event.preventDefault();
                    commit();
                  }}
                >
                  <input
                    type="text"
                    value={draft}
                    maxLength={MAX_NAME_LENGTH}
                    aria-label="New scenario name"
                    autoFocus
                    aria-invalid={renameError ? true : undefined}
                    onInput={(event) => {
                      setDraft((event.currentTarget as HTMLInputElement).value);
                      setRenameError(null);
                    }}
                    onKeyDown={(event) => event.key === 'Escape' && stop()}
                  />
                  <button type="submit" class="btn" disabled={scenarios.saving}>
                    Rename
                  </button>
                  {renameError && (
                    <span class="scenario-error" role="alert">
                      {renameError}
                    </span>
                  )}
                </form>
              ) : (
                <>
                  <span class="state-name">{entry.name}</span>
                  <span class="muted-note">
                    {Object.keys(entry.overrides).length} prop
                    {Object.keys(entry.overrides).length === 1 ? '' : 's'}
                  </span>
                  <button
                    type="button"
                    class="link-button"
                    onClick={() => scenarios.apply(entry.name)}
                  >
                    {scenarios.active === entry.name ? 'Applied' : 'Apply'}
                    <span class="scenario-chevron" aria-hidden="true">
                      {' ›'}
                    </span>
                  </button>
                  <button
                    type="button"
                    class="link-button"
                    disabled={scenarios.saving}
                    onClick={() => {
                      setEditing(entry.name);
                      setDraft(entry.name);
                    }}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    class="link-button"
                    disabled={scenarios.saving}
                    onClick={() => void scenarios.remove(entry.name)}
                  >
                    Delete
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <div>
        <ScenarioStatus scenarios={scenarios} />
      </div>
    </div>
  );
}

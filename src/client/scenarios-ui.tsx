import { useState } from 'preact/hooks';
import type { ScenariosApi } from './use-scenarios.js';

export interface ScenariosProps {
  scenarios: ScenariosApi;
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
            maxLength={60}
            placeholder="Name (optional)"
            aria-label="Scenario name"
            autoFocus
            onInput={(event) => setName((event.currentTarget as HTMLInputElement).value)}
            onKeyDown={(event) => event.key === 'Escape' && done(false)}
          />
          <button type="submit" class="btn">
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
      {scenarios.error && (
        <span class="scenario-error" role="alert">
          {scenarios.error}
        </span>
      )}
    </div>
  );
}

/** "Saved scenarios" card of the States tab: apply, rename, delete. */
export function ScenariosCard({ scenarios }: ScenariosProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const commit = () => {
    if (editing !== null) void scenarios.rename(editing, draft);
    setEditing(null);
  };
  return (
    <div class="states-section" data-testid="scenarios-card">
      <h3>Saved scenarios</h3>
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
                    maxLength={60}
                    aria-label="New scenario name"
                    autoFocus
                    onInput={(event) => setDraft((event.currentTarget as HTMLInputElement).value)}
                    onKeyDown={(event) => event.key === 'Escape' && setEditing(null)}
                  />
                  <button type="submit" class="btn">
                    Rename
                  </button>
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
                  </button>
                  <button
                    type="button"
                    class="link-button"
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
      {scenarios.error && (
        <p class="scenario-error" role="alert">
          {scenarios.error}
        </p>
      )}
    </div>
  );
}

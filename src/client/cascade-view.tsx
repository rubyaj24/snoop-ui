import { h } from 'preact';
import { useMemo } from 'preact/hooks';
import type { Manifest, CascadeEntry } from '../schema/manifest.js';
import type { StyleIndex } from '../schema/styles.js';
import { createStyleIndexer } from '../styles/provenance.js';
import { formatLocation } from './insights.js';
import { parseSourceLocation } from '../scanner/containment.js';

interface CascadeViewProps {
  manifest: Manifest | null;
  styleIndex: StyleIndex | null;
  selectedSources: readonly string[];
  elements: readonly { src: string; tag: string; rect: { x: number; y: number; width: number; height: number; top: number; left: number; right: number; bottom: number } }[];
}

export function CascadeView({ manifest, styleIndex, selectedSources, elements }: CascadeViewProps) {
  const cascadeEntries = useMemo(() => {
    if (!manifest || !styleIndex || selectedSources.length === 0) return [];
    const indexer = createStyleIndexer(styleIndex!);
    const entries: CascadeEntry[] = [];
    
    for (const src of selectedSources) {
      const element = elements.find((el) => el.src === src);
      if (!element) continue;
      
      // Find the element detail for this source
      const detail = { 
        src, 
        tag: element.tag, 
        rect: element.rect,
        style: {}, // We don't have full style here, but cascade is computed per-element
        inlineStyle: {},
        classes: [],
        matchedRules: []
      };
      
      // For now, show a placeholder - the full cascade would need the measured element detail
      // which comes from the agent. We'll show what we can from the static style index.
    }
    return entries;
  }, [manifest, styleIndex, selectedSources, elements]);

  if (!manifest || !styleIndex) {
    return <section class="cascade-view"><p class="muted-note">No manifest or style index available.</p></section>;
  }

  if (selectedSources.length === 0) {
    return <section class="cascade-view"><p class="muted-note">Select an element to see its cascade.</p></section>;
  }

  return (
    <section class="cascade-view">
      <header class="cascade-header">
        <h2>Cascade View</h2>
        <p class="cascade-description">
          CSS cascade for the selected element(s). Winning declaration first, then overridden declarations.
        </p>
      </header>
      <div class="cascade-placeholder">
        <p class="muted-note">Cascade view requires element details from the runtime agent.</p>
        <p class="muted-note">Select an element in the preview with Inspect mode to see its full cascade.</p>
      </div>
    </section>
  );
}

// Re-export the cascade types for consumers
export type { CascadeEntry } from '../rules/cascade.js';
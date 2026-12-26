/**
 * Pure helpers for the inspector's Usages section, the capability report, panel
 * persistence, and the Explorer route highlight. Types are structural so the
 * helpers stay independent of the schema modules.
 */

import { compareInstanceRects } from '@snoopui/core/runtime/protocol.js';
import { compareStrings } from '@snoopui/core/utils/compare.js';

export interface UsageSiteInput {
  target: string;
  from: string | null;
  file: string;
  line: number;
  col: number;
}

export interface CallSite {
  file: string;
  line: number;
  col: number;
  /** Name of the component that contains the call, or null at module level. */
  fromName: string | null;
}

/** Every JSX call site of a component, sorted by file and position. */
export function callSitesFor(
  sites: readonly UsageSiteInput[] | undefined,
  nodes: readonly { id: string; name: string }[],
  targetId: string,
): CallSite[] {
  const names = new Map(nodes.map((node) => [node.id, node.name]));
  return (sites ?? [])
    .filter((site) => site.target === targetId)
    .map((site) => ({
      file: site.file,
      line: site.line,
      col: site.col,
      fromName: site.from ? (names.get(site.from) ?? null) : null,
    }))
    .sort((a, b) => compareStrings(a.file, b.file) || a.line - b.line || a.col - b.col);
}

export interface InstanceElement {
  src: string;
  rect: { x: number; y: number; width: number; height: number };
}

function parseSrc(src: string): { line: number; col: number } {
  const last = src.lastIndexOf(':');
  const prev = src.lastIndexOf(':', last - 1);
  return { line: Number(src.slice(prev + 1, last)), col: Number(src.slice(last + 1)) };
}

/**
 * Rendered instances of a component: the measured elements that share the
 * component's outermost tagged element (first in source order), ordered by
 * position on the page. Elements are matched by `data-snoop-src`; the agent
 * cannot tell two elements with the same source apart, so each one is listed
 * with its own geometry.
 */
export function renderedInstances<T extends InstanceElement>(
  elements: readonly T[],
  contains: (src: string) => boolean,
): T[] {
  const inside = elements.filter((element) => contains(element.src));
  let rootSrc: string | undefined;
  let best: { line: number; col: number } | undefined;
  for (const element of inside) {
    const position = parseSrc(element.src);
    if (
      !best ||
      position.line < best.line ||
      (position.line === best.line && position.col < best.col)
    ) {
      best = position;
      rootSrc = element.src;
    }
  }
  return inside
    .filter((element) => element.src === rootSrc)
    .sort((a, b) => compareInstanceRects(a.rect, b.rect));
}

/** Next or previous index with wrap-around; -1 when there is nothing to step through. */
export function stepIndex(current: number, count: number, direction: 1 | -1): number {
  if (count <= 0) return -1;
  if (current < 0) return direction === 1 ? 0 : count - 1;
  return (current + direction + count) % count;
}

// Capability report --------------------------------------------------------

export interface CapabilitiesInput {
  framework: 'vite' | 'next' | 'unknown';
  react?: string | undefined;
  tailwind?: string | undefined;
  testRunner: 'vitest' | 'jest' | null;
}

export interface CapabilityContext {
  capabilities: CapabilitiesInput | undefined;
  /** Whether the adapter serves the isolated canvas (`session.canvas`). */
  canvas: boolean;
  /** True when the style index contains rules from `*.module.css` files. */
  cssModules: boolean;
  /** True when the style index reports Tailwind usage. */
  tailwindInUse: boolean;
}

export interface CapabilityFeature {
  name: string;
  available: boolean;
  reason?: string;
}

export interface CapabilityReport {
  facts: { label: string; value: string }[];
  features: CapabilityFeature[];
}

const FRAMEWORK_LABELS = { vite: 'Vite', next: 'Next.js', unknown: 'Unknown' } as const;

export function buildCapabilityReport(context: CapabilityContext): CapabilityReport {
  const caps = context.capabilities;
  const framework = caps?.framework ?? 'unknown';
  const next = framework === 'next';
  const tailwind = caps?.tailwind ?? (context.tailwindInUse ? 'detected' : undefined);

  const facts = [
    { label: 'Framework', value: FRAMEWORK_LABELS[framework] },
    {
      label: 'Adapter',
      value: next ? 'snoop-ui/next' : framework === 'vite' ? 'Vite plugin' : 'Unknown',
    },
    { label: 'React', value: caps?.react ?? 'not found' },
    { label: 'Tailwind', value: tailwind ?? 'none' },
    { label: 'CSS Modules', value: context.cssModules ? 'yes' : 'none found' },
    { label: 'Test runner', value: caps?.testRunner ?? 'none installed' },
  ];

  const features: CapabilityFeature[] = [
    {
      name: 'Isolated canvas',
      available: context.canvas,
      ...(context.canvas
        ? {}
        : {
            reason: next
              ? 'Not available with the Next.js adapter.'
              : 'The adapter does not serve it.',
          }),
    },
    { name: 'App inspector', available: true },
    {
      name: 'Component tests',
      available: caps?.testRunner != null,
      ...(caps?.testRunner ? {} : { reason: 'Install vitest or jest in the project.' }),
    },
    {
      name: 'Tailwind provenance',
      available: tailwind !== undefined,
      ...(tailwind ? {} : { reason: 'Tailwind was not detected.' }),
    },
    { name: 'Accessibility checks (axe)', available: false, reason: 'Not part of Snoop yet.' },
  ];

  return { facts, features };
}

// Panel persistence --------------------------------------------------------

export type PanelId = 'explorer' | 'inspector' | 'drawer';
export type PanelState = Record<PanelId, boolean>;

export const PANEL_STORAGE_KEY = 'snoop.panels.v1';
export const DEFAULT_PANELS: PanelState = { explorer: true, inspector: true, drawer: false };

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** `true` means the panel is open. Storage failures and bad data fall back to the defaults. */
export function readPanels(storage: StorageLike | undefined): PanelState {
  try {
    const raw = storage?.getItem(PANEL_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PANELS };
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return { ...DEFAULT_PANELS };
    const record = value as Record<string, unknown>;
    const pick = (id: PanelId): boolean =>
      typeof record[id] === 'boolean' ? record[id] : DEFAULT_PANELS[id];
    return { explorer: pick('explorer'), inspector: pick('inspector'), drawer: pick('drawer') };
  } catch {
    return { ...DEFAULT_PANELS };
  }
}

export function writePanels(storage: StorageLike | undefined, panels: PanelState): void {
  try {
    storage?.setItem(PANEL_STORAGE_KEY, JSON.stringify(panels));
  } catch {
    // Private mode or a full quota: the layout simply is not remembered.
  }
}

/** The browser's localStorage, or undefined when access throws (blocked storage). */
export function safeLocalStorage(): StorageLike | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

// Explorer route highlight --------------------------------------------------

/** A route is highlighted only while the live app is shown, never in the isolated canvas. */
export function isActiveRoute(
  viewMode: 'canvas' | 'inspector',
  route: string,
  currentRoute: string | undefined,
): boolean {
  return viewMode === 'inspector' && currentRoute !== undefined && route === currentRoute;
}

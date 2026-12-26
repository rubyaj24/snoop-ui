import type { ElementDetail, MeasuredElement } from '@snoopui/core/runtime/protocol.js';
import type { Diagnostic } from '@snoopui/core/schema/diagnostics.js';
import type { StyleIndex, StyleRule } from '@snoopui/core/schema/styles.js';
import type { StyleProvenance, StyleSource } from '@snoopui/core/styles/provenance.js';

/** Parse the `file:line:col` format written by the tagging transform. */
function parseSourceLocation(src: string): { file: string; line: number; col: number } | undefined {
  const match = /^(.*):(\d+):(\d+)$/.exec(src);
  if (!match) return undefined;
  const [, file, line, col] = match;
  if (!file) return undefined;
  return { file, line: Number(line), col: Number(col) };
}

/** One declaration (or utility class) that sets styles on the selected element. */
export interface StyleCard {
  key: string;
  /** Property as written in the source, or the Tailwind utility selector. */
  title: string;
  /** Selector as written in the source, for example `.card`. */
  selector: string | undefined;
  /** Value as written in the source. */
  value: string;
  /** Resolved value when it differs from what was written. */
  computed: string | undefined;
  /** Computed longhands that this declaration controls. */
  properties: string[];
  source: StyleSource;
  /** Custom property used by the value, for example `--color-accent`. */
  token: string | undefined;
  /** Diagnostic reported on this exact declaration. */
  issue: Diagnostic | undefined;
}

const VAR_PATTERN = /var\(\s*(--[\w-]+)/;

/**
 * Group the browser's per-longhand provenance into one card per source
 * declaration, so `padding: 1.5rem` is one card instead of four.
 */
export function buildStyleCards(
  detail: ElementDetail,
  provenance: StyleProvenance,
  styles: StyleIndex | null,
  diagnostics: readonly Diagnostic[],
): StyleCard[] {
  const groups = new Map<string, { source: StyleSource; properties: string[] }>();

  for (const [property, source] of Object.entries(provenance)) {
    if (source.kind === 'unknown') {
      continue;
    }

    const key = [source.kind, source.file, source.line, source.col, source.selector].join('|');
    const group = groups.get(key) ?? { source, properties: [] };
    group.properties.push(property);
    groups.set(key, group);
  }

  const cards: StyleCard[] = [];

  for (const [key, group] of groups) {
    const { source, properties } = group;
    const first = properties[0] ?? '';
    const found = findStaticDeclaration(styles, source);
    const matched = detail.matchedRules
      .filter((rule) => rule.selector === source.selector)
      .flatMap((rule) => rule.declarations)
      .find((declaration) => properties.includes(declaration.property));

    const value =
      found?.declaration.value ??
      (source.kind === 'inline' ? detail.inlineStyle[first] : undefined) ??
      matched?.value ??
      detail.style[first] ??
      '';

    const computedValues = new Set(properties.map((property) => detail.style[property] ?? ''));
    const computedValue = computedValues.size === 1 ? [...computedValues][0] : undefined;

    const issue =
      source.kind === 'stylesheet' || source.kind === 'css-module'
        ? diagnostics.find(
            (diagnostic) =>
              diagnostic.file === source.file && diagnostic.range.start.line === source.line,
          )
        : undefined;

    cards.push({
      key,
      title:
        found?.declaration.property ??
        (source.kind === 'tailwind' ? (source.selector ?? first) : first),
      selector: found?.rule.selector ?? source.selector,
      value,
      computed:
        computedValue && normalizeValue(computedValue) !== normalizeValue(value)
          ? computedValue
          : undefined,
      properties,
      source,
      token: VAR_PATTERN.exec(value)?.[1],
      issue,
    });
  }

  return cards.sort(
    (a, b) =>
      Number(Boolean(b.issue)) - Number(Boolean(a.issue)) ||
      Number(Boolean(b.token)) - Number(Boolean(a.token)) ||
      a.title.localeCompare(b.title),
  );
}

function findStaticDeclaration(
  styles: StyleIndex | null,
  source: StyleSource,
): { rule: StyleRule; declaration: StyleRule['declarations'][number] } | undefined {
  if (!styles || !source.file || source.line === undefined) {
    return undefined;
  }

  for (const rule of styles.rules) {
    if (rule.file !== source.file) {
      continue;
    }

    const declaration = rule.declarations.find(
      (candidate) => candidate.line === source.line && candidate.col === source.col,
    );

    if (declaration) {
      return { rule, declaration };
    }
  }

  return undefined;
}

export interface TokenStat {
  name: string;
  value: string;
  /** Declarations in project CSS that reference the token through `var()`. */
  references: number;
  /** Hardcoded declarations that a diagnostic says should use the token. */
  hardcoded: number;
}

export type TokenCategory = 'colors' | 'typography';

export function tokenStats(
  tokens: Readonly<Record<string, string>>,
  styles: StyleIndex | null,
  diagnostics: readonly Diagnostic[],
): TokenStat[] {
  const references = new Map<string, number>();

  for (const rule of styles?.rules ?? []) {
    for (const declaration of rule.declarations) {
      for (const match of declaration.value.matchAll(/var\(\s*(--[\w-]+)/g)) {
        const name = match[1];
        if (name) {
          references.set(name, (references.get(name) ?? 0) + 1);
        }
      }
    }
  }

  const hardcoded = new Map<string, number>();
  for (const diagnostic of diagnostics) {
    if (diagnostic.code !== 'token/hardcoded-match' && diagnostic.code !== 'token/near-match') {
      continue;
    }

    const name = diagnostic.fix ? VAR_PATTERN.exec(diagnostic.fix.text)?.[1] : undefined;
    if (name) {
      hardcoded.set(name, (hardcoded.get(name) ?? 0) + 1);
    }
  }

  return Object.entries(tokens)
    .map(([name, value]) => ({
      name,
      value,
      references: references.get(name) ?? 0,
      hardcoded: hardcoded.get(name) ?? 0,
    }))
    .sort(
      (a, b) =>
        b.hardcoded - a.hardcoded || b.references - a.references || a.name.localeCompare(b.name),
    );
}

export function tokenCategory(token: Pick<TokenStat, 'name' | 'value'>): TokenCategory | undefined {
  if (/^(#[0-9a-f]{3,8}|rgba?\(|hsla?\(|oklch\(|oklab\(|color\()/i.test(token.value.trim())) {
    return 'colors';
  }

  if (/^--(font|text|leading|tracking)(-|$)/.test(token.name)) {
    return 'typography';
  }

  return undefined;
}

export interface SkeletonRow {
  src: string;
  tag: string;
  line: number;
}

/** Tagged elements inside the selection, in document order. */
export function skeletonRows(
  srcs: readonly string[],
  elements: readonly MeasuredElement[],
): SkeletonRow[] {
  const bySrc = new Map(elements.map((element) => [element.src, element]));
  const rows: SkeletonRow[] = [];

  for (const src of srcs) {
    const element = bySrc.get(src);
    const location = parseSourceLocation(src);

    if (element && location) {
      rows.push({ src, tag: element.tag, line: location.line });
    }
  }

  return rows;
}

export function diagnosticTitle(diagnostic: Diagnostic): string {
  switch (diagnostic.code) {
    case 'token/hardcoded-match':
      return 'Hardcoded value matches a token';
    case 'token/near-match':
      return 'Value is close to a token';
    case 'token/undefined-var':
      return 'Undefined CSS variable';
    default:
      return diagnostic.code;
  }
}

export function sourceLabel(source: StyleSource): string {
  switch (source.kind) {
    case 'css-module':
      return 'CSS module';
    case 'stylesheet':
      return 'Stylesheet';
    case 'tailwind':
      return 'Tailwind';
    case 'inline':
      return 'Inline style';
    default:
      return 'Unknown source';
  }
}

export function formatLocation(source: { file?: string; line?: number }): string {
  if (!source.file) {
    return 'unknown source';
  }

  const name = source.file.split('/').pop() ?? source.file;
  return source.line === undefined ? name : `${name}:${source.line}`;
}

function normalizeValue(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * True when two measured payloads describe the same elements at the same
 * geometry and state. The agent re-sends on scroll, resize, and mutation, so
 * most messages repeat the previous frame; skipping state updates for them
 * avoids re-rendering the whole dashboard.
 */
export function sameElements(
  a: readonly MeasuredElement[],
  b: readonly MeasuredElement[],
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i]!;
    const y = b[i]!;
    if (
      x.src !== y.src ||
      x.tag !== y.tag ||
      x.naturalWidth !== y.naturalWidth ||
      x.errorBoundary !== y.errorBoundary ||
      x.rect.x !== y.rect.x ||
      x.rect.y !== y.rect.y ||
      x.rect.width !== y.rect.width ||
      x.rect.height !== y.rect.height ||
      (x.consoleErrors?.length ?? 0) !== (y.consoleErrors?.length ?? 0) ||
      (x.consoleErrors ?? []).some((line, j) => line !== y.consoleErrors?.[j])
    ) {
      return false;
    }
  }
  return true;
}

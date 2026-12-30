import type { Manifest } from '../schema/manifest.js';
import type { StyleIndex } from '../schema/styles.js';
import type { ResolvedConfig, RuleSetting } from '../schema/config.js';
import type { Diagnostic } from '../schema/diagnostics.js';
import type { MeasuredElement, Rect } from '../runtime/protocol.js';
import { runExtractCandidate } from './extract-candidate.js';
import { parseSourceLocation } from '../scanner/containment.js';

export type RuleName =
  | 'token/hardcoded-match'
  | 'token/near-match'
  | 'token/undefined-var'
  | 'layout/proximity'
  | 'style/redundant-rules'
  | 'token/duplicate'
  | 'token/overridden'
  | 'selector/leak'
  | 'prop/missing-required'
  | 'render/error'
  | 'console/error'
  | 'image/failed'
  | 'layout/zero-size'
  | 'layout/overflow'
  | 'a11y/contrast'
  | 'a11y/axe'
  | 'component/extract-candidate';

/** A rule can be toggled or given a one-off severity by a caller. */
export type RuleOverride = boolean | RuleSetting;

export interface RuleContext {
  manifest: Manifest;
  styleIndex: StyleIndex;
  config: ResolvedConfig;
  /** Present only when the dashboard supplies live measurements. */
  measuredElements?: MeasuredElement[];
}

export interface RuleResult {
  diagnostics: Diagnostic[];
}

export type Rule = (context: RuleContext) => RuleResult;

export const RULE_NAMES: RuleName[] = [
  'token/hardcoded-match',
  'token/near-match',
  'token/undefined-var',
  'layout/proximity',
  'style/redundant-rules',
  'token/duplicate',
  'token/overridden',
  'selector/leak',
  'prop/missing-required',
  'render/error',
  'console/error',
  'image/failed',
  'layout/zero-size',
  'layout/overflow',
  'a11y/contrast',
  'a11y/axe',
  'component/extract-candidate',
];

/**
 * Rules are independent functions over the manifest, style index, and optional
 * measurements. `snoop.config.ts` supplies the default severity; an explicit
 * override from a caller wins. `'off'` always disables a rule.
 */
/**
 * Rules that run on measurements posted by the dashboard. The layout and
 * error rules use plain `MeasuredElement` data from a route sweep. The two
 * accessibility rules need the computed colours and axe results of an
 * `ElementDetail`, so they only find something when the dashboard posts the
 * selected element's detail; on sweep measurements they stay quiet.
 */
export const MEASURED_RULE_NAMES: readonly RuleName[] = [
  'layout/proximity',
  'render/error',
  'console/error',
  'image/failed',
  'layout/zero-size',
  'layout/overflow',
  'a11y/contrast',
  'a11y/axe',
];

/** Run only the measured rules. Config severity and `'off'` are honoured. */
export function runMeasuredRules(
  context: RuleContext,
  overrides: Partial<Record<RuleName, RuleOverride>> = {},
): RuleResult {
  const diagnostics: Diagnostic[] = [];

  for (const rule of RULES) {
    if (MEASURED_RULE_NAMES.includes(rule.name)) {
      diagnostics.push(...runRule(context, rule, overrides));
    }
  }

  return { diagnostics };
}

export function createRulesEngine(
  context: RuleContext,
  overrides: Partial<Record<RuleName, RuleOverride>> = {},
): RuleResult {
  const diagnostics: Diagnostic[] = [];

  for (const rule of RULES) {
    diagnostics.push(...runRule(context, rule, overrides));
  }

  return { diagnostics };
}

const RULES: Array<{ name: RuleName; run: Rule }> = [
  { name: 'token/hardcoded-match', run: runHardcodedTokenMatch },
  { name: 'token/near-match', run: runNearTokenMatch },
  { name: 'token/undefined-var', run: runUndefinedCssVar },
  { name: 'layout/proximity', run: runLayoutProximity },
  { name: 'style/redundant-rules', run: runRedundantRules },
  { name: 'token/duplicate', run: runTokenDuplicate },
  { name: 'token/overridden', run: runTokenOverridden },
  { name: 'selector/leak', run: runSelectorLeak },
  { name: 'prop/missing-required', run: runMissingRequiredProp },
  { name: 'render/error', run: runRenderError },
  { name: 'console/error', run: runConsoleError },
  { name: 'image/failed', run: runFailedImage },
  { name: 'layout/zero-size', run: runZeroSizeElement },
  { name: 'layout/overflow', run: runOverflowElement },
  { name: 'a11y/contrast', run: runContrastCheck },
  { name: 'a11y/axe', run: runAxeCheck },
  { name: 'component/extract-candidate', run: runExtractCandidate },
];

function runRule(
  context: RuleContext,
  rule: (typeof RULES)[number],
  overrides: Partial<Record<RuleName, RuleOverride>>,
): Diagnostic[] {
  const override = overrides[rule.name];
  const configured = context.config.rules[rule.name];

  if (override === false || override === 'off' || configured === 'off') {
    return [];
  }

  const severity = typeof override === 'string' ? override : configured;
  const diagnostics = rule.run(context).diagnostics;

  if (!severity) {
    return diagnostics;
  }

  return diagnostics.map((diagnostic) => ({ ...diagnostic, severity }));
}

function runHardcodedTokenMatch(context: RuleContext): RuleResult {
  const { manifest, styleIndex } = context;
  const diagnostics: Diagnostic[] = [];

  const tokenValues = new Map<string, string>();
  for (const [token, value] of Object.entries(manifest.tokens)) {
    tokenValues.set(normalizeTokenValue(value), token);
  }

  for (const rule of styleIndex.rules) {
    for (const declaration of rule.declarations) {
      // A token definition is the source of truth, not a use.
      if (declaration.property.startsWith('--')) continue;

      if (isLengthOrColor(declaration.value)) {
        const normalized = normalizeTokenValue(declaration.value);
        const token = tokenValues.get(normalized);

        if (token && !declaration.value.includes('var(')) {
          diagnostics.push({
            code: 'token/hardcoded-match',
            severity: 'warning',
            confidence: 'EXTRACTED',
            file: rule.file,
            range: {
              start: { line: declaration.line, col: declaration.col },
              end: { line: declaration.line, col: declaration.col + declaration.value.length },
            },
            message: `${declaration.property}: ${declaration.value} matches token ${token} (${normalized}).`,
            fix: { kind: 'replace', text: `var(${token})` },
            fingerprint: `token/hardcoded-match:${rule.file}:${declaration.property}:${normalized}`,
          });
        }
      }
    }
  }

  return { diagnostics };
}

function runNearTokenMatch(context: RuleContext): RuleResult {
  const { manifest, styleIndex, config } = context;
  const diagnostics: Diagnostic[] = [];
  const tolerance = config.tolerance.px;

  const tokenLengths: Array<{
    token: string;
    value: string;
    unit: string;
    numeric: number;
  }> = [];

  for (const [token, value] of Object.entries(manifest.tokens)) {
    const parsed = parseLength(value);
    if (parsed) {
      tokenLengths.push({ token, value, ...parsed });
    }
  }

  for (const rule of styleIndex.rules) {
    for (const declaration of rule.declarations) {
      // A token definition is the source of truth, not a use.
      if (declaration.property.startsWith('--')) continue;

      const parsed = parseLength(declaration.value);
      if (!parsed || declaration.value.includes('var(')) continue;

      for (const token of tokenLengths) {
        if (parsed.unit !== token.unit) continue;

        // The tolerance is in pixels. Units without a fixed pixel size cannot
        // be compared this way.
        const pixelsPerUnit = PIXELS_PER_UNIT[parsed.unit];
        if (pixelsPerUnit === undefined) continue;

        const diff = Math.abs(parsed.numeric - token.numeric) * pixelsPerUnit;
        if (diff > 0 && diff <= tolerance) {
          diagnostics.push({
            code: 'token/near-match',
            severity: 'info',
            confidence: 'INFERRED',
            file: rule.file,
            range: {
              start: { line: declaration.line, col: declaration.col },
              end: { line: declaration.line, col: declaration.col + declaration.value.length },
            },
            message: `${declaration.property}: ${declaration.value} is close to ${token.token} (${token.value}).`,
            fix: { kind: 'replace', text: `var(${token.token})` },
            fingerprint: `token/near-match:${rule.file}:${declaration.property}:${parsed.numeric}${parsed.unit}:${token.token}`,
          });
        }
      }
    }
  }

  return { diagnostics };
}

function runUndefinedCssVar(context: RuleContext): RuleResult {
  const { manifest, styleIndex } = context;
  const diagnostics: Diagnostic[] = [];

  const definedTokens = new Set(Object.keys(manifest.tokens));

  for (const rule of styleIndex.rules) {
    for (const declaration of rule.declarations) {
      if (declaration.property.startsWith('--')) {
        definedTokens.add(declaration.property);
      }
    }
  }

  for (const rule of styleIndex.rules) {
    for (const declaration of rule.declarations) {
      const varMatches = declaration.value.match(/var\((--[^)]+)\)/g);
      if (!varMatches) continue;

      for (const match of varMatches) {
        const varName = match.slice(4, -1).trim().split(',')[0]?.trim() ?? '';

        if (!definedTokens.has(varName)) {
          const suggestion = findClosestToken(varName, definedTokens);

          diagnostics.push({
            code: 'token/undefined-var',
            severity: 'error',
            confidence: 'INFERRED',
            file: rule.file,
            range: {
              start: { line: declaration.line, col: declaration.col },
              end: { line: declaration.line, col: declaration.col + declaration.value.length },
            },
            message: `Undefined CSS variable ${varName}.${suggestion ? ` Did you mean ${suggestion}?` : ''}`,
            fix: suggestion
              ? { kind: 'replace', text: declaration.value.replace(varName, suggestion) }
              : undefined,
            fingerprint: `token/undefined-var:${rule.file}:${varName}`,
          });
        }
      }
    }
  }

  return { diagnostics };
}

/**
 * Detect CSS rules with identical declaration blocks. Reports the later rule
 * so the first occurrence stays the source of truth.
 */
function runRedundantRules(context: RuleContext): RuleResult {
  const diagnostics: Diagnostic[] = [];
  const declarationMap = new Map<string, { file: string }>();

  for (const rule of context.styleIndex.rules) {
    if (rule.declarations.length === 0) continue;

    const normalizedDecls = rule.declarations
      .map((declaration) => `${declaration.property}:${declaration.value}`)
      .sort()
      .join('||');

    const existing = declarationMap.get(normalizedDecls);
    if (existing) {
      diagnostics.push({
        code: 'style/redundant-rules',
        severity: 'info',
        confidence: 'EXTRACTED',
        file: rule.file,
        range: {
          start: { line: rule.line, col: rule.col },
          end: { line: rule.line, col: rule.col + rule.selector.length },
        },
        message: `Redundant CSS rule at ${rule.file}: similar declarations found at ${existing.file}. Consider merging.`,
        fingerprint: `style/redundant-rules:${rule.file}:${normalizedDecls}`,
      });
    } else {
      declarationMap.set(normalizedDecls, { file: rule.file });
    }
  }

  return { diagnostics };
}

/**
 * Flag nearby measured elements whose rectangles do not contain one another.
 * A baseline fingerprint excludes pixel distances so ordinary layout shifts do
 * not resurface a known issue.
 */
function runLayoutProximity(context: RuleContext): RuleResult {
  const diagnostics: Diagnostic[] = [];
  const tolerance = context.config.layoutProximity?.px ?? 10;
  const elements = context.measuredElements ?? [];

  for (let i = 0; i < elements.length; i++) {
    for (let j = i + 1; j < elements.length; j++) {
      const first = elements[i];
      const second = elements[j];
      if (!first || !second) continue;

      if (rectContains(first.rect, second.rect) || rectContains(second.rect, first.rect)) {
        continue;
      }

      const horizontalGap = edgeGap(first.rect, second.rect, 'left', 'right');
      const verticalGap = edgeGap(first.rect, second.rect, 'top', 'bottom');
      const horizontalOverlap = overlap(first.rect, second.rect, 'left', 'right');
      const verticalOverlap = overlap(first.rect, second.rect, 'top', 'bottom');

      const horizontalClose = horizontalGap <= tolerance && verticalOverlap > 0;
      const verticalClose = verticalGap <= tolerance && horizontalOverlap > 0;
      const cornerClose =
        horizontalGap <= tolerance &&
        verticalGap <= tolerance &&
        horizontalOverlap <= 0 &&
        verticalOverlap <= 0;

      if (!horizontalClose && !verticalClose && !cornerClose) continue;

      const location = parseSourceLocation(first.src);
      if (!location) continue;

      const proximityType = cornerClose ? 'corner' : horizontalClose ? 'horizontal' : 'vertical';

      diagnostics.push({
        code: 'layout/proximity',
        severity: 'info',
        confidence: 'INFERRED',
        file: location.file,
        range: {
          start: { line: location.line, col: location.col },
          end: { line: location.line, col: location.col + 1 },
        },
        message: `Elements ${first.tag} and ${second.tag} are ${proximityType} proximity (${horizontalGap}px / ${verticalGap}px). Consider adding spacing.`,
        fingerprint: `layout/proximity:${stableSrc(first, context.manifest)}:${stableSrc(second, context.manifest)}:${proximityType}`,
      });
    }
  }

  return { diagnostics };
}

/** Absolute pixel size of one unit, assuming the browser default 16 px root. */
const PIXELS_PER_UNIT: Partial<Record<string, number>> = {
  px: 1,
  rem: 16,
};

/**
 * Identity for a measured element that does not depend on which other elements
 * were measured: `file:Component:tag@dLine:col`, where `dLine` is the line
 * offset from the start of the smallest enclosing component in the manifest.
 * Edits above the component and a different route, scroll position or sibling
 * set keep the identity. Elements from one source position (a list of items)
 * share a fingerprint. Without an enclosing component the absolute line is
 * used, which is unique but shifts with edits above it.
 */
function stableSrc(element: MeasuredElement, manifest: Manifest): string {
  const location = parseSourceLocation(element.src);
  if (!location) return `${element.src}:${element.tag}`;

  let owner: { name: string; startLine: number } | undefined;
  for (const node of manifest.nodes) {
    if (node.file !== location.file || !node.loc) continue;
    const { start, end } = node.loc;
    if (location.line < start.line || location.line > end.line) continue;
    if (!owner || start.line > owner.startLine) {
      owner = { name: node.name, startLine: start.line };
    }
  }

  const offset = owner ? location.line - owner.startLine : location.line;
  const scope = owner ? `${location.file}:${owner.name}` : location.file;
  return `${scope}:${element.tag}@${offset}:${location.col}`;
}

function normalizeTokenValue(value: string): string {
  return value.trim().toLowerCase();
}

function isLengthOrColor(value: string): boolean {
  const trimmed = value.trim();
  if (/^[\d.]+\s*(px|rem|em|ch|ex|vw|vh|vmin|vmax|cm|mm|in|pt|pc)$/i.test(trimmed)) {
    return true;
  }
  return /^(#[0-9a-f]{3,8}|rgb\(|rgba\(|hsl\(|hsla\()/i.test(trimmed);
}

function parseLength(value: string): { unit: string; numeric: number } | null {
  const match = /^([\d.]+)\s*(px|rem|em|ch|ex|vw|vh|vmin|vmax|cm|mm|in|pt|pc)$/i.exec(value.trim());
  if (!match || !match[1] || !match[2]) return null;
  return { numeric: parseFloat(match[1]), unit: match[2].toLowerCase() };
}

function findClosestToken(target: string, candidates: Set<string>): string | null {
  let best: string | null = null;
  let bestDistance = Infinity;

  for (const candidate of candidates) {
    const distance = levenshteinDistance(target, candidate);
    if (distance < bestDistance && distance <= 3) {
      bestDistance = distance;
      best = candidate;
    }
  }

  return best;
}

function levenshteinDistance(a: string, b: string): number {
  const matrix: number[][] = Array.from({ length: b.length + 1 }, () =>
    Array.from({ length: a.length + 1 }, () => 0),
  );

  for (let i = 0; i <= b.length; i++) {
    matrix[i]![0] = i;
  }
  for (let j = 0; j <= a.length; j++) {
    matrix[0]![j] = j;
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i]![j] = matrix[i - 1]![j - 1]!;
      } else {
        matrix[i]![j] = Math.min(
          matrix[i - 1]![j - 1]! + 1,
          matrix[i]![j - 1]! + 1,
          matrix[i - 1]![j]! + 1,
        );
      }
    }
  }

  return matrix[b.length]![a.length]!;
}

function edgeGap(
  first: Rect,
  second: Rect,
  start: 'left' | 'top',
  end: 'right' | 'bottom',
): number {
  return Math.max(0, Math.max(first[start] - second[end], second[start] - first[end]));
}

function overlap(
  first: Rect,
  second: Rect,
  start: 'left' | 'top',
  end: 'right' | 'bottom',
): number {
  return Math.min(first[end], second[end]) - Math.max(first[start], second[start]);
}

function rectContains(outer: Rect, inner: Rect): boolean {
  return (
    outer.left <= inner.left &&
    outer.top <= inner.top &&
    outer.right >= inner.right &&
    outer.bottom >= inner.bottom
  );
}

/**
 * 0.3 Rules — read-only, pulled from v1
 */

/** Detect duplicate token definitions across files. */
function runTokenDuplicate(context: RuleContext): RuleResult {
  const { styleIndex } = context;
  const diagnostics: Diagnostic[] = [];
  const tokenMap = new Map<string, { file: string; line: number }>();

  for (const rule of styleIndex.rules) {
    for (const declaration of rule.declarations) {
      if (!declaration.property.startsWith('--')) continue;

      const existing = tokenMap.get(declaration.property);
      if (existing) {
        diagnostics.push({
          code: 'token/duplicate',
          severity: 'warning',
          confidence: 'EXTRACTED',
          file: rule.file,
          range: {
            start: { line: declaration.line, col: declaration.col },
            end: { line: declaration.line, col: declaration.col + declaration.property.length },
          },
          message: `Token ${declaration.property} redefined (first at ${existing.file}:${existing.line}). Consider consolidating.`,
          fingerprint: `token/duplicate:${declaration.property}:${rule.file}:${existing.file}`,
        });
      } else {
        tokenMap.set(declaration.property, { file: rule.file, line: declaration.line });
      }
    }
  }

  return { diagnostics };
}

/** Selectors that define tokens globally. */
const TOKEN_ROOT_SELECTOR = /^(?::root|html|:host|body)$/i;
/** Selectors and at-rules that deliberately re-theme tokens. */
const THEME_SELECTOR =
  /(?:^|[\s,(])(?:\.dark|\.light|\.theme-[\w-]+|\[data-(?:theme|mode|color-scheme)[^\]]*\]|:root\[|:root\.|html\[|html\.)/i;

/**
 * Detect a design token (a custom property defined at the root or in a token
 * file) that a scoped selector re-declares with a different value, so that
 * subtree silently stops following the design system. Theme overrides such as
 * `.dark`, `[data-theme]` or `@media (prefers-color-scheme)` are expected and
 * not reported. Literal values that equal a token are `token/hardcoded-match`.
 */
function runTokenOverridden(context: RuleContext): RuleResult {
  const { manifest, styleIndex } = context;
  const diagnostics: Diagnostic[] = [];
  const tokens = new Map<string, string>();

  for (const [token, value] of Object.entries(manifest.tokens)) {
    tokens.set(token, normalizeTokenValue(value));
  }
  for (const rule of styleIndex.rules) {
    if (!TOKEN_ROOT_SELECTOR.test(rule.selector.trim()) || rule.atRules.length > 0) continue;
    for (const declaration of rule.declarations) {
      if (declaration.property.startsWith('--') && !tokens.has(declaration.property)) {
        tokens.set(declaration.property, normalizeTokenValue(declaration.value));
      }
    }
  }

  for (const rule of styleIndex.rules) {
    const selector = rule.selector.trim();
    if (TOKEN_ROOT_SELECTOR.test(selector) || THEME_SELECTOR.test(selector)) continue;
    if (rule.atRules.some((atRule) => /prefers-color-scheme/i.test(atRule))) continue;

    for (const declaration of rule.declarations) {
      if (!declaration.property.startsWith('--')) continue;
      const tokenValue = tokens.get(declaration.property);
      if (tokenValue === undefined) continue;
      if (normalizeTokenValue(declaration.value) === tokenValue) continue;

      diagnostics.push({
        code: 'token/overridden',
        severity: 'warning',
        confidence: 'INFERRED',
        file: rule.file,
        range: {
          start: { line: declaration.line, col: declaration.col },
          end: { line: declaration.line, col: declaration.col + declaration.property.length },
        },
        message: `${selector} redefines token ${declaration.property} as ${declaration.value}, so this subtree no longer follows the design system. Remove the override or add a new token.`,
        fingerprint: `token/overridden:${rule.file}:${selector}:${declaration.property}`,
      });
    }
  }

  return { diagnostics };
}

/** Detect global selectors that may leak into component scope. */
function runSelectorLeak(context: RuleContext): RuleResult {
  const { styleIndex } = context;
  const diagnostics: Diagnostic[] = [];

  for (const rule of styleIndex.rules) {
    if (rule.module) continue;
    if (
      rule.selector.startsWith(':root') ||
      rule.selector.startsWith('html') ||
      rule.selector.startsWith('body')
    )
      continue;

    const simpleSelector =
      rule.selector
        .trim()
        .split(/[,>+~]/)[0]
        ?.trim() ?? '';
    const hasClass = /\.[\w-]+/.test(simpleSelector);
    const hasId = /#[\w-]+/.test(simpleSelector);
    const hasElement = /^[a-z][a-z0-9]*$/i.test(
      simpleSelector.replace(
        /::?(before|after|first-letter|first-line|selection|placeholder|marker)?$/,
        '',
      ),
    );

    if (
      (hasElement && !hasClass && !hasId) ||
      simpleSelector === '*' ||
      simpleSelector.startsWith('*')
    ) {
      diagnostics.push({
        code: 'selector/leak',
        severity: 'info',
        confidence: 'INFERRED',
        file: rule.file,
        range: {
          start: { line: rule.line, col: rule.col },
          end: { line: rule.line, col: rule.col + rule.selector.length },
        },
        message: `Global selector "${rule.selector}" may leak into components. Consider scoping with a class or CSS Modules.`,
        fingerprint: `selector/leak:${rule.file}:${rule.selector}`,
      });
    }
  }

  return { diagnostics };
}

/**
 * Detect JSX call sites that omit a required prop. A prop is required when the
 * component's props type marks it non-optional and it has no default. A call
 * that spreads props (`{...rest}`) is skipped: Snoop cannot know what the
 * spread contains, and a guess would be noise.
 */
function runMissingRequiredProp(context: RuleContext): RuleResult {
  const { manifest } = context;
  const diagnostics: Diagnostic[] = [];

  const required = new Map<string, { name: string; props: string[] }>();
  for (const node of manifest.nodes) {
    const props = (node.props ?? [])
      .filter((prop) => prop.required && prop.defaultValue === undefined)
      .map((prop) => prop.name);
    if (props.length > 0) required.set(node.id, { name: node.name, props });
  }

  // Fingerprints count repeated misses of the same prop within the calling
  // component, so they survive line shifts and calls elsewhere in the file.
  const ordinals = new Map<string, number>();
  for (const site of manifest.usageSites) {
    const target = required.get(site.target);
    if (!target || site.spread) continue;

    const passed = new Set(site.props);
    for (const prop of target.props) {
      if (passed.has(prop)) continue;
      const scope = `${site.target}:${prop}:${site.file}:${site.from ?? ''}`;
      const ordinal = (ordinals.get(scope) ?? 0) + 1;
      ordinals.set(scope, ordinal);
      diagnostics.push({
        code: 'prop/missing-required',
        severity: 'warning',
        confidence: 'EXTRACTED',
        file: site.file,
        range: {
          start: { line: site.line, col: site.col },
          end: { line: site.line, col: site.col + target.name.length + 1 },
        },
        message: `<${target.name}> is missing the required prop "${prop}".`,
        fingerprint: `prop/missing-required:${scope}:${ordinal}`,
      });
    }
  }

  return { diagnostics };
}

/**
 * Detect render errors caught by an error boundary. React gives no DOM signal
 * for a caught error and Snoop does not read fiber internals, so the boundary's
 * fallback marks itself with `data-snoop-error-boundary="true"`; the agent
 * reports that as `errorBoundary` on the measured element.
 */
function runRenderError(context: RuleContext): RuleResult {
  const { measuredElements } = context;
  const diagnostics: Diagnostic[] = [];

  if (!measuredElements) return { diagnostics };

  for (const element of measuredElements) {
    if (element.errorBoundary === true) {
      const location = parseSourceLocation(element.src);
      if (!location) continue;

      diagnostics.push({
        code: 'render/error',
        severity: 'error',
        confidence: 'EXTRACTED',
        file: location.file,
        range: {
          start: { line: location.line, col: location.col },
          end: { line: location.line, col: location.col + 1 },
        },
        message: `An error boundary caught a render error and is showing its fallback (${element.tag} at ${element.src}). Check the browser console for the error.`,
        fingerprint: `render/error:${stableSrc(element, context.manifest)}`,
      });
    }
  }

  return { diagnostics };
}

/** Detect console.error calls in component subtree. */
function runConsoleError(context: RuleContext): RuleResult {
  const { measuredElements } = context;
  const diagnostics: Diagnostic[] = [];

  if (!measuredElements) return { diagnostics };

  for (const element of measuredElements) {
    if ((element as MeasuredElement & { consoleErrors?: string[] }).consoleErrors?.length) {
      const location = parseSourceLocation(element.src);
      if (!location) continue;

      diagnostics.push({
        code: 'console/error',
        severity: 'error',
        confidence: 'INFERRED',
        file: location.file,
        range: {
          start: { line: location.line, col: location.col },
          end: { line: location.line, col: location.col + 1 },
        },
        message: `console.error detected in ${element.tag} at ${element.src}.`,
        fingerprint: `console/error:${stableSrc(element, context.manifest)}`,
      });
    }
  }

  return { diagnostics };
}

/** Detect failed image loads. */
function runFailedImage(context: RuleContext): RuleResult {
  const { measuredElements } = context;
  const diagnostics: Diagnostic[] = [];

  if (!measuredElements) return { diagnostics };

  for (const element of measuredElements) {
    if (
      element.tag === 'img' &&
      (element as MeasuredElement & { naturalWidth?: number }).naturalWidth === 0
    ) {
      const location = parseSourceLocation(element.src);
      if (!location) continue;

      diagnostics.push({
        code: 'image/failed',
        severity: 'warning',
        confidence: 'EXTRACTED',
        file: location.file,
        range: {
          start: { line: location.line, col: location.col },
          end: { line: location.line, col: location.col + 1 },
        },
        message: `Failed to load image at ${element.src} (naturalWidth: 0).`,
        fingerprint: `image/failed:${stableSrc(element, context.manifest)}`,
      });
    }
  }

  return { diagnostics };
}

/** Detect zero-size rendered elements. */
function runZeroSizeElement(context: RuleContext): RuleResult {
  const { measuredElements } = context;
  const diagnostics: Diagnostic[] = [];

  if (!measuredElements) return { diagnostics };

  for (const element of measuredElements) {
    if (element.rect.width === 0 || element.rect.height === 0) {
      const location = parseSourceLocation(element.src);
      if (!location) continue;

      diagnostics.push({
        code: 'layout/zero-size',
        severity: 'warning',
        confidence: 'EXTRACTED',
        file: location.file,
        range: {
          start: { line: location.line, col: location.col },
          end: { line: location.line, col: location.col + 1 },
        },
        message: `${element.tag} has zero size (${element.rect.width}×${element.rect.height}). It may not be rendering correctly.`,
        fingerprint: `layout/zero-size:${stableSrc(element, context.manifest)}:${element.rect.width}x${element.rect.height}`,
      });
    }
  }

  return { diagnostics };
}

/** Detect unintended scrollable overflow. */
function runOverflowElement(context: RuleContext): RuleResult {
  const { measuredElements } = context;
  const diagnostics: Diagnostic[] = [];

  if (!measuredElements) return { diagnostics };

  for (const element of measuredElements) {
    if ((element as MeasuredElement & { overflow?: 'auto' | 'scroll' }).overflow) {
      const location = parseSourceLocation(element.src);
      if (!location) continue;

      diagnostics.push({
        code: 'layout/overflow',
        severity: 'info',
        confidence: 'INFERRED',
        file: location.file,
        range: {
          start: { line: location.line, col: location.col },
          end: { line: location.line, col: location.col + 1 },
        },
        message: `${element.tag} has scrollable overflow. Consider if this is intentional.`,
        fingerprint: `layout/overflow:${stableSrc(element, context.manifest)}`,
      });
    }
  }

  return { diagnostics };
}

/**
 * WCAG AA "large text": at least 24px, or at least 18.66px (14pt) and bold.
 * Large text needs 3:1; other text needs 4.5:1.
 */
export function isLargeText(fontSize: string | undefined, fontWeight: string | undefined): boolean {
  const size = Number.parseFloat(fontSize ?? '');
  if (!Number.isFinite(size)) return false;
  const weight = fontWeight === 'bold' ? 700 : Number.parseFloat(fontWeight ?? '400');
  return size >= 24 || (size >= 18.66 && weight >= 700);
}

/** Detect text contrast below WCAG AA (4.5:1, or 3:1 for large text). */
function runContrastCheck(context: RuleContext): RuleResult {
  const { measuredElements } = context;
  const diagnostics: Diagnostic[] = [];

  if (!measuredElements) return { diagnostics };

  for (const element of measuredElements) {
    const style = element as MeasuredElement & {
      computedColor?: string;
      computedBackgroundColor?: string;
      style?: Record<string, string>;
    };
    if (!style.computedColor || !style.computedBackgroundColor) continue;

    const background = parseColor(style.computedBackgroundColor);
    const text = parseColor(style.computedColor);
    // An unparsed colour, or a transparent or translucent background (which
    // shows whatever is behind the element, unmeasured), means the real
    // contrast is unknown, so the element is skipped.
    if (!background || !text || background.a < 1) continue;
    const foreground = blend(text, background);

    const large = isLargeText(style.style?.['font-size'], style.style?.['font-weight']);
    const required = large ? 3 : 4.5;
    const ratio = contrastRatio(foreground, background);
    if (ratio >= required) continue;

    const location = parseSourceLocation(element.src);
    if (!location) continue;

    diagnostics.push({
      code: 'a11y/contrast',
      severity: 'warning',
      confidence: 'INFERRED',
      file: location.file,
      range: {
        start: { line: location.line, col: location.col },
        end: { line: location.line, col: location.col + 1 },
      },
      message: `Text contrast ${ratio.toFixed(2)}:1 fails WCAG AA (${required}:1${large ? ' for large text' : ''}) for ${element.tag} at ${element.src}.`,
      fingerprint: `a11y/contrast:${stableSrc(element, context.manifest)}`,
    });
  }

  return { diagnostics };
}

/** Composite a translucent foreground colour over an opaque background. */
function blend(
  fg: { r: number; g: number; b: number; a: number },
  bg: { r: number; g: number; b: number; a: number },
): { r: number; g: number; b: number; a: number } {
  if (fg.a >= 1) return fg;
  const mix = (top: number, bottom: number) => top * fg.a + bottom * (1 - fg.a);
  return { r: mix(fg.r, bg.r), g: mix(fg.g, bg.g), b: mix(fg.b, bg.b), a: 1 };
}

/**
 * Parse an `rgb()`, `rgba()` or hex colour. Returns undefined for anything
 * else (for example `oklch()` from Tailwind v4 or `color-mix()`), so the rule
 * skips the element instead of guessing a colour.
 */
function parseColor(color: string): { r: number; g: number; b: number; a: number } | undefined {
  if (color.trim() === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  const rgbMatch =
    /rgba?\((\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?),\s*(\d+(?:\.\d+)?)(?:,\s*([\d.]+))?\)/.exec(color);
  if (rgbMatch) {
    return {
      r: Number.parseFloat(rgbMatch[1]!),
      g: Number.parseFloat(rgbMatch[2]!),
      b: Number.parseFloat(rgbMatch[3]!),
      a: rgbMatch[4] ? parseFloat(rgbMatch[4]!) : 1,
    };
  }
  const hexMatch = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(color);
  if (hexMatch) {
    return {
      r: parseInt(hexMatch[1]!.slice(0, 2), 16),
      g: parseInt(hexMatch[1]!.slice(2, 4), 16),
      b: parseInt(hexMatch[1]!.slice(4, 6), 16),
      a: hexMatch[2] ? parseInt(hexMatch[2]!, 16) / 255 : 1,
    };
  }
  return undefined;
}

function relativeLuminance({ r, g, b }: { r: number; g: number; b: number }): number {
  const srgb = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  const sr = srgb[0] ?? 0;
  const sg = srgb[1] ?? 0;
  const sb = srgb[2] ?? 0;
  return 0.2126 * sr + 0.7152 * sg + 0.0722 * sb;
}

function contrastRatio(
  fg: { r: number; g: number; b: number; a: number },
  bg: { r: number; g: number; b: number; a: number },
): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/** Run axe-core accessibility checks (lazy-loaded). */
function runAxeCheck(context: RuleContext): RuleResult {
  const { measuredElements } = context;
  const diagnostics: Diagnostic[] = [];

  if (!measuredElements) return { diagnostics };

  for (const element of measuredElements) {
    const violations = (
      element as MeasuredElement & { axeViolations?: Array<{ id: string; message: string }> }
    ).axeViolations;
    if (!violations?.length) continue;

    const location = parseSourceLocation(element.src);
    if (!location) continue;

    for (const violation of violations) {
      diagnostics.push({
        code: 'a11y/axe',
        severity: 'warning',
        confidence: 'INFERRED',
        file: location.file,
        range: {
          start: { line: location.line, col: location.col },
          end: { line: location.line, col: location.col + 1 },
        },
        message: `axe-core: ${violation.id} — ${violation.message} on ${element.tag} at ${element.src}.`,
        fingerprint: `a11y/axe:${stableSrc(element, context.manifest)}:${violation.id}`,
      });
    }
  }

  return { diagnostics };
}

export { computeCascade, type CascadeInput } from './cascade.js';
export { computeImpactGraph, getTokenImpact, getComponentDependencies } from './impact.js';

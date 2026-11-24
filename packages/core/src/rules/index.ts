import type { Manifest } from '../schema/manifest.js';
import type { StyleIndex } from '../schema/styles.js';
import type { ResolvedConfig, RuleSetting } from '../schema/config.js';
import type { Diagnostic } from '../schema/diagnostics.js';
import type { MeasuredElement, Rect } from '../runtime/protocol.js';
import { parseSourceLocation } from '../scanner/containment.js';

export type RuleName =
  | 'token/hardcoded-match'
  | 'token/near-match'
  | 'token/undefined-var'
  | 'layout/proximity'
  | 'style/redundant-rules';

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
];

/**
 * Rules are independent functions over the manifest, style index, and optional
 * measurements. `snoop.config.ts` supplies the default severity; an explicit
 * override from a caller wins. `'off'` always disables a rule.
 */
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
        fingerprint: `layout/proximity:${first.src}:${second.src}:${proximityType}`,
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

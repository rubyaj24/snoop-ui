import type { Manifest } from '../schema/manifest.js';
import type { StyleIndex } from '../schema/styles.js';
import type { ResolvedConfig } from '../schema/config.js';
import type { Diagnostic } from '../schema/diagnostics.js';

export type RuleName =
  | 'token/hardcoded-match'
  | 'token/near-match'
  | 'token/undefined-var'
  | 'layout/proximity'
  | 'style/redundant-rules';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
  top: number;
  left: number;
  right: number;
  bottom: number;
}

export interface MeasuredElement {
  /** `file:line:col` taken from the `data-snoop-src` attribute. */
  src: string;
  tag: string;
  rect: Rect;
}

export interface RuleContext {
  manifest: Manifest;
  styleIndex: StyleIndex;
  config: ResolvedConfig;
  measuredElements: MeasuredElement[];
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

export function createRulesEngine(
  context: RuleContext,
  enabled: Partial<Record<RuleName, boolean>> = {},
): RuleResult {
  const allDiagnostics: Diagnostic[] = [];

  // Hardcoded token match
  if (enabled['token/hardcoded-match'] !== false) {
    allDiagnostics.push(...runHardcodedTokenMatch(context).diagnostics);
  }

  // Near token match
  if (enabled['token/near-match'] !== false) {
    allDiagnostics.push(...runNearTokenMatch(context).diagnostics);
  }

  // Undefined CSS variable
  if (enabled['token/undefined-var'] !== false) {
    allDiagnostics.push(...runUndefinedCssVar(context).diagnostics);
  }

  // Layout proximity
  if (enabled['layout/proximity'] !== false) {
    allDiagnostics.push(...runLayoutProximity(context).diagnostics);
  }

  // Redundant style rules
  if (enabled['style/redundant-rules'] !== false) {
    allDiagnostics.push(...runRedundantRules(context).diagnostics);
  }

  return { diagnostics: allDiagnostics };
}

function runHardcodedTokenMatch(context: RuleContext): RuleResult {
  const { manifest, styleIndex } = context;
  const diagnostics: Diagnostic[] = [];

  const tokenValues = new Map<string, string>(); // value -> token name
  for (const [token, value] of Object.entries(manifest.tokens)) {
    tokenValues.set(normalizeTokenValue(value), token);
  }

  for (const rule of styleIndex.rules) {
    for (const declaration of rule.declarations) {
      if (declaration.property.startsWith('--')) continue;

      if (isLengthOrColor(declaration.value)) {
        const normalized = normalizeTokenValue(declaration.value);
        const token = tokenValues.get(normalized);

        if (token) {
          if (!declaration.value.includes('var(')) {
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
      if (declaration.property.startsWith('--')) continue;

      const parsed = parseLength(declaration.value);
      if (!parsed) continue;

      if (declaration.value.includes('var(')) continue;

      for (const token of tokenLengths) {
        if (parsed.unit !== token.unit) continue;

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
  if (/^(#[0-9a-f]{3,8}|rgb\(|rgba\(|hsl\(|hsla\()/i.test(trimmed)) {
    return true;
  }
  return false;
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

/**
 * Detect CSS rules with identical declaration blocks.
 * Reports when multiple rules define the same styles, suggesting they could be merged.
 */
function runRedundantRules(context: RuleContext): RuleResult {
  const { styleIndex, config } = context;
  const diagnostics: Diagnostic[] = [];

  // Build a map of normalized declaration sets to rule files
  const declarationMap: Map<string, { file: string; declarations: (typeof styleIndex.rules)[0] }> =
    new Map();

  for (const rule of styleIndex.rules) {
    // Normalize declarations: sort by property name, create a key
    const normalizedDecls = rule.declarations
      .map((d) => `${d.property}:${d.value}`)
      .sort()
      .join('||');

    const existing = declarationMap.get(normalizedDecls);
    if (existing) {
      // We have a duplicate - report the second occurrence
      diagnostics.push({
        code: 'style/redundant-rules',
        severity: 'info',
        confidence: 'EXTRACTED',
        file: rule.file,
        range: {
          start: { line: rule.line ?? 0, col: rule.col ?? 0 },
          end: { line: rule.line ?? 0, col: rule.col ?? declaration.value.length },
        },
        message: `Redundant CSS rule at ${rule.file}: similar declarations found at ${existing.file}. Consider merging.`,
        fingerprint: `style/redundant-rules:${rule.file}:${normalizedDecls}`,
      });
    } else {
      declarationMap.set(normalizedDecls, { file: rule.file, declarations: rule.declarations });
    }
  }

  return { diagnostics };
}

/**
 * Check measured elements for proximity issues.
 * Reports when elements are closer than the configured pixel tolerance.
 */
function runLayoutProximity(context: RuleContext): RuleResult {
  const { measuredElements, config } = context;
  const diagnostics: Diagnostic[] = [];
  const tolerance = config.layoutProximity?.px ?? 10; // default 10px tolerance

  // Build a map of element positions for comparison
  const elements: MeasuredElement[] = measuredElements;

  // Compare each pair of elements for horizontal/vertical proximity
  for (let i = 0; i < elements.length; i++) {
    for (let j = i + 1; j < elements.length; j++) {
      const el1 = elements[i];
      const el2 = elements[j];

      // Calculate horizontal overlap/ proximity
      const horizontalDist = Math.abs(el1.rect.left - el2.rect.left);
      const verticalDist = Math.abs(el1.rect.top - el2.rect.top);

      // Check if elements are within tolerance of each other
      if (horizontalDist <= tolerance || verticalDist <= tolerance) {
        // Determine the type of proximity
        const proximityType =
          horizontalDist <= tolerance && verticalDist <= tolerance
            ? 'corner'
            : horizontalDist <= tolerance
              ? 'horizontal'
              : 'vertical';

        diagnostics.push({
          code: 'layout/proximity',
          severity: 'info',
          confidence: 'INFERRED',
          file: el1.src,
          range: {
            start: { line: 0, col: 0 },
            end: { line: 0, col: 0 },
          },
          message: `Elements ${el1.tag} and ${el2.tag} are ${proximityType} proximity (${horizontalDist}px / ${verticalDist}px). Consider adding spacing.`,
          fingerprint: `layout/proximity:${el1.src}:${el2.src}:${horizontalDist}:${verticalDist}`,
        });
      }
    }
  }

  return { diagnostics };
}

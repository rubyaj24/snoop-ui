import type { Manifest } from '../schema/manifest.js';
import type { StyleIndex } from '../schema/styles.js';
import type { ResolvedConfig } from '../schema/config.js';
import type { Diagnostic } from '../schema/diagnostics.js';

export type RuleName = 'token/hardcoded-match' | 'token/near-match' | 'token/undefined-var';

export interface RuleContext {
  manifest: Manifest;
  styleIndex: StyleIndex;
  config: ResolvedConfig;
}

export interface RuleResult {
  diagnostics: Diagnostic[];
}

export type Rule = (context: RuleContext) => RuleResult;

export const RULE_NAMES: RuleName[] = [
  'token/hardcoded-match',
  'token/near-match',
  'token/undefined-var',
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

  return { diagnostics: allDiagnostics };
}

function runHardcodedTokenMatch(context: RuleContext): RuleResult {
  const { manifest, styleIndex } = context;
  const diagnostics: Diagnostic[] = [];

  // We check the style index rules for hardcoded values that match tokens
  // Tokens are CSS custom properties like --space-4: 16px
  // We look for declarations with values that exactly match token values

  const tokenValues = new Map<string, string>(); // value -> token name
  for (const [token, value] of Object.entries(manifest.tokens)) {
    tokenValues.set(normalizeTokenValue(value), token);
  }

  for (const rule of styleIndex.rules) {
    for (const declaration of rule.declarations) {
      // A token definition (--space-4: 16px) is the source of truth, not a use.
      if (declaration.property.startsWith('--')) continue;

      if (isLengthOrColor(declaration.value)) {
        const normalized = normalizeTokenValue(declaration.value);
        const token = tokenValues.get(normalized);

        if (token) {
          // Exact match found - report if the declaration doesn't already use the token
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

  // Build token length map: token name -> { value, unit, numericValue }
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
      if (!parsed) continue;

      // Skip if already using a token
      if (declaration.value.includes('var(')) continue;

      for (const token of tokenLengths) {
        if (parsed.unit !== token.unit) continue;

        // The tolerance is in pixels, so express the gap in pixels. Units with no
        // fixed pixel size (em, vw, ch, ...) cannot be compared this way.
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

  // Collect all defined CSS custom properties from tokens
  const definedTokens = new Set(Object.keys(manifest.tokens));

  // Also collect from style index rules that define custom properties
  for (const rule of styleIndex.rules) {
    for (const declaration of rule.declarations) {
      if (declaration.property.startsWith('--')) {
        definedTokens.add(declaration.property);
      }
    }
  }

  for (const rule of styleIndex.rules) {
    for (const declaration of rule.declarations) {
      // Find var() references in the value
      const varMatches = declaration.value.match(/var\((--[^)]+)\)/g);
      if (!varMatches) continue;

      for (const match of varMatches) {
        const varName = match.slice(4, -1).trim().split(',')[0]?.trim() ?? '';

        if (!definedTokens.has(varName)) {
          // Find closest match using Levenshtein distance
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
  // Check for length units
  if (/^[\d.]+\s*(px|rem|em|ch|ex|vw|vh|vmin|vmax|cm|mm|in|pt|pc)$/i.test(trimmed)) {
    return true;
  }
  // Check for color values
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
      // Only suggest if reasonably close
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
          matrix[i - 1]![j - 1]! + 1, // substitution
          matrix[i]![j - 1]! + 1, // insertion
          matrix[i - 1]![j]! + 1, // deletion
        );
      }
    }
  }

  return matrix[b.length]![a.length]!;
}

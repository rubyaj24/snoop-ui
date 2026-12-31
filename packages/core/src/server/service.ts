import { randomBytes } from 'node:crypto';
import { readFile, access, constants } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  ConfigSchema,
  type ExtractCandidateConfig,
  type ResolvedConfig,
} from '../schema/config.js';
import type { Manifest } from '../schema/manifest.js';
import { MANIFEST_VERSION, STYLE_INDEX_VERSION } from '../schema/version.js';
import type { StyleIndex } from '../schema/styles.js';
import type { DiagnosticsFile } from '../schema/diagnostics.js';
import type { Diagnostic, Baseline } from '../schema/diagnostics.js';
import { applyBaseline } from '../schema/diagnostics.js';
import type { MeasuredElement } from '../runtime/protocol.js';
import { runMeasuredRules } from '../rules/index.js';
import { scanProject, type ScanStats } from '../scanner/index.js';
import { sanitizeMessage } from '../utils/paths.js';

export type ScanStatus = 'idle' | 'scanning' | 'ready' | 'error';

/**
 * Runtime state shared by the HTTP API and the WebSocket bridge. The manifest
 * itself stays deterministic; timestamps and status are transport-only.
 */
export interface ScanSnapshot {
  status: ScanStatus;
  manifest: Manifest;
  diagnostics: DiagnosticsFile;
  /** Diagnostics after baseline filtering (visible issues only). */
  visibleDiagnostics: Diagnostic[];
  /** Count of diagnostics hidden by the baseline. */
  baselinedCount: number;
  stats?: ScanStats;
  error?: string;
  updatedAt: number;
}

export interface ScanServiceOptions {
  cwd: string;
  include?: string[];
  exclude?: string[];
  tokens?: string[];
  extractCandidate?: Partial<ExtractCandidateConfig>;
  /** Resolved config used for rule severity in `getMeasuredDiagnostics`. */
  config?: ResolvedConfig;
  cache?: boolean;
  /** Extra import aliases (string prefix to absolute path), for example from Vite. */
  aliases?: Record<string, string>;
  resolveCssModules?: (files: string[]) => Promise<Record<string, Record<string, string>>>;
  onError?: (error: unknown) => void;
}

export interface ScanService {
  /** Per-session token used by the WebSocket bridge. */
  readonly token: string;
  getSnapshot(): ScanSnapshot;
  getStyles(): StyleIndex;
  getDiagnostics(): DiagnosticsFile;
  /** Get diagnostics with baseline applied (visible issues only). */
  getVisibleDiagnostics(): Diagnostic[];
  /** Count of diagnostics hidden by the baseline. */
  getBaselinedCount(): number;
  /**
   * Run only the measured rules over elements measured on one route. Pure
   * compute: nothing is written to disk or merged into the manifest.
   */
  getMeasuredDiagnostics(elements: MeasuredElement[]): Diagnostic[];
  refresh(): Promise<ScanSnapshot>;
  subscribe(listener: (snapshot: ScanSnapshot) => void): () => void;
  dispose(): void;
}

export function emptyManifest(): Manifest {
  return {
    version: MANIFEST_VERSION,
    tokens: {},
    nodes: [],
    edges: [],
    errors: [],
    usageMap: {},
    usageSites: [],
    deadComponents: [],
    unusedExports: [],
    jsxBlocks: [],
    cascade: [],
    impactGraph: {
      tokenToRules: {},
      ruleToComponents: {},
      componentToTokens: {},
      circularTokens: [],
      unusedTokens: [],
    },
  };
}

export function emptyStyleIndex(): StyleIndex {
  return {
    version: STYLE_INDEX_VERSION,
    tokens: {},
    rules: [],
    inlineStyles: [],
    tailwind: false,
    errors: [],
  };
}

export function emptyDiagnostics(): DiagnosticsFile {
  return {
    version: 1,
    diagnostics: [],
  };
}

async function loadBaseline(cwd: string, baselinePath: string): Promise<Baseline> {
  const absolutePath = resolve(cwd, baselinePath);
  try {
    await access(absolutePath, constants.F_OK);
    const content = await readFile(absolutePath, 'utf8');
    const parsed = JSON.parse(content);
    // Validate with schema
    const { BaselineSchema } = await import('../schema/diagnostics.js');
    return BaselineSchema.parse(parsed);
  } catch {
    // Baseline file doesn't exist or is invalid; return empty baseline
    return { version: 1, fingerprints: [], updatedAt: undefined };
  }
}

export function createScanService(options: ScanServiceOptions): ScanService {
  const token = randomBytes(24).toString('hex');
  const listeners = new Set<(snapshot: ScanSnapshot) => void>();

  const config = options.config ?? ConfigSchema.parse({});
  const baselinePath = config.baseline ?? '.snoop/baseline.json';

  let snapshot: ScanSnapshot = {
    status: 'idle',
    manifest: emptyManifest(),
    diagnostics: emptyDiagnostics(),
    visibleDiagnostics: [],
    baselinedCount: 0,
    updatedAt: Date.now(),
  };
  let styles = emptyStyleIndex();
  let diagnostics = emptyDiagnostics();
  let running: Promise<ScanSnapshot> | undefined;
  let queued = false;
  let disposed = false;

  function emit(): void {
    for (const listener of listeners) {
      try {
        listener(snapshot);
      } catch {
        // A broken transport must not stop the scanner or other subscribers.
      }
    }
  }

  function update(next: ScanSnapshot): void {
    snapshot = next;
    emit();
  }

  async function run(): Promise<ScanSnapshot> {
    if (disposed) {
      return snapshot;
    }

    if (running) {
      queued = true;
      return running;
    }

    update({
      status: 'scanning',
      manifest: snapshot.manifest,
      diagnostics: snapshot.diagnostics,
      visibleDiagnostics: snapshot.visibleDiagnostics,
      baselinedCount: snapshot.baselinedCount,
      ...(snapshot.stats ? { stats: snapshot.stats } : {}),
      updatedAt: Date.now(),
    });

    running = (async () => {
      try {
        const {
          manifest,
          stats,
          styles: nextStyles,
          diagnostics: nextDiagnostics,
        } = await scanProject({
          cwd: options.cwd,
          ...(options.include ? { include: options.include } : {}),
          ...(options.exclude ? { exclude: options.exclude } : {}),
          ...(options.tokens ? { tokens: options.tokens } : {}),
          ...(options.extractCandidate ? { extractCandidate: options.extractCandidate } : {}),
          ...(options.config ? { rules: options.config.rules } : {}),
          ...(options.resolveCssModules ? { resolveCssModules: options.resolveCssModules } : {}),
          ...(options.cache !== undefined ? { cache: options.cache } : {}),
          ...(options.aliases ? { aliases: options.aliases } : {}),
        });

        styles = nextStyles;
        diagnostics = nextDiagnostics;

        // Load and apply baseline
        const baseline = await loadBaseline(options.cwd, baselinePath);
        const { visible, baselinedCount } = applyBaseline(diagnostics, baseline);

        update({
          status: 'ready',
          manifest,
          diagnostics,
          visibleDiagnostics: visible,
          baselinedCount,
          stats,
          updatedAt: Date.now(),
        });
      } catch (error) {
        const message = sanitizeMessage(
          error instanceof Error ? error.message : 'Scan failed',
          options.cwd,
        );

        update({
          status: 'error',
          manifest: snapshot.manifest,
          diagnostics: snapshot.diagnostics,
          visibleDiagnostics: snapshot.visibleDiagnostics,
          baselinedCount: snapshot.baselinedCount,
          ...(snapshot.stats ? { stats: snapshot.stats } : {}),
          error: message,
          updatedAt: Date.now(),
        });
        options.onError?.(error);
      } finally {
        running = undefined;

        if (queued && !disposed) {
          queued = false;
          void run();
        }
      }

      return snapshot;
    })();

    return running;
  }

  return {
    token,
    getSnapshot: () => snapshot,
    getStyles: () => styles,
    getDiagnostics: () => diagnostics,
    getVisibleDiagnostics: () => snapshot.visibleDiagnostics,
    getBaselinedCount: () => snapshot.baselinedCount,
    getMeasuredDiagnostics: (elements) =>
      runMeasuredRules({
        manifest: snapshot.manifest,
        styleIndex: styles,
        config: options.config ?? ConfigSchema.parse({}),
        measuredElements: elements,
      }).diagnostics,
    refresh: run,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      disposed = true;
      listeners.clear();
    },
  };
}

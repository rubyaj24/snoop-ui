import { randomBytes } from 'node:crypto';
import type { Manifest } from '../schema/manifest.js';
import { MANIFEST_VERSION } from '../schema/version.js';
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
  stats?: ScanStats;
  error?: string;
  updatedAt: number;
}

export interface ScanServiceOptions {
  cwd: string;
  include?: string[];
  exclude?: string[];
  cache?: boolean;
  onError?: (error: unknown) => void;
}

export interface ScanService {
  /** Per-session token used by the WebSocket bridge. */
  readonly token: string;
  getSnapshot(): ScanSnapshot;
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
  };
}

export function createScanService(options: ScanServiceOptions): ScanService {
  const token = randomBytes(24).toString('hex');
  const listeners = new Set<(snapshot: ScanSnapshot) => void>();

  let snapshot: ScanSnapshot = {
    status: 'idle',
    manifest: emptyManifest(),
    updatedAt: Date.now(),
  };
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
      ...(snapshot.stats ? { stats: snapshot.stats } : {}),
      updatedAt: Date.now(),
    });

    running = (async () => {
      try {
        const { manifest, stats } = await scanProject({
          cwd: options.cwd,
          ...(options.include ? { include: options.include } : {}),
          ...(options.exclude ? { exclude: options.exclude } : {}),
          ...(options.cache !== undefined ? { cache: options.cache } : {}),
        });

        update({
          status: 'ready',
          manifest,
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

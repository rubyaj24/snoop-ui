import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { glob } from 'tinyglobby';
import { ConfigSchema } from '../schema/config.js';
import {
  ManifestSchema,
  sortManifest,
  type ComponentNode,
  type Edge,
  type Manifest,
  type ScanError,
} from '../schema/manifest.js';
import { MANIFEST_VERSION } from '../schema/version.js';
import { scanStyles } from '../styles/scan.js';
import type { StyleIndex } from '../schema/styles.js';
import { createRulesEngine } from '../rules/index.js';
import {
  DiagnosticsFileSchema,
  sortDiagnostics,
  type DiagnosticsFile,
} from '../schema/diagnostics.js';
import { mapLimit } from '../utils/async.js';
import { ALWAYS_IGNORED } from '../utils/globs.js';
import { sanitizeMessage, toPosixPath } from '../utils/paths.js';
import { analyzeFile } from './analyze.js';
import { createImportResolver } from './resolve.js';
import {
  SCANNER_CACHE_VERSION,
  ScannerCacheSchema,
  type ComponentAnalysis,
  type FileAnalysis,
  type ScannerCache,
} from './types.js';

const CACHE_PATH = '.snoop/cache/scanner.v2.json';
const READ_CONCURRENCY = 8;

export interface ScanProjectOptions {
  cwd?: string;
  include?: string[];
  exclude?: string[];
  /** Extra CSS token files from `snoop.config.ts`. */
  tokens?: string[];
  /** Cache parsed files by content hash. Enabled by default. */
  cache?: boolean;
  /** Resolve Vite CSS Modules class names. The dev plugin supplies this. */
  resolveCssModules?: (files: string[]) => Promise<Record<string, Record<string, string>>>;
}

export interface ScanStats {
  files: number;
  parsedFiles: number;
  cachedFiles: number;
  components: number;
  edges: number;
  errors: number;
}

export interface ScanResult {
  manifest: Manifest;
  styles: StyleIndex;
  diagnostics: DiagnosticsFile;
  stats: ScanStats;
}

interface FileScanResult {
  analysis?: FileAnalysis;
  error?: ScanError;
  cached: boolean;
  parsed: boolean;
}

/**
 * Scan a project and return a deterministic manifest. Failures are per file:
 * a broken file becomes an entry in `manifest.errors` and never stops the scan.
 */
export async function scanProject(options: ScanProjectOptions = {}): Promise<ScanResult> {
  const cwd = resolve(options.cwd ?? process.cwd());
  const defaults = ConfigSchema.parse({});
  const include = options.include ?? defaults.include;
  const exclude = options.exclude ?? defaults.exclude;
  const useCache = options.cache !== false;
  const cachePath = resolve(cwd, CACHE_PATH);

  const discovered = await glob(include, {
    cwd,
    ignore: [...exclude, ...ALWAYS_IGNORED],
    absolute: false,
    onlyFiles: true,
    dot: false,
  });
  const files = [...new Set(discovered.map(toPosixPath))].sort(compare);
  const fileSet = new Set(files);
  const cache = useCache ? await readCache(cachePath) : undefined;

  const results = await mapLimit<string, FileScanResult>(files, READ_CONCURRENCY, async (file) => {
    const absolutePath = resolve(cwd, file);
    let source: string;

    try {
      source = await readFile(absolutePath, 'utf8');
    } catch (error) {
      return {
        error: {
          code: 'scan/read',
          file,
          message: sanitizeMessage(
            error instanceof Error ? error.message : 'Could not read file',
            cwd,
          ),
        } satisfies ScanError,
        cached: false,
        parsed: false,
      };
    }

    const hash = hashSource(source);
    const cached = cache?.files[file];

    if (cached && cached.hash === hash) {
      return { analysis: cached, cached: true, parsed: false };
    }

    const analyzed = analyzeFile({
      absolutePath,
      cwd,
      file,
      hash,
      source,
    });

    return {
      ...(analyzed.analysis ? { analysis: analyzed.analysis } : {}),
      ...(analyzed.error ? { error: analyzed.error } : {}),
      cached: false,
      parsed: true,
    };
  });

  const analyses = results.flatMap((result) => (result.analysis ? [result.analysis] : []));
  const errors = results.flatMap((result) => (result.error ? [result.error] : []));

  if (useCache) {
    await writeCache(cachePath, analyses);
  }

  const componentIds = new Map<ComponentAnalysis, string>();
  const componentsByFile = new Map<string, ComponentAnalysis[]>();
  const nodes: ComponentNode[] = [];
  const usedIds = new Set<string>();

  for (const analysis of [...analyses].sort((a, b) => compare(a.file, b.file))) {
    componentsByFile.set(analysis.file, analysis.components);

    for (const component of analysis.components) {
      const id = uniqueId(`cmp:${analysis.file}#${component.name}`, usedIds);
      const exportName = component.exportNames.includes('default')
        ? 'default'
        : component.exportNames[0];

      componentIds.set(component, id);
      nodes.push({
        id,
        kind: 'component',
        name: component.name,
        file: analysis.file,
        ...(exportName ? { exportName } : {}),
        loc: component.loc,
        props: component.props,
      });
    }
  }

  const edges = new Map<string, Edge>();
  const addEdge = (
    from: string | undefined,
    to: string | undefined,
    relation: Edge['relation'],
    confidence: Edge['confidence'],
  ) => {
    if (!from || !to) {
      return;
    }

    const key = `${from}\u0000${to}\u0000${relation}`;
    if (!edges.has(key)) {
      edges.set(key, { from, to, relation, confidence });
    }
  };

  const resolveImport = createImportResolver(cwd, fileSet);

  for (const analysis of analyses) {
    const components = analysis.components;
    const importTargets = new Map<string, ComponentAnalysis>();
    const namespaceTargets = new Map<string, ComponentAnalysis[]>();

    for (const binding of analysis.imports) {
      const targetFile = resolveImport(analysis.file, binding.source);
      if (!targetFile) {
        continue;
      }

      const targetComponents = componentsByFile.get(targetFile) ?? [];

      if (binding.imported === '*') {
        namespaceTargets.set(binding.local, targetComponents);
        continue;
      }

      const target = selectComponent(targetComponents, binding.imported);
      if (target) {
        importTargets.set(binding.local, target);
      }
    }

    for (const usage of analysis.usages) {
      const source = containingComponent(components, usage.start);
      if (!source) {
        continue;
      }

      let target: ComponentAnalysis | undefined;

      if (usage.member) {
        const namespace = namespaceTargets.get(usage.local);
        if (namespace) {
          target = selectComponent(namespace, usage.member);
        }
      } else {
        target =
          components.find((component) => component.name === usage.local) ??
          importTargets.get(usage.local);
      }

      addEdge(
        componentIds.get(source),
        target ? componentIds.get(target) : undefined,
        'renders',
        'EXTRACTED',
      );
    }

    // A single-component module makes a file-level import a meaningful,
    // extracted edge. Multi-component modules rely on JSX usage instead of
    // guessing which sibling imported the dependency.
    if (components.length === 1) {
      const source = components[0];
      if (!source) {
        continue;
      }

      for (const target of new Set(importTargets.values())) {
        if (target === source) {
          continue;
        }

        const fromId = componentIds.get(source);
        const toId = componentIds.get(target);
        if (!fromId || !toId || hasEdgeBetween(edges, fromId, toId)) {
          continue;
        }

        addEdge(fromId, toId, 'imports', 'EXTRACTED');
      }
    }
  }

  const styles = await scanStyles({
    cwd,
    ...(options.tokens ? { tokenFiles: options.tokens } : {}),
    exclude,
    inlineStyles: analyses.flatMap((analysis) => analysis.inlineStyles),
    ...(options.resolveCssModules ? { resolveCssModules: options.resolveCssModules } : {}),
  });

  const manifest = ManifestSchema.parse(
    sortManifest({
      version: MANIFEST_VERSION,
      tokens: styles.tokens,
      nodes,
      edges: [...edges.values()],
      errors,
    }),
  );

  // Run rules to generate diagnostics
  const config = ConfigSchema.parse({
    include,
    exclude,
    ...(options.tokens ? { tokens: options.tokens } : {}),
  });
  const rulesResult = createRulesEngine({ manifest, styleIndex: styles, config });
  const diagnostics = DiagnosticsFileSchema.parse(
    sortDiagnostics({
      version: 1,
      diagnostics: rulesResult.diagnostics,
    }),
  );

  return {
    manifest,
    styles,
    diagnostics,
    stats: {
      files: files.length,
      parsedFiles: results.filter((result) => result.parsed).length,
      cachedFiles: results.filter((result) => result.cached).length,
      components: nodes.length,
      edges: edges.size,
      errors: errors.length,
    },
  };
}

export async function writeManifest(outPath: string, manifest: Manifest): Promise<void> {
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

function selectComponent(
  components: readonly ComponentAnalysis[],
  imported: string,
): ComponentAnalysis | undefined {
  return (
    components.find((component) => component.exportNames.includes(imported)) ??
    components.find((component) => component.name === imported)
  );
}

function containingComponent(
  components: readonly ComponentAnalysis[],
  start: number,
): ComponentAnalysis | undefined {
  let best: ComponentAnalysis | undefined;

  for (const component of components) {
    if (start < component.start || start >= component.end) {
      continue;
    }

    if (!best || component.end - component.start < best.end - best.start) {
      best = component;
    }
  }

  return best;
}

function hasEdgeBetween(edges: Map<string, Edge>, from: string, to: string): boolean {
  const prefix = `${from}\u0000${to}\u0000`;
  for (const key of edges.keys()) {
    if (key.startsWith(prefix)) {
      return true;
    }
  }
  return false;
}

function uniqueId(candidate: string, used: Set<string>): string {
  if (!used.has(candidate)) {
    used.add(candidate);
    return candidate;
  }

  let counter = 2;
  while (used.has(`${candidate}~${counter}`)) {
    counter += 1;
  }

  const unique = `${candidate}~${counter}`;
  used.add(unique);
  return unique;
}

async function readCache(path: string): Promise<ScannerCache | undefined> {
  try {
    const raw = await readFile(path, 'utf8');
    const parsed = ScannerCacheSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

async function writeCache(path: string, analyses: readonly FileAnalysis[]): Promise<void> {
  try {
    await mkdir(dirname(path), { recursive: true });

    const files: Record<string, FileAnalysis> = {};
    for (const analysis of [...analyses].sort((a, b) => compare(a.file, b.file))) {
      files[analysis.file] = analysis;
    }

    const payload: ScannerCache = {
      version: SCANNER_CACHE_VERSION,
      files,
    };
    const temporaryPath = `${path}.tmp`;

    await writeFile(temporaryPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    await rename(temporaryPath, path);
  } catch {
    // The cache is an optimization. A read-only or full disk must not fail a scan.
  }
}

function hashSource(source: string): string {
  return createHash('sha256').update(source).digest('hex');
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

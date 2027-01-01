import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { glob } from 'tinyglobby';
import {
  ConfigSchema,
  type ExtractCandidateConfig,
  type ResolvedConfig,
} from '../schema/config.js';
import {
  ManifestSchema,
  sortManifest,
  type ComponentNode,
  type Edge,
  type Manifest,
  type ScanError,
  type UsageSite,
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
import { ALWAYS_IGNORED, matchesAnyGlob } from '../utils/globs.js';
import { relativePosix, sanitizeMessage, toPosixPath } from '../utils/paths.js';
import { analyzeFile } from './analyze.js';
import { createImportResolver } from './resolve.js';
import {
  analyzeStoryFile,
  findStoryFiles,
  linkStoryFile,
  readReExports,
  readStorybookConfig,
} from './stories.js';
import type { StorybookInfo } from '../schema/stories.js';
import { loadTsconfigPaths } from './tsconfig-paths.js';
import {
  SCANNER_CACHE_VERSION,
  ScannerCacheSchema,
  type StoryFileAnalysis,
  type ComponentAnalysis,
  type FileAnalysis,
  type ReExport,
  type ScannerCache,
} from './types.js';

const CACHE_PATH = '.snoop/cache/scanner.v6.json';
const READ_CONCURRENCY = 8;

export interface ScanProjectOptions {
  cwd?: string;
  include?: string[];
  exclude?: string[];
  /** Extra CSS token files from `snoop.config.ts`. */
  tokens?: string[];
  /** `extractCandidate` thresholds and page globs from `snoop.config.ts`. */
  extractCandidate?: Partial<ExtractCandidateConfig>;
  /** Rule severities and `'off'` switches from `snoop.config.ts`. */
  rules?: Partial<ResolvedConfig['rules']>;
  /** Extra import aliases (string prefix to absolute path), for example from Vite. */
  aliases?: Record<string, string>;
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

  const storyAnalyses = await analyzeStories({ cwd, cache, errors });

  if (useCache) {
    await writeCache(cachePath, analyses, storyAnalyses);
  }

  const componentIds = new Map<ComponentAnalysis, string>();
  const componentsByFile = new Map<string, ComponentAnalysis[]>();
  const nodes: ComponentNode[] = [];
  const usedIds = new Set<string>();

  // Re-exports per file, used to follow barrels from an import to its component.
  const reExportsByFile = new Map<string, ReExport[]>();
  for (const analysis of analyses) {
    if (analysis.reExports.length > 0) {
      reExportsByFile.set(analysis.file, analysis.reExports);
    }
  }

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
        ...(component.isolationNeeds.length > 0 || component.isolationLimitation
          ? {
              isolation: {
                needs: component.isolationNeeds,
                ...(component.isolationLimitation
                  ? { limitation: component.isolationLimitation }
                  : {}),
              },
            }
          : {}),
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

  const usageSites: UsageSite[] = [];

  // An `extends` that points at no file silently drops the aliases it defines,
  // so imports through them would look unresolved. Say so, once per entry.
  for (const missing of loadTsconfigPaths(cwd).unresolved) {
    errors.push({
      code: 'tsconfig/extends',
      file: relativePosix(cwd, missing.file),
      message: `"extends": "${missing.extends}" does not resolve to a file, so path aliases it defines are ignored. Install the package or fix the path.`,
    });
  }

  const resolveImport = createImportResolver(cwd, fileSet, {
    ...(options.aliases ? { aliases: options.aliases } : {}),
  });

  // Export names imported from each file, including every barrel on the way.
  const importedExportNames = new Map<string, Set<string>>();
  // Files whose exports are all treated as used (an unanalysable `import * as`).
  const allUsedFiles = new Set<string>();
  // Components re-exported by some barrel.
  const reExportedComponents = new Set<ComponentAnalysis>();
  // Components referenced without a JSX parent: entry points, lazy targets, route tables.
  const referenced = new Set<ComponentAnalysis>();

  const markImported = (file: string, name: string) => {
    const names = importedExportNames.get(file) ?? new Set<string>();
    names.add(name);
    importedExportNames.set(file, names);
  };

  /**
   * Follow `exportName` of `file` through named, aliased, and star re-exports.
   * `visited` holds `file:export` pairs so a re-export cycle ends instead of looping.
   */
  const resolveExport = (
    file: string,
    exportName: string,
    visited: Set<string> = new Set(),
    trail: Array<{ file: string; name: string }> = [],
    tracker?: { ambiguous: boolean },
  ): { component: ComponentAnalysis; file: string; trail: typeof trail } | null => {
    const key = `${file}\u0000${exportName}`;
    if (visited.has(key)) {
      return null;
    }
    visited.add(key);
    const here = [...trail, { file, name: exportName }];

    const target = selectComponent(componentsByFile.get(file) ?? [], exportName);
    if (target) {
      return { component: target, file, trail: here };
    }

    const fileReExports = reExportsByFile.get(file) ?? [];
    for (const reExport of fileReExports) {
      if (reExport.exported !== exportName) {
        continue;
      }
      const sourceFile = resolveImport(file, reExport.source);
      const found = sourceFile
        ? resolveExport(sourceFile, reExport.local, visited, here, tracker)
        : null;
      if (found) {
        return found;
      }
    }

    // `export *` never re-exports `default`.
    if (exportName !== 'default') {
      const starFound: Array<NonNullable<ReturnType<typeof resolveExport>>> = [];
      for (const reExport of fileReExports) {
        if (reExport.exported !== '*') {
          continue;
        }
        const sourceFile = resolveImport(file, reExport.source);
        // With a tracker every star is followed on its own path, so two
        // barrels exporting the same name are seen as the conflict they are.
        const found = sourceFile
          ? resolveExport(
              sourceFile,
              exportName,
              tracker ? new Set(visited) : visited,
              here,
              tracker,
            )
          : null;
        if (found) {
          if (!tracker) {
            return found;
          }
          starFound.push(found);
        }
      }
      if (starFound.length > 0) {
        if (new Set(starFound.map((entry) => entry.component)).size > 1) {
          if (tracker) tracker.ambiguous = true;
          return null;
        }
        return starFound[0] ?? null;
      }
    }

    return null;
  };

  // Story files often import through a barrel the component scan skipped
  // (`src/ui/index.ts` next to `.tsx` components). Follow its re-exports the
  // same way, reading only files that exist inside the project.
  const resolveAnyFile = createImportResolver(
    cwd,
    {
      has: (file: string) => !file.startsWith('../') && !file.includes('node_modules/'),
    } as Set<string>,
    { ...(options.aliases ? { aliases: options.aliases } : {}) },
  );
  const barrelReExports = new Map<string, ReExport[]>();
  const resolveThroughUnscannedBarrel = (
    fromFile: string,
    binding: { source: string; imported: string },
  ) => {
    const visit = (
      from: string,
      source: string,
      exportName: string,
      visited: Set<string>,
      depth: number,
      tracker: { ambiguous: boolean },
    ): ReturnType<typeof resolveExport> => {
      const target = resolveAnyFile(from, source);
      if (!target || depth > 8) return null;
      if (fileSet.has(target)) {
        return resolveExport(target, exportName, new Set(), [], tracker);
      }
      const key = `${target}\u0000${exportName}`;
      if (visited.has(key)) return null;
      visited.add(key);
      let list = barrelReExports.get(target);
      if (!list) {
        list = readReExports(cwd, target);
        barrelReExports.set(target, list);
      }
      for (const reExport of list) {
        if (reExport.exported !== exportName) continue;
        const found = visit(target, reExport.source, reExport.local, visited, depth + 1, tracker);
        if (found) return found;
      }
      if (exportName !== 'default') {
        const starFound: Array<NonNullable<ReturnType<typeof resolveExport>>> = [];
        for (const reExport of list) {
          if (reExport.exported !== '*') continue;
          const found = visit(
            target,
            reExport.source,
            exportName,
            new Set(visited),
            depth + 1,
            tracker,
          );
          if (found) starFound.push(found);
        }
        if (starFound.length > 0) {
          if (new Set(starFound.map((entry) => entry.component)).size > 1) {
            tracker.ambiguous = true;
            return null;
          }
          return starFound[0] ?? null;
        }
      }
      return null;
    };
    return visit(fromFile, binding.source, binding.imported, new Set(), 0, { ambiguous: false });
  };

  const resolveBinding = (targetFile: string, imported: string) => {
    const resolved = resolveExport(targetFile, imported);
    if (resolved) {
      for (const hop of resolved.trail) {
        markImported(hop.file, hop.name);
      }
      // The component may be exported under several names; they share one use.
      for (const name of resolved.component.exportNames) {
        markImported(resolved.file, name);
      }
    } else {
      markImported(targetFile, imported);
    }
    return resolved;
  };

  const markAllUsed = (file: string, seen: Set<string> = new Set()) => {
    if (seen.has(file)) {
      return;
    }
    seen.add(file);
    allUsedFiles.add(file);
    for (const reExport of reExportsByFile.get(file) ?? []) {
      const sourceFile = resolveImport(file, reExport.source);
      if (sourceFile) {
        markAllUsed(sourceFile, seen);
      }
    }
  };

  for (const analysis of analyses) {
    for (const reExport of analysis.reExports) {
      const sourceFile = resolveImport(analysis.file, reExport.source);
      if (!sourceFile) {
        continue;
      }
      if (reExport.exported === '*') {
        for (const file of collectStarFiles(sourceFile, reExportsByFile, resolveImport)) {
          for (const component of componentsByFile.get(file) ?? []) {
            reExportedComponents.add(component);
          }
        }
        continue;
      }
      const resolved = resolveExport(sourceFile, reExport.local);
      if (resolved) {
        reExportedComponents.add(resolved.component);
      }
    }
  }

  for (const analysis of analyses) {
    const components = analysis.components;
    const importTargets = new Map<string, ComponentAnalysis>();
    const namespaceFiles = new Map<string, string>();

    for (const binding of analysis.imports) {
      const targetFile = resolveImport(analysis.file, binding.source);
      if (!targetFile) {
        continue;
      }

      if (binding.imported === '*') {
        namespaceFiles.set(binding.local, targetFile);
        continue;
      }

      const resolved = resolveBinding(targetFile, binding.imported);
      if (resolved) {
        importTargets.set(binding.local, resolved.component);
      }
    }

    // `import * as UI` is used through `UI.Button`. With no JSX member use the
    // namespace may be passed around, so every export of the file counts as used.
    for (const [local, targetFile] of namespaceFiles) {
      if (!analysis.usages.some((usage) => usage.local === local && usage.member)) {
        markAllUsed(targetFile);
      }
    }

    for (const dynamicSource of analysis.dynamicImports) {
      const targetFile = resolveImport(analysis.file, dynamicSource);
      if (!targetFile) {
        continue;
      }
      markAllUsed(targetFile);
      for (const component of componentsByFile.get(targetFile) ?? []) {
        referenced.add(component);
      }
    }

    for (const name of analysis.references) {
      const target =
        components.find((component) => component.name === name) ?? importTargets.get(name);
      if (target) {
        referenced.add(target);
      }
    }

    for (const usage of analysis.usages) {
      const source = containingComponent(components, usage.start);

      let target: ComponentAnalysis | undefined;

      if (usage.member) {
        const namespaceFile = namespaceFiles.get(usage.local);
        if (namespaceFile) {
          target = resolveBinding(namespaceFile, usage.member)?.component;
        }
      } else {
        target =
          components.find((component) => component.name === usage.local) ??
          importTargets.get(usage.local);
      }

      if (target) {
        const targetId = componentIds.get(target);
        if (targetId) {
          usageSites.push({
            target: targetId,
            from: (source && componentIds.get(source)) ?? null,
            file: analysis.file,
            line: usage.loc.start.line,
            col: usage.loc.start.col,
            props: usage.props,
            spread: usage.spread,
          });
        }
      }

      if (!source) {
        // Rendered outside any component: `createRoot(...).render(<App />)`, route tables.
        if (target) {
          referenced.add(target);
        }
        continue;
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

  // Compute usageMap: for each component, list all components that render it (transitive).
  // A component rendering itself does not make it used.
  const usageMap: Record<string, string[]> = {};
  const reverseRenders = new Map<string, Set<string>>();
  for (const edge of edges.values()) {
    if (edge.relation === 'renders' && edge.from !== edge.to) {
      const targets = reverseRenders.get(edge.to) ?? new Set();
      targets.add(edge.from);
      reverseRenders.set(edge.to, targets);
    }
  }

  for (const node of nodes) {
    const visited = new Set<string>();
    const queue = [node.id];
    const renderers = new Set<string>();

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (visited.has(current)) continue;
      visited.add(current);

      for (const parent of reverseRenders.get(current) ?? []) {
        if (!visited.has(parent)) {
          renderers.add(parent);
          queue.push(parent);
        }
      }
    }

    if (renderers.size > 0) {
      usageMap[node.id] = [...renderers].sort(compare);
    }
  }

  // Compute deadComponents: exported components nothing renders or references.
  // Entry points are exempt: `App`, components in page files and `main.*`, anything
  // rendered outside a component, lazy-imported, or passed as a value.

  const config = ConfigSchema.parse({
    include,
    exclude,
    ...(options.tokens ? { tokens: options.tokens } : {}),
    ...(options.extractCandidate ? { extractCandidate: options.extractCandidate } : {}),
    ...(options.rules ? { rules: options.rules } : {}),
  });
  const pageGlobs = config.extractCandidate.pageGlobs;

  const nodeComponents = new Map<string, ComponentAnalysis>();
  for (const [component, id] of componentIds) {
    nodeComponents.set(id, component);
  }

  const deadComponents: Array<{
    id: string;
    name: string;
    file: string;
    exportName?: string;
  }> = [];

  for (const node of nodes) {
    const component = nodeComponents.get(node.id);
    if (
      !node.exportName ||
      node.name === 'App' ||
      (usageMap[node.id]?.length ?? 0) > 0 ||
      (component && referenced.has(component)) ||
      isEntryFile(node.file, pageGlobs)
    ) {
      continue;
    }

    deadComponents.push({
      id: node.id,
      name: node.name,
      file: node.file,
      exportName: node.exportName,
    });
  }

  // Compute unused exports: exported components no file imports under any of their names.
  // `re-export` means a barrel forwards it but nobody consumes it; `barrel-file` means the
  // component lives in a file that itself re-exports others.
  const unusedExports: Array<{
    file: string;
    exportName: string;
    reason: 'barrel-file' | 're-export' | 'unused';
  }> = [];

  for (const node of nodes) {
    const component = nodeComponents.get(node.id);
    if (!node.exportName || !component || node.name === 'App') {
      continue;
    }

    const importedNames = importedExportNames.get(node.file);
    const isImported =
      allUsedFiles.has(node.file) ||
      component.exportNames.some((name) => importedNames?.has(name)) ||
      referenced.has(component) ||
      isEntryFile(node.file, pageGlobs);

    if (!isImported) {
      unusedExports.push({
        file: node.file,
        exportName: node.exportName,
        reason: reExportsByFile.has(node.file)
          ? 'barrel-file'
          : reExportedComponents.has(component)
            ? 're-export'
            : 'unused',
      });
    }
  }

  const styles = await scanStyles({
    cwd,
    ...(options.tokens ? { tokenFiles: options.tokens } : {}),
    exclude,
    inlineStyles: analyses.flatMap((analysis) => analysis.inlineStyles),
    ...(options.resolveCssModules ? { resolveCssModules: options.resolveCssModules } : {}),
  });

  const jsxBlocks = analyses.flatMap((analysis) => {
    const isPage = matchesAnyGlob(analysis.file, pageGlobs);
    const fileComponents = componentsByFile.get(analysis.file) ?? [];

    // Record blocks against fixed floors, not the rule's thresholds, so changing
    // `extractCandidate` thresholds never changes the manifest. The floors are
    // the smallest defaults; thresholds below them act as the floor.
    // `componentNodes` keeps the full total.
    const candidates = analysis.jsxBlocks.filter(
      (block) =>
        block.nodes >= JSX_BLOCK_MIN_NODES ||
        (isPage && block.textNodes >= JSX_BLOCK_MIN_TEXT_NODES),
    );

    return candidates.map(({ start: _start, end: _end, component, ...block }) => {
      const owner = component
        ? fileComponents.find((candidate) => candidate.name === component)
        : undefined;

      return {
        file: analysis.file,
        ...block,
        component: (owner && componentIds.get(owner)) ?? null,
        isPage,
      };
    });
  });

  const storybook = await discoverStorybook({
    cwd,
    analyses: storyAnalyses.analyses,
    config: storyAnalyses.config,
    nodes,
    resolveComponent: (storyFile, binding) => {
      const target = resolveImport(storyFile, binding.source);
      const resolved = target
        ? resolveExport(target, binding.imported, new Set(), [], { ambiguous: false })
        : resolveThroughUnscannedBarrel(storyFile, binding);
      return resolved ? componentIds.get(resolved.component) : undefined;
    },
  });

  const manifest = ManifestSchema.parse(
    sortManifest({
      version: MANIFEST_VERSION,
      tokens: styles.tokens,
      nodes,
      edges: [...edges.values()],
      errors,
      usageMap,
      usageSites,
      deadComponents,
      unusedExports,
      jsxBlocks,
      ...(storybook ? { storybook } : {}),
      cascade: [],
      impactGraph: {
        tokenToRules: {},
        ruleToComponents: {},
        componentToTokens: {},
        circularTokens: [],
        unusedTokens: [],
      },
    }),
  );

  // Run rules to generate diagnostics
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

/** Smallest JSX block the manifest records, in elements (default `minRepeatNodes`). */
export const JSX_BLOCK_MIN_NODES = 6;
/** Smallest page block the manifest records, in text nodes (default `minTextNodes`). */
export const JSX_BLOCK_MIN_TEXT_NODES = 5;

function isEntryFile(file: string, pageGlobs: readonly string[]): boolean {
  return /(^|\/)main\.(tsx?|jsx?)$/.test(file) || matchesAnyGlob(file, pageGlobs);
}

/** `file` plus every file reachable from it through `export *`. */
function collectStarFiles(
  file: string,
  reExportsByFile: ReadonlyMap<string, readonly ReExport[]>,
  resolveImport: (from: string, specifier: string) => string | undefined | null,
  seen: Set<string> = new Set(),
): string[] {
  if (seen.has(file)) {
    return [];
  }
  seen.add(file);
  const files = [file];
  for (const reExport of reExportsByFile.get(file) ?? []) {
    if (reExport.exported !== '*') {
      continue;
    }
    const sourceFile = resolveImport(file, reExport.source);
    if (sourceFile) {
      files.push(...collectStarFiles(sourceFile, reExportsByFile, resolveImport, seen));
    }
  }
  return files;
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

async function writeCache(
  path: string,
  analyses: readonly FileAnalysis[],
  stories: { analyses: readonly StoryFileAnalysis[] },
): Promise<void> {
  try {
    await mkdir(dirname(path), { recursive: true });

    const files: Record<string, FileAnalysis> = {};
    for (const analysis of [...analyses].sort((a, b) => compare(a.file, b.file))) {
      files[analysis.file] = analysis;
    }

    const payload: ScannerCache = {
      version: SCANNER_CACHE_VERSION,
      files,
      stories: Object.fromEntries(
        [...stories.analyses]
          .sort((a, b) => compare(a.file, b.file))
          .map((analysis) => [analysis.file, analysis]),
      ),
    };
    const temporaryPath = `${path}.tmp`;

    await writeFile(temporaryPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    await rename(temporaryPath, path);
  } catch {
    // The cache is an optimization. A read-only or full disk must not fail a scan.
  }
}

/** The per-pattern story filter warnings that are merged into one per scan. */
const FILTER_WARNING =
  /^The story filter \/.*\/ (took too long to evaluate|is not a valid pattern)/;

/** Read `.storybook/main.*` and analyze every story file. Failures are per file warnings. */
async function analyzeStories(input: {
  cwd: string;
  cache: ScannerCache | undefined;
  errors: ScanError[];
}): Promise<{
  config: Awaited<ReturnType<typeof readStorybookConfig>>;
  analyses: StoryFileAnalysis[];
}> {
  const { cwd, cache, errors } = input;
  const config = await readStorybookConfig(cwd);
  if (config.warning && config.configFile) {
    errors.push({ code: 'storybook/config', file: config.configFile, message: config.warning });
  }

  const files = await findStoryFiles(cwd, config);
  const slowFilters = new Map<string, 'slow' | 'invalid'>();
  // A filter warning repeats for every story file the pattern applies to; it is
  // reported once per scan with the number of files, after all files ran.
  const filterWarnings = new Map<string, string[]>();
  const limitation = (file: string, message: string) => {
    if (FILTER_WARNING.test(message)) {
      const files = filterWarnings.get(message);
      if (files) files.push(file);
      else filterWarnings.set(message, [file]);
    } else {
      errors.push({ code: 'storybook/limitation', file, message });
    }
  };
  const results = await mapLimit<string, StoryFileAnalysis | undefined>(
    files,
    READ_CONCURRENCY,
    async (file) => {
      let source: string;
      try {
        source = await readFile(resolve(cwd, file), 'utf8');
      } catch (error) {
        errors.push({
          code: 'storybook/read',
          file,
          message: sanitizeMessage(
            error instanceof Error ? error.message : 'Could not read file',
            cwd,
          ),
        });
        return undefined;
      }
      const hash = hashSource(source);
      const cached = cache?.stories[file];
      if (cached && cached.hash === hash) {
        for (const message of cached.warnings) limitation(file, message);
        return cached;
      }
      const analyzed = analyzeStoryFile({ cwd, file, hash, source, slowFilters });
      if (analyzed.error) {
        errors.push(analyzed.error);
      }
      for (const message of analyzed.analysis?.warnings ?? []) limitation(file, message);
      return analyzed.analysis;
    },
  );

  for (const [message, affected] of [...filterWarnings].sort((a, b) => compare(a[0], b[0]))) {
    const unique = [...new Set(affected)].sort(compare);
    errors.push({
      code: 'storybook/limitation',
      file: unique[0] as string,
      message:
        unique.length > 1 ? `${message} (${unique.length} story files are affected)` : message,
    });
  }

  return {
    config,
    analyses: results.flatMap((analysis) => (analysis ? [analysis] : [])),
  };
}

/** The manifest `storybook` block, or undefined when the project has no Storybook. */
async function discoverStorybook(input: {
  cwd: string;
  analyses: readonly StoryFileAnalysis[];
  config: Awaited<ReturnType<typeof readStorybookConfig>>;
  nodes: readonly ComponentNode[];
  resolveComponent: Parameters<typeof linkStoryFile>[1]['resolveComponent'];
}): Promise<StorybookInfo | undefined> {
  const { analyses, config, nodes, resolveComponent } = input;
  // A file that matches the story globs but exports no stories has nothing to show.
  const withStories = analyses.filter((analysis) => analysis.stories.length > 0);
  if (!config.configFile && withStories.length === 0) return undefined;

  const files = withStories
    .map((analysis) => linkStoryFile(analysis, { nodes, resolveComponent }))
    .sort((a, b) => compare(a.file, b.file));

  return {
    ...(config.configFile ? { configFile: config.configFile } : {}),
    configStatus: config.status,
    globs: config.globs,
    files,
  };
}

function hashSource(source: string): string {
  return createHash('sha256').update(source).digest('hex');
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

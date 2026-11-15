import { tagSource, shouldTagFile } from '@snoopui/core/runtime/tagging.js';

interface WebpackLoaderContext {
  async: () => (value?: unknown) => void;
  callback: (err: Error | null, result?: string, sourceMap?: unknown) => void;
  getOptions: () => Record<string, unknown> | undefined;
  resourcePath: string;
  sourceMap: unknown;
}

/**
 * Webpack loader for Snoop source tagging.
 * Adds `data-snoop-src="file:line:col"` attributes to JSX elements.
 */
export default function snoopLoader(this: WebpackLoaderContext, source: string) {
  const _callback = this.async();
  const _options = this.getOptions() || {};
  const _rootDir = _options.rootDir || process.cwd();

  // Skip if not a taggable file
  if (!shouldTagFile(this.resourcePath)) {
    this.callback(null, source);
    return;
  }

  // Make path relative to project root
  const relativePath = this.resourcePath.replace(process.cwd(), '').replace(/^[/\\]/, '');

  try {
    const result = tagSource(source, {
      file: relativePath,
      extension: this.resourcePath.endsWith('.tsx') ? '.tsx' : '.jsx',
    });

    this.callback(null, result.code, this.sourceMap);
  } catch (error) {
    this.callback(error as Error);
  }
}

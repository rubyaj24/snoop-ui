import { relative, sep } from 'node:path';
import { tagSource, shouldTagFile } from '@snoopui/core/runtime/tagging.js';

interface WebpackLoaderContext {
  callback: (err: Error | null, result?: string) => void;
  getOptions: () => Record<string, unknown> | undefined;
  resourcePath: string;
}

/**
 * Webpack/Turbopack loader for Snoop source tagging.
 * Adds `data-snoop-src="file:line:col"` attributes to JSX elements.
 *
 * A file that cannot be tagged is returned unchanged with a warning: a Snoop
 * problem must never break the host app's dev server.
 */
export default function snoopLoader(this: WebpackLoaderContext, source: string) {
  const options = this.getOptions() || {};
  const rootDir = typeof options.rootDir === 'string' ? options.rootDir : process.cwd();

  if (!shouldTagFile(this.resourcePath)) {
    this.callback(null, source);
    return;
  }

  // Vendor code is never Snoop's source of truth; skipping it keeps dev fast.
  if (/[\\/]node_modules[\\/]/.test(this.resourcePath)) {
    this.callback(null, source);
    return;
  }

  const file = relative(rootDir, this.resourcePath).split(sep).join('/');
  const extension = this.resourcePath.endsWith('.tsx') ? '.tsx' : '.jsx';

  try {
    const result = tagSource(source, { file, extension });
    this.callback(null, result.code);
  } catch (error) {
    console.warn(
      `[snoop] Could not tag ${file}: ${error instanceof Error ? error.message : String(error)}`,
    );
    this.callback(null, source);
  }
}

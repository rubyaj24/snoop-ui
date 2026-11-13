/**
 * Snoop unplugin entry point.
 * Currently only provides the Vite plugin via @rubyaj24/adapter-vite.
 * Other bundler adapters will be added in separate packages.
 */

import type { Plugin } from 'vite';

export interface SnoopPluginOptions {
  basePath?: string;
  appUrl?: string;
  cache?: boolean;
  runtime?: boolean;
  clientDir?: string;
}

/**
 * Create the Snoop Vite plugin.
 * This is the Vite-specific implementation. Other bundler adapters
 * will be added in separate packages (@rubyaj24/adapter-next, etc.).
 */
export function createVitePlugin(options: SnoopPluginOptions = {}): Plugin {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { snoop: createSnoopPlugin } = require('@rubyaj24/adapter-vite');
  return createSnoopPlugin(options);
}

/**
 * Factory function for creating the Snoop plugin.
 * Currently only supports Vite via @rubyaj24/adapter-vite.
 * Other bundler adapters will be added in separate packages.
 */
export function createSnoopPlugin(options: SnoopPluginOptions = {}): Plugin {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { snoop: createSnoopPlugin } = require('@rubyaj24/adapter-vite');
  return createSnoopPlugin(options);
}

export interface SnoopPluginOptions {
  basePath?: string;
  appUrl?: string;
  cache?: boolean;
  runtime?: boolean;
  clientDir?: string;
}

export type SnoopUnpluginOptions = SnoopPluginOptions;

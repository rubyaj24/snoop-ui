/**
 * Snoop unplugin entry point.
 * Currently only provides the Vite plugin via @snoopui/adapter-vite.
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
 * will be added in separate packages (@snoopui/adapter-next, etc.).
 */
export function createVitePlugin(options: SnoopPluginOptions = {}): Plugin {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { snoop: createSnoopPlugin } = require('@snoopui/adapter-vite');
  return createSnoopPlugin(options);
}

/**
 * Factory function for creating the Snoop plugin.
 * Currently only supports Vite via @snoopui/adapter-vite.
 * Other bundler adapters will be added in separate packages.
 */
export function createSnoopPlugin(options: SnoopPluginOptions = {}): Plugin {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { snoop: createSnoopPlugin } = require('@snoopui/adapter-vite');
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

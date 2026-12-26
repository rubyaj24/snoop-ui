import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ProjectCapabilitiesSchema,
  type Framework,
  type ProjectCapabilities,
} from '../schema/session.js';
import { detectTestRunner } from './tests.js';

function readJson(path: string): Record<string, unknown> | undefined {
  try {
    if (!existsSync(path)) return undefined;
    const value: unknown = JSON.parse(readFileSync(path, 'utf8'));
    return typeof value === 'object' && value !== null
      ? (value as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

function dependencyRange(
  pkg: Record<string, unknown> | undefined,
  name: string,
): string | undefined {
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies']) {
    const group = pkg?.[field];
    if (typeof group === 'object' && group !== null) {
      const range = (group as Record<string, unknown>)[name];
      if (typeof range === 'string' && range !== '') return range;
    }
  }
  return undefined;
}

function packageVersion(root: string, pkg: Record<string, unknown> | undefined, name: string) {
  const installed = readJson(join(root, 'node_modules', name, 'package.json'))?.version;
  if (typeof installed === 'string' && installed !== '') return installed;
  return dependencyRange(pkg, name);
}

/** Read the host project's package.json and installed packages. Never throws. */
export function detectCapabilities(root: string, framework: Framework): ProjectCapabilities {
  const pkg = readJson(join(root, 'package.json'));
  const react = packageVersion(root, pkg, 'react');
  const tailwind = packageVersion(root, pkg, 'tailwindcss');

  return ProjectCapabilitiesSchema.parse({
    framework,
    ...(react ? { react } : {}),
    ...(tailwind ? { tailwind } : {}),
    testRunner: detectTestRunner(root)?.runner ?? null,
  });
}

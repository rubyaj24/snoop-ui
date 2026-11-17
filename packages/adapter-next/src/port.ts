import { z } from 'zod';
import { DEFAULT_SNOOP_PORT, SNOOP_HOST } from './agent-url.js';

const portSchema = z.coerce.number().int().min(1).max(65535);

/**
 * Resolves the Snoop server port: the `port` option wins, then `SNOOP_PORT`,
 * then 4123. Invalid values throw a plain-language error instead of silently
 * falling back, so a typo never moves the server to a different port.
 */
export function resolveSnoopPort(
  option?: unknown,
  env: Record<string, string | undefined> = process.env,
): number {
  const raw = option ?? (env.SNOOP_PORT ? env.SNOOP_PORT : undefined);
  if (raw === undefined) return DEFAULT_SNOOP_PORT;

  const parsed = portSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `Snoop: invalid port ${JSON.stringify(raw)}. Use an integer from 1 to 65535 ` +
        `in the \`port\` option or the SNOOP_PORT environment variable.`,
    );
  }
  return parsed.data;
}

/**
 * Origins of the host app that may talk to the Snoop server. Defaults to the
 * Next dev server on port 3000 (or `PORT`), plus any extra origins supplied.
 */
export function resolveAppOrigins(
  extra: readonly string[] = [],
  env: Record<string, string | undefined> = process.env,
): string[] {
  const appPort = env.PORT && /^\d+$/.test(env.PORT) ? env.PORT : '3000';
  const origins = new Set<string>([
    `http://localhost:${appPort}`,
    `http://${SNOOP_HOST}:${appPort}`,
    ...extra,
  ]);
  return [...origins];
}

export function portInUseMessage(port: number): string {
  return (
    `Snoop could not start: port ${port} on ${SNOOP_HOST} is already in use. ` +
    `Stop the other process, or choose a different port with the \`port\` option ` +
    `of withSnoop() or the SNOOP_PORT environment variable. ` +
    `If you change it, update the agent script tag in your root layout to match.`
  );
}

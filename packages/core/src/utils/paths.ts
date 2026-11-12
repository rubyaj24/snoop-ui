import { relative, sep } from 'node:path';

export function toPosixPath(value: string): string {
  return value.split(sep).join('/');
}

export function relativePosix(from: string, to: string): string {
  return toPosixPath(relative(from, to));
}

/**
 * Keep diagnostics stable across machines by removing the absolute project
 * path from messages.
 */
export function sanitizeMessage(message: string, cwd: string): string {
  const firstLine = message.split('\n')[0] ?? message;
  return firstLine.split(cwd).join('.').split('\\').join('/');
}

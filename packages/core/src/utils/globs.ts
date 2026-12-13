/**
 * Directories that never contain project source. Both the component scanner
 * and the style scanner share the list so a build artifact cannot become a
 * component or a token by accident.
 */
export const ALWAYS_IGNORED = [
  '.snoop/**',
  '**/node_modules/**',
  '**/dist/**',
  '**/build/**',
  '**/coverage/**',
] as const;

/**
 * Convert a small glob (`**`, `*`, `?`, `{a,b}`) to a RegExp over POSIX paths.
 * `**` followed by a slash also matches zero directories.
 */
export function globToRegExp(glob: string): RegExp {
  let source = '';
  let braces = 0;

  for (let index = 0; index < glob.length; index += 1) {
    const char = glob.charAt(index);

    if (char === '*') {
      if (glob.charAt(index + 1) === '*') {
        const followedBySlash = glob.charAt(index + 2) === '/';
        source += followedBySlash ? '(?:.*/)?' : '.*';
        index += followedBySlash ? 2 : 1;
      } else {
        source += '[^/]*';
      }
    } else if (char === '?') {
      source += '[^/]';
    } else if (char === '{') {
      braces += 1;
      source += '(?:';
    } else if (char === '}' && braces > 0) {
      braces -= 1;
      source += ')';
    } else if (char === ',' && braces > 0) {
      source += '|';
    } else {
      source += char.replace(/[.+^$()|[\]\\]/g, '\\$&');
    }
  }

  return new RegExp(`^${source}$`);
}

export function matchesAnyGlob(path: string, globs: readonly string[]): boolean {
  return globs.some((glob) => globToRegExp(glob).test(path));
}

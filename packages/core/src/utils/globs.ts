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

/**
 * Fill the `editor` URL template from `snoop.config.ts` (for example
 * `vscode://file/{root}/{file}:{line}:{col}`). Path segments are URL-encoded and
 * replacer functions are used, so `$&` or `#` in a file name cannot change the
 * link. The scheme is whatever the user configured; Snoop never invents one.
 */
export function editorLink(
  template: string | undefined,
  location: { file: string; line?: number | undefined; col?: number | undefined },
): string | null {
  if (!template) return null;
  return template
    .replace('{file}', () => location.file.split('/').map(encodeURIComponent).join('/'))
    .replace('{line}', () => String(location.line ?? 1))
    .replace('{col}', () => String(location.col ?? 1));
}

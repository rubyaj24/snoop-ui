#!/usr/bin/env node
// Writes a package's npm README from its docs/README.md. Runs as the package's
// `prepack` script (cwd is the package directory), so the README on npm always
// matches the source docs. Relative links and images are rewritten to absolute
// GitHub URLs, because npmjs.com cannot resolve paths inside the repository.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = 'https://github.com/rubyaj24/snoop-ui';
const REF = 'master';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function rewriteLinks(markdown, sourceFile) {
  const sourceDir = posix.dirname(relative(root, sourceFile).split('\\').join('/'));
  return markdown.replace(
    /(!?)\[([^\]]*)\]\(([^)\s]+)((?:\s+"[^"]*")?)\)/g,
    (match, bang, text, target, title) => {
      if (/^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/i.test(target)) return match;
      const [path, hash = ''] = target.split('#');
      const resolved = posix.normalize(posix.join(sourceDir, path));
      if (resolved.startsWith('..')) return match;
      const kind = bang ? 'raw' : 'blob';
      const url = `${REPO}/${kind}/${REF}/${resolved}${hash ? `#${hash}` : ''}`;
      return `${bang}[${text}](${url}${title})`;
    },
  );
}

function main() {
  const pkgDir = process.cwd();
  const source = join(pkgDir, 'docs', 'README.md');
  if (!existsSync(source)) {
    console.error(`[package-readme] ${source} not found`);
    process.exit(1);
  }
  const header =
    '<!-- Generated from docs/README.md by scripts/package-readme.mjs. Edit that file. -->\n';
  writeFileSync(
    join(pkgDir, 'README.md'),
    header + rewriteLinks(readFileSync(source, 'utf8'), source),
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();

import { readdir, readFile, stat } from 'node:fs/promises';
import { dirname, extname, join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..', '..', '..');
const ignoredDirectories = new Set([
  'node_modules',
  'dist',
  'coverage',
  '.git',
  '.snoop',
  '.tmp',
  'playwright-report',
  'test-results',
  'schemas',
]);

const markdownFiles = [];

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });

  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (ignoredDirectories.has(entry.name) || entry.name.startsWith('.')) {
        continue;
      }
      await walk(join(directory, entry.name));
      continue;
    }

    if (entry.isFile() && extname(entry.name) === '.md') {
      markdownFiles.push(join(directory, entry.name));
    }
  }
}

function stripFencedCode(text) {
  const lines = text.split('\n');
  const output = [];
  let fence = null;

  for (const line of lines) {
    const match = /^(\s*)(`{3,}|~{3,})/.exec(line);

    if (fence) {
      if (match && match[2][0] === fence[0] && match[2].length >= fence.length) {
        fence = null;
      }
      output.push('');
      continue;
    }

    if (match) {
      fence = match[2];
      output.push('');
      continue;
    }

    output.push(line);
  }

  return output.join('\n');
}

function stripInlineCode(text) {
  return text.replace(/`[^`\n]*`/g, '');
}

function slugifyHeading(heading) {
  return heading
    .replace(/`/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

function collectAnchors(text) {
  const anchors = new Set();
  const clean = stripFencedCode(text);

  for (const line of clean.split('\n')) {
    const match = /^(#{1,6})\s+(.+?)\s*$/.exec(line);
    if (match) {
      anchors.add(slugifyHeading(match[2]));
    }
  }

  return anchors;
}

function collectLinks(text) {
  const links = [];
  const clean = stripInlineCode(stripFencedCode(text));

  for (const match of clean.matchAll(/!?\[[^\]]*\]\(([^)]+)\)/g)) {
    links.push(match[1].trim());
  }

  for (const match of clean.matchAll(/<a\s+[^>]*href=["']([^"']+)["']/gi)) {
    links.push(match[1].trim());
  }

  return links;
}

await walk(root);

const errors = [];

for (const file of markdownFiles) {
  const text = await readFile(file, 'utf8');

  for (const rawTarget of collectLinks(text)) {
    const target = rawTarget.replace(/\s+"[^"]*"$/, '').trim();

    if (
      !target ||
      target.startsWith('#') ||
      target.startsWith('/') ||
      target.startsWith('//') ||
      /^[a-z][a-z0-9+.-]*:/i.test(target)
    ) {
      continue;
    }

    const [pathPart, fragment] = target.split('#');
    if (!pathPart) {
      continue;
    }

    const resolved = resolve(dirname(file), decodeURIComponent(pathPart));

    try {
      await stat(resolved);
    } catch {
      errors.push(
        `${relative(root, file)}: missing ${target} (resolved ${relative(root, resolved)})`,
      );
      continue;
    }

    if (fragment && extname(resolved) === '.md') {
      const targetText = await readFile(resolved, 'utf8');
      const anchors = collectAnchors(targetText);
      const anchor = slugifyHeading(decodeURIComponent(fragment));
      if (!anchors.has(anchor)) {
        errors.push(`${relative(root, file)}: missing anchor #${fragment} in ${target}`);
      }
    }
  }
}

if (errors.length > 0) {
  console.error(`Docs link check failed with ${errors.length} problem(s):`);
  for (const error of errors) {
    console.error(`  - ${error}`);
  }
  process.exit(1);
}

console.log(`Docs link check passed for ${markdownFiles.length} Markdown files.`);

/**
 * A small line diff for the write preview. The planner changes a few bytes in
 * a large file, so the common prefix and suffix are trimmed first and only the
 * changed middle goes through an LCS table. No dependency.
 */

export type DiffLineType = 'context' | 'add' | 'remove';

export interface DiffLine {
  type: DiffLineType;
  /** Line content without the `\n` terminator. A CRLF file keeps its `\r`. */
  text: string;
  /** 1-based line number in the old text. Absent on added lines. */
  oldLine?: number;
  /** 1-based line number in the new text. Absent on removed lines. */
  newLine?: number;
  /** True when this line is the last one and has no terminating newline. */
  noNewline?: true;
}

export interface DiffHunk {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: DiffLine[];
}

export interface UnifiedDiff {
  file: string;
  hunks: DiffHunk[];
  additions: number;
  deletions: number;
  /** Unified diff text with `--- a/`, `+++ b/` headers. Empty when unchanged. */
  text: string;
}

export interface DiffOptions {
  file: string;
  /** Lines of context around each change. Defaults to 3. */
  context?: number;
}

/** Largest LCS table (old lines x new lines) built before falling back. */
const MAX_TABLE_CELLS = 4_000_000;

interface Line {
  text: string;
  noNewline: boolean;
  /** Text plus terminator, so a missing final newline counts as a change. */
  key: string;
}

type Op = { type: DiffLineType; line: Line };

function splitLines(text: string): Line[] {
  if (text === '') {
    return [];
  }
  const parts = text.split('\n');
  const endsWithNewline = parts[parts.length - 1] === '';
  if (endsWithNewline) {
    parts.pop();
  }
  return parts.map((part, index) => {
    const noNewline = !endsWithNewline && index === parts.length - 1;
    return { text: part, noNewline, key: noNewline ? `${part}\u0000` : `${part}\n` };
  });
}

function diffOps(a: Line[], b: Line[]): Op[] {
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix]!.key === b[prefix]!.key) {
    prefix += 1;
  }
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix]!.key === b[b.length - 1 - suffix]!.key
  ) {
    suffix += 1;
  }

  const midA = a.slice(prefix, a.length - suffix);
  const midB = b.slice(prefix, b.length - suffix);
  const ops: Op[] = a.slice(0, prefix).map((line) => ({ type: 'context', line }));

  if (midA.length * midB.length > MAX_TABLE_CELLS) {
    // Rewriting a huge region: report it as one replacement instead of
    // building a table that could stall the dev server.
    midA.forEach((line) => ops.push({ type: 'remove', line }));
    midB.forEach((line) => ops.push({ type: 'add', line }));
  } else {
    ops.push(...lcsOps(midA, midB));
  }

  a.slice(a.length - suffix).forEach((line) => ops.push({ type: 'context', line }));
  return ops;
}

function lcsOps(a: Line[], b: Line[]): Op[] {
  const width = b.length + 1;
  const table = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i * width + j] =
        a[i]!.key === b[j]!.key
          ? table[(i + 1) * width + j + 1]! + 1
          : Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!);
    }
  }

  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i]!.key === b[j]!.key) {
      ops.push({ type: 'context', line: a[i]! });
      i += 1;
      j += 1;
    } else if (table[(i + 1) * width + j]! >= table[i * width + j + 1]!) {
      ops.push({ type: 'remove', line: a[i]! });
      i += 1;
    } else {
      ops.push({ type: 'add', line: b[j]! });
      j += 1;
    }
  }
  for (; i < a.length; i += 1) {
    ops.push({ type: 'remove', line: a[i]! });
  }
  for (; j < b.length; j += 1) {
    ops.push({ type: 'add', line: b[j]! });
  }
  return ops;
}

export function createUnifiedDiff(
  oldText: string,
  newText: string,
  options: DiffOptions,
): UnifiedDiff {
  const context = options.context ?? 3;
  const ops = diffOps(splitLines(oldText), splitLines(newText));

  // Running line counters before each op, and the indexes of changed ops.
  const oldBefore: number[] = [];
  const newBefore: number[] = [];
  const changed: number[] = [];
  let oldCount = 0;
  let newCount = 0;
  ops.forEach((op, index) => {
    oldBefore.push(oldCount);
    newBefore.push(newCount);
    if (op.type !== 'add') oldCount += 1;
    if (op.type !== 'remove') newCount += 1;
    if (op.type !== 'context') changed.push(index);
  });

  // Group changes whose context windows touch or overlap.
  const groups: Array<[number, number]> = [];
  for (const index of changed) {
    const last = groups[groups.length - 1];
    if (last && index - last[1] - 1 <= context * 2) {
      last[1] = index;
    } else {
      groups.push([index, index]);
    }
  }

  const hunks: DiffHunk[] = groups.map(([first, last]) => {
    const from = Math.max(0, first - context);
    const to = Math.min(ops.length - 1, last + context);
    const lines: DiffLine[] = [];
    for (let index = from; index <= to; index += 1) {
      const op = ops[index]!;
      const line: DiffLine = { type: op.type, text: op.line.text };
      if (op.type !== 'add') line.oldLine = oldBefore[index]! + 1;
      if (op.type !== 'remove') line.newLine = newBefore[index]! + 1;
      if (op.line.noNewline) line.noNewline = true;
      lines.push(line);
    }
    const oldLines = lines.filter((line) => line.type !== 'add').length;
    const newLines = lines.filter((line) => line.type !== 'remove').length;
    return {
      // An empty side starts at the line before, as in `diff -u`.
      oldStart: oldLines > 0 ? oldBefore[from]! + 1 : oldBefore[from]!,
      oldLines,
      newStart: newLines > 0 ? newBefore[from]! + 1 : newBefore[from]!,
      newLines,
      lines,
    };
  });

  const additions = ops.filter((op) => op.type === 'add').length;
  const deletions = ops.filter((op) => op.type === 'remove').length;

  return {
    file: options.file,
    hunks,
    additions,
    deletions,
    text: hunks.length === 0 ? '' : renderDiff(options.file, hunks),
  };
}

function renderDiff(file: string, hunks: DiffHunk[]): string {
  const out = [`--- a/${file}`, `+++ b/${file}`];
  for (const hunk of hunks) {
    out.push(
      `@@ -${hunkRange(hunk.oldStart, hunk.oldLines)} +${hunkRange(hunk.newStart, hunk.newLines)} @@`,
    );
    for (const line of hunk.lines) {
      const mark = line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' ';
      out.push(`${mark}${line.text}`);
      if (line.noNewline) {
        out.push('\\ No newline at end of file');
      }
    }
  }
  return `${out.join('\n')}\n`;
}

function hunkRange(start: number, lines: number): string {
  return lines === 1 ? String(start) : `${start},${lines}`;
}

/**
 * Apply a diff made by `createUnifiedDiff` to the old text. Throws when a
 * context or removed line does not match, so it doubles as a check that the
 * diff shown to the user describes exactly the bytes that will be written.
 */
export function applyUnifiedDiff(oldText: string, diff: UnifiedDiff): string {
  const oldLines = splitLines(oldText);
  const out: Line[] = [];
  let cursor = 0;

  const push = (text: string, noNewline: boolean) =>
    out.push({ text, noNewline, key: noNewline ? `${text}\u0000` : `${text}\n` });

  for (const hunk of diff.hunks) {
    const start = hunk.oldLines > 0 ? hunk.oldStart - 1 : hunk.oldStart;
    while (cursor < start) {
      out.push(oldLines[cursor]!);
      cursor += 1;
    }
    for (const line of hunk.lines) {
      if (line.type === 'add') {
        push(line.text, line.noNewline === true);
        continue;
      }
      const current = oldLines[cursor];
      if (
        !current ||
        current.text !== line.text ||
        current.noNewline !== (line.noNewline === true)
      ) {
        throw new Error(`Diff does not apply at old line ${cursor + 1}`);
      }
      cursor += 1;
      if (line.type === 'context') {
        out.push(current);
      }
    }
  }
  while (cursor < oldLines.length) {
    out.push(oldLines[cursor]!);
    cursor += 1;
  }

  return out.map((line) => (line.noNewline ? line.text : `${line.text}\n`)).join('');
}

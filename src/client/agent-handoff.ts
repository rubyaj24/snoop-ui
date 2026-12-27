import type { Diagnostic } from '@snoopui/core/schema/diagnostics.js';

export interface HandoffComponent {
  name: string;
  file: string;
  line?: number | undefined;
}

const CONFIDENCE_NOTE =
  'EXTRACTED findings were read directly from source or the browser. ' +
  'INFERRED findings are indirect, so confirm them before changing code.';

function location(diagnostic: Diagnostic): string {
  const { line, col } = diagnostic.range.start;
  return `${diagnostic.file}:${line}:${col}`;
}

/**
 * Plain-text brief describing the selected component's findings, for pasting
 * into a coding agent or an issue. Snoop only produces the text; nothing is
 * sent anywhere.
 */
export function formatAgentHandoff(
  component: HandoffComponent,
  diagnostics: readonly Diagnostic[],
  routesFor: (diagnostic: Diagnostic) => readonly string[] | undefined = () => undefined,
): string {
  const where = component.line ? `${component.file}:${component.line}` : component.file;
  const lines: string[] = [];
  const count = diagnostics.length;

  lines.push(
    `Fix the following ${count} ${count === 1 ? 'finding' : 'findings'} reported by Snoop for the \`${component.name}\` component (${where}).`,
    '',
  );

  diagnostics.forEach((diagnostic, index) => {
    lines.push(
      `${index + 1}. ${diagnostic.code} (${diagnostic.severity}, ${diagnostic.confidence}) at ${location(diagnostic)}`,
    );
    lines.push(`   ${diagnostic.message}`);
    if (diagnostic.fix) {
      lines.push(`   Suggested fix: replace the value with \`${diagnostic.fix.text}\`.`);
    }
    const routes = routesFor(diagnostic);
    if (routes && routes.length > 0) {
      lines.push(`   Seen on routes: ${routes.join(', ')}`);
    }
  });

  lines.push(
    '',
    CONFIDENCE_NOTE,
    'Keep the change limited to these findings, then rescan in Snoop to confirm they are gone.',
  );
  return lines.join('\n');
}

/** Copy text to the clipboard, with a fallback for contexts without the async API. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the selection-based fallback.
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

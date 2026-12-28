import { describe, expect, it } from 'vitest';
import { editorLink } from '../../src/client/editor-link.js';

describe('editorLink', () => {
  it('fills the template with file, line and column', () => {
    expect(
      editorLink('vscode://file/root/{file}:{line}:{col}', {
        file: 'src/Card.tsx',
        line: 12,
        col: 3,
      }),
    ).toBe('vscode://file/root/src/Card.tsx:12:3');
  });

  it('encodes path segments so special characters cannot change the link', () => {
    expect(editorLink('vscode://file/{file}:{line}', { file: 'src/a $& #x?.tsx', line: 1 })).toBe(
      'vscode://file/src/a%20%24%26%20%23x%3F.tsx:1',
    );
  });

  it('defaults line and column to 1 and returns null without a template', () => {
    expect(editorLink('idea://open?file={file}&line={line}&column={col}', { file: 'a.tsx' })).toBe(
      'idea://open?file=a.tsx&line=1&column=1',
    );
    expect(editorLink(undefined, { file: 'a.tsx' })).toBe(null);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as LocateModule from '../../src/edits/locate.js';
import type { EditRequest } from '../../src/schema/edits.js';

// The planner re-parses its own output and reads every edited literal back.
// That check cannot fire for input the planner encodes correctly, so the
// second parse is replaced here to prove the refusal works.
vi.mock('../../src/edits/locate.js', async (importOriginal) => {
  const original = await importOriginal<typeof LocateModule>();
  return { ...original, parseForEdit: vi.fn(original.parseForEdit) };
});

const { parseForEdit } = await import('../../src/edits/locate.js');
const { planEdits } = await import('../../src/edits/plan.js');
const real = (await vi.importActual<typeof LocateModule>('../../src/edits/locate.js')).parseForEdit;

const source = 'const A = () => <div className="a">x</div>;\n';
const edit: EditRequest = {
  id: 'e',
  file: 'src/A.tsx',
  target: { src: 'src/A.tsx:1:17' },
  kind: 'className',
  name: 'className',
  from: 'a',
  to: 'b',
};

describe('planEdits safety net', () => {
  beforeEach(() => {
    vi.mocked(parseForEdit).mockReset();
    vi.mocked(parseForEdit).mockImplementation(real);
  });

  it('plans normally when the re-parse agrees', () => {
    const result = planEdits({ source, file: 'src/A.tsx', edits: [edit] });
    expect(result.newSource).toContain('className="b"');
  });

  it('refuses when the result does not parse', () => {
    vi.mocked(parseForEdit)
      .mockImplementationOnce(real)
      .mockImplementationOnce(() => {
        throw new SyntaxError('boom');
      });
    const result = planEdits({ source, file: 'src/A.tsx', edits: [edit] });
    expect(result.outcomes[0]).toMatchObject({ status: 'readonly', code: 'splice-invalid' });
    expect(result.splices).toEqual([]);
    expect(result.newSource).toBeUndefined();
    expect(result.diff).toBeUndefined();
  });

  it('refuses when the edited literal does not read back as the requested value', () => {
    vi.mocked(parseForEdit)
      .mockImplementationOnce(real)
      .mockImplementationOnce((_text, file) => real(source, file));
    const result = planEdits({ source, file: 'src/A.tsx', edits: [edit] });
    expect(result.outcomes[0]).toMatchObject({ status: 'readonly', code: 'splice-invalid' });
    expect(result.newSource).toBeUndefined();
  });

  it('refuses when the element is gone after the splice', () => {
    vi.mocked(parseForEdit)
      .mockImplementationOnce(real)
      .mockImplementationOnce((_text, file) => real('const A = 1;\n', file));
    const result = planEdits({ source, file: 'src/A.tsx', edits: [edit] });
    expect(result.outcomes[0]).toMatchObject({ code: 'splice-invalid' });
  });

  it('keeps read-only outcomes of other edits when the plan is refused', () => {
    vi.mocked(parseForEdit)
      .mockImplementationOnce(real)
      .mockImplementationOnce(() => {
        throw new SyntaxError('boom');
      });
    const result = planEdits({
      source,
      file: 'src/A.tsx',
      edits: [edit, { ...edit, id: 'p', kind: 'prop', name: 'title' }],
    });
    expect(result.outcomes.map((o) => o.code)).toEqual(['splice-invalid', 'unsupported-kind']);
  });
});

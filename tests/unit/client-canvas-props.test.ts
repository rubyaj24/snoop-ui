import { describe, expect, it } from 'vitest';
import {
  canvasPropsNotice,
  canvasUrlFor,
  missingRequired,
  withLayers,
  placeholderFor,
  planCanvasProps,
} from '../../src/client/canvas-props.js';

const CANVAS = '/__snoop/canvas.html';

describe('placeholderFor', () => {
  it('uses the component name for children', () => {
    expect(placeholderFor({ name: 'children', type: 'ReactNode', required: true }, 'Card')).toBe(
      'Card',
    );
  });

  it('labels strings and nodes with the prop name', () => {
    expect(placeholderFor({ name: 'title', type: 'string', required: true }, 'Card')).toBe('Title');
    expect(placeholderFor({ name: 'helperText', type: 'string', required: true }, 'X')).toBe(
      'Helper text',
    );
    expect(placeholderFor({ name: 'footer', type: 'React.ReactNode', required: true }, 'X')).toBe(
      'Footer',
    );
  });

  it('uses neutral values for numbers and booleans', () => {
    expect(placeholderFor({ name: 'count', type: 'number', required: true }, 'X')).toBe(0);
    expect(placeholderFor({ name: 'open', type: 'boolean', required: true }, 'X')).toBe(false);
  });

  it('picks the first member of a string-literal union', () => {
    expect(placeholderFor({ name: 'tone', type: "'neutral' | 'brand'", required: true }, 'X')).toBe(
      'neutral',
    );
    expect(placeholderFor({ name: 'size', type: '"sm" | "md"', required: true }, 'X')).toBe('sm');
  });

  it('refuses types with no honest JSON value', () => {
    expect(placeholderFor({ name: 'onClick', type: '() => void', required: true }, 'X')).toBe(
      undefined,
    );
    expect(placeholderFor({ name: 'items', type: 'string[]', required: true }, 'X')).toBe(
      undefined,
    );
    expect(placeholderFor({ name: 'trend', type: '{ value: number }', required: true }, 'X')).toBe(
      undefined,
    );
    expect(placeholderFor({ name: 'mixed', type: "'a' | number", required: true }, 'X')).toBe(
      undefined,
    );
    expect(
      placeholderFor({ name: 'children', type: '(api) => ReactNode', required: true }, 'X'),
    ).toBe(undefined);
  });
});

describe('planCanvasProps', () => {
  it('fills required props and children, leaving optional props to their defaults', () => {
    const plan = planCanvasProps(
      [
        { name: 'children', type: 'ReactNode', required: false },
        { name: 'title', type: 'string', required: true },
        { name: 'tone', type: "'neutral' | 'brand'", required: false, defaultValue: "'neutral'" },
      ],
      'Card',
    );
    expect(plan.props).toEqual({ children: 'Card', title: 'Title' });
    expect(plan.filled).toEqual(['children', 'title']);
    expect(plan.unfilled).toEqual([]);
  });

  it('reports required props it cannot fill', () => {
    const plan = planCanvasProps(
      [
        { name: 'onSelect', type: '(id: string) => void', required: true },
        { name: 'onHover', type: '() => void', required: false },
      ],
      'Picker',
    );
    expect(plan.props).toEqual({});
    expect(plan.unfilled).toEqual(['onSelect']);
  });

  it('returns an empty plan for components without props', () => {
    expect(planCanvasProps(undefined, 'TokenCard')).toEqual({
      props: {},
      filled: [],
      unfilled: [],
    });
  });
});

describe('canvasUrlFor', () => {
  it('returns the bare canvas without a selection', () => {
    expect(canvasUrlFor(CANVAS, null, null)).toBe(CANVAS);
  });

  it('omits props when none were filled', () => {
    const url = canvasUrlFor(CANVAS, 'cmp:src/A.tsx#A', planCanvasProps([], 'A'));
    expect(url).toBe(`${CANVAS}?component=cmp%3Asrc%2FA.tsx%23A`);
  });

  it('encodes placeholder props as JSON the canvas can parse', () => {
    const plan = planCanvasProps([{ name: 'title', type: 'string', required: true }], 'Card');
    const url = new URL(canvasUrlFor(CANVAS, 'cmp:src/Card.tsx#Card', plan), 'http://x');
    expect(url.searchParams.get('component')).toBe('cmp:src/Card.tsx#Card');
    expect(JSON.parse(url.searchParams.get('props') ?? '')).toEqual({ title: 'Title' });
  });
});

describe('canvasPropsNotice', () => {
  it('is silent when nothing was filled or missing', () => {
    expect(canvasPropsNotice(null)).toBe(null);
    expect(canvasPropsNotice({ props: {}, filled: [], unfilled: [] })).toBe(null);
  });

  it('names filled and missing props', () => {
    expect(
      canvasPropsNotice({ props: { title: 'Title' }, filled: ['title'], unfilled: ['onSelect'] }),
    ).toBe(
      'Rendered with placeholder props: title. Missing required props that need real values: onSelect.',
    );
  });
});

describe('missingRequired', () => {
  const unfilled = ['author', 'post'];

  it('keeps a required prop that no layer supplies', () => {
    expect(missingRequired(unfilled, {})).toEqual(['author', 'post']);
    expect(missingRequired(unfilled, { fixtures: { other: 1 }, overrides: { x: 1 } })).toEqual([
      'author',
      'post',
    ]);
  });

  it.each([
    ['defaults', 'defaults'],
    ['fixtures', 'fixtures'],
    ['story args', 'storyArgs'],
    ['overrides', 'overrides'],
    ['the tile state', 'tile'],
  ] as const)('drops a prop that %s supply', (_label, layer) => {
    expect(missingRequired(unfilled, { [layer]: { author: { name: 'A' } } })).toEqual(['post']);
  });

  it('counts a layer value of undefined or null as supplied', () => {
    expect(missingRequired(unfilled, { overrides: { author: undefined, post: null } })).toEqual([]);
  });

  it('rewrites the plan so the notice disappears when fixtures cover everything', () => {
    const plan = planCanvasProps(
      [
        { name: 'author', type: 'Author', required: true },
        { name: 'post', type: 'Post', required: true },
      ],
      'PostCard',
    );
    expect(canvasPropsNotice(plan)).toContain('author, post');
    const layered = withLayers(plan, { fixtures: { author: {}, post: {} } });
    expect(layered?.unfilled).toEqual([]);
    expect(canvasPropsNotice(layered)).toBeNull();
    expect(canvasPropsNotice(withLayers(plan, { fixtures: { author: {} } }))).toContain('post');
    expect(withLayers(null, {})).toBeNull();
  });
});

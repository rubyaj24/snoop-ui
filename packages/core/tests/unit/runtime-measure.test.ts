import { describe, expect, it } from 'vitest';
import {
  collectMeasuredElements,
  describeElement,
  findSourceElement,
  isVisible,
  toRect,
} from '../../src/runtime/measure.js';

interface FakeRect {
  x: number;
  y: number;
  width: number;
  height: number;
  top: number;
  left: number;
  right: number;
  bottom: number;
}

class FakeElement {
  readonly attributes = new Map<string, string>();
  parentElement: FakeElement | null = null;
  ownerDocument?: Document;
  readonly matchSelectors = new Set<string>();
  style: Record<string, string | ((property: string) => string) | undefined> = {};

  constructor(
    readonly tagName: string,
    readonly rect: FakeRect,
  ) {}

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }

  matches(selector: string): boolean {
    return this.matchSelectors.has(selector);
  }

  querySelectorAll(_selector: string): FakeElement[] {
    return [];
  }

  getBoundingClientRect(): FakeRect {
    return this.rect;
  }
}

function rect(x: number, y: number, width: number, height: number): FakeRect {
  return {
    x,
    y,
    width,
    height,
    top: y,
    left: x,
    right: x + width,
    bottom: y + height,
  };
}

function asElement(element: FakeElement): Element {
  return element as unknown as Element;
}

function createDocument(elements: FakeElement[]): Document {
  return {
    querySelectorAll(selector: string) {
      if (selector !== '[data-snoop-src]') {
        throw new Error(`Unexpected selector: ${selector}`);
      }

      return elements;
    },
  } as unknown as Document;
}

function createWindow(): Window {
  return {
    getComputedStyle(element: FakeElement) {
      return {
        getPropertyValue: (property: string) => {
          const value = element.style[property];
          return typeof value === 'string' ? value : '';
        },
      };
    },
  } as unknown as Window;
}

function cssStyle(
  declarations: Record<string, { value: string; important?: boolean }>,
): CSSStyleDeclaration {
  return {
    getPropertyValue(property: string) {
      return declarations[property]?.value ?? '';
    },
    getPropertyPriority(property: string) {
      return declarations[property]?.important ? 'important' : '';
    },
  } as unknown as CSSStyleDeclaration;
}
describe('collectMeasuredElements', () => {
  it('measures visible tagged elements only', () => {
    const visible = new FakeElement('div', rect(10, 20, 100, 50));
    visible.setAttribute('data-snoop-src', 'src/App.tsx:4:5');

    const hidden = new FakeElement('div', rect(0, 0, 100, 50));
    hidden.setAttribute('data-snoop-src', 'src/App.tsx:5:5');
    hidden.style.display = 'none';

    const invisible = new FakeElement('div', rect(0, 0, 100, 50));
    invisible.setAttribute('data-snoop-src', 'src/App.tsx:6:5');
    invisible.style.visibility = 'hidden';

    const transparent = new FakeElement('div', rect(0, 0, 100, 50));
    transparent.setAttribute('data-snoop-src', 'src/App.tsx:7:5');
    transparent.style.opacity = '0';

    const zeroSize = new FakeElement('div', rect(0, 0, 0, 0));
    zeroSize.setAttribute('data-snoop-src', 'src/App.tsx:8:5');

    const untagged = new FakeElement('div', rect(0, 0, 10, 10));

    const elements = [visible, hidden, invisible, transparent, zeroSize, untagged];
    const measured = collectMeasuredElements(createDocument(elements), createWindow());

    expect(measured).toEqual([
      {
        src: 'src/App.tsx:4:5',
        tag: 'div',
        rect: {
          x: 10,
          y: 20,
          width: 100,
          height: 50,
          top: 20,
          left: 10,
          right: 110,
          bottom: 70,
        },
        consoleErrors: undefined,
        naturalWidth: undefined,
        errorBoundary: false,
      },
    ]);
  });

  it('rounds coordinates to two decimals', () => {
    const element = new FakeElement('div', rect(10.123456, 20.987654, 100.005, 50.555));
    element.setAttribute('data-snoop-src', 'src/App.tsx:4:5');

    const measured = collectMeasuredElements(createDocument([element]), createWindow());

    expect(measured[0]?.rect).toMatchObject({ x: 10.12, y: 20.99, width: 100.01, height: 50.56 });
  });
});

describe('isVisible', () => {
  it('treats zero-size elements as not rendered', () => {
    const element = new FakeElement('div', rect(0, 0, 0, 0));
    expect(isVisible(asElement(element), createWindow())).toBe(false);
  });

  it('accepts a rendered element', () => {
    const element = new FakeElement('div', rect(0, 0, 10, 10));
    expect(isVisible(asElement(element), createWindow())).toBe(true);
  });
});

describe('describeElement', () => {
  it('captures the computed style of the selected element', () => {
    const element = new FakeElement('button', rect(4, 8, 120, 32));
    element.setAttribute('data-snoop-src', 'src/Button.tsx:10:5');
    element.style.display = 'flex';
    element.style['font-size'] = '14px';
    element.style.color = 'rgb(0, 0, 0)';

    const detail = describeElement(asElement(element), createWindow());

    expect(detail).toMatchObject({
      src: 'src/Button.tsx:10:5',
      tag: 'button',
      rect: { width: 120, height: 32 },
    });
    expect(detail?.style.display).toBe('flex');
    expect(detail?.style['font-size']).toBe('14px');
    expect(detail?.style.color).toBe('rgb(0, 0, 0)');
    expect(detail?.style['box-shadow']).toBeUndefined();
  });

  it('returns nothing for an untagged element', () => {
    const element = new FakeElement('div', rect(0, 0, 10, 10));
    expect(describeElement(asElement(element), createWindow())).toBeUndefined();
  });

  it('collects classes, inline declarations, and matched CSSOM rules', () => {
    const element = new FakeElement('div', rect(0, 0, 100, 40));
    element.setAttribute('data-snoop-src', 'src/Card.tsx:12:7');
    element.setAttribute('class', 'card brand');
    element.style.padding = '8px';
    element.style['padding-top'] = '8px';
    element.style.getPropertyValue = (property: string) => {
      const value = element.style[property];
      return typeof value === 'string' ? value : '';
    };
    element.matchSelectors.add('.card');
    element.matchSelectors.add('.brand');
    element.ownerDocument = {
      styleSheets: [
        {
          disabled: false,
          cssRules: [
            {
              selectorText: '.card',
              style: cssStyle({
                color: { value: 'red', important: true },
                'background-color': { value: 'white' },
              }),
            },
            {
              selectorText: '.brand',
              style: cssStyle({ 'border-radius': { value: '8px' } }),
            },
            {
              selectorText: '.other',
              style: cssStyle({ margin: { value: '0' } }),
            },
          ],
        },
        {
          disabled: false,
          cssRules: [
            {
              media: { mediaText: '(min-width: 40rem)' },
              cssRules: [{ selectorText: '.card', style: cssStyle({ color: { value: 'blue' } }) }],
            },
          ],
        },
      ],
    } as unknown as Document;

    const detail = describeElement(asElement(element), createWindow());

    expect(detail?.classes).toEqual(['card', 'brand']);
    expect(detail?.inlineStyle).toEqual({ 'padding-top': '8px' });
    expect(detail?.matchedRules).toEqual([
      {
        selector: '.card',
        declarations: [
          { property: 'color', value: 'red', important: true },
          { property: 'background-color', value: 'white', important: false },
        ],
        order: 0,
        atRules: [],
      },
      {
        selector: '.brand',
        declarations: [{ property: 'border-radius', value: '8px', important: false }],
        order: 1,
        atRules: [],
      },
      {
        selector: '.card',
        declarations: [{ property: 'color', value: 'blue', important: false }],
        order: 3,
        atRules: ['@media (min-width: 40rem)'],
      },
    ]);
  });
});

describe('findSourceElement', () => {
  it('walks up to the closest tagged ancestor', () => {
    const root = new FakeElement('main', rect(0, 0, 100, 100));
    root.setAttribute('data-snoop-src', 'src/App.tsx:4:5');
    const child = new FakeElement('span', rect(0, 0, 10, 10));
    child.parentElement = root;

    expect(findSourceElement(child as unknown as EventTarget)).toBe(root as unknown as Element);
    expect(findSourceElement(root as unknown as EventTarget)).toBe(root as unknown as Element);
  });

  it('returns nothing when no ancestor is tagged', () => {
    const root = new FakeElement('main', rect(0, 0, 100, 100));
    const child = new FakeElement('span', rect(0, 0, 10, 10));
    child.parentElement = root;

    expect(findSourceElement(child as unknown as EventTarget)).toBeUndefined();
    expect(findSourceElement(null)).toBeUndefined();
  });
});

describe('toRect', () => {
  it('copies every field of a DOMRect', () => {
    expect(
      toRect({
        x: 1,
        y: 2,
        width: 3,
        height: 4,
        top: 2,
        left: 1,
        right: 4,
        bottom: 6,
        toJSON: () => ({}),
      } as DOMRect),
    ).toEqual({ x: 1, y: 2, width: 3, height: 4, top: 2, left: 1, right: 4, bottom: 6 });
  });
});

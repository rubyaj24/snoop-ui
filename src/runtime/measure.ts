import type { ElementDetail, MeasuredElement, Rect } from './protocol.js';

/**
 * Computed style properties captured for the selected element. The list is
 * deliberately small: the agent sends full style detail for one element at a
 * time, and the style resolver (M4) adds provenance on top of these values.
 */
export const STYLE_PROPERTIES = [
  'display',
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'width',
  'height',
  'min-width',
  'min-height',
  'max-width',
  'max-height',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
  'box-sizing',
  'overflow',
  'z-index',
  'opacity',
  'color',
  'background-color',
  'box-shadow',
  'font-family',
  'font-size',
  'font-weight',
  'line-height',
  'letter-spacing',
  'text-align',
  'text-transform',
  'white-space',
  'flex-direction',
  'flex-wrap',
  'justify-content',
  'align-items',
  'gap',
  'grid-template-columns',
  'grid-template-rows',
  'transform',
] as const;

/**
 * Collect the geometry of every tagged element that is currently rendered.
 *
 * Only visible elements are measured: the agent runs inside the host app and
 * must stay cheap.
 */
export function collectMeasuredElements(doc: Document, view: Window): MeasuredElement[] {
  const elements = doc.querySelectorAll('[data-snoop-src]');
  const measured: MeasuredElement[] = [];

  for (const element of elements) {
    const src = element.getAttribute('data-snoop-src');
    if (!src || !isVisible(element, view)) {
      continue;
    }

    measured.push({
      src,
      tag: element.tagName.toLowerCase(),
      rect: toRect(element.getBoundingClientRect()),
    });
  }

  return measured;
}

/** Capture the full detail of a single element. */
export function describeElement(element: Element, view: Window): ElementDetail | undefined {
  const src = element.getAttribute('data-snoop-src');
  if (!src) {
    return undefined;
  }

  const computed = view.getComputedStyle(element);
  const style: Record<string, string> = {};

  for (const property of STYLE_PROPERTIES) {
    const value = computed.getPropertyValue(property);
    if (value) {
      style[property] = value;
    }
  }

  return {
    src,
    tag: element.tagName.toLowerCase(),
    rect: toRect(element.getBoundingClientRect()),
    style,
  };
}

/** An element counts as rendered when it has a box and is not hidden. */
export function isVisible(element: Element, view: Window): boolean {
  const rect = element.getBoundingClientRect();

  if (rect.width <= 0 || rect.height <= 0) {
    return false;
  }

  const computed = view.getComputedStyle(element);

  if (computed.getPropertyValue('display') === 'none') {
    return false;
  }

  const visibility = computed.getPropertyValue('visibility');
  if (visibility === 'hidden' || visibility === 'collapse') {
    return false;
  }

  if (computed.getPropertyValue('opacity') === '0') {
    return false;
  }

  return true;
}

/** Walk up from an event target to the closest tagged element. */
export function findSourceElement(target: EventTarget | null): Element | undefined {
  let current = target as (Element & { parentElement?: Element | null }) | null;

  while (current && typeof current.getAttribute === 'function') {
    if (current.getAttribute('data-snoop-src')) {
      return current;
    }

    current = current.parentElement ?? null;
  }

  return undefined;
}

export function toRect(rect: DOMRect): Rect {
  return {
    x: round(rect.x),
    y: round(rect.y),
    width: round(rect.width),
    height: round(rect.height),
    top: round(rect.top),
    left: round(rect.left),
    right: round(rect.right),
    bottom: round(rect.bottom),
  };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

// SVG presentation attributes are written in their SVG (kebab-case) form:
// Preact sets attributes as named, so strokeWidth would reach the DOM as an
// unknown attribute and the stroke would fall back to 1px with square ends.
export const Icons = {
  scan: (
    <svg viewBox="0 0 18 18" fill="none" class="icon" aria-hidden="true">
      <path
        d="M3 6.5V4.5A1.5 1.5 0 0 1 4.5 3H6.5M11.5 3H13.5A1.5 1.5 0 0 1 15 4.5V6.5M15 11.5V13.5A1.5 1.5 0 0 1 13.5 15H11.5M6.5 15H4.5A1.5 1.5 0 0 1 3 13.5V11.5"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <circle cx="9" cy="9" r="1.5" fill="currentColor" />
    </svg>
  ),
  search: (
    <svg viewBox="0 0 16 16" fill="none" class="icon" aria-hidden="true">
      <circle cx="7" cy="7" r="4.75" stroke="currentColor" stroke-width="1.5" />
      <path d="M10.5 10.5L14 14" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
    </svg>
  ),
  down: (
    <svg viewBox="0 0 14 14" fill="none" class="icon" aria-hidden="true">
      <path
        d="M3.5 5.5L7 9L10.5 5.5"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  ),
  layers: (
    <svg viewBox="0 0 18 18" fill="none" class="icon" aria-hidden="true">
      <path
        d="M9 2.5L15.5 6L9 9.5L2.5 6L9 2.5Z"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
      <path
        d="M2.5 9L9 12.5L15.5 9M2.5 12L9 15.5L15.5 12"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  ),
  box: (
    <svg viewBox="0 0 18 18" fill="none" class="icon" aria-hidden="true">
      <path
        d="M9 2L15 5.25V12.75L9 16L3 12.75V5.25L9 2Z"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
      <path d="M3 5.25L9 8.5L15 5.25M9 8.5V16" stroke="currentColor" stroke-width="1.5" />
    </svg>
  ),
  monitor: (
    <svg viewBox="0 0 16 16" fill="none" class="icon" aria-hidden="true">
      <rect x="2" y="3" width="12" height="8" rx="1.5" stroke="currentColor" stroke-width="1.5" />
      <path d="M6 13.5H10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
    </svg>
  ),
  back: (
    <svg viewBox="0 0 16 16" fill="none" class="icon" aria-hidden="true">
      <path
        d="M10 4L6 8L10 12"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  ),
  forward: (
    <svg viewBox="0 0 16 16" fill="none" class="icon" aria-hidden="true">
      <path
        d="M6 4L10 8L6 12"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  ),
  // Circular arrow (reload), drawn inside the 16x16 box.
  refresh: (
    <svg viewBox="0 0 16 16" fill="none" class="icon" aria-hidden="true">
      <path
        d="M13.5 8A5.5 5.5 0 1 1 8 2.5C9.54 2.5 11.01 3.11 12.12 4.17L13.5 5.5"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <path
        d="M13.5 2.5V5.5H10.5"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  ),
  // Toolbar tools. Stroke icons on a 16x16 grid, 1.5px rounded strokes.
  // Inspect: an arrow pointer picking an element.
  inspect: (
    <svg viewBox="0 0 16 16" fill="none" class="icon" aria-hidden="true">
      <path
        d="M3 2.5L12.5 6.5L8.5 8.5L6.5 12.5L3 2.5Z"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
      <path d="M8.75 8.75L13 13" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
    </svg>
  ),
  // Isolate: corner brackets framing a solid centre, everything else hidden.
  isolate: (
    <svg viewBox="0 0 16 16" fill="none" class="icon" aria-hidden="true">
      <path
        d="M2.5 5.5V3.5A1 1 0 0 1 3.5 2.5H5.5M10.5 2.5H12.5A1 1 0 0 1 13.5 3.5V5.5M13.5 10.5V12.5A1 1 0 0 1 12.5 13.5H10.5M5.5 13.5H3.5A1 1 0 0 1 2.5 12.5V10.5"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <rect x="5.5" y="5.5" width="5" height="5" rx="1" fill="currentColor" />
    </svg>
  ),
  // Box model: margin, border and content as nested boxes.
  boxModel: (
    <svg viewBox="0 0 16 16" fill="none" class="icon" aria-hidden="true">
      <rect
        x="1.75"
        y="1.75"
        width="12.5"
        height="12.5"
        rx="1.5"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-dasharray="2 2"
      />
      <rect x="5" y="5" width="6" height="6" rx="1" stroke="currentColor" stroke-width="1.5" />
    </svg>
  ),
  // Skeleton: a structure outline, a parent with indented children.
  skeleton: (
    <svg viewBox="0 0 16 16" fill="none" class="icon" aria-hidden="true">
      <path
        d="M2.5 3.5H9M5 8H13.5M5 12.5H11M2.5 3.5V12.5"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
      />
    </svg>
  ),
};

'use client';

// Snoop isolated canvas, added by `snoop init`. This is a page only in
// `next dev` (withSnoop adds the .snoop.tsx extension there); `next build`
// ignores it. Delete the snoop-canvas folder to remove it.
import SnoopCanvas from 'snoop-ui/next/canvas';

export default function SnoopCanvasPage() {
  return <SnoopCanvas />;
}

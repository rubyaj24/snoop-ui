import { memo } from 'react';

// INTENTIONAL: dead component: only re-exported from ./index.ts, which nothing imports.
export const OrphanChip = memo(function OrphanChip({ label }: { label: string }) {
  return <span className="orphan-chip">{label}</span>;
});

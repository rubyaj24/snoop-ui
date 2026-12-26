import { memo } from 'react';

// INTENTIONAL: dead component. Exported, but nothing renders or imports it.
// It appears as dead code in the catalog and on /ui/usage.
export const LegacyBanner = memo(function LegacyBanner({ text }: { text: string }) {
  return <aside className="legacy-banner">{text}</aside>;
});

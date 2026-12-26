import { memo, type ReactNode } from 'react';

export const FeatureGrid = memo(function FeatureGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">{children}</div>;
});

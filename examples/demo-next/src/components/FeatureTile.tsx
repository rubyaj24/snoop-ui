import { memo } from 'react';
import { Badge } from './Badge';
import { Card } from './Card';

export interface FeatureTileProps {
  title: string;
  tag: string;
  children?: React.ReactNode;
}

/** Level 3 in the hierarchy: Layout > FeatureGrid > FeatureTile > Card > Badge. */
export const FeatureTile = memo(function FeatureTile({ title, tag, children }: FeatureTileProps) {
  return (
    <Card title={title}>
      <Badge label={tag} />
      {children}
    </Card>
  );
});

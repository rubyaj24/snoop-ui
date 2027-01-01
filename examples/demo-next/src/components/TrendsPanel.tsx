'use client';

import { useEffect } from 'react';
import { Card } from './Card';
import { useDataContext, useTheme } from '../context';

export function TrendsPanel() {
  const theme = useTheme();
  const { region } = useDataContext();
  useEffect(() => {
    // INTENTIONAL: a console error while this panel is on screen (console/error).
    console.error('[snoop demo] trends could not be refreshed; showing cached trends');
  }, []);

  // INTENTIONAL: the same markup written out three times (component/extract-candidate).
  return (
    <Card title={`Trends for ${region}`}>
      <ul data-theme={theme} className="stack-sm">
        <li className="row row-between">
          <div>
            <p className="muted-sm">Trending in Tech</p>
            <p className="strong">#designtokens</p>
            <p className="muted-sm">2.1k posts</p>
          </div>
          <button type="button" className="btn btn-ghost" aria-label="More about #designtokens">
            ⋯
          </button>
        </li>
        <li className="row row-between">
          <div>
            <p className="muted-sm">Trending in Tech</p>
            <p className="strong">#a11y</p>
            <p className="muted-sm">1.4k posts</p>
          </div>
          <button type="button" className="btn btn-ghost" aria-label="More about #a11y">
            ⋯
          </button>
        </li>
        <li className="row row-between">
          <div>
            <p className="muted-sm">Trending in Tech</p>
            <p className="strong">#css</p>
            <p className="muted-sm">980 posts</p>
          </div>
          <button type="button" className="btn btn-ghost" aria-label="More about #css">
            ⋯
          </button>
        </li>
      </ul>
    </Card>
  );
}

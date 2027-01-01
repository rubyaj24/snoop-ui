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
      <ul data-theme={theme} className="space-y-3">
        <li className="flex items-center justify-between">
          <div>
            <p className="text-xs text-gray-500">Trending in Tech</p>
            <p className="font-semibold text-gray-900">#designtokens</p>
            <p className="text-xs text-gray-500">2.1k posts</p>
          </div>
          <button
            type="button"
            className="btn btn-ghost px-2"
            aria-label="More about #designtokens"
          >
            ⋯
          </button>
        </li>
        <li className="flex items-center justify-between">
          <div>
            <p className="text-xs text-gray-500">Trending in Tech</p>
            <p className="font-semibold text-gray-900">#a11y</p>
            <p className="text-xs text-gray-500">1.4k posts</p>
          </div>
          <button type="button" className="btn btn-ghost px-2" aria-label="More about #a11y">
            ⋯
          </button>
        </li>
        <li className="flex items-center justify-between">
          <div>
            <p className="text-xs text-gray-500">Trending in Tech</p>
            <p className="font-semibold text-gray-900">#css</p>
            <p className="text-xs text-gray-500">980 posts</p>
          </div>
          <button type="button" className="btn btn-ghost px-2" aria-label="More about #css">
            ⋯
          </button>
        </li>
      </ul>
    </Card>
  );
}

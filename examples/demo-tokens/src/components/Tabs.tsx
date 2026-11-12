import { useState } from 'react';

export interface TabsProps {
  tabs: string[];
  onChange?: (tab: string) => void;
}

export function Tabs({ tabs, onChange }: TabsProps) {
  const [active, setActive] = useState(tabs[0]);

  return (
    <div className="tabs" role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab}
          type="button"
          role="tab"
          aria-selected={tab === active}
          className="tab"
          onClick={() => {
            setActive(tab);
            onChange?.(tab);
          }}
        >
          {tab}
        </button>
      ))}
    </div>
  );
}

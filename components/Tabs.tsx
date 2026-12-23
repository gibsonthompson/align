'use client';

import { useState } from 'react';

export interface TabDef {
  key: string;
  label: string;
  count?: number;
  alert?: boolean; // something here is waiting on him
  body: React.ReactNode;
}

// Several panels in the space of one. Everything stays mounted, so switching
// never loses something half typed.
export default function Tabs({ tabs, start }: { tabs: TabDef[]; start?: string }) {
  const [on, setOn] = useState(start && tabs.some((t) => t.key === start) ? start : tabs[0].key);
  return (
    <section className="panel tabs">
      <div className="tabs-bar" role="tablist">
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={on === t.key} onClick={() => setOn(t.key)}>
            {t.label}
            {t.alert ? <i className="tabs-dot" aria-label="Needs you" /> : t.count ? <span className="count">{t.count}</span> : null}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.key} role="tabpanel" className="tabs-body" hidden={on !== t.key}>
          {t.body}
        </div>
      ))}
    </section>
  );
}

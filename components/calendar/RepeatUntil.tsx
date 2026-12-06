'use client';

import { addDaysISO, mondayOf, shortDate } from '@/lib/format';

// When a repeat stops: keeps going, the end of this week, four weeks, or a day he picks.
// `from` is the first day it repeats; `value` is the last day, or null to keep going.
export default function RepeatUntil({ from, value, onChange }: { from: string; value: string | null; onChange: (v: string | null) => void }) {
  const weekEnd = addDaysISO(mondayOf(from), 6);
  const fourWeeks = addDaysISO(from, 27);
  const mode = value === null ? 'forever' : value === weekEnd ? 'week' : value === fourWeeks ? 'four' : 'date';
  const opts: { key: typeof mode; label: string; to: string | null }[] = [
    { key: 'forever', label: 'Keeps Going', to: null },
    { key: 'week', label: 'This Week Only', to: weekEnd },
    { key: 'four', label: 'For 4 Weeks', to: fourWeeks },
    { key: 'date', label: 'Until A Date', to: value && mode === 'date' ? value : addDaysISO(from, 13) },
  ];
  return (
    <div className="ru">
      <div className="bs-repeat">
        {opts.map((o) => (
          <button key={o.key} type="button" className="tag" data-on={mode === o.key} onClick={() => onChange(o.to)}>
            {o.label}
          </button>
        ))}
      </div>
      {mode === 'date' && (
        <label className="ru-date">
          <span>Last day</span>
          <input type="date" className="input" value={value ?? ''} min={from} style={{ colorScheme: 'dark', width: 170 }} onChange={(e) => onChange(e.target.value || null)} />
        </label>
      )}
      <span className="dim ru-note">{value ? `Repeats through ${shortDate(value)}, then stops. Everything done stays on record.` : 'Repeats every week until you change it.'}</span>
    </div>
  );
}

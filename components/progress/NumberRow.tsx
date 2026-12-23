'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { logMeasure } from '@/app/actions';
import { shortDate } from '@/lib/format';
import { fmtValue } from '@/lib/habits';
import type { MeasureRow } from '@/lib/progress';
import type { Sector } from '@/lib/types';
import type { SectorLookup } from '@/components/ObjectRow';
import Sheet from '@/components/Sheet';
import MeasureCard from '@/components/progress/MeasureCard';

// One number on one line: where it is, where it is going, and a box to log
// today's. The chart, history and settings open when you click its name.
export default function NumberRow({ m, today, sectors, allSectors, showPage = false }: { m: MeasureRow; today: string; sectors: SectorLookup; allSectors?: Sector[]; showPage?: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState('');
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const s = m.stat;
  const colour = m.sector_id ? (sectors[m.sector_id]?.colour ?? '#8a8a8a') : '#8a8a8a';
  // The pace math, when there is any, beats the simple straight-line read.
  const ok = m.model && !['no_target', 'no_data'].includes(m.model.status) ? !['behind', 'off_track'].includes(m.model.status) : s.onTrack;
  const goal = m.target_value !== null ? `${fmtValue(m.target_value, m.unit === '$' ? '$' : '')}${m.target_date ? ` by ${shortDate(m.target_date)}` : ''}` : m.kind === 'total' && m.period !== 'all' ? `this ${m.period}` : '';

  function log() {
    const v = Number(value.replace(/[$,\s]/g, ''));
    if (value.trim() === '' || !Number.isFinite(v)) return setError('Type a number.');
    setError(null);
    start(async () => {
      const res = await logMeasure(m.id, today, v, '');
      if (!res.ok) return setError(res.error);
      setValue('');
      router.refresh();
    });
  }

  return (
    <div className="nr" style={{ ['--c' as string]: colour }}>
      <button type="button" className="nr-name" onClick={() => setOpen(true)} title="Open the chart and history">
        {m.name}
      </button>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          log();
        }}
      >
        <input inputMode="decimal" value={value} placeholder="Today" aria-label={`Log ${m.name} for today`} onChange={(e) => setValue(e.target.value)} />
        <button type="submit" className="btn" disabled={busy || !value.trim()}>
          {busy ? <Loader2 size={12} className="spin" /> : 'Log'}
        </button>
      </form>
      <span className="nr-sub">
        <span>
          <b>{s.current === null ? 'None yet' : fmtValue(s.current, m.unit)}</b>
          {goal && (m.target_value !== null ? ` of ${goal}` : ` ${goal}`)}
        </span>
          {s.progress !== null && (
            <i className="nr-bar">
              <i style={{ width: `${Math.round(s.progress * 100)}%` }} />
            </i>
          )}
          {ok !== null && <em className={ok ? 'good' : 'soon'}>{s.progress !== null && s.progress >= 1 ? 'Hit' : ok ? 'On track' : 'Behind'}</em>}
          {showPage && m.node && <Link href={`/n/${m.node.id}`}>{m.node.title}</Link>}
      </span>
      {error && <span className="inline-error">{error}</span>}
      <Sheet open={open} onClose={() => setOpen(false)} title={m.name}>
        <MeasureCard m={m} today={today} sectors={sectors} allSectors={allSectors} showPage={showPage} />
      </Sheet>
    </div>
  );
}

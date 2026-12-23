'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { saveSectorPlan } from '@/app/plan-actions';
import { examplesFor, like } from '@/lib/examples';
import type { Sector } from '@/lib/types';

const toNum = (s: string) => (s.trim() === '' ? null : Number(s.replace(/[$,\s]/g, '')));

// Where this part of life is now, where he wants it, and what he will give it.
export default function SectorPlan({ sector, topSlug }: { sector: Sector; topSlug: string }) {
  const router = useRouter();
  const ex = examplesFor(topSlug);
  const [now, setNow] = useState(sector.current_state ?? '');
  const [want, setWant] = useState(sector.desired_state ?? '');
  const [hours, setHours] = useState(sector.weekly_hours === null || sector.weekly_hours === undefined ? '' : String(sector.weekly_hours));
  const [money, setMoney] = useState(sector.monthly_budget === null || sector.monthly_budget === undefined ? '' : String(sector.monthly_budget));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const f = (document.activeElement as HTMLElement | null)?.dataset?.field;
    if (f !== 'now') setNow(sector.current_state ?? '');
    if (f !== 'want') setWant(sector.desired_state ?? '');
  }, [sector.current_state, sector.desired_state]);

  async function save(patch: Parameters<typeof saveSectorPlan>[1]) {
    setError(null);
    const res = await saveSectorPlan(sector.id, patch);
    if (!res.ok) setError(res.error);
    else router.refresh();
  }

  return (
    <section className="panel">
      <div className="panel-body sp-grid">
        <label className="field">
          <span className="field-label">Right now</span>
          <textarea data-field="now" className="textarea" rows={2} value={now} maxLength={5000} placeholder={like(ex.now)} onChange={(e) => setNow(e.target.value)} onBlur={() => now !== (sector.current_state ?? '') && save({ current_state: now })} />
        </label>
        <label className="field">
          <span className="field-label">What you want</span>
          <textarea data-field="want" className="textarea" rows={2} value={want} maxLength={5000} placeholder={like(ex.want)} onChange={(e) => setWant(e.target.value)} onBlur={() => want !== (sector.desired_state ?? '') && save({ desired_state: want })} />
        </label>
        <label className="field">
          <span className="field-label">Hours a week</span>
          <input
            className="input"
            inputMode="decimal"
            value={hours}
            placeholder="10"
            onChange={(e) => setHours(e.target.value.replace(/[^\d.]/g, ''))}
            onBlur={() => {
              const v = toNum(hours);
              if (v !== (sector.weekly_hours ?? null)) save({ weekly_hours: v });
            }}
          />
        </label>
        <label className="field">
          <span className="field-label">Dollars a month</span>
          <input
            className="input"
            inputMode="decimal"
            value={money}
            placeholder="$150"
            onChange={(e) => setMoney(e.target.value)}
            onBlur={() => {
              const v = toNum(money);
              if (v !== (sector.monthly_budget ?? null)) save({ monthly_budget: v });
            }}
          />
        </label>
      </div>
      {error && <div className="inline-error">{error}</div>}
    </section>
  );
}

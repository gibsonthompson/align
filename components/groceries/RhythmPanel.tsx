'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarClock, Loader2, PackageX } from 'lucide-react';
import Dropdown from '@/components/Dropdown';
import { markRanOut, saveSettings } from '@/app/grocery-actions';
import { countdown, money, shortDate } from '@/lib/format';
import { WEEKDAYS, type GrocerySettings, type GroceryStats } from '@/lib/groceries';

const DAY_OPTIONS = [{ value: '0', label: 'No Set Day' }, ...WEEKDAYS.map((d, i) => ({ value: String(i + 1), label: d }))];

// How long a trip lasts, when the food will run out, and the set shopping day.
export default function RhythmPanel({ stats, settings }: { stats: GroceryStats; settings: GrocerySettings }) {
  const router = useRouter();
  const [budget, setBudget] = useState(settings.weekly_budget ? String(settings.weekly_budget) : '');
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  useEffect(() => setBudget(settings.weekly_budget ? String(settings.weekly_budget) : ''), [settings.weekly_budget]);

  function save(patch: Partial<GrocerySettings>) {
    setError(null);
    start(async () => {
      const res = await saveSettings({ ...settings, ...patch });
      if (!res.ok) return setError(res.error);
      router.refresh();
    });
  }

  function saveBudget() {
    const clean = budget.replace(/[$,\s]/g, '');
    const value = clean === '' ? null : Number(clean);
    if (value !== null && !Number.isFinite(value)) return setError('Enter the budget as a number, like 120.');
    if (value === settings.weekly_budget) return;
    save({ weekly_budget: value });
  }

  function ranOut() {
    setError(null);
    setNote(null);
    start(async () => {
      const res = await markRanOut();
      if (!res.ok) return setError(res.error);
      setNote(`Marked. That trip lasted ${Math.max(1, res.data?.days ?? 0)} days.`);
      router.refresh();
    });
  }

  const next = countdown(stats.nextPlanned);
  const runOut = countdown(stats.runOutOn);
  const lastLabel = stats.lastTrip ? `${shortDate(stats.lastTrip.purchased_on)}${stats.daysSince !== null ? `, ${stats.daysSince === 0 ? 'today' : `${stats.daysSince} ${stats.daysSince === 1 ? 'day' : 'days'} ago`}` : ''}` : 'None yet';
  const alreadyOut = Boolean(stats.lastTrip?.ran_out_on);

  return (
    <div className="gr-rhythm">
      <div className="gr-lasts">
        <span className="stat-label">A full trip lasts</span>
        <div className="gr-lasts-value">
          {stats.lasts !== null ? (
            <>
              {Number.isInteger(stats.lasts) ? stats.lasts : stats.lasts.toFixed(1)} <span className="dim">days</span>
            </>
          ) : (
            <span className="dim">Not Enough Trips Yet</span>
          )}
        </div>
        {stats.lastsSource && (
          <span className="gr-hint">
            {stats.lastsSource === 'ran_out' ? 'From the days you marked the food gone' : stats.lastsSource === 'next_trip' ? 'From the gap between full trips' : 'From marked run-outs and gaps between trips'}
            , last {Math.min(8, stats.stretches.length)} trips
          </span>
        )}
      </div>

      <div className="bal gr-facts">
        <div className="gr-fact">
          <span className="stat-label">Last Full Trip</span>
          <b>{lastLabel}</b>
        </div>
        <div className="gr-fact">
          <span className="stat-label">Food Runs Out</span>
          <b className={alreadyOut || runOut?.tone === 'late' ? 'late' : undefined}>
            {alreadyOut ? `Ran out ${shortDate(stats.lastTrip!.ran_out_on)}` : stats.runOutOn ? `${shortDate(stats.runOutOn)}, ${runOut?.text.toLowerCase()}` : 'Not known yet'}
          </b>
        </div>
        <div className="gr-fact">
          <span className="stat-label">Next Planned Trip</span>
          <b>{stats.nextPlanned ? `${shortDate(stats.nextPlanned)}, ${next?.text.toLowerCase()}` : 'Pick a day below'}</b>
        </div>
        <div className="gr-fact">
          <span className="stat-label">You Usually Shop</span>
          <b>{stats.commonDay ? `${WEEKDAYS[stats.commonDay - 1]}s` : 'Not known yet'}</b>
        </div>
      </div>

      {stats.gapWarning !== null && (
        <div className="gr-warn">
          <CalendarClock size={14} />
          <p>
            At this rate the food runs out {stats.gapWarning} {stats.gapWarning === 1 ? 'day' : 'days'} before your planned trip. Buy a little more this time, or shop earlier.
          </p>
        </div>
      )}

      <p className="gr-advice">{stats.advice}</p>

      <div className="gr-settings">
        <label className="field">
          <span className="field-label">Set Shopping Day</span>
          <Dropdown label="Set shopping day" value={String(settings.shop_day ?? 0)} options={DAY_OPTIONS} onChange={(v) => save({ shop_day: v === '0' ? null : Number(v) })} disabled={busy} />
        </label>
        <label className="field">
          <span className="field-label">Weekly Budget</span>
          <input
            className="input"
            inputMode="decimal"
            value={budget}
            placeholder={stats.avgWeek ? `About ${money(Math.round(stats.avgWeek))} now` : 'Optional'}
            onChange={(e) => setBudget(e.target.value)}
            onBlur={saveBudget}
            onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
            disabled={busy}
          />
        </label>
      </div>

      {error && <div className="form-error">{error}</div>}
      <div className="gr-ranout-row">
        <button type="button" className="btn" onClick={ranOut} disabled={busy || !stats.lastTrip || alreadyOut}>
          {busy ? <Loader2 size={14} className="spin" /> : <PackageX size={14} />} {alreadyOut ? 'Marked Out of Food' : 'Out of Food Today'}
        </button>
        <span className="gr-hint">{note ?? 'Tap the day the groceries run out. It is the most accurate way to learn how long a trip lasts.'}</span>
      </div>
    </div>
  );
}

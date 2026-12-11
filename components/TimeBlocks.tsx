'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarClock, Loader2 } from 'lucide-react';
import { clearTimeBlocks, setTimeBlocks } from '@/app/actions';
import { clock } from '@/lib/tz';
import { todayISO } from '@/lib/format';
import type { HabitRow } from '@/lib/progress';
import Sheet from '@/components/Sheet';
import Dropdown from '@/components/Dropdown';
import RepeatUntil from '@/components/calendar/RepeatUntil';

// The Cadence property as real time blocks: which days, from when to when, and
// when it stops. Saving puts the blocks on the calendar (the same routine the
// Habit panel shows) and writes the cadence line for you.

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const PRESETS: { label: string; days: number[] }[] = [
  { label: 'Every Day', days: [1, 2, 3, 4, 5, 6, 7] },
  { label: 'Weekdays', days: [1, 2, 3, 4, 5] },
  { label: 'Mon To Sat', days: [1, 2, 3, 4, 5, 6] },
];
// Quarter hours from 5 AM to 11 PM, as on the calendar.
const TIMES = Array.from({ length: (23 - 5) * 4 + 1 }, (_, i) => 5 * 60 + i * 15).map((m) => ({ value: String(m), label: clock(m) }));

export default function TimeBlocks({ nodeId, cadence, habit, archived }: { nodeId: string; cadence: string; habit: HabitRow | null; archived: boolean }) {
  const router = useRouter();
  const blocks = habit && habit.auto_place && habit.window_start !== null && habit.window_end !== null ? habit : null;
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState<number[]>([]);
  const [start, setStart] = useState(9 * 60);
  const [end, setEnd] = useState(10 * 60);
  const [until, setUntil] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, run] = useTransition();

  const openEditor = () => {
    // Start from what is set, or from the habit's days, or weekdays at 9.
    setDays(habit?.schedule === 'daily' ? [1, 2, 3, 4, 5, 6, 7] : habit?.days?.length ? habit.days : [1, 2, 3, 4, 5]);
    setStart(habit?.window_start ?? 9 * 60);
    setEnd(habit?.window_end !== null && habit?.window_end !== undefined && habit.window_start !== null ? habit.window_end : (habit?.window_start ?? 9 * 60) + (habit?.minutes ?? 60));
    setUntil(habit?.ends_on ?? null);
    setError(null);
    setConfirmClear(false);
    setOpen(true);
  };

  const endOptions = useMemo(() => TIMES.filter((t) => Number(t.value) > start), [start]);
  const minutes = end - start;
  const key = [...days].sort().join(',');
  const preset = PRESETS.find((p) => p.days.join(',') === key);
  const toggle = (n: number) => setDays((d) => (d.includes(n) ? d.filter((x) => x !== n) : [...d, n].sort()));

  const length = minutes >= 60 ? `${Math.floor(minutes / 60)} hr${minutes % 60 ? ` ${minutes % 60} min` : ''}` : `${minutes} min`;

  function save() {
    setError(null);
    run(async () => {
      const res = await setTimeBlocks(nodeId, { days, start, end, until });
      if (!res.ok) return setError(res.error);
      setOpen(false);
      router.refresh();
    });
  }

  function clear() {
    setError(null);
    run(async () => {
      const res = await clearTimeBlocks(nodeId);
      if (!res.ok) return setError(res.error);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <div className="tb-value">
        {cadence ? <span className="tb-text">{cadence}</span> : <span className="dim">No time blocks yet</span>}
        {!archived && (
          <button type="button" className="tb-set" onClick={openEditor}>
            <CalendarClock size={14} strokeWidth={2.4} />
            {blocks ? 'Change Time Blocks' : 'Set Time Blocks'}
          </button>
        )}
      </div>

      <Sheet open={open} title="Time Blocks" onClose={() => !busy && setOpen(false)}>
        <div className="tb-sheet">
          <div className="field">
            <span className="field-label">Days</span>
            <div className="tb-presets">
              {PRESETS.map((p) => (
                <button key={p.label} type="button" className="tag" data-on={preset?.label === p.label} onClick={() => setDays(p.days)}>
                  {p.label}
                </button>
              ))}
            </div>
            <div className="bs-days" role="group" aria-label="Days it repeats on">
              {DAY_LETTERS.map((l, i) => (
                <button key={i} type="button" className="bs-day" aria-pressed={days.includes(i + 1)} aria-label={DAY_NAMES[i]} onClick={() => toggle(i + 1)}>
                  {l}
                </button>
              ))}
            </div>
          </div>

          <div className="tb-times">
            <div className="field">
              <span className="field-label">Starts</span>
              <Dropdown
                label="Start time"
                value={String(start)}
                options={TIMES.filter((t) => Number(t.value) < 23 * 60)}
                onChange={(v) => {
                  const s = Number(v);
                  setStart(s);
                  if (end <= s) setEnd(Math.min(s + Math.max(minutes, 15), 23 * 60));
                }}
              />
            </div>
            <div className="field">
              <span className="field-label">Ends</span>
              <Dropdown label="End time" value={String(end)} options={endOptions} onChange={(v) => setEnd(Number(v))} />
            </div>
          </div>

          <div className="field">
            <span className="field-label">Until</span>
            <RepeatUntil from={todayISO()} value={until} onChange={setUntil} />
          </div>

          <p className="tb-summary">
            {days.length
              ? `${clock(start)} to ${clock(end)} (${length}), ${preset ? { 'Every Day': 'every day', Weekdays: 'every weekday', 'Mon To Sat': 'Monday to Saturday' }[preset.label] : days.map((d) => DAY_NAMES[d - 1]).join(', ')}, kept on your calendar. Tracked as a habit; delete one day and only that day goes.`
              : 'Pick at least one day.'}
          </p>

          {error && <p className="form-error">{error}</p>}

          <div className="tb-foot">
            {blocks &&
              (confirmClear ? (
                <button type="button" className="btn danger" disabled={busy} onClick={clear}>
                  Yes, Take Them Off
                </button>
              ) : (
                <button type="button" className="btn ghost" disabled={busy} onClick={() => setConfirmClear(true)}>
                  Take Off Calendar
                </button>
              ))}
            <button type="button" className="btn primary" disabled={busy || !days.length || end <= start} onClick={save}>
              {busy ? <Loader2 size={15} className="spin" /> : null}
              Save Time Blocks
            </button>
          </div>
        </div>
      </Sheet>
    </>
  );
}

'use client';

import Link from 'next/link';
import { Check, Clock3, Flag, Plus } from 'lucide-react';
import { clock, duration } from '@/lib/tz';
import { titleCase } from '@/lib/format';
import type { CalendarNode } from '@/lib/calendar';
import type { SectorLookup } from '@/components/ObjectRow';
import { blockTitle, type CalBlock } from '@/components/calendar/shared';

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// The week on a phone: one list per day, every block with its full time,
// readable at a glance and tappable, instead of seven squeezed columns.
export default function WeekAgenda({
  days,
  today,
  blocks,
  dueByDay,
  eventsByDay,
  lookup,
  onOpen,
  onCreate,
  onOpenDay,
  onToggleDone,
}: {
  days: string[];
  today: string;
  blocks: CalBlock[];
  dueByDay: Map<string, CalendarNode[]>;
  eventsByDay: Map<string, CalendarNode[]>;
  lookup: SectorLookup;
  onOpen: (b: CalBlock) => void;
  onCreate: (date: string) => void;
  onOpenDay: (date: string) => void;
  onToggleDone: (b: CalBlock) => void;
}) {
  const colour = (id: string | null) => (id ? (lookup[id]?.colour ?? '#8a8a8a') : '#8a8a8a');

  return (
    <div className="wa">
      {days.map((d, i) => {
        const list = blocks.filter((b) => b.date === d).sort((a, b) => a.s - b.s);
        const chips = [...(eventsByDay.get(d) ?? []).map((n) => ({ n, kind: 'event' as const })), ...(dueByDay.get(d) ?? []).map((n) => ({ n, kind: 'due' as const }))];
        const planned = list.filter((b) => b.status !== 'skipped').reduce((n, b) => n + (b.e - b.s), 0);
        const [, m, day] = d.split('-').map(Number);
        return (
          <section key={d} className="wa-day" data-today={d === today} data-past={d < today}>
            <div className="wa-head">
              <button type="button" className="wa-date" onClick={() => onOpenDay(d)} aria-label={`Open ${DOW[i]} ${MONTHS[m - 1]} ${day}`}>
                <span className="wa-dow">{DOW[i]}</span>
                <span className="wa-num">{day}</span>
                <span className="wa-mon">{MONTHS[m - 1]}</span>
              </button>
              {planned > 0 && <span className="wa-load">{duration(planned)} planned</span>}
              <button type="button" className="btn icon ghost wa-add" onClick={() => onCreate(d)} aria-label={`Add a block on ${DOW[i]}`}>
                <Plus size={16} />
              </button>
            </div>

            {chips.length > 0 && (
              <div className="wa-chips">
                {chips.map(({ n, kind }) => (
                  <Link key={`${kind}:${n.id}`} href={`/n/${n.id}`} className={`chip ${kind}`} data-done={n.status === 'done'} style={{ ['--c' as string]: colour(n.sector_id) }}>
                    {kind === 'event' ? <Flag size={11} /> : n.scheduled ? <Clock3 size={11} /> : <i className="swatch" aria-hidden />}
                    <span>{titleCase(n.title)}</span>
                  </Link>
                ))}
              </div>
            )}

            {list.length === 0 ? (
              <button type="button" className="wa-empty" onClick={() => onCreate(d)}>
                Nothing planned
              </button>
            ) : (
              <div className="wa-list">
                {list.map((b) => (
                  <div key={`${b.id}:${b.date}`} className="wa-item" data-status={b.status} style={{ ['--c' as string]: colour(b.sector_id) }}>
                    <button
                      type="button"
                      className="blk-check"
                      aria-label={b.status === 'done' ? 'Mark not done' : 'Mark done'}
                      aria-pressed={b.status === 'done'}
                      onClick={() => onToggleDone(b)}
                    >
                      <Check size={11} strokeWidth={3.4} />
                    </button>
                    <button type="button" className="wa-main" onClick={() => onOpen(b)}>
                      <span className="wa-title">{blockTitle(b)}</span>
                      <span className="wa-time">
                        {clock(b.s)} to {b.e >= 1440 ? 'Midnight' : clock(b.e)}
                      </span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

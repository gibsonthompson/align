import Link from 'next/link';
import { Orbit } from 'lucide-react';
import { getToday } from '@/lib/data';
import { getHabits } from '@/lib/progress';
import HabitItem from '@/components/progress/HabitItem';
import { NODE_KINDS } from '@/lib/kinds';
import { sectorLookup } from '@/lib/sectors';
import { countdown, dueLabel, greeting, longToday, spanLabel, titleCase, todayISO } from '@/lib/format';
import { clock, utcToZoned } from '@/lib/tz';
import type { AlignNode, Block } from '@/lib/types';
import TopBar from '@/components/TopBar';
import TodoRow from '@/components/TodoRow';
import EmptyState from '@/components/EmptyState';

export const dynamic = 'force-dynamic';

// Today on one screen: when, what, and what it is for.
export default async function TodayPage() {
  const [t, habits] = await Promise.all([getToday(), getHabits()]);
  const todayStr = todayISO();
  const lookup = sectorLookup(t.sectors);
  const colour = (id: string | null) => (id ? (lookup[id]?.colour ?? '#8a8a8a') : '#8a8a8a');
  const habitsToday = habits.filter((h) => !h.paused && (h.stat.dueToday || h.stat.doneToday));
  const dueToday = t.due.filter((n) => n.due_date === todayStr);
  const later = t.due.filter((n) => n.due_date !== todayStr);
  const aims = [...t.objectives, ...t.periods];
  const nowMs = Date.now();
  const nothing = !habits.length && !t.schedule.length && !t.tomorrow.length && !t.overdue.length && !t.due.length && !aims.length && !t.events.length;

  const todo = (n: AlignNode) => {
    const d = dueLabel(n.due_date);
    return <TodoRow key={n.id} id={n.id} title={n.title} colour={colour(n.sector_id)} tag={d?.tone === 'later' ? d.text.replace('Due ', '') : (d?.text.replace(/^Due /, '') ?? '')} tone={d?.tone} from={n.sector_id ? lookup[n.sector_id]?.name : undefined} />;
  };

  const slot = (b: Block) => {
    const a = utcToZoned(b.start_at);
    const z = utcToZoned(b.end_at);
    const live = new Date(b.start_at).getTime() <= nowMs && new Date(b.end_at).getTime() > nowMs;
    const past = new Date(b.end_at).getTime() <= nowMs;
    return (
      <Link key={b.id} href={b.node_id ? `/n/${b.node_id}` : `/calendar?view=day&date=${a.date}`} className="when" data-status={b.status} data-now={live} data-past={past} style={{ ['--c' as string]: colour(b.sector_id) }}>
        <b>{titleCase(b.title || b.node?.title || 'Untitled')}</b>
        <span>
          {clock(a.minutes)} to {clock(z.minutes)}
          {live ? ', now' : b.status === 'done' ? ', done' : ''}
        </span>
      </Link>
    );
  };

  return (
    <>
      <TopBar title={`${greeting()}, Gibson`}>
        <span className="top-note">{longToday()}</span>
      </TopBar>
      <div className="content fit">
        {nothing ? (
          <section className="panel">
            <EmptyState big Icon={Orbit} title="Nothing Here Yet" body="Pick a sector up top and add one goal. Its to-dos show up here on the day they are due." />
          </section>
        ) : (
          <div className="today">
            <section className="panel">
              <div className="panel-head">
                <h2 className="panel-title">Schedule</h2>
                <Link href="/calendar?view=day" className="panel-note">
                  Calendar
                </Link>
              </div>
              <div className="panel-scroll">
                {t.schedule.map(slot)}
                {!t.schedule.length && (
                  <div className="empty">
                    <p>
                      <b>Open day.</b> <Link href="/calendar?view=day">Put something on it</Link>
                    </p>
                  </div>
                )}
                {t.tomorrow.length > 0 && <div className="today-sub">Tomorrow</div>}
                {t.tomorrow.map(slot)}
              </div>
            </section>

            <section className="panel today-wide">
              <div className="panel-head">
                <h2 className="panel-title">To-Dos</h2>
                {t.overdue.length > 0 && <span className="ol-tag late">{t.overdue.length} late</span>}
              </div>
              <div className="panel-scroll">
                {dueToday.map(todo)}
                {later.length > 0 && <div className="today-sub">Next Two Weeks</div>}
                {later.map(todo)}
                {t.overdue.length > 0 && <div className="today-sub">Late</div>}
                {t.overdue.map(todo)}
                {!t.due.length && !t.overdue.length && <EmptyState Icon={Orbit} title="All clear" body="Nothing is due in the next two weeks." />}
              </div>
            </section>

            <div className="today-side">
              {habitsToday.length > 0 && (
                <section className="panel">
                  <div className="panel-head">
                    <h2 className="panel-title">Habits</h2>
                    <Link href="/progress" className="panel-note">
                      {habitsToday.filter((h) => h.stat.doneToday).length} of {habitsToday.length} done
                    </Link>
                  </div>
                  <div className="panel-scroll">
                    {habitsToday.map((h) => (
                      <HabitItem key={h.id} h={h} today={todayStr} sectors={lookup} />
                    ))}
                  </div>
                </section>
              )}
              {(aims.length > 0 || t.events.length > 0) && (
                <section className="panel">
                  <div className="panel-head">
                    <h2 className="panel-title">What It Is For</h2>
                  </div>
                  <div className="panel-scroll">
                    {t.events.map((n) => (
                      <Aim key={n.id} n={n} colour={colour(n.sector_id)} tag={countdown(n.event_date)?.text ?? ''} />
                    ))}
                    {aims.map((n) => (
                      <Aim key={n.id} n={n} colour={colour(n.sector_id)} tag={n.type === 'objective' ? (dueLabel(n.due_date)?.text.replace('Due ', 'By ') ?? '') : spanLabel(n.start_date, n.due_date, n.type)} />
                    ))}
                  </div>
                </section>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function Aim({ n, colour, tag }: { n: AlignNode; colour: string; tag: string }) {
  const { Icon } = NODE_KINDS[n.type];
  return (
    <Link href={`/n/${n.id}`} className="ol-row aim" style={{ ['--c' as string]: colour }}>
      <Icon size={13} strokeWidth={2.2} />
      <span>{n.title}</span>
      {tag && <span className="ol-tag">{tag}</span>}
    </Link>
  );
}

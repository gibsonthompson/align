import type { Metadata } from 'next';
import { Gauge, Repeat } from 'lucide-react';
import { requireSession } from '@/lib/auth';
import { getSectors } from '@/lib/data';
import { getHabits, getMeasures } from '@/lib/progress';
import { sectorLookup } from '@/lib/sectors';
import { todayISO } from '@/lib/format';
import TopBar from '@/components/TopBar';
import EmptyState from '@/components/EmptyState';
import HabitItem from '@/components/progress/HabitItem';
import NumberRow from '@/components/progress/NumberRow';
import ProgressActions from '@/components/progress/ProgressActions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Progress · Align' };

export default async function ProgressPage() {
  await requireSession();
  const [habits, measures, sectors] = await Promise.all([getHabits(), getMeasures(), getSectors()]);
  const today = todayISO();
  const lookup = sectorLookup(sectors);
  const active = habits.filter((h) => !h.paused);
  const due = active.filter((h) => h.stat.dueToday || h.stat.doneToday);
  const doneToday = active.filter((h) => h.stat.doneToday).length;

  return (
    <>
      <TopBar title="Progress">
        <ProgressActions today={today} sectors={sectors} canPlace={active.length > 0} />
      </TopBar>
      <div className="content fit">
        <div className="split half">
          <section className="panel">
            <div className="panel-head">
              <h2 className="panel-title">Habits</h2>
              <span className="panel-note">{due.length ? `${doneToday} of ${due.length} done today. ` : ''}Click any day to change it</span>
            </div>
            <div className="panel-scroll">
              {habits.map((h) => (
                <HabitItem key={h.id} h={h} today={today} sectors={lookup} full />
              ))}
              {!habits.length && <EmptyState Icon={Repeat} title="No habits yet" body="Open a routine, like Lifetime Monday to Saturday, and press Set Time Blocks. It lands here with a streak." />}
            </div>
          </section>
          <section className="panel">
            <div className="panel-head">
              <h2 className="panel-title">Numbers</h2>
              <span className="panel-note">Click a name for its chart</span>
            </div>
            <div className="panel-scroll">
              {measures.map((m) => (
                <NumberRow key={m.id} m={m} today={today} sectors={lookup} allSectors={sectors} showPage />
              ))}
              {!measures.length && <EmptyState Icon={Gauge} title="No numbers yet" body="Press Track A Number and add one that proves it is working, like Google reviews for Toro or your body weight." />}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

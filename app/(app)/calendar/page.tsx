import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { todayISO } from '@/lib/format';
import { getCalendar, type CalendarNode } from '@/lib/calendar';
import { db } from '@/lib/db';
import { isId } from '@/lib/ids';
import Calendar from '@/components/calendar/Calendar';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Calendar · Align' };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

  // A fresh load (refresh, reopening the app, the home screen icon) always opens
  // on today. Moving between days inside the calendar keeps the day picked.
  // Browsers mark a full page load as a document request; moves inside the app are not.
  const h = await headers();
  const fullLoad = h.get('sec-fetch-dest') === 'document' || h.get('sec-fetch-mode') === 'navigate';
  const date = one(sp.date);
  if (fullLoad && date && date !== todayISO() && !one(sp.schedule)) {
    const view = one(sp.view);
    redirect(view === 'week' || view === 'month' || view === 'day' ? `/calendar?view=${view}` : '/calendar');
  }

  const data = await getCalendar(one(sp.view), date);

  // "Schedule It" from a page opens the calendar with that page ready to place.
  let scheduleNode: CalendarNode | null = null;
  const sid = one(sp.schedule);
  if (isId(sid)) {
    const { data: n } = await db()
      .from('align_nodes')
      .select('id, type, title, status, sector_id, parent_id, due_date, start_date, event_date, location, effort_minutes, done_criteria, actionable')
      .eq('id', sid)
      .eq('archived', false)
      .maybeSingle();
    scheduleNode = (n as CalendarNode | null) ?? null;
  }

  return (
    <Calendar key={`${data.view}:${data.from}`} data={data} explicitView={Boolean(one(sp.view))} scheduleNode={scheduleNode} />
  );
}

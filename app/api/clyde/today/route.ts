import { db } from '@/lib/db';
import { clydeAuthorized } from '@/lib/clyde-auth';
import { getSesh, needleMovers, openSessionNotes } from '@/lib/sesh';
import { isISODate } from '@/lib/format';
import { TOOLS } from '@/lib/mcp/tools';
import { addDaysISO, todayISO } from '@/lib/format';
import { getLifestyle } from '@/lib/profile';
import { utcToZoned } from '@/lib/tz';

// Clyde's morning read of Align: today's calendar, habits due, what is due or
// overdue, the goals in play with how they are tracking, this week's plan
// warnings, and the vision behind it all. The VoiceAI Connect backend calls
// this with x-clyde-secret before the briefing call and turns it into the
// "your day" and "direction" parts of the briefing. Read only.
//
// ?date=YYYY-MM-DD reads another day's calendar only (for "what's on Friday").

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

type J = Record<string, unknown>;
const run = async (name: string, args: J, origin: string): Promise<J> => {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return {};
  try {
    return (await tool.run(args, { origin })) as J;
  } catch {
    return {};
  }
};

// "18:30" to "6:30 PM".
function spoken(hm: unknown): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hm ?? ''));
  if (!m) return String(hm ?? '');
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h >= 12 && h < 24 ? 'PM' : 'AM'}`;
}

export async function GET(req: Request) {
  if (!clydeAuthorized(req)) return Response.json({ error: 'unauthorized' }, { status: 401 });
  const url = new URL(req.url);
  const origin = url.origin;
  const today = todayISO();
  const asked = url.searchParams.get('date');
  if (asked && isISODate(asked) && asked !== today) return Response.json(await otherDay(asked, origin), { headers: { 'Cache-Control': 'no-store' } });

  const [cal, due, progress, plan, life, vision, goals, sectorRows, sesh] = await Promise.all([
    run('get_calendar', { from: today, to: today }, origin),
    run('get_due', { days: 7 }, origin),
    run('get_progress', {}, origin),
    run('check_plan', {}, origin),
    getLifestyle().catch(() => null),
    db().from('align_nodes').select('id, title, body').eq('archived', false).eq('type', 'vision').in('status', ['active', 'planned']).limit(3),
    db()
      .from('align_nodes')
      .select('id, title, type, status, due_date, parent_id, sector_id')
      .eq('archived', false)
      .in('type', ['milestone', 'objective', 'micro_goal', 'project', 'commitment'])
      .eq('status', 'active')
      .order('due_date', { ascending: true, nullsFirst: false })
      .limit(40),
    db().from('align_sectors').select('id, name'),
    getSesh().catch(() => null),
  ]);
  const sectorName = new Map(((sectorRows.data ?? []) as { id: string; name: string }[]).map((s) => [s.id, s.name]));

  // Titles of the things each item is part of, so "do X" can be said as "do X, toward Y".
  const goalRows = (goals.data ?? []) as { id: string; title: string; type: string; due_date: string | null; parent_id: string | null; sector_id: string | null }[];
  const dueAll = [...((due.overdue as J[]) ?? []), ...((due.due as J[]) ?? []), ...((due.ready_to_do as J[]) ?? [])];
  const parentIds = new Set<string>();
  for (const g of goalRows) if (g.parent_id) parentIds.add(g.parent_id);
  const { data: idsWithParents } = dueAll.length
    ? await db().from('align_nodes').select('id, parent_id').in('id', dueAll.map((n) => String(n.id)))
    : { data: [] };
  const parentOf = new Map(((idsWithParents ?? []) as { id: string; parent_id: string | null }[]).map((r) => [r.id, r.parent_id]));
  for (const p of parentOf.values()) if (p) parentIds.add(p);
  const { data: parents } = parentIds.size ? await db().from('align_nodes').select('id, title').in('id', [...parentIds]) : { data: [] };
  const titleOf = new Map(((parents ?? []) as { id: string; title: string }[]).map((r) => [r.id, r.title]));
  const partOf = (id: unknown) => {
    const p = parentOf.get(String(id));
    return p ? titleOf.get(p) ?? null : null;
  };

  const day = ((cal.days as J[]) ?? [])[0] ?? {};
  const blocks = [...((day.blocks as J[]) ?? [])].sort((a, b) => String(a.start).localeCompare(String(b.start))).map((b) => ({
    time: `${spoken(b.start)} to ${spoken(b.end)}`,
    title: b.title,
    sector: b.sector ?? null,
    status: b.status,
  }));
  // Open stretches of 45 minutes or more still ahead today.
  const nowMin = utcToZoned(new Date().toISOString()).minutes;
  const toMin = (hm: string) => {
    const [h, m] = hm.split(':').map(Number);
    return h * 60 + m;
  };
  const pad = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
  const freeGaps = ((day.free as J[]) ?? [])
    .map((g) => ({ from: Math.max(toMin(String(g.start)), nowMin), to: toMin(String(g.end)) }))
    .filter((g) => g.to - g.from >= 45)
    .map((g) => `${spoken(pad(g.from))} to ${spoken(pad(g.to))}`);

  const item = (n: J) => ({
    title: n.title,
    kind: n.kind,
    ...(n.due_date ? { due: n.due_date } : {}),
    ...(n.effort_minutes ? { minutes: n.effort_minutes } : {}),
    ...(partOf(n.id) ? { toward: partOf(n.id) } : {}),
  });
  const habits = ((progress.habits as J[]) ?? []).filter((h) => !h.paused);
  const measures = (progress.measures as J[]) ?? [];

  const out = {
    date: today,
    weekday: day.weekday ?? null,
    calendar: blocks,
    free_time_today: freeGaps,
    habits_today: habits
      .filter((h) => h.due_today)
      .map((h) => ({ title: h.title, ...(h.window ? { window: String(h.window).split(' to ').map(spoken).join(' to ') } : {}), done: h.done_today, streak: h.streak, this_week: h.this_week })),
    habits_slipping: habits
      .filter((h) => typeof h.last_4_weeks === 'string' && parseInt(String(h.last_4_weeks), 10) < 60)
      .map((h) => ({ title: h.title, last_4_weeks: h.last_4_weeks })),
    overdue: ((due.overdue as J[]) ?? []).slice(0, 6).map(item),
    due_today: ((due.due as J[]) ?? []).filter((n) => n.due_date === today).map(item),
    due_this_week: ((due.due as J[]) ?? []).filter((n) => n.due_date !== today && String(n.due_date ?? '') <= addDaysISO(today, 6)).slice(0, 6).map(item),
    next_actions: ((due.ready_to_do as J[]) ?? []).filter((n) => !n.due_date).slice(0, 6).map(item),
    goals: goalRows.map((g) => ({
      title: g.title,
      kind: g.type === 'objective' ? '90-day objective' : g.type === 'micro_goal' ? 'micro goal' : g.type,
      ...(g.due_date ? { due: g.due_date } : {}),
      ...(g.sector_id && sectorName.get(g.sector_id) ? { sector: sectorName.get(g.sector_id) } : {}),
      ...(g.parent_id && titleOf.get(g.parent_id) ? { toward: titleOf.get(g.parent_id) } : {}),
    })),
    measures: measures.map((m) => ({
      name: m.name,
      current: (m.current as J | undefined)?.value ?? null,
      ...(m.target_value !== undefined ? { target: m.target_value } : {}),
      ...(m.progress ? { progress: m.progress } : {}),
      ...(m.on_track !== undefined ? { on_track: m.on_track } : {}),
    })),
    events_coming: ((due.upcoming_events as J[]) ?? []).slice(0, 4).map((n) => ({ title: n.title, date: n.event_date })),
    reviews_due: ((due.reviews_due as J[]) ?? []).map((r) => ({ title: r.title, date: r.review_date })),
    plan_warnings: ((plan.issues as J[]) ?? []).filter((i) => i.severity === 'high' || i.severity === 'medium').map((i) => i.message),
    // SESH, his work app (read only): only the tasks that move things forward, and his open session notes.
    sesh: sesh
      ? {
          needle_movers: needleMovers(sesh, goalRows.map((g) => g.title), today).map((t) => ({
            task: t.text.slice(0, 240),
            why: t.why,
            ...(t.business ? { business: t.business } : {}),
            ...(t.date ? { date: t.date } : {}),
          })),
          session_notes: openSessionNotes(sesh).map((n) => n.text.slice(0, 240)),
        }
      : null,
    vision: {
      lifestyle: life?.vision || null,
      non_negotiables: life?.non_negotiables ?? [],
      pages: ((vision.data ?? []) as { title: string; body: string | null }[]).map((v) => ({ title: v.title, ...(v.body ? { note: v.body.slice(0, 400) } : {}) })),
    },
  };
  return Response.json(out, { headers: { 'Cache-Control': 'no-store' } });
}

// Another day: its calendar and open time, for "what does Friday look like".
async function otherDay(date: string, origin: string) {
  const cal = await run('get_calendar', { from: date, to: date }, origin);
  const day = ((cal.days as J[]) ?? [])[0] ?? {};
  const toMin = (hm: string) => {
    const [h, m] = hm.split(':').map(Number);
    return h * 60 + m;
  };
  return {
    date,
    weekday: day.weekday ?? null,
    calendar: [...((day.blocks as J[]) ?? [])]
      .sort((a, b) => String(a.start).localeCompare(String(b.start)))
      .map((b) => ({ time: `${spoken(b.start)} to ${spoken(b.end)}`, title: b.title, sector: b.sector ?? null, status: b.status })),
    free_time: ((day.free as J[]) ?? []).filter((g) => toMin(String(g.end)) - toMin(String(g.start)) >= 45).map((g) => `${spoken(g.start)} to ${spoken(g.end)}`),
  };
}

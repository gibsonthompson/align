import 'server-only';
import { db } from '@/lib/db';
import { addDaysISO, mondayOf, todayISO } from '@/lib/format';
import { utcToZoned, zonedToUtc } from '@/lib/tz';
import { habitStat, measureModel, measureStat, plannedDays, type HabitStat, type MeasureModel, type MeasureStat } from '@/lib/habits';
import type { Habit, HabitLog, Measure, MeasureLog, NodeStatus, NodeType } from '@/lib/types';

export const HABIT_COLS = 'id, node_id, schedule, days, per_week, minutes, window_start, window_end, auto_place, auto_skip, ends_on, paused, started_on';
export const MEASURE_COLS =
  'id, node_id, sector_id, name, unit, kind, direction, period, start_value, target_value, target_date, archived, sort, created_at, baseline_date, curve, assumptions, scenarios, method';

export interface HabitRow extends Habit {
  node: { id: string; title: string; type: NodeType; status: NodeStatus; sector_id: string | null; archived: boolean };
  logs: HabitLog[];
  stat: HabitStat;
}

export interface MeasureRow extends Measure {
  node: { id: string; title: string } | null;
  logs: MeasureLog[];
  stat: MeasureStat;
  model: MeasureModel | null;
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

function normaliseMeasure(m: Measure): Measure {
  return { ...m, start_value: num(m.start_value), target_value: num(m.target_value) };
}

async function habitsWith(nodeId?: string): Promise<HabitRow[]> {
  const today = todayISO();
  let q = db().from('align_habits').select(HABIT_COLS);
  if (nodeId) q = q.eq('node_id', nodeId);
  const { data, error } = await q.limit(200);
  if (error) throw new Error(`Could not load habits: ${error.message}`);
  const habits = (data ?? []) as Habit[];
  if (!habits.length) return [];
  const [nodes, logs] = await Promise.all([
    db().from('align_nodes').select('id, title, type, status, sector_id, archived').in('id', habits.map((h) => h.node_id)),
    db().from('align_habit_logs').select('id, habit_id, day, status, amount, note, source').in('habit_id', habits.map((h) => h.id)).gte('day', addDaysISO(today, -400)).order('day', { ascending: false }).limit(5000),
  ]);
  const nodeMap = new Map(((nodes.data ?? []) as HabitRow['node'][]).map((n) => [n.id, n]));
  const logMap = new Map<string, HabitLog[]>();
  for (const l of (logs.data ?? []) as HabitLog[]) logMap.set(l.habit_id, [...(logMap.get(l.habit_id) ?? []), { ...l, amount: num(l.amount) }]);
  return habits
    .map((h) => {
      const node = nodeMap.get(h.node_id);
      if (!node || node.archived) return null;
      const hl = logMap.get(h.id) ?? [];
      return { ...h, days: (h.days ?? []).map(Number), node, logs: hl, stat: habitStat(h, hl, today) };
    })
    .filter((h): h is HabitRow => Boolean(h))
    .sort((a, b) => Number(a.paused) - Number(b.paused) || Number(b.stat.dueToday && !b.stat.doneToday) - Number(a.stat.dueToday && !a.stat.doneToday) || a.node.title.localeCompare(b.node.title));
}

async function measuresWith(nodeId?: string): Promise<MeasureRow[]> {
  const today = todayISO();
  let q = db().from('align_measures').select(MEASURE_COLS).eq('archived', false);
  if (nodeId) q = q.eq('node_id', nodeId);
  const { data, error } = await q.order('sort').order('created_at').limit(200);
  if (error) throw new Error(`Could not load measures: ${error.message}`);
  const measures = ((data ?? []) as Measure[]).map(normaliseMeasure);
  if (!measures.length) return [];
  const nodeIds = [...new Set(measures.map((m) => m.node_id).filter(Boolean))] as string[];
  const [logs, nodes] = await Promise.all([
    db().from('align_measure_logs').select('id, measure_id, day, value, note, source, created_at').in('measure_id', measures.map((m) => m.id)).gte('day', addDaysISO(today, -730)).order('day').limit(10000),
    nodeIds.length ? db().from('align_nodes').select('id, title').in('id', nodeIds) : Promise.resolve({ data: [] }),
  ]);
  const nodeMap = new Map(((nodes.data ?? []) as { id: string; title: string }[]).map((n) => [n.id, n]));
  const logMap = new Map<string, MeasureLog[]>();
  for (const l of (logs.data ?? []) as MeasureLog[]) logMap.set(l.measure_id, [...(logMap.get(l.measure_id) ?? []), { ...l, value: Number(l.value) }]);
  return measures.map((m) => {
    const ml = logMap.get(m.id) ?? [];
    const modelled = m.kind === 'level' || m.period === 'all';
    return { ...m, node: m.node_id ? (nodeMap.get(m.node_id) ?? null) : null, logs: ml, stat: measureStat(m, ml, today), model: modelled ? measureModel(m, ml, today) : null };
  });
}

export function getHabits(): Promise<HabitRow[]> {
  return habitsWith();
}

export function getMeasures(): Promise<MeasureRow[]> {
  return measuresWith();
}

export async function getNodeProgress(nodeId: string): Promise<{ habit: HabitRow | null; measures: MeasureRow[] }> {
  const [habits, measures] = await Promise.all([habitsWith(nodeId), measuresWith(nodeId)]);
  return { habit: habits[0] ?? null, measures };
}

// ---------------------------------------------------------------------------
// Placing habit sessions on the calendar
// ---------------------------------------------------------------------------

export interface PlaceResult {
  placed: { habit: string; date: string; start: number; end: number; blockId: string }[];
  skipped: { habit: string; reason: string }[];
}

// Puts each habit's remaining sessions for the week into free time inside its window.
export async function placeHabitSessions(weekAnchor: string, onlyHabitIds?: string[], source: 'align' | 'chatgpt' = 'align'): Promise<PlaceResult> {
  const today = todayISO();
  const weekStart = mondayOf(weekAnchor);
  const weekEnd = addDaysISO(weekStart, 6);
  const out: PlaceResult = { placed: [], skipped: [] };
  if (weekEnd < today) return out;

  const habits = (await getHabits()).filter((h) => !h.paused && h.node.status !== 'done' && h.node.status !== 'abandoned' && (!onlyHabitIds || onlyHabitIds.includes(h.id)));
  if (!habits.length) return out;

  const { data: blocks } = await db()
    .from('align_blocks')
    .select('id, node_id, start_at, end_at, status')
    .lt('start_at', zonedToUtc(addDaysISO(weekEnd, 1), 0).toISOString())
    .gt('end_at', zonedToUtc(weekStart, 0).toISOString())
    .limit(2000);
  const busy = new Map<string, [number, number][]>();
  const bookedFor = new Map<string, Set<string>>();
  for (const b of (blocks ?? []) as { node_id: string | null; start_at: string; end_at: string; status: string }[]) {
    const a = utcToZoned(b.start_at);
    // A skipped session still counts as that day's session, so it is not placed again.
    if (b.node_id) bookedFor.set(b.node_id, new Set([...(bookedFor.get(b.node_id) ?? []), a.date]));
    if (b.status === 'skipped') continue;
    const z = utcToZoned(b.end_at);
    for (let d = a.date; d <= z.date; d = addDaysISO(d, 1)) {
      const s = d === a.date ? a.minutes : 0;
      const e = d === z.date ? z.minutes : 1440;
      if (e > s) busy.set(d, [...(busy.get(d) ?? []), [s, e]]);
    }
  }

  const nowMin = utcToZoned(Date.now()).minutes;
  const inserts: { habit: HabitRow; date: string; s: number; e: number }[] = [];
  for (const h of habits) {
    const len = h.minutes ?? 30;
    // Days already checked in, plus days he removed a session from: leave them alone.
    const done = new Set([...h.logs.filter((l) => l.status === 'done' || l.status === 'skipped').map((l) => l.day), ...(h.auto_skip ?? [])]);
    const booked = bookedFor.get(h.node_id) ?? new Set<string>();
    const days = plannedDays(h, weekStart, today, done, booked);
    if (!days.length) {
      out.skipped.push({ habit: h.node.title, reason: 'Already on track or booked for this week.' });
      continue;
    }
    const winStart = h.window_start ?? 5 * 60;
    const winEnd = h.window_end ?? 23 * 60;
    // A set time (the window is exactly one session, like 6:30 to 8:30) always
    // goes at that time; anything else there shows beside it. A wider window
    // looks for free time inside it.
    const fixed = h.window_start !== null && h.window_end !== null && winEnd - winStart === len;
    for (const d of days) {
      const taken = busy.get(d) ?? [];
      const from = Math.max(winStart, d === today ? Math.ceil((nowMin + 10) / 15) * 15 : 0);
      let slot: number | null = null;
      if (fixed) {
        if (from <= winStart) slot = winStart;
        else {
          out.skipped.push({ habit: h.node.title, reason: `Its time on ${d} has already passed.` });
          continue;
        }
      }
      for (let m = from; slot === null && m + len <= winEnd; m += 15) {
        if (!taken.some(([s, e]) => m < e && m + len > s)) {
          slot = m;
          break;
        }
      }
      if (slot === null) {
        out.skipped.push({ habit: h.node.title, reason: `No free ${len} minutes on ${d} inside its time window.` });
        continue;
      }
      inserts.push({ habit: h, date: d, s: slot, e: slot + len });
      busy.set(d, [...taken, [slot, slot + len]]);
    }
  }
  if (!inserts.length) return out;
  const { data, error } = await db()
    .from('align_blocks')
    .insert(inserts.map((i) => ({ node_id: i.habit.node_id, title: '', notes: '', start_at: zonedToUtc(i.date, i.s).toISOString(), end_at: zonedToUtc(i.date, i.e).toISOString(), source })))
    .select('id');
  if (error) throw new Error('Could not place the habit sessions.');
  ((data ?? []) as { id: string }[]).forEach((row, i) => out.placed.push({ habit: inserts[i].habit.node.title, date: inserts[i].date, start: inserts[i].s, end: inserts[i].e, blockId: row.id }));
  return out;
}

// Habits set to stay on the calendar get their sessions placed automatically,
// for whatever stretch is being looked at, up to eight weeks ahead. Days he
// removed a session from stay empty. Safe to call on every load: it only adds
// what is missing.
export const AUTO_PLACE_WEEKS = 8;

export async function autoPlaceHabits(from: string, to: string): Promise<number> {
  const today = todayISO();
  const start = from < today ? today : from;
  const horizon = addDaysISO(today, AUTO_PLACE_WEEKS * 7 - 1);
  const end = to > horizon ? horizon : to;
  if (start > end) return 0;
  const { data } = await db().from('align_habits').select('id, ends_on').eq('auto_place', true).eq('paused', false).limit(200);
  // Repeats that already ended have nothing left to place.
  const ids = ((data ?? []) as { id: string; ends_on: string | null }[]).filter((r) => !r.ends_on || r.ends_on >= start).map((r) => r.id);
  if (!ids.length) return 0;
  let placed = 0;
  for (let w = mondayOf(start); w <= end; w = addDaysISO(w, 7)) {
    const res = await placeHabitSessions(w, ids);
    placed += res.placed.length;
  }
  return placed;
}

// Removing or moving an auto-placed session off a day keeps that day empty.
export async function rememberRemovedSession(nodeId: string | null, day: string) {
  if (!nodeId) return;
  const { data } = await db().from('align_habits').select('id, auto_place, auto_skip').eq('node_id', nodeId).maybeSingle();
  if (!data?.auto_place) return;
  const skip = new Set<string>((data.auto_skip as string[] | null) ?? []);
  if (skip.has(day)) return;
  // Keep the list short: only today and later matter.
  const today = todayISO();
  const next = [...skip, day].filter((d) => d >= today).sort().slice(-400);
  await db().from('align_habits').update({ auto_skip: next }).eq('id', data.id);
}

// When a repeat is cut short, the planned sessions after its new last day go.
export async function clearSessionsAfter(nodeId: string, endsOn: string) {
  await db()
    .from('align_blocks')
    .delete()
    .eq('node_id', nodeId)
    .eq('status', 'planned')
    .gte('start_at', zonedToUtc(addDaysISO(endsOn, 1), 0).toISOString());
}

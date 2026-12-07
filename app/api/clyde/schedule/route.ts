import { db } from '@/lib/db';
import { clydeAuthorized } from '@/lib/clyde-auth';
import { asTrustedCaller } from '@/lib/auth';
import { createBlock, createRepeating } from '@/app/actions';
import { addDaysISO, isISODate, shortDate, titleCase } from '@/lib/format';
import { clock, zonedToUtc, utcToZoned } from '@/lib/tz';

// Clyde booking time on Align's calendar by voice. It runs Align's own
// calendar code (sector guessing, Title Case, SESH descriptions, routines that
// keep themselves on the calendar), so a block booked by phone is the same as
// one made in the app.
//
// POST JSON:
//   title      what it is
//   date       YYYY-MM-DD, the day (the first day, for a repeat)
//   start      "HH:MM" 24-hour
//   minutes    length, default 60
//   notes      optional; left out, the block is described from SESH when it matches
//   sector     optional: the life area he named ("health", "business", "guitar"); guessed when left out
//   days       optional, for a repeat: weekdays 1 (Mon) to 7 (Sun)
//   until      optional, for a repeat: the last day, YYYY-MM-DD
//   avoid      optional: extra busy [startMinute, endMinute] pairs that day (his Google Calendar)
// A single block that collides with something moves to the next open slot that
// day when that is within an hour and a half; further out, nothing is booked and
// Clyde offers the open time instead.

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

type Body = { title?: unknown; date?: unknown; start?: unknown; minutes?: unknown; notes?: unknown; sector?: unknown; days?: unknown; until?: unknown; avoid?: unknown };

// The sector or area whose name or summary best matches what he said, or null.
async function sectorFor(said: string): Promise<string | null> {
  const want = said.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 2);
  if (!want.length) return null;
  const { data } = await db().from('align_sectors').select('id, name, slug, summary, parent_id');
  let best: { id: string; score: number } | null = null;
  for (const s of (data ?? []) as { id: string; name: string; slug: string; summary: string | null; parent_id: string | null }[]) {
    const hay = `${s.name} ${s.slug} ${s.summary ?? ''}`.toLowerCase();
    const score = want.filter((w) => hay.includes(w)).length + (s.parent_id ? 0.1 : 0);
    if (score >= 1 && (!best || score > best.score)) best = { id: s.id, score };
  }
  return best?.id ?? null;
}

const say = (ok: boolean, message: string, extra: Record<string, unknown> = {}, status = 200) => Response.json({ ok, message, ...extra }, { status });

function parseStart(v: unknown): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(v ?? '').trim());
  if (!m) return null;
  const n = Number(m[1]) * 60 + Number(m[2]);
  return n >= 0 && n < 1440 ? n : null;
}

// What is already booked that day on Align, as minute ranges.
async function busyOn(date: string): Promise<[number, number][]> {
  const { data } = await db()
    .from('align_blocks')
    .select('start_at, end_at, status')
    .gte('start_at', zonedToUtc(date, 0).toISOString())
    .lt('start_at', zonedToUtc(addDaysISO(date, 1), 0).toISOString())
    .neq('status', 'skipped');
  return ((data ?? []) as { start_at: string; end_at: string }[]).map((b) => {
    const a = utcToZoned(b.start_at);
    const z = utcToZoned(b.end_at);
    return [a.minutes, z.date === a.date ? z.minutes : 1440] as [number, number];
  });
}

// The first open start at or after `start`, in quarter hours, ending by 11 PM.
function firstOpen(start: number, minutes: number, busy: [number, number][]): number | null {
  const clash = (s: number) => busy.some(([a, b]) => s < b && s + minutes > a);
  for (let s = start; s + minutes <= 23 * 60; s += 15) if (!clash(s)) return s;
  return null;
}

export async function POST(req: Request) {
  if (!clydeAuthorized(req)) return say(false, 'unauthorized', {}, 401);
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return say(false, 'That request was not readable.', {}, 400);
  }
  const title = titleCase(String(body.title ?? '').trim()).slice(0, 300);
  if (!title) return say(false, 'What should I call it?');
  const date = String(body.date ?? '');
  if (!isISODate(date)) return say(false, 'Which day is it for?');
  const start = parseStart(body.start);
  if (start === null) return say(false, 'What time does it start?');
  const minutes = Math.round(Number(body.minutes ?? 60));
  if (!Number.isFinite(minutes) || minutes < 5 || minutes > 600) return say(false, 'How long should it be?');
  const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 5000) : '';
  const days = Array.isArray(body.days) ? [...new Set(body.days.map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))].sort() : [];
  const until = typeof body.until === 'string' && isISODate(body.until) ? body.until : null;
  if (start + minutes > 1440) return say(false, 'That runs past midnight. Pick an earlier start or a shorter block.');
  const sectorId = typeof body.sector === 'string' && body.sector.trim() ? await sectorFor(body.sector) : null;

  // A routine: Align's repeating blocks, kept on the calendar from that day on.
  if (days.length) {
    const r = await asTrustedCaller('clyde', () => createRepeating({ title, notes, sectorId, date, start, end: start + minutes, days, until }));
    if (!r.ok) return say(false, /sector/i.test(r.error) ? 'Which part of your life does that belong to, like health, business or hobbies?' : r.error);
    const when = days.length === 7 ? 'every day' : days.join(',') === '1,2,3,4,5' ? 'weekdays' : days.join(',') === '1,2,3,4,5,6' ? 'Monday to Saturday' : days.map((d) => ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][d - 1]).join(', ');
    return say(true, `${title} is set ${when} at ${clock(start)}${until ? `, through ${shortDate(until)}` : ', ongoing'}.`, { repeating: true, page_id: r.data?.pageId, placed: r.data?.placed ?? 0 });
  }

  // One block: if the time is taken, the next open slot that day.
  const avoid = Array.isArray(body.avoid)
    ? (body.avoid as unknown[]).filter((p): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every((x) => Number.isFinite(Number(x)))).map(([a, b]) => [Number(a), Number(b)] as [number, number])
    : [];
  const busy = [...(await busyOn(date)), ...avoid];
  const at = firstOpen(start, minutes, busy);
  if (at === null) return say(false, `${shortDate(date)} is booked from ${clock(start)} on. Want a different day or an earlier time?`);
  const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  if (at - start > 90) return say(false, `${clock(start)} is taken on ${shortDate(date)}. The next open time is ${clock(at)}. Want it then?`, { next_open: hm(at) });
  const r = await asTrustedCaller('clyde', () => createBlock({ title, notes, sectorId, date, start: at, end: at + minutes }));
  if (!r.ok) return say(false, r.error);
  const b = r.data!.block;
  const { data: sector } = b.sector_id ? await db().from('align_sectors').select('name').eq('id', b.sector_id).maybeSingle() : { data: null };
  const moved = at !== start;
  return say(
    true,
    moved ? `${clock(start)} was taken, so ${title} is at ${clock(at)} on ${shortDate(date)}.` : `${title} is on for ${clock(at)} on ${shortDate(date)}.`,
    {
      block_id: b.id,
      start: hm(at),
      moved,
      sector: (sector as { name: string } | null)?.name ?? null,
      described_from_sesh: !notes && Boolean(b.notes),
    },
  );
}

import 'server-only';
import { db } from '@/lib/db';

// Read-only view of SESH (the old HQ app). Its data sits in the same database
// as Align, in hq_items, one row per thing with the details in `data`. Align
// never writes here; it reads SESH so ChatGPT, Clyde and the calendar know
// about his open tasks, projects, businesses and notes.

type Row = { id: string; kind: string; parent: string | null; updated_at: string; data: Record<string, unknown> };

// priority: SESH's own levels, 3 High, 2 Medium, 1 Low, 0 none.
export interface SeshTask { text: string; business: string | null; date: string | null; priority: number; pinned: boolean; updated: string }
export interface SeshProject { title: string; description: string; links: { label: string; url: string; note: string }[] }
// Session notes: SESH's working notes, open until he checks them off.
export interface SeshNote { text: string; updated: string }
export interface Sesh {
  tasks: SeshTask[];
  projects: SeshProject[];
  businesses: string[];
  notes: SeshNote[];
}

const live = (r: Row) => r && r.data && r.data.del !== true;
const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

// One read per request is plenty; SESH changes rarely while a request runs.
let cache: { at: number; sesh: Sesh } | null = null;

export async function getSesh(): Promise<Sesh> {
  if (cache && Date.now() - cache.at < 30_000) return cache.sesh;
  const { data, error } = await db()
    .from('hq_items')
    .select('id, kind, parent, updated_at, data')
    .eq('deleted', false)
    .in('kind', ['mover', 'project', 'venture', 'snote'])
    .order('updated_at', { ascending: false })
    .limit(800);
  if (error) return { tasks: [], projects: [], businesses: [], notes: [] };
  const rows = ((data ?? []) as Row[]).filter(live);
  const sesh: Sesh = {
    tasks: rows
      .filter((r) => r.kind === 'mover' && r.data.done !== true && s(r.data.text))
      .map((r) => ({
        text: s(r.data.text),
        business: s(r.data.venture) || null,
        date: s(r.data.date) || null,
        priority: Number(r.data.prio) || 0,
        pinned: Number(r.data.pin) > 0,
        updated: r.updated_at,
      })),
    projects: rows
      .filter((r) => r.kind === 'project' && s(r.data.title))
      .map((r) => ({
        title: s(r.data.title),
        description: s(r.data.desc),
        links: (Array.isArray(r.data.links) ? (r.data.links as Record<string, unknown>[]) : [])
          .filter((l) => l && s(l.url))
          .map((l) => ({ label: s(l.label) || s(l.url), url: s(l.url), note: s(l.desc) })),
      })),
    businesses: rows.filter((r) => r.kind === 'venture' && s(r.data.name)).map((r) => s(r.data.name)),
    notes: rows.filter((r) => r.kind === 'snote' && r.data.status !== 'done' && s(r.data.text)).map((r) => ({ text: s(r.data.text), updated: r.updated_at })),
  };
  cache = { at: Date.now(), sesh };
  return sesh;
}

// ── Matching ────────────────────────────────────────────────────────────────

const STOP = new Set(
  'the a an and or of to in on for with at by from as is are be my me i it this that do get go make set up out new call work time block session meeting today tomorrow tonight morning afternoon evening build'.split(' '),
);
function words(t: string): string[] {
  return t
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
}
// Squashed text so "VoiceAI Connect" matches "voice ai connect" and "voiceaiconnect".
const squash = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '');

// How many of the wanted words a SESH text contains, and what share that is.
// A match needs at least two shared words and half of what was asked, so one
// common word ("appointment", "integration") never pulls in an unrelated task.
function score(want: string[], text: string): number {
  if (want.length < 2) return 0;
  const have = new Set(words(text));
  const flat = squash(text);
  let hit = 0;
  for (const w of want) if (have.has(w) || (w.length > 4 && flat.includes(w))) hit++;
  return hit >= 2 ? hit / want.length : 0;
}

// Projects and businesses match by name appearing in the title.
function nameIn(title: string, name: string): boolean {
  const n = squash(name);
  return n.length >= 4 && squash(title).includes(n);
}

export interface SeshMatch {
  projects: SeshProject[];
  businesses: string[];
  tasks: SeshTask[];
  notes: SeshNote[];
}

export async function matchSesh(title: string, notes = ''): Promise<SeshMatch> {
  const text = `${title} ${notes}`.trim();
  if (!text) return { projects: [], businesses: [], tasks: [], notes: [] };
  const sesh = await getSesh();
  // The same project can exist twice in SESH; one entry, links merged.
  const byName = new Map<string, SeshProject>();
  for (const p of sesh.projects.filter((x) => nameIn(text, x.title))) {
    const k = squash(p.title);
    const had = byName.get(k);
    if (!had) byName.set(k, { ...p, links: [...p.links] });
    else {
      if (!had.description && p.description) had.description = p.description;
      for (const l of p.links) if (!had.links.some((x) => x.url === l.url)) had.links.push(l);
    }
  }
  const projects = [...byName.values()].slice(0, 2);
  const businesses = sesh.businesses.filter((b) => nameIn(text, b)).slice(0, 2);
  // Task and note matching uses what the title says beyond the project or business name,
  // so "VoiceAI Connect build" does not list every VoiceAI Connect task.
  const nameWords = new Set([...projects.map((p) => p.title), ...businesses].flatMap((n) => words(n)));
  const want = words(title).filter((w) => !nameWords.has(w));
  const tasks = sesh.tasks
    .filter((t) => !/^https?:\/\//i.test(t.text))
    .map((t) => ({ t, sc: score(want, t.text) }))
    .filter((x) => x.sc >= 0.5)
    .sort((a, b) => b.sc - a.sc)
    .slice(0, 3)
    .map((x) => x.t);
  const ns = sesh.notes
    .map((n) => ({ n, sc: score(want, n.text) }))
    .filter((x) => x.sc >= 0.6)
    .sort((a, b) => b.sc - a.sc)
    .slice(0, 2)
    .map((x) => x.n);
  return { projects, businesses, tasks, notes: ns };
}

const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

// A short description for a calendar event from what SESH knows about it, or
// an empty string when nothing in SESH matches.
export async function describeFromSesh(title: string, notes = ''): Promise<string> {
  try {
    const m = await matchSesh(title, notes);
    const lines: string[] = [];
    for (const p of m.projects) {
      lines.push(`Project: ${p.title}${p.description ? `. ${clip(p.description, 200)}` : ''}`);
      for (const l of p.links.slice(0, 3)) lines.push(`${l.label}: ${l.url}${l.note ? ` (${clip(l.note, 80)})` : ''}`);
    }
    for (const t of m.tasks) lines.push(`Open task: ${clip(t.text, 160)}${t.business ? ` (${t.business})` : ''}`);
    for (const n of m.notes) lines.push(`Note: ${clip(n.text, 160)}`);
    if (!lines.length && m.businesses.length) lines.push(`Business: ${m.businesses.join(', ')}`);
    return lines.length ? `From SESH\n${lines.join('\n')}` : '';
  } catch {
    return '';
  }
}

// Notes for a new block: what he wrote, or the SESH description when he wrote none.
export async function notesWithSesh(title: string, notes: string | undefined | null): Promise<string> {
  const mine = (notes ?? '').trim();
  if (mine) return mine;
  return describeFromSesh(title);
}

// ── Needle movers ───────────────────────────────────────────────────────────
// SESH holds every idea he ever jotted down. What Clyde, ChatGPT and the
// morning read see by default is only what moves things forward:
//   - High priority, always; Medium when touched in the last 60 days
//   - pinned, or dated within the next week (or overdue by up to two weeks)
//   - tied to one of his active Align goals by its words
// Left out: Low priority, bare links, open questions and "look into" ideas
// (unless High), and anything untouched for 60 days with no priority or date.

const IDEA = /^(look into|research|how (does|do|to)|why |what |maybe |idea:|could |consider )|\?$/i;
const DAY = 86_400_000;

export interface NeedleMover extends SeshTask { why: string }

export function needleMovers(sesh: Sesh, goalTitles: string[] = [], today = new Date().toISOString().slice(0, 10), max = 12): NeedleMover[] {
  const goals = goalTitles.map((g) => words(g)).filter((w) => w.length);
  const now = Date.now();
  const out: { t: NeedleMover; rank: number }[] = [];
  for (const t of sesh.tasks) {
    if (/^https?:\/\//i.test(t.text)) continue;
    const ageDays = (now - new Date(t.updated).getTime()) / DAY;
    const dueIn = t.date ? Math.round((new Date(`${t.date}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) / DAY) : null;
    const tw = new Set(words(t.text));
    const goal = goals.find((g) => g.filter((w) => tw.has(w)).length >= Math.min(2, g.length));
    let rank = 0;
    let why = '';
    if (t.priority >= 3) { rank = 100; why = 'high priority'; }
    else if (t.pinned) { rank = 90; why = 'pinned'; }
    else if (dueIn !== null && dueIn >= -14 && dueIn <= 7) { rank = 80 - Math.abs(dueIn); why = dueIn < 0 ? 'overdue' : dueIn === 0 ? 'due today' : 'due this week'; }
    else if (goal) { rank = 60; why = 'moves an Align goal'; }
    else if (t.priority === 2 && ageDays <= 60) { rank = 50; why = 'medium priority'; }
    if (!rank) continue;
    if (rank < 100 && IDEA.test(t.text)) continue;
    if (rank < 80 && ageDays > 60) continue;
    out.push({ t: { ...t, why }, rank: rank - Math.min(ageDays, 60) / 60 });
  }
  return out.sort((a, b) => b.rank - a.rank).slice(0, max).map((x) => x.t);
}

// Open session notes, newest first.
export function openSessionNotes(sesh: Sesh, max = 8): SeshNote[] {
  return [...sesh.notes].sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, max);
}

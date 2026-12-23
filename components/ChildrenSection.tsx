'use client';

import { useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Check, Loader2, Plus } from 'lucide-react';
import { createNode, reorderNode, updateNode } from '@/app/actions';
import { kindChoices, NODE_KINDS, NODE_TYPE_ORDER, PERIOD_TYPES } from '@/lib/kinds';
import { dueLabel, spanLabel, todayISO } from '@/lib/format';
import { exampleTitle, like } from '@/lib/examples';
import type { ChildRow, NodeType } from '@/lib/types';
import Dropdown from '@/components/Dropdown';

// A named box of rows. `href` opens the page or area it stands for; `node` is
// that page, so it can be checked off; `add` is what typing in the box makes.
interface Box {
  key: string;
  title: string;
  href?: string;
  node?: ChildRow;
  rows: ChildRow[];
  under?: Record<string, ChildRow[]>; // what sits in each row, shown right below it
  add?: { type: NodeType; parentId: string | null; sectorId: string | null };
}

export interface OutlineArea {
  id: string;
  name: string;
  slug: string;
  roots: ChildRow[];
}

const isLeaf = (r: ChildRow) => r.child_count === 0;
const dayName = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

// Everything inside a page, two levels at once: each part is a box with its
// to-dos in it, so nothing has to be opened just to see what it holds. Boxes
// pack into columns that fill the width.
export default function ChildrenSection({
  items,
  inside = {},
  areas,
  parentId,
  sectorId,
  topSlug,
  defaultType,
  allowedTypes = NODE_TYPE_ORDER,
}: {
  items: ChildRow[];
  inside?: Record<string, ChildRow[]>;
  areas?: OutlineArea[];
  parentId: string | null;
  sectorId: string | null;
  topSlug: string | null;
  defaultType: NodeType;
  allowedTypes?: NodeType[];
}) {
  const router = useRouter();
  const kinds = kindChoices(allowedTypes, defaultType);
  const [text, setText] = useState('');
  const [type, setType] = useState<NodeType>(defaultType);
  const [error, setError] = useState<string | null>(null);
  const [ordering, setOrdering] = useState(false);
  const [adding, startAdd] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [optimistic, setOptimistic] = useState<Record<string, string>>({});
  const inputRef = useRef<HTMLInputElement>(null);
  const today = todayISO();

  const statusOf = (r: ChildRow) => optimistic[r.id] ?? r.status;
  const boxes = areas ? areaBoxes(items, areas, sectorId, inside) : pageBoxes(items, inside);
  const loose = areas ? areas.filter((a) => !a.roots.length) : [];
  const total = boxes.reduce((n, b) => n + 1 + b.rows.length + (b.under ? b.rows.reduce((k, r) => k + (b.under![r.id]?.length ?? 0), 0) : 0), 0);
  // Enough columns to use the width, never more than there are boxes.
  const cols = Math.min(boxes.length, 3);

  function create(input: { type: NodeType; title: string; parentId: string | null; sectorId: string | null }, after: () => void) {
    setError(null);
    startAdd(async () => {
      const res = await createNode(input);
      if (!res.ok) return setError(res.error);
      after();
      router.refresh();
    });
  }

  async function toggle(row: ChildRow) {
    const current = statusOf(row);
    const next = current === 'done' ? 'active' : 'done';
    setOptimistic((o) => ({ ...o, [row.id]: next }));
    setError(null);
    const res = await updateNode(row.id, { status: next });
    if (!res.ok) {
      setOptimistic((o) => ({ ...o, [row.id]: current }));
      return setError(res.error);
    }
    router.refresh();
  }

  async function move(row: ChildRow, dir: 'up' | 'down') {
    setBusyId(row.id);
    setError(null);
    const res = await reorderNode(row.id, dir);
    setBusyId(null);
    if (!res.ok) setError(res.error);
    else router.refresh();
  }

  const arrows = (row: ChildRow) =>
    busyId === row.id ? (
      <Loader2 size={13} className="spin" />
    ) : (
      <span className="ol-move">
        <button type="button" onClick={() => move(row, 'up')} aria-label={`Move ${row.title} up`}>
          <ArrowUp size={12} />
        </button>
        <button type="button" onClick={() => move(row, 'down')} aria-label={`Move ${row.title} down`}>
          <ArrowDown size={12} />
        </button>
      </span>
    );

  const check = (row: ChildRow) => {
    const done = statusOf(row) === 'done';
    return (
      <button type="button" className="check" role="checkbox" aria-checked={done} aria-label={done ? `Mark ${row.title} not done` : `Mark ${row.title} done`} onClick={() => toggle(row)}>
        <Check size={11} strokeWidth={3.4} />
      </button>
    );
  };

  // What is worth knowing at a glance: when it runs, when it is due, how much is left.
  const facts = (row: ChildRow) => {
    if (statusOf(row) === 'done') return null;
    const due = PERIOD_TYPES.includes(row.type) ? null : dueLabel(row.due_date);
    const span = PERIOD_TYPES.includes(row.type) && row.start_date ? spanLabel(row.start_date, row.due_date, row.type) : '';
    const now = Boolean(span && row.start_date && row.start_date <= today && (row.due_date ?? today) >= today);
    return (
      <>
        {row.brain_state === 'asking' && <span className="ol-tag soon">Needs You</span>}
        {row.cadence && <span className="ol-tag">{row.cadence}</span>}
        {span && <span className={`ol-tag${now ? ' now' : ''}`}>{now ? `Now, ${span}` : span}</span>}
        {due && <span className={`ol-tag ${due.tone}`}>{due.text}</span>}
        {row.child_count > 0 && (
          <span className="ol-tag">
            {row.done_count}/{row.child_count}
          </span>
        )}
      </>
    );
  };

  return (
    <section className="ol">
      <form
        className="ol-add"
        onSubmit={(e) => {
          e.preventDefault();
          const t = text.trim();
          if (!t) return inputRef.current?.focus();
          create({ type, title: t, parentId, sectorId: parentId ? null : sectorId }, () => {
            setText('');
            inputRef.current?.focus();
          });
        }}
      >
        <Dropdown label="What to add" value={type} options={kinds.map((t) => ({ value: t, label: NODE_KINDS[t].label, icon: <KindIcon type={t} /> }))} onChange={(v) => setType(v as NodeType)} variant="compact" />
        <input ref={inputRef} className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={like(exampleTitle(type, topSlug))} aria-label={`New ${NODE_KINDS[type].label}`} maxLength={300} />
        <button type="submit" className="btn primary" disabled={adding}>
          {adding ? <Loader2 size={14} className="spin" /> : <Plus size={14} />} Add
        </button>
        {total > 2 && (
          <button type="button" className={`btn${ordering ? '' : ' ghost'}`} onClick={() => setOrdering((o) => !o)} aria-pressed={ordering}>
            {ordering ? 'Done' : 'Reorder'}
          </button>
        )}
      </form>
      {error && (
        <div className="inline-error" role="alert">
          {error}
        </div>
      )}

      {boxes.length > 0 && (
        <div className="ol-cols" style={{ ['--n' as string]: cols }}>
          {boxes.map((b) => {
            const open = b.rows.filter((r) => statusOf(r) !== 'done');
            const finished = b.rows.filter((r) => statusOf(r) === 'done');
            const boxDone = b.node && statusOf(b.node) === 'done';
            return (
              <div key={b.key} className="ol-box" data-done={boxDone}>
                <div className="ol-head">
                  {b.node && check(b.node)}
                  {b.href ? (
                    <Link href={b.href} className="ol-name">
                      {b.title}
                    </Link>
                  ) : (
                    <span className="ol-name">{b.title}</span>
                  )}
                  {ordering && b.node ? arrows(b.node) : b.node ? facts(b.node) : null}
                </div>
                {[...open, ...finished].map((r) => (
                  <div key={r.id}>
                  <div className="ol-row" data-done={statusOf(r) === 'done'}>
                    {check(r)}
                    <Link href={`/n/${r.id}`} title={r.done_criteria ? `Done when: ${r.done_criteria}` : r.title}>
                      {r.title}
                    </Link>
                    {ordering ? arrows(r) : facts(r)}
                  </div>
                  {(b.under?.[r.id] ?? [])
                    .filter((u) => statusOf(u) !== 'done')
                    .map((u) => (
                      <Link key={u.id} href={`/n/${u.id}`} className="ol-sub">
                        <span>{u.title}</span>
                        {facts(u)}
                      </Link>
                    ))}
                  </div>
                ))}
                {b.add && <QuickAdd box={b} topSlug={topSlug} onAdd={(title, after) => create({ ...b.add!, title }, after)} />}
              </div>
            );
          })}
        </div>
      )}

      {loose.length > 0 && (
        <div className="ol-bare">
          <span>{boxes.length ? 'Empty so far' : 'Start here'}</span>
          {loose.map((a) => (
            <Link key={a.id} href={`/s/${a.slug}`}>
              {a.name}
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

function KindIcon({ type }: { type: NodeType }) {
  const { Icon } = NODE_KINDS[type];
  return <Icon size={14} />;
}

// Type and press Enter to add to this box, without opening it.
function QuickAdd({ box, topSlug, onAdd }: { box: Box; topSlug: string | null; onAdd: (title: string, after: () => void) => void }) {
  const [text, setText] = useState('');
  const kind = NODE_KINDS[box.add!.type].label.toLowerCase();
  return (
    <form
      className="ol-quick"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onAdd(text.trim(), () => setText(''));
      }}
    >
      <Plus size={12} aria-hidden />
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={box.rows.length ? `Add a ${kind}` : like(exampleTitle(box.add!.type, topSlug))} aria-label={`Add a ${kind} to ${box.title}`} maxLength={300} />
    </form>
  );
}

const TODO_IN: Partial<Record<NodeType, NodeType>> = { week: 'action', month: 'week', phase: 'task', project: 'task', commitment: 'action', milestone: 'objective', vision: 'milestone' };

function pageBoxes(items: ChildRow[], inside: Record<string, ChildRow[]>): Box[] {
  const leaves = items.filter(isLeaf);
  const branches = items.filter((i) => !isLeaf(i));
  const out: Box[] = [];

  const todos = leaves.filter((r) => r.type === 'action' || r.type === 'task');
  const days = [...new Set(todos.map((t) => t.due_date))];
  // A week of dated to-dos reads best as days.
  if (todos.length > 3 && days.length > 1 && days.every(Boolean)) {
    for (const d of (days as string[]).sort()) out.push({ key: `d:${d}`, title: dayName(d), rows: todos.filter((t) => t.due_date === d).map((t) => ({ ...t, due_date: null })) });
  } else if (todos.length) out.push({ key: 'todo', title: 'To-Dos', rows: todos });

  for (const b of branches) {
    out.push({ key: b.id, title: b.title, href: `/n/${b.id}`, node: b, rows: inside[b.id] ?? [], under: inside, add: { type: TODO_IN[b.type] ?? 'task', parentId: b.id, sectorId: null } });
  }
  // A page holding one long dated week: show its days, not one endless list.
  if (out.length === 1 && branches.length === 1) {
    const inner = out[0].rows;
    const dated = [...new Set(inner.map((r) => r.due_date))];
    if (inner.length > 8 && dated.length > 1 && dated.every(Boolean)) {
      out[0].rows = [];
      for (const d of (dated as string[]).sort()) out.push({ key: `d:${d}`, title: dayName(d), rows: inner.filter((r) => r.due_date === d).map((r) => ({ ...r, due_date: null })) });
    }
  }
  // Everything else with nothing in it yet, together by what it is.
  const rest = leaves.filter((r) => !todos.includes(r));
  for (const label of [...new Set(rest.map((r) => NODE_KINDS[r.type].plural))]) {
    out.push({ key: `k:${label}`, title: label, rows: rest.filter((r) => NODE_KINDS[r.type].plural === label) });
  }
  return out;
}

function areaBoxes(items: ChildRow[], areas: OutlineArea[], sectorId: string | null, under: Record<string, ChildRow[]>): Box[] {
  const out: Box[] = [];
  if (items.length) out.push({ key: 'own', title: 'Whole Sector', rows: items, under, add: { type: 'project', parentId: null, sectorId } });
  for (const a of areas) if (a.roots.length) out.push({ key: a.id, title: a.name, href: `/s/${a.slug}`, rows: a.roots, under, add: { type: 'project', parentId: null, sectorId: a.id } });
  return out;
}

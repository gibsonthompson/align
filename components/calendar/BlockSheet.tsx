'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Link2, Loader2, Search, Sparkles, Trash2, X } from 'lucide-react';
import { findObjects, suggestSector } from '@/app/actions';
import { clock, duration } from '@/lib/tz';
import { kindIcon, kindLabel } from '@/lib/kinds';
import type { BlockStatus, ObjectRef, Sector } from '@/lib/types';
import Sheet from '@/components/Sheet';
import RepeatUntil from '@/components/calendar/RepeatUntil';
import Dropdown from '@/components/Dropdown';
import { DAY_MIN, longDate, SNAP, type Draft } from '@/components/calendar/shared';

const LENGTHS = [15, 30, 45, 60, 90, 120];
const STATUSES: { value: BlockStatus; label: string }[] = [
  { value: 'planned', label: 'Planned' },
  { value: 'done', label: 'Done' },
  { value: 'skipped', label: 'Skipped' },
];

export default function BlockSheet({
  draft,
  sectors,
  onClose,
  onSave,
  onDelete,
}: {
  draft: Draft | null;
  sectors: Sector[];
  onClose: () => void;
  onSave: (d: Draft) => Promise<string | null>;
  onDelete: (id: string) => Promise<string | null>;
}) {
  const [d, setD] = useState<Draft | null>(draft);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [linking, setLinking] = useState(false);
  const [guess, setGuess] = useState<{ sectorId: string; name: string; reason: string } | null>(null);
  const [guessing, setGuessing] = useState(false);
  const guessSeq = useRef(0);

  useEffect(() => {
    if (draft) {
      setD(draft);
      setError(null);
      setConfirmDelete(false);
      setLinking(false);
      setGuess(null);
    }
  }, [draft]);

  // Standalone time: guess its sector from the title and notes as they are typed,
  // unless a sector was picked by hand.
  const text = d && !d.nodeId ? `${d.title}\u0000${d.notes}` : '';
  useEffect(() => {
    if (!d || d.nodeId) return;
    if (d.title.trim().length < 2 && d.notes.trim().length < 4) {
      setGuess(null);
      return;
    }
    const n = ++guessSeq.current;
    const t = window.setTimeout(async () => {
      setGuessing(true);
      const res = await suggestSector(d.title, d.notes);
      if (n !== guessSeq.current) return;
      setGuessing(false);
      const g = res.ok ? res.data : null;
      if (!g || g.confidence === 'low') return setGuess(null);
      setGuess({ sectorId: g.sectorId, name: g.name, reason: g.reason });
      setD((cur) => (cur && !cur.nodeId && (cur.sectorAuto || !cur.sectorId) ? { ...cur, sectorId: g.sectorId, sectorAuto: true } : cur));
    }, 550);
    return () => window.clearTimeout(t);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps

  const startOpts = useMemo(() => Array.from({ length: DAY_MIN / SNAP }, (_, i) => ({ value: String(i * SNAP), label: clock(i * SNAP) })), []);
  const endOpts = useMemo(() => {
    if (!d) return [];
    const out = [];
    for (let m = d.start + SNAP; m <= DAY_MIN; m += SNAP) out.push({ value: String(m), label: `${m === DAY_MIN ? 'Midnight' : clock(m)} (${duration(m - d.start)})` });
    // A block ending off the 15 minute marks (7:50) still shows its real end.
    if (d.end > d.start && !out.some((o) => o.value === String(d.end))) {
      out.push({ value: String(d.end), label: `${d.end >= DAY_MIN ? 'Midnight' : clock(d.end)} (${duration(d.end - d.start)})` });
      out.sort((a, b) => Number(a.value) - Number(b.value));
    }
    return out;
  }, [d]);

  const sectorOpts = useMemo(() => {
    const tops = sectors.filter((s) => !s.parent_id);
    return [
      { value: '', label: 'No sector' },
      ...tops.flatMap((t) => [
        { value: t.id, label: t.name, group: t.name, colour: t.colour },
        ...sectors.filter((a) => a.parent_id === t.id).map((a) => ({ value: a.id, label: a.name, group: t.name, colour: t.colour })),
      ]),
    ];
  }, [sectors]);

  if (!d) return <Sheet open={false} title="" onClose={onClose} children={null} />;
  const set = (patch: Partial<Draft>) => setD((cur) => (cur ? { ...cur, ...patch } : cur));
  const len = d.end - d.start;

  async function save() {
    if (!d) return;
    if (!d.nodeId && !d.title.trim()) return setError('Give it a title or link it to a page.');
    setSaving(true);
    setError(null);
    const e = await onSave(d);
    setSaving(false);
    if (e) setError(e);
  }

  async function remove() {
    if (!d?.id) return;
    setDeleting(true);
    const e = await onDelete(d.id);
    setDeleting(false);
    if (e) setError(e);
  }

  return (
    <Sheet open={Boolean(draft)} title={d.id ? 'Edit Block' : 'New Block'} onClose={onClose} dock>
      <form
        className="bs"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            save();
          }
        }}
      >
        <label className="field">
          <span className="field-label">Title</span>
          <input
            data-autofocus
            className="input"
            value={d.title}
            maxLength={300}
            placeholder={d.nodeTitle ? d.nodeTitle : 'What is this time for?'}
            onChange={(e) => set({ title: e.target.value })}
          />
        </label>

        <div className="field">
          <span className="field-label">Page</span>
          {d.nodeId ? (
            <div className="bs-link">
              {(() => {
                const Icon = kindIcon({ object_type: 'node', kind: d.nodeType ?? 'action' });
                return <Icon size={14} />;
              })()}
              <span className="bs-link-title">{d.nodeTitle}</span>
              <span className="dim" style={{ fontSize: 12 }}>
                {kindLabel({ object_type: 'node', kind: d.nodeType ?? 'action' })}
              </span>
              <Link href={`/n/${d.nodeId}`} className="btn icon ghost" style={{ width: 26, height: 26 }} aria-label="Open the page">
                <ExternalLink size={13} />
              </Link>
              <button type="button" className="btn icon ghost" style={{ width: 26, height: 26 }} onClick={() => set({ nodeId: null, nodeTitle: undefined, nodeType: undefined, title: d.title || d.nodeTitle || '' })} aria-label="Unlink the page">
                <X size={13} />
              </button>
            </div>
          ) : linking ? (
            <PagePicker
              onPick={(o) => {
                set({ nodeId: o.id, nodeTitle: o.title, nodeType: o.kind });
                setLinking(false);
              }}
              onCancel={() => setLinking(false)}
            />
          ) : (
            <div className="bs-unlinked">
              <button type="button" className="btn" onClick={() => setLinking(true)}>
                <Link2 size={14} /> Link to a page
              </button>
              <Dropdown label="Sector" value={d.sectorId ?? ''} options={sectorOpts} placeholder="Sector" onChange={(v) => set({ sectorId: v || null, sectorAuto: false })} />
            </div>
          )}
          {!d.nodeId && !linking && (
            <span className="bs-guess">
              {guessing ? (
                <>
                  <Loader2 size={12} className="spin" /> <span>Reading the title and notes</span>
                </>
              ) : guess && d.sectorAuto && d.sectorId === guess.sectorId ? (
                <>
                  <Sparkles size={12} />
                  <span>
                    Filed under {guess.name}. {guess.reason}.
                  </span>
                </>
              ) : guess && d.sectorId !== guess.sectorId ? (
                <>
                  <Sparkles size={12} />
                  <span>Looks like {guess.name}.</span>
                  <button type="button" className="bs-guess-use" onClick={() => set({ sectorId: guess.sectorId, sectorAuto: true })}>
                    Use it
                  </button>
                </>
              ) : d.sectorId ? (
                <>Picked by you. The title and notes will not change it.</>
              ) : (
                <>Type a title and the sector fills itself in from the title and notes.</>
              )}
            </span>
          )}
        </div>

        <div className="bs-grid">
          <label className="field">
            <span className="field-label">Day</span>
            <input type="date" className="input" value={d.date} onChange={(e) => e.target.value && set({ date: e.target.value })} style={{ colorScheme: 'dark' }} />
          </label>
          <div className="field">
            <span className="field-label">Starts</span>
            <Dropdown
              label="Start time"
              value={String(d.start)}
              options={startOpts}
              onChange={(v) => {
                const s = Number(v);
                set({ start: s, end: Math.min(s + len, DAY_MIN) });
              }}
            />
          </div>
          <div className="field">
            <span className="field-label">Ends</span>
            <Dropdown label="End time" value={String(d.end)} options={endOpts} onChange={(v) => set({ end: Number(v) })} />
          </div>
        </div>

        <div className="bs-lengths">
          {LENGTHS.map((m) => (
            <button key={m} type="button" className="tag" data-on={len === m} disabled={d.start + m > DAY_MIN} onClick={() => set({ end: d.start + m })}>
              {duration(m)}
            </button>
          ))}
          <span className="dim" style={{ fontSize: 12, marginLeft: 'auto' }}>
            {longDate(d.date)}
          </span>
        </div>

        {d.routine && d.nodeId ? (
          <div className="field">
            <span className="field-label">Repeats</span>
            <span className="bs-routine">
              {d.routine}.{' '}
              <Link href={`/n/${d.nodeId}`} onClick={onClose}>
                Change the days or time on its page
              </Link>
              . Changes here only affect this one.
            </span>
          </div>
        ) : (
          <RepeatPicker days={d.repeat ?? []} onChange={(repeat) => set({ repeat })} linked={d.nodeTitle ?? null} />
        )}
        {!d.routine && (d.repeat?.length ?? 0) > 0 && (
          <div className="field">
            <span className="field-label">Until</span>
            <RepeatUntil from={d.date} value={d.repeatUntil ?? null} onChange={(repeatUntil) => set({ repeatUntil })} />
          </div>
        )}

        {d.id && !(d.repeat?.length) && (
          <div className="field">
            <span className="field-label">Status</span>
            <div className="segmented">
              {STATUSES.map((s) => (
                <button key={s.value} type="button" aria-pressed={d.status === s.value} onClick={() => set({ status: s.value })}>
                  {s.label}
                </button>
              ))}
            </div>
            {d.status === 'done' && d.nodeId && (d.nodeType === 'action' || d.nodeType === 'task') && <span className="dim" style={{ fontSize: 12 }}>Marking this done also marks the page done.</span>}
          </div>
        )}

        <label className="field">
          <span className="field-label">Notes</span>
          <textarea className="textarea" rows={3} value={d.notes} maxLength={5000} placeholder="Details, agenda, anything to remember. Also used to file it in the right sector." onChange={(e) => set({ notes: e.target.value })} />
        </label>

        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}

        <div className="bs-foot">
          {d.id &&
            (confirmDelete ? (
              <button type="button" className="btn danger" onClick={remove} disabled={deleting}>
                {deleting ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />} Remove It
              </button>
            ) : (
              <button type="button" className="btn ghost danger" onClick={() => setConfirmDelete(true)}>
                <Trash2 size={14} /> Remove
              </button>
            ))}
          <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn primary" disabled={saving}>
              {saving && <Loader2 size={14} className="spin" />} {d.repeat?.length ? 'Save And Repeat' : d.id ? 'Save' : 'Add To Calendar'}
            </button>
          </div>
        </div>
      </form>
    </Sheet>
  );
}

function PagePicker({ onPick, onCancel }: { onPick: (o: ObjectRef) => void; onCancel: () => void }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<ObjectRef[]>([]);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);
  useEffect(() => {
    const n = ++seq.current;
    setLoading(true);
    const t = window.setTimeout(async () => {
      const res = await findObjects(q, ['node']);
      if (n !== seq.current) return;
      setLoading(false);
      setResults(res.ok ? (res.data ?? []).filter((o) => o.object_type === 'node') : []);
    }, 180);
    return () => window.clearTimeout(t);
  }, [q]);
  return (
    <div className="bs-picker">
      <div style={{ position: 'relative' }}>
        <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-3)' }} />
        <input
          className="input"
          style={{ paddingLeft: 30 }}
          autoFocus
          value={q}
          placeholder="Search your pages"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              onCancel();
            }
          }}
        />
      </div>
      <div className="bs-results">
        {loading && !results.length ? (
          <div className="dim" style={{ padding: 10, fontSize: 12.5 }}>
            Searching
          </div>
        ) : results.length ? (
          results.slice(0, 8).map((o) => {
            const Icon = kindIcon(o);
            return (
              <button key={o.id} type="button" className="bs-result" onClick={() => onPick(o)}>
                <Icon size={14} />
                <span className="bs-link-title">{o.title}</span>
                <span className="dim" style={{ fontSize: 11.5 }}>
                  {kindLabel(o)}
                </span>
              </button>
            );
          })
        ) : (
          <div className="dim" style={{ padding: 10, fontSize: 12.5 }}>
            {q ? 'No pages match.' : 'Type to search.'}
          </div>
        )}
      </div>
    </div>
  );
}

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const PRESETS: { label: string; days: number[] }[] = [
  { label: 'Just Once', days: [] },
  { label: 'Every Day', days: [1, 2, 3, 4, 5, 6, 7] },
  { label: 'Weekdays', days: [1, 2, 3, 4, 5] },
  { label: 'Mon To Sat', days: [1, 2, 3, 4, 5, 6] },
];

// Whether a block happens once or every week on chosen days. A repeating block
// becomes a routine page with a habit that keeps itself on the calendar.
function RepeatPicker({ days, onChange, linked }: { days: number[]; onChange: (d: number[]) => void; linked: string | null }) {
  const key = [...days].sort().join(',');
  const preset = PRESETS.find((p) => p.days.join(',') === key);
  const toggle = (n: number) => onChange(days.includes(n) ? days.filter((x) => x !== n) : [...days, n].sort());
  return (
    <div className="field">
      <span className="field-label">Repeats</span>
      <div className="bs-repeat">
        {PRESETS.map((p) => (
          <button key={p.label} type="button" className="tag" data-on={preset?.label === p.label} onClick={() => onChange(p.days)}>
            {p.label}
          </button>
        ))}
      </div>
      {days.length > 0 && (
        <>
          <div className="bs-days" role="group" aria-label="Days it repeats on">
            {DAY_LETTERS.map((l, i) => (
              <button key={i} type="button" className="bs-day" aria-pressed={days.includes(i + 1)} aria-label={DAY_NAMES[i]} onClick={() => toggle(i + 1)}>
                {l}
              </button>
            ))}
          </div>
          <span className="dim" style={{ fontSize: 12, lineHeight: 1.5 }}>
            {linked
              ? `Becomes a weekly routine under "${linked}", tracked as a habit and kept on your calendar automatically.`
              : 'Becomes a weekly routine in its sector, tracked as a habit and kept on your calendar automatically. Link it to a goal to put it under that goal.'}{' '}
            Delete one day and only that day goes.
          </span>
        </>
      )}
    </div>
  );
}

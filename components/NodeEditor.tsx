'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Archive, ArchiveRestore, ExternalLink, FolderInput, Loader2, Pin, SlidersHorizontal } from 'lucide-react';
import { archiveNode, setPinned, updateNode } from '@/app/actions';
import { kindChoices, NODE_KINDS, NODE_TYPE_ORDER, PERIOD_TYPES, STATUS_LABEL, STATUS_ORDER } from '@/lib/kinds';
import { countdown, dueLabel, hostOf, money, shortDate } from '@/lib/format';
import { examplesFor, like } from '@/lib/examples';
import type { AlignNode, NodeStatus, NodeType, Sector } from '@/lib/types';
import Dropdown from '@/components/Dropdown';
import Sheet from '@/components/Sheet';
import MoveSheet from '@/components/MoveSheet';
import TimeBlocks from '@/components/TimeBlocks';
import type { HabitRow } from '@/lib/progress';
import type { SectorLookup } from '@/components/ObjectRow';

type Patch = Parameters<typeof updateNode>[1];

function useSave(id: string) {
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  async function save(patch: Patch) {
    setState('saving');
    setError(null);
    const res = await updateNode(id, patch);
    if (!res.ok) {
      setState('error');
      setError(res.error);
      return false;
    }
    setState('saved');
    window.setTimeout(() => setState((s) => (s === 'saved' ? 'idle' : s)), 1400);
    router.refresh();
    return true;
  }
  return { save, state, error };
}

function isTyping(field: string) {
  return (document.activeElement as HTMLElement | null)?.dataset?.field === field;
}

// Title and description, edited in place. Saves as you go.
export function NodeTitle({ node }: { node: AlignNode }) {
  const { save, state, error } = useSave(node.id);
  const [title, setTitle] = useState(node.title);
  const [body, setBody] = useState(node.body);
  const last = useRef({ title: node.title, body: node.body });
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (!isTyping('title')) setTitle(node.title);
    if (!isTyping('body')) setBody(node.body);
    last.current = { title: node.title, body: node.body };
  }, [node.title, node.body]);

  async function saveTitle() {
    const t = title.trim().replace(/\s+/g, ' ');
    if (!t) return setTitle(last.current.title);
    if (t !== last.current.title && (await save({ title: t }))) last.current.title = t;
  }

  function onBody(v: string) {
    setBody(v);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      if (v !== last.current.body && (await save({ body: v }))) last.current.body = v;
    }, 900);
  }

  return (
    <div className="page-title-block">
      <textarea
        data-field="title"
        className="title-input"
        rows={1}
        value={title}
        maxLength={300}
        aria-label="Title"
        readOnly={node.archived}
        onChange={(e) => setTitle(e.target.value.replace(/\n/g, ' '))}
        onBlur={saveTitle}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            (e.target as HTMLTextAreaElement).blur();
          }
        }}
      />
      <textarea
        data-field="body"
        className="desc-input"
        value={body}
        aria-label="Description"
        readOnly={node.archived}
        placeholder={node.type === 'action' || node.type === 'task' ? 'Logins, links or steps you will need when you sit down to do this' : `Why ${title.trim() || 'this'} matters to you`}
        onChange={(e) => onBody(e.target.value)}
        onBlur={() => {
          if (timer.current) window.clearTimeout(timer.current);
          if (body !== last.current.body) save({ body }).then((ok) => ok && (last.current.body = body));
        }}
      />
      {state === 'saving' && <span className="save-state">Saving</span>}
      {error && (
        <div className="form-error" role="alert" style={{ marginTop: 6 }}>
          {error}
        </div>
      )}
    </div>
  );
}

const PRIORITY = [
  { value: '0', label: 'Normal' },
  { value: '1', label: 'High' },
  { value: '2', label: 'Medium' },
  { value: '3', label: 'Low' },
];

// The facts of a page in one line: where it stands, when it is due, how you know
// it is done. Everything used less often is behind Details.
export function NodeProperties({
  node,
  pinned,
  allSectors,
  sectors,
  habit = null,
  topSlug,
}: {
  node: AlignNode;
  pinned: boolean;
  allSectors: Sector[];
  sectors: SectorLookup;
  habit?: HabitRow | null;
  topSlug: string | null;
}) {
  const router = useRouter();
  const { save, error } = useSave(node.id);
  const [criteria, setCriteria] = useState(node.done_criteria);
  const [effort, setEffort] = useState(node.effort_minutes ? String(node.effort_minutes) : '');
  const [location, setLocation] = useState(node.location);
  const [cost, setCost] = useState(node.cost === null ? '' : String(node.cost));
  const [link, setLink] = useState(node.link_url);
  const hasEvent = Boolean(node.event_date || node.location || node.cost !== null || node.link_url);
  const [details, setDetails] = useState(false);
  const ex = examplesFor(topSlug);
  const [pin, setPin] = useState(pinned);
  const [moving, setMoving] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [busy, startBusy] = useTransition();
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!isTyping('criteria')) setCriteria(node.done_criteria);
    if (!isTyping('effort')) setEffort(node.effort_minutes ? String(node.effort_minutes) : '');
    if (!isTyping('location')) setLocation(node.location);
    if (!isTyping('cost')) setCost(node.cost === null ? '' : String(node.cost));
    if (!isTyping('link')) setLink(node.link_url);
  }, [node.done_criteria, node.effort_minutes, node.location, node.cost, node.link_url]);
  useEffect(() => setPin(pinned), [pinned]);

  const due = node.status !== 'done' ? dueLabel(node.due_date) : null;
  const leaf = node.type === 'action' || node.type === 'task';
  const period = PERIOD_TYPES.includes(node.type);
  const eventIn = countdown(node.event_date);

  async function togglePin() {
    const next = !pin;
    setPin(next);
    const res = await setPinned('node', node.id, next);
    if (!res.ok) {
      setPin(!next);
      setLocalError(res.error);
    } else router.refresh();
  }

  function archive(next: boolean) {
    setLocalError(null);
    startBusy(async () => {
      const res = await archiveNode(node.id, next);
      if (!res.ok) return setLocalError(res.error);
      setConfirmArchive(false);
      setDetails(false);
      router.refresh();
    });
  }

  const dead = node.archived;
  const eventLine = [node.event_date ? shortDate(node.event_date) : '', node.location, node.cost !== null ? money(Number(node.cost)) : ''].filter(Boolean).join(', ');

  return (
    <div className="strip">
      <div className="strip-cell">
        <Dropdown
          label="Status"
          variant="pill"
          value={node.status}
          disabled={dead}
          options={STATUS_ORDER.map((s) => ({ value: s, label: STATUS_LABEL[s], icon: <i className="status-dot" data-s={s} /> }))}
          onChange={(v) => save({ status: v as NodeStatus })}
        />
      </div>
      {(node.due_date || node.type !== 'commitment') && (
        <label className="strip-cell strip-date">
          <span>{period ? 'Ends' : 'Due'}</span>
          <b>{node.due_date ? shortDate(node.due_date) : 'Pick A Date'}</b>
          {due && due.tone !== 'later' && <i className={`ol-tag ${due.tone}`}>{due.text.replace(/^Due /, '')}</i>}
          <input
            type="date"
            value={node.due_date ?? ''}
            disabled={dead}
            onChange={(e) => save({ due_date: e.target.value || null })}
            onClick={(e) => {
              try {
                (e.target as HTMLInputElement).showPicker();
              } catch {}
            }}
            aria-label="Due date"
          />
        </label>
      )}
      {(node.type === 'commitment' || node.cadence) && (
        <div className="strip-cell">
          <span>When</span>
          <TimeBlocks nodeId={node.id} cadence={node.cadence} habit={habit} archived={dead} />
        </div>
      )}
      <label className="strip-cell strip-grow">
        <span>Done when</span>
        <textarea
          data-field="criteria"
          rows={1}
          className="prop-input"
          value={criteria}
          disabled={dead}
          placeholder={like(leaf ? ex.doneTodo : node.type === 'vision' || node.type === 'milestone' ? ex.oneYear : ex.done)}
          aria-label="Done when"
          title={criteria}
          onChange={(e) => setCriteria(e.target.value.replace(/\n/g, ' '))}
          onBlur={() => criteria !== node.done_criteria && save({ done_criteria: criteria })}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            (e.target as HTMLTextAreaElement).blur();
          }}
        />
      </label>
      {hasEvent && (
        <button type="button" className="strip-cell" onClick={() => setDetails(true)}>
          {eventLine || hostOf(node.link_url)}
          {eventIn && <b className={`ol-tag ${eventIn.tone === 'soon' ? 'soon' : ''}`}>{eventIn.text}</b>}
        </button>
      )}
      <div className="strip-end">
        {node.link_url && (
          <a href={node.link_url} target="_blank" rel="noopener noreferrer" className="btn icon ghost" aria-label={`Open ${hostOf(node.link_url)}`} title={hostOf(node.link_url)}>
            <ExternalLink size={14} />
          </a>
        )}
        {!dead && (
          <button type="button" className={`btn icon ghost${pin ? ' pinned' : ''}`} onClick={togglePin} aria-pressed={pin} aria-label={pin ? 'Unpin' : 'Pin'} title={pin ? 'Pinned' : 'Pin'}>
            <Pin size={14} fill={pin ? 'currentColor' : 'none'} />
          </button>
        )}
        {dead ? (
          <button type="button" className="btn" onClick={() => archive(false)} disabled={busy}>
            {busy ? <Loader2 size={14} className="spin" /> : <ArchiveRestore size={14} />} Restore
          </button>
        ) : (
          <button type="button" className="btn ghost" onClick={() => setDetails(true)}>
            <SlidersHorizontal size={13} /> Details
          </button>
        )}
      </div>
      {(error || localError) && !details && (
        <div className="inline-error" role="alert">
          {error ?? localError}
        </div>
      )}

      <Sheet open={details} onClose={() => setDetails(false)} title="Details">
        <div className="dt">
          <div className="field">
            <span className="field-label">This is a</span>
            <Dropdown
              label="This is a"
              value={node.type}
              options={kindChoices(NODE_TYPE_ORDER, node.type).map((t) => {
                const T = NODE_KINDS[t];
                return { value: t, label: T.label, icon: <T.Icon size={14} /> };
              })}
              onChange={(v) => save({ type: v as NodeType })}
            />
          </div>
          <div className="field">
            <span className="field-label">Priority</span>
            <Dropdown label="Priority" value={String(node.priority ?? 0)} options={PRIORITY} onChange={(v) => save({ priority: v === '0' ? null : Number(v) })} />
          </div>
          <label className="field">
            <span className="field-label">Starts</span>
            <input type="date" className="input" value={node.start_date ?? ''} onChange={(e) => save({ start_date: e.target.value || null })} />
          </label>
          <label className="field">
            <span className="field-label">Minutes it takes</span>
            <input
              data-field="effort"
              className="input"
              inputMode="numeric"
              value={effort}
              placeholder="45"
              onChange={(e) => setEffort(e.target.value.replace(/\D/g, '').slice(0, 6))}
              onBlur={() => {
                const v = effort ? Number(effort) : null;
                if (v !== node.effort_minutes) save({ effort_minutes: v && v > 0 ? v : null });
              }}
            />
          </label>
          <label className="field">
            <span className="field-label">Day it happens</span>
            <input type="date" className="input" value={node.event_date ?? ''} onChange={(e) => save({ event_date: e.target.value || null })} />
          </label>
          <label className="field">
            <span className="field-label">Cost</span>
            <input
              data-field="cost"
              className="input"
              inputMode="decimal"
              value={cost}
              placeholder="$85"
              onChange={(e) => setCost(e.target.value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1').slice(0, 10))}
              onBlur={() => {
                const v = cost === '' ? null : Number(cost);
                if (v !== null && !Number.isFinite(v)) return setCost(node.cost === null ? '' : String(node.cost));
                if (v !== (node.cost === null ? null : Number(node.cost))) save({ cost: v });
              }}
            />
          </label>
          <label className="field">
            <span className="field-label">Where</span>
            <input data-field="location" className="input" value={location} placeholder={ex.place} maxLength={200} onChange={(e) => setLocation(e.target.value)} onBlur={() => location.trim() !== node.location && save({ location })} />
          </label>
          <label className="field">
            <span className="field-label">Link</span>
            <input data-field="link" className="input" value={link} placeholder={ex.link} inputMode="url" onChange={(e) => setLink(e.target.value)} onBlur={() => link.trim() !== node.link_url && save({ link_url: link })} />
          </label>
        </div>
        <label className="dt-ready">
          <button type="button" className="switch" role="switch" aria-checked={node.actionable} aria-label="Ready to put on the calendar" onClick={() => save({ actionable: !node.actionable })} />
          <span>Ready to put on the calendar</span>
        </label>
        {(error || localError) && (
          <div className="form-error" role="alert" style={{ marginBottom: 10 }}>
            {error ?? localError}
          </div>
        )}
        <div className="dt-foot">
          <button
            type="button"
            className="btn"
            onClick={() => {
              setDetails(false);
              setMoving(true);
            }}
          >
            <FolderInput size={14} /> Move Somewhere Else
          </button>
          {confirmArchive ? (
            <button type="button" className="btn danger" onClick={() => archive(true)} disabled={busy}>
              {busy ? <Loader2 size={14} className="spin" /> : <Archive size={14} />} Yes, Archive It And What Is Inside
            </button>
          ) : (
            <button type="button" className="btn danger" onClick={() => setConfirmArchive(true)}>
              <Archive size={14} /> Archive
            </button>
          )}
        </div>
      </Sheet>
      <MoveSheet open={moving} onClose={() => setMoving(false)} node={node} allSectors={allSectors} sectors={sectors} />
    </div>
  );
}

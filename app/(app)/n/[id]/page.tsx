import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Archive } from 'lucide-react';
import { getNodePage, recordView, topSector } from '@/lib/data';
import { sectorLookup } from '@/lib/sectors';
import { NODE_KINDS } from '@/lib/kinds';
import { isId } from '@/lib/ids';
import { nextTypes } from '@/lib/brain';
import TopBar from '@/components/TopBar';
import { NodeProperties, NodeTitle } from '@/components/NodeEditor';
import BrainPanel from '@/components/BrainPanel';
import ChildrenSection from '@/components/ChildrenSection';
import LinksSection from '@/components/LinksSection';
import TodoRow from '@/components/TodoRow';
import Tabs from '@/components/Tabs';
import NotesSection from '@/components/NotesSection';
import ActivitySection from '@/components/ActivitySection';
import NodeSchedule from '@/components/NodeSchedule';
import HabitPanel from '@/components/progress/HabitPanel';
import MeasuresPanel from '@/components/progress/MeasuresPanel';
import StrategyPanel from '@/components/plan/StrategyPanel';
import { getNodeProgress } from '@/lib/progress';
import { dueLabel, todayISO } from '@/lib/format';
import type { BrainReply, NodeType } from '@/lib/types';

export const dynamic = 'force-dynamic';

// Kinds that are done in a sitting, so they get a time on the calendar.
const SCHEDULABLE = ['action', 'task', 'micro_goal', 'commitment', 'phase'];
// Kinds that usually repeat, so they offer to become a habit.
const HABIT_KINDS = ['commitment', 'micro_goal'];
// Kinds that are outcomes, so they offer measures.
const MEASURE_KINDS = ['vision', 'milestone', 'objective', 'strategy', 'experiment', 'month', 'week', 'commitment', 'project', 'micro_goal'];
// Kinds that get judged: their reasoning, review date and verdicts.
const REVIEW_KINDS = ['strategy', 'experiment', 'objective'];
// What the add box starts on, where a to-do is likelier than the next goal down.
const ADD_FIRST: Partial<Record<NodeType, NodeType>> = { project: 'task', week: 'action', objective: 'project' };
// The brain can take a while to think.
export const maxDuration = 120;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  if (!isId(id)) return { title: 'Align' };
  const page = await getNodePage(id).catch(() => null);
  return { title: page ? `${page.node.title} · Align` : 'Align' };
}

export default async function NodePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ brain?: string; review?: string }> }) {
  const { id } = await params;
  const { brain: brainParam, review: reviewParam } = await searchParams;
  if (!isId(id)) notFound();
  const page = await getNodePage(id);
  if (!page) notFound();
  const { node } = page;
  if (!node.archived) await recordView('node', node.id).catch(() => {});

  const lookup = sectorLookup(page.allSectors);
  const progress = await getNodeProgress(node.id);
  const today = todayISO();
  const top = topSector(page.allSectors, node.sector_id);
  const slug = top?.slug ?? null;
  const K = NODE_KINDS[node.type];
  const allowed = nextTypes('node', node.type);
  const judged = (REVIEW_KINDS.includes(node.type) || page.reviews.length > 0) && (node.type !== 'objective' || page.reviews.length > 0 || node.review_date || reviewParam === '1');
  const last = [...page.brain.messages].reverse().find((m) => m.role === 'brain')?.data as BrainReply | undefined;
  const waiting = Boolean(last && !(last as { closed?: boolean }).closed && (last.questions?.length || last.proposals?.some((p) => !p.status || p.status === 'open')));

  const more = (
    <Tabs
      key={`x-${node.id}`}
      start={brainParam === '1' || waiting || !page.notes.length ? 'ai' : 'notes'}
      tabs={[
        ...(node.archived
          ? []
          : [
              {
                key: 'ai',
                label: 'Plan It With AI',
                alert: waiting,
                body: (
                  <BrainPanel
                    key={`b-${node.id}`}
                    object={{ type: 'node' as const, id: node.id }}
                    nodeType={node.type}
                    title={node.title}
                    sectorId={top?.id ?? null}
                    messages={page.brain.messages}
                    facts={page.brain.facts}
                    configured={page.brain.configured}
                    autoRun={brainParam === '1'}
                  />
                ),
              },
            ]),
        { key: 'notes', label: 'Notes', count: page.notes.length, body: <NotesSection key={`t-${node.id}`} attached={{ type: 'node', id: node.id }} notes={page.notes} topSlug={slug} /> },
        { key: 'links', label: 'Linked', count: page.links.length, body: <LinksSection key={`l-${node.id}`} self={{ type: 'node', id: node.id }} selfTitle={node.title} links={page.links} sectors={lookup} /> },
        { key: 'log', label: 'History', body: <ActivitySection rows={page.activity} /> },
      ]}
    />
  );
  // With nothing inside yet, planning takes the wide side instead of leaving it blank.
  const bare = page.children.length === 0;

  return (
    <>
      <TopBar path={page.path} />
      <div className="content fit">
        {node.archived && (
          <div className="banner">
            <Archive size={15} /> This is archived. Restore it to bring it and everything in it back.
          </div>
        )}
        <NodeTitle key={node.id} node={node} />
        <NodeProperties key={`p-${node.id}`} node={node} pinned={page.pinned} allSectors={page.allSectors} sectors={lookup} habit={progress.habit} topSlug={slug} />
        <div className="split">
          <div className="split-main">
            {judged && <StrategyPanel key={`s-${node.id}`} node={node} reviews={page.reviews} autoReview={reviewParam === '1'} />}
            {!node.archived && (
              <ChildrenSection key={`c-${node.id}`} items={page.children} inside={page.inside} parentId={node.id} sectorId={node.sector_id} topSlug={slug} defaultType={ADD_FIRST[node.type] ?? K.next} allowedTypes={[...new Set([K.next, ...allowed])]} />
            )}
            {bare && more}
          </div>
          <aside className="split-side">
            {(HABIT_KINDS.includes(node.type) || progress.habit) && <HabitPanel key={`h-${node.id}`} nodeId={node.id} habit={progress.habit} cadence={node.cadence} today={today} archived={node.archived} />}
            {(SCHEDULABLE.includes(node.type) || page.blocks.length > 0) && <NodeSchedule node={node} blocks={page.blocks} />}
            {(MEASURE_KINDS.includes(node.type) || progress.measures.length > 0) && <MeasuresPanel key={`m-${node.id}`} nodeId={node.id} measures={progress.measures} today={today} sectors={lookup} archived={node.archived} topSlug={slug} />}
            {!bare && more}
            {page.beside.length > 0 && (
              <section className="panel">
                <div className="panel-head">
                  <h2 className="panel-title">Also In {page.path[page.path.length - 2]?.title}</h2>
                </div>
                {page.beside.map((r) => (
                  <TodoRow key={r.id} id={r.id} title={r.title} colour={top?.colour ?? '#8a8a8a'} tag={dueLabel(r.due_date)?.text ?? ''} tone={dueLabel(r.due_date)?.tone} done={r.status === 'done'} />
                ))}
              </section>
            )}
          </aside>
        </div>
      </div>
    </>
  );
}

import {
  Brain,
  Briefcase,
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  CircleCheck,
  CircleDot,
  Compass,
  Dumbbell,
  Flag,
  FlaskConical,
  FolderKanban,
  GraduationCap,
  Guitar,
  House,
  Layers,
  ListChecks,
  Route,
  Sparkles,
  Target,
  Telescope,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { NodeStatus, NodeType, ObjectRef, Relation } from '@/lib/types';

export interface KindInfo {
  label: string; // one of them
  plural: string; // a group of them
  next: NodeType; // what usually sits under it
  Icon: LucideIcon;
  horizon?: string;
}

// What each kind is called on screen: the words a person would use out loud.
// The keys (vision, objective, commitment...) are what the database and ChatGPT
// use and never show. A dated action and an undated task are both just a To-Do.
export const NODE_KINDS: Record<NodeType, KindInfo> = {
  vision: { label: '5-Year Goal', plural: '5-Year Goals', next: 'milestone', Icon: Telescope, horizon: '5 Years' },
  milestone: { label: '1-Year Goal', plural: '1-Year Goals', next: 'objective', Icon: Flag, horizon: '1 Year' },
  objective: { label: '90-Day Goal', plural: '90-Day Goals', next: 'strategy', Icon: Target, horizon: '90 Days' },
  strategy: { label: 'Game Plan', plural: 'Game Plans', next: 'commitment', Icon: Route },
  experiment: { label: 'Trial Run', plural: 'Trial Runs', next: 'action', Icon: FlaskConical },
  month: { label: 'Month', plural: 'Months', next: 'week', Icon: CalendarDays, horizon: 'One Month' },
  week: { label: 'Week', plural: 'Weeks', next: 'action', Icon: CalendarRange, horizon: 'One Week' },
  commitment: { label: 'Routine', plural: 'Routines', next: 'action', Icon: CalendarCheck, horizon: 'Every Week' },
  action: { label: 'To-Do', plural: 'To-Dos', next: 'task', Icon: CircleCheck, horizon: 'Today' },
  project: { label: 'Project', plural: 'Projects', next: 'phase', Icon: FolderKanban },
  phase: { label: 'Part', plural: 'Parts', next: 'task', Icon: Layers },
  task: { label: 'To-Do', plural: 'To-Dos', next: 'task', Icon: ListChecks },
  micro_goal: { label: 'Small Goal', plural: 'Small Goals', next: 'task', Icon: Sparkles },
};

// Kinds to offer in a menu, without listing To-Do twice. `keep` is always in.
export function kindChoices(types: NodeType[], keep?: NodeType): NodeType[] {
  const out: NodeType[] = [];
  for (const t of types) {
    const same = out.findIndex((o) => NODE_KINDS[o].label === NODE_KINDS[t].label);
    if (same < 0) out.push(t);
    else if (t === keep) out[same] = t;
  }
  return out;
}

// The order types are listed in, top of the hierarchy first.
export const NODE_TYPE_ORDER: NodeType[] = [
  'vision',
  'milestone',
  'objective',
  'strategy',
  'experiment',
  'month',
  'week',
  'commitment',
  'action',
  'project',
  'phase',
  'micro_goal',
  'task',
];

// What a sector page offers to add at its top level.
// Kinds that cover a stretch of calendar time and get their end date filled in.
export const PERIOD_TYPES: NodeType[] = ['month', 'week'];

export const SECTOR_ROOT_TYPES: NodeType[] = ['vision', 'milestone', 'objective', 'project', 'micro_goal', 'commitment', 'experiment'];

// Kinds that carry a reason, a trial or a review date.
export const STRATEGY_TYPES: NodeType[] = ['strategy', 'experiment'];

export const VERDICT_LABEL: Record<string, string> = { continue: 'Keep Going', modify: 'Change It', replace: 'Swap It', stop: 'Stop' };

export const STATUS_LABEL: Record<NodeStatus, string> = {
  inbox: 'Inbox',
  planned: 'Not Started',
  active: 'Doing',
  done: 'Done',
  paused: 'On Hold',
  abandoned: 'Dropped',
};

export const STATUS_ORDER: NodeStatus[] = ['active', 'planned', 'paused', 'done', 'abandoned', 'inbox'];

const SECTOR_ICONS: Record<string, LucideIcon> = {
  briefcase: Briefcase,
  wallet: Wallet,
  dumbbell: Dumbbell,
  guitar: Guitar,
  users: Users,
  'graduation-cap': GraduationCap,
  brain: Brain,
  house: House,
  compass: Compass,
};

export function sectorIcon(name: string): LucideIcon {
  return SECTOR_ICONS[name] ?? CircleDot;
}

export const SECTOR_ICON_NAMES = Object.keys(SECTOR_ICONS);

// How a link reads from this page's side.
export function relationLabel(relation: Relation, direction: 'out' | 'in'): string {
  const out: Record<Relation, string> = {
    supports: 'Helps',
    depends_on: 'Needs',
    pictured_in: 'Pictured In',
    scheduled_as: 'Scheduled As',
    reviewed_in: 'Reviewed In',
    related: 'Related',
  };
  const inn: Record<Relation, string> = {
    supports: 'Helped By',
    depends_on: 'Needed By',
    pictured_in: 'Pictures',
    scheduled_as: 'Schedules',
    reviewed_in: 'Reviews',
    related: 'Related',
  };
  return direction === 'out' ? out[relation] : inn[relation];
}

// Relations offered when linking two pages (the rest arrive with later phases).
export const LINK_RELATIONS: { value: Relation; label: string }[] = [
  { value: 'supports', label: 'Helps' },
  { value: 'depends_on', label: 'Needs' },
  { value: 'related', label: 'Related To' },
];

export function kindLabel(ref: Pick<ObjectRef, 'object_type' | 'kind'>): string {
  if (ref.object_type === 'sector') return ref.kind === 'area' ? 'Area' : 'Sector';
  return NODE_KINDS[ref.kind as NodeType]?.label ?? 'Page';
}

export function kindIcon(ref: Pick<ObjectRef, 'object_type' | 'kind'>): LucideIcon {
  if (ref.object_type === 'sector') return CircleDot;
  return NODE_KINDS[ref.kind as NodeType]?.Icon ?? CircleDot;
}

export function hrefFor(ref: Pick<ObjectRef, 'object_type' | 'id' | 'slug'>): string {
  if (ref.object_type === 'sector') return `/s/${ref.slug}`;
  return `/n/${ref.id}`;
}

// Group key for the linked items section.
export function groupLabel(ref: Pick<ObjectRef, 'object_type' | 'kind'>): string {
  if (ref.object_type === 'sector') return 'Sectors And Areas';
  return NODE_KINDS[ref.kind as NodeType]?.plural ?? 'Pages';
}

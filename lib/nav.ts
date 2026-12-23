import { Activity, CalendarDays, Images, Inbox, NotebookPen, Plug, ShoppingBasket, Sun, UserRound, type LucideIcon } from 'lucide-react';
import type { Sector } from '@/lib/types';

export interface NavPage {
  href: string;
  label: string;
  what: string; // one plain line on why you would open it
  Icon: LucideIcon;
}

// Always on the bar: the three pages opened every day.
export const DAILY: NavPage[] = [
  { href: '/', label: 'Today', what: 'What to do now', Icon: Sun },
  { href: '/calendar', label: 'Calendar', what: 'When it happens', Icon: CalendarDays },
  { href: '/progress', label: 'Progress', what: 'Habits and numbers', Icon: Activity },
];

// Opened now and then, so they share one menu.
export const MORE: NavPage[] = [
  { href: '/search?status=inbox', label: 'Inbox', what: 'Ideas not sorted yet', Icon: Inbox },
  { href: '/reviews', label: 'Reviews', what: 'Is it working?', Icon: NotebookPen },
  { href: '/groceries', label: 'Groceries', what: 'Receipts and spending', Icon: ShoppingBasket },
  { href: '/vision', label: 'Dream Week', what: 'The life you want', Icon: Images },
  { href: '/profile', label: 'About Me', what: 'Your hours and facts', Icon: UserRound },
  { href: '/connections', label: 'ChatGPT', what: 'Connection setup', Icon: Plug },
];

const SHORT: Record<string, string> = {
  business: 'Business',
  finance: 'Money',
  health: 'Fitness',
  recreation: 'Hobbies',
  relationships: 'People',
  growth: 'Learning',
  mind: 'Mind',
  environment: 'Home',
  experiences: 'Adventure',
};

// One word for a sector on the bar. The full name shows everywhere there is room.
export function shortName(s: Pick<Sector, 'slug' | 'name'>): string {
  return SHORT[s.slug] ?? s.name.split(/[\s,&]+/)[0] ?? s.name;
}

export function isCurrent(pathname: string, href: string): boolean {
  const path = href.split('?')[0];
  return path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`);
}

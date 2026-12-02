// Groceries: what a trip looks like, the categories, and the numbers worked out
// from the trips (spending by week and month, and how long food lasts).
// Pure functions only, so the page, the server and the ChatGPT tools share them.

import { addDaysISO, mondayOf } from '@/lib/format';

export const GROCERY_CATEGORIES = [
  { value: 'produce', label: 'Produce' },
  { value: 'meat_seafood', label: 'Meat and Seafood' },
  { value: 'dairy_eggs', label: 'Dairy and Eggs' },
  { value: 'bakery', label: 'Bakery' },
  { value: 'pantry', label: 'Pantry' },
  { value: 'frozen', label: 'Frozen' },
  { value: 'snacks', label: 'Snacks' },
  { value: 'drinks', label: 'Drinks' },
  { value: 'prepared', label: 'Prepared Food' },
  { value: 'household', label: 'Household' },
  { value: 'personal_care', label: 'Personal Care' },
  { value: 'other', label: 'Other' },
] as const;

export type GroceryCategory = (typeof GROCERY_CATEGORIES)[number]['value'];
export const CATEGORY_VALUES = GROCERY_CATEGORIES.map((c) => c.value) as GroceryCategory[];
export const NON_FOOD: GroceryCategory[] = ['household', 'personal_care'];

export function categoryLabel(v: string): string {
  return GROCERY_CATEGORIES.find((c) => c.value === v)?.label ?? 'Other';
}

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export interface GroceryItem {
  id?: string;
  name: string;
  raw_name: string;
  category: GroceryCategory;
  quantity: number;
  unit: string;
  price: number;
  is_food: boolean;
}

export interface GroceryTrip {
  id: string;
  store: string;
  purchased_on: string;
  subtotal: number | null;
  tax: number | null;
  total: number;
  top_up: boolean;
  ran_out_on: string | null;
  notes: string;
  receipt_paths: string[];
  source: 'receipt' | 'manual' | 'chatgpt';
  created_at: string;
  items: GroceryItem[];
}

// What the receipt reader hands back for review before anything is saved.
export interface ReceiptDraft {
  store: string;
  purchased_on: string | null;
  subtotal: number | null;
  tax: number | null;
  total: number | null;
  items: GroceryItem[];
  warnings: string[];
}

export interface GrocerySettings {
  shop_day: number | null; // 1 Monday to 7 Sunday
  weekly_budget: number | null;
}

export const DEFAULT_SETTINGS: GrocerySettings = { shop_day: null, weekly_budget: null };

// ---------------------------------------------------------------------------
// Numbers
// ---------------------------------------------------------------------------

const round2 = (n: number) => Math.round(n * 100) / 100;

export function daysBetween(a: string, b: string): number {
  return Math.round((new Date(`${b}T12:00:00Z`).getTime() - new Date(`${a}T12:00:00Z`).getTime()) / 86_400_000);
}

// 1 Monday to 7 Sunday.
export function weekdayOf(iso: string): number {
  const d = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

function median(nums: number[]): number | null {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// The next date (today included) that falls on a weekday.
export function nextWeekday(today: string, day: number): string {
  const diff = (day - weekdayOf(today) + 7) % 7;
  return addDaysISO(today, diff);
}

export interface Period {
  key: string;
  label: string;
  total: number;
  trips: number;
}

export interface Stretch {
  trip_id: string;
  from: string;
  days: number;
  measured: 'ran_out' | 'next_trip';
}

export interface GroceryStats {
  thisWeek: number;
  lastWeek: number;
  thisMonth: number;
  lastMonth: number;
  avgWeek: number | null; // over the weeks since the first trip, up to 12
  avgMonth: number | null; // over full months since the first trip, up to 6
  avgTrip: number | null; // full trips only
  weeks: Period[]; // last 12 weeks, oldest first
  months: Period[]; // last 12 months, oldest first
  categories: { category: GroceryCategory; total: number; share: number }[]; // last 30 days
  topItems: { name: string; unit: string; times: number; spent: number; lastPrice: number; avgPrice: number; lastDate: string }[]; // last 90 days; prices are per unit
  stretches: Stretch[]; // how long each full trip lasted, newest first
  lasts: number | null; // median days food lasts, last 8 stretches
  lastsSource: 'ran_out' | 'next_trip' | 'mixed' | null;
  lastTrip: GroceryTrip | null; // last full trip
  daysSince: number | null;
  runOutOn: string | null; // projected, from the last full trip
  commonDay: number | null; // weekday he shops on most
  plannedDay: number | null;
  nextPlanned: string | null;
  gapWarning: number | null; // days food is likely gone before the planned day
  advice: string;
  fullTrips: number;
  topUps: number;
}

// A trip under 40% of his typical full trip is a top-up unless he said otherwise.
export function looksLikeTopUp(total: number, trips: GroceryTrip[]): boolean {
  const typical = median(trips.filter((t) => !t.top_up).slice(0, 8).map((t) => t.total));
  return typical !== null && typical > 0 && total < typical * 0.4;
}

export function groceryStats(tripsIn: GroceryTrip[], settings: GrocerySettings, today: string): GroceryStats {
  const trips = [...tripsIn].sort((a, b) => b.purchased_on.localeCompare(a.purchased_on) || b.created_at.localeCompare(a.created_at));
  const sum = (list: GroceryTrip[]) => round2(list.reduce((n, t) => n + Number(t.total), 0));

  const week = mondayOf(today);
  const lastWeekStart = addDaysISO(week, -7);
  const month = today.slice(0, 7);
  const lmDate = new Date(`${month}-01T12:00:00Z`);
  lmDate.setUTCMonth(lmDate.getUTCMonth() - 1);
  const lastMonth = lmDate.toISOString().slice(0, 7);

  const thisWeek = sum(trips.filter((t) => t.purchased_on >= week && t.purchased_on <= today));
  const lastWeek = sum(trips.filter((t) => t.purchased_on >= lastWeekStart && t.purchased_on < week));
  const thisMonth = sum(trips.filter((t) => t.purchased_on.slice(0, 7) === month));
  const lastMonthTotal = sum(trips.filter((t) => t.purchased_on.slice(0, 7) === lastMonth));

  // Weekly and monthly totals.
  const weeks: Period[] = [];
  for (let i = 11; i >= 0; i--) {
    const start = addDaysISO(week, -7 * i);
    const end = addDaysISO(start, 6);
    const list = trips.filter((t) => t.purchased_on >= start && t.purchased_on <= end);
    weeks.push({ key: start, label: start, total: sum(list), trips: list.length });
  }
  const months: Period[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(`${month}-01T12:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - i);
    const key = d.toISOString().slice(0, 7);
    const list = trips.filter((t) => t.purchased_on.slice(0, 7) === key);
    months.push({ key, label: d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }), total: sum(list), trips: list.length });
  }

  // Averages only count time since the first trip, so a new user is not averaged against empty weeks.
  const first = trips.length ? trips[trips.length - 1].purchased_on : null;
  let avgWeek: number | null = null;
  let avgMonth: number | null = null;
  if (first) {
    const completeWeeks = weeks.filter((w) => w.key >= mondayOf(first) && w.key < week);
    const useWeeks = completeWeeks.length ? completeWeeks : weeks.filter((w) => w.key === week);
    avgWeek = useWeeks.length ? round2(useWeeks.reduce((n, w) => n + w.total, 0) / useWeeks.length) : null;
    // A month only counts when it was tracked from its first week; a month he started mid-way would read low.
    const startMonth = Number(first.slice(8, 10)) <= 7 ? first.slice(0, 7) : null;
    const fullMonths = months.slice(0, -1).filter((m) => m.key > first.slice(0, 7) || m.key === startMonth).slice(-6);
    avgMonth = fullMonths.length ? round2(fullMonths.reduce((n, m) => n + m.total, 0) / fullMonths.length) : avgWeek !== null ? round2((avgWeek * 52) / 12) : null;
  }

  const full = trips.filter((t) => !t.top_up);
  const avgTrip = full.length ? round2(full.slice(0, 12).reduce((n, t) => n + Number(t.total), 0) / Math.min(12, full.length)) : null;

  // Categories, last 30 days.
  const since30 = addDaysISO(today, -29);
  const catTotals = new Map<GroceryCategory, number>();
  for (const t of trips.filter((t) => t.purchased_on >= since30)) {
    for (const it of t.items) catTotals.set(it.category, (catTotals.get(it.category) ?? 0) + Number(it.price));
  }
  const catSum = [...catTotals.values()].reduce((a, b) => a + b, 0);
  const categories = [...catTotals]
    .filter(([, v]) => v > 0)
    .map(([category, total]) => ({ category, total: round2(total), share: catSum ? total / catSum : 0 }))
    .sort((a, b) => b.total - a.total);

  // Items he buys most, last 90 days.
  const since90 = addDaysISO(today, -89);
  const byItem = new Map<string, { name: string; unit: string; times: number; spent: number; prices: { date: string; unit: number }[] }>();
  for (const t of trips.filter((t) => t.purchased_on >= since90)) {
    for (const it of t.items) {
      const key = it.name.trim().toLowerCase();
      if (!key) continue;
      const e = byItem.get(key) ?? { name: it.name, unit: it.unit, times: 0, spent: 0, prices: [] };
      e.times += 1;
      e.spent += Number(it.price);
      const q = Number(it.quantity) > 0 ? Number(it.quantity) : 1;
      e.prices.push({ date: t.purchased_on, unit: Number(it.price) / q });
      byItem.set(key, e);
    }
  }
  const topItems = [...byItem.values()]
    .filter((e) => e.times > 1)
    .map((e) => {
      const sorted = e.prices.sort((a, b) => b.date.localeCompare(a.date));
      return {
        name: e.name,
        unit: e.unit,
        times: e.times,
        spent: round2(e.spent),
        lastPrice: round2(sorted[0].unit),
        avgPrice: round2(sorted.reduce((n, p) => n + p.unit, 0) / sorted.length),
        lastDate: sorted[0].date,
      };
    })
    .sort((a, b) => b.times - a.times || b.spent - a.spent)
    .slice(0, 8);

  // How long each full trip lasted: the day he marked the food gone, otherwise
  // the next full trip. The newest trip has no answer yet unless he marked it.
  const stretches: Stretch[] = [];
  full.forEach((t, i) => {
    if (t.ran_out_on) {
      stretches.push({ trip_id: t.id, from: t.purchased_on, days: Math.max(1, daysBetween(t.purchased_on, t.ran_out_on)), measured: 'ran_out' });
    } else if (i > 0) {
      const next = full[i - 1];
      const d = daysBetween(t.purchased_on, next.purchased_on);
      if (d > 0 && d <= 45) stretches.push({ trip_id: t.id, from: t.purchased_on, days: d, measured: 'next_trip' });
    }
  });
  const recent = stretches.slice(0, 8);
  const lastsRaw = median(recent.map((s) => s.days));
  const lasts = lastsRaw === null ? null : Math.round(lastsRaw * 2) / 2;
  const kinds = new Set(recent.map((s) => s.measured));
  const lastsSource = !recent.length ? null : kinds.size > 1 ? 'mixed' : (recent[0].measured as 'ran_out' | 'next_trip');

  const lastTrip = full[0] ?? null;
  const daysSince = lastTrip ? daysBetween(lastTrip.purchased_on, today) : null;
  const runOutOn = lastTrip ? lastTrip.ran_out_on ?? (lasts !== null ? addDaysISO(lastTrip.purchased_on, Math.round(lasts)) : null) : null;

  // The weekday he shops on most, from the last 12 full trips.
  const dayCounts = new Map<number, number>();
  for (const t of full.slice(0, 12)) dayCounts.set(weekdayOf(t.purchased_on), (dayCounts.get(weekdayOf(t.purchased_on)) ?? 0) + 1);
  const commonDay = full.length >= 2 ? [...dayCounts].sort((a, b) => b[1] - a[1])[0][0] : null;

  const plannedDay = settings.shop_day;
  let nextPlanned: string | null = null;
  if (plannedDay) {
    nextPlanned = nextWeekday(today, plannedDay);
    if (lastTrip && lastTrip.purchased_on === nextPlanned) nextPlanned = addDaysISO(nextPlanned, 7); // already shopped today
  }
  let gapWarning: number | null = null;
  if (nextPlanned && runOutOn) {
    const gap = daysBetween(runOutOn, nextPlanned);
    if (gap > 0) gapWarning = gap;
  }

  return {
    thisWeek,
    lastWeek,
    thisMonth,
    lastMonth: lastMonthTotal,
    avgWeek,
    avgMonth,
    avgTrip,
    weeks,
    months,
    categories,
    topItems,
    stretches,
    lasts,
    lastsSource,
    lastTrip,
    daysSince,
    runOutOn,
    commonDay,
    plannedDay,
    nextPlanned,
    gapWarning,
    advice: adviceFor(lasts, recent.length, commonDay, plannedDay, avgTrip),
    fullTrips: full.length,
    topUps: trips.length - full.length,
  };
}

// One plain recommendation for a weekly shopping day.
function adviceFor(lasts: number | null, samples: number, commonDay: number | null, plannedDay: number | null, avgTrip: number | null): string {
  if (lasts === null || samples < 2) {
    return 'Log a few more full trips, or mark the day your food runs out, and this works out how long a trip lasts and which day to shop.';
  }
  const day = plannedDay ?? commonDay;
  const dayName = day ? WEEKDAYS[day - 1] : null;
  if (lasts >= 6 && lasts <= 8) {
    return `A trip lasts about ${fmtDays(lasts)}, which fits one shop a week${dayName ? `. ${dayName} works as your set day` : ''}.`;
  }
  if (lasts < 6) {
    const more = Math.round((7 / lasts - 1) * 100);
    const spend = avgTrip ? ` (about ${usd(avgTrip * (7 / lasts))} a trip instead of ${usd(avgTrip)})` : '';
    return `Food runs out after about ${fmtDays(lasts)}. To keep one set day a week, buy about ${more}% more per trip${spend}, mostly in what runs out first. The other option is two set days, like ${twoDays(day)}.`;
  }
  if (lasts <= 10) {
    return `A trip lasts about ${fmtDays(lasts)}. A weekly${dayName ? ` ${dayName}` : ''} shop works if you buy a little less each time, so less goes to waste.`;
  }
  return `A trip lasts about ${fmtDays(lasts)}. You could shop every other week, or keep a weekly day and buy about ${Math.round((1 - 7 / lasts) * 100)}% less per trip.`;
}

function fmtDays(n: number): string {
  return `${Number.isInteger(n) ? n : n.toFixed(1)} days`;
}

function usd(n: number): string {
  return n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
}

function twoDays(day: number | null): string {
  const a = day ?? 7;
  const b = ((a + 2) % 7) + 1; // about half a week later
  return `${WEEKDAYS[a - 1]} and ${WEEKDAYS[b - 1]}`;
}

// ---------------------------------------------------------------------------
// Cleaning input from the browser, the receipt reader and ChatGPT
// ---------------------------------------------------------------------------

export function toMoney(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[$,\s]/g, ''));
  return Number.isFinite(n) ? round2(n) : null;
}

export function cleanItem(raw: Partial<GroceryItem> & Record<string, unknown>): GroceryItem | null {
  const name = String(raw.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 160);
  const price = toMoney(raw.price);
  if (!name || price === null || Math.abs(price) > 100000) return null;
  const category = CATEGORY_VALUES.includes(raw.category as GroceryCategory) ? (raw.category as GroceryCategory) : 'other';
  const q = Number(raw.quantity);
  return {
    name,
    raw_name: String(raw.raw_name ?? '').trim().slice(0, 200),
    category,
    quantity: Number.isFinite(q) && q > 0 && q < 10000 ? Math.round(q * 1000) / 1000 : 1,
    unit: String(raw.unit ?? '').trim().toLowerCase().slice(0, 12),
    price,
    is_food: typeof raw.is_food === 'boolean' ? raw.is_food : !NON_FOOD.includes(category),
  };
}

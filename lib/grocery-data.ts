import 'server-only';
import { db } from '@/lib/db';
import { brainModel } from '@/lib/brain';
import { isISODate, todayISO } from '@/lib/format';
import {
  CATEGORY_VALUES,
  cleanItem,
  DEFAULT_SETTINGS,
  toMoney,
  type GroceryItem,
  type GrocerySettings,
  type GroceryTrip,
  type ReceiptDraft,
} from '@/lib/groceries';

// Reads and writes for groceries, the receipt photos, and the receipt reader.

export const RECEIPT_BUCKET = 'align-receipts';
const SETTINGS_KEY = 'groceries';
const TRIP_COLS = 'id, store, purchased_on, subtotal, tax, total, top_up, ran_out_on, notes, receipt_paths, source, created_at';
const ITEM_COLS = 'id, trip_id, name, raw_name, category, quantity, unit, price, is_food, sort';

type ItemRow = GroceryItem & { id: string; trip_id: string; sort: number };

function num(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// Trips from the last 13 months with their items, newest first.
export async function getTrips(sinceDays = 400): Promise<GroceryTrip[]> {
  const since = new Date(Date.now() - sinceDays * 86_400_000).toISOString().slice(0, 10);
  const { data: trips, error } = await db()
    .from('align_grocery_trips')
    .select(TRIP_COLS)
    .gte('purchased_on', since)
    .order('purchased_on', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) throw new Error('Could not load grocery trips.');
  if (!trips?.length) return [];
  const ids = trips.map((t) => t.id as string);
  const items: ItemRow[] = [];
  // Chunked so a long history never makes one huge request.
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error: e2 } = await db().from('align_grocery_items').select(ITEM_COLS).in('trip_id', ids.slice(i, i + 100)).order('sort');
    if (e2) throw new Error('Could not load grocery items.');
    items.push(...((data ?? []) as ItemRow[]));
  }
  const byTrip = new Map<string, GroceryItem[]>();
  for (const it of items) {
    const list = byTrip.get(it.trip_id) ?? [];
    list.push({
      id: it.id,
      name: it.name,
      raw_name: it.raw_name,
      category: it.category,
      quantity: Number(it.quantity),
      unit: it.unit,
      price: Number(it.price),
      is_food: it.is_food,
    });
    byTrip.set(it.trip_id, list);
  }
  return trips.map((t) => ({
    id: t.id as string,
    store: t.store as string,
    purchased_on: t.purchased_on as string,
    subtotal: num(t.subtotal),
    tax: num(t.tax),
    total: Number(t.total),
    top_up: Boolean(t.top_up),
    ran_out_on: (t.ran_out_on as string | null) ?? null,
    notes: (t.notes as string) ?? '',
    receipt_paths: (t.receipt_paths as string[]) ?? [],
    source: t.source as GroceryTrip['source'],
    created_at: t.created_at as string,
    items: byTrip.get(t.id as string) ?? [],
  }));
}

export async function getGrocerySettings(): Promise<GrocerySettings> {
  const { data } = await db().from('align_settings').select('value').eq('key', SETTINGS_KEY).maybeSingle();
  const v = (data?.value ?? {}) as Partial<GrocerySettings>;
  const day = Number(v.shop_day);
  const budget = Number(v.weekly_budget);
  return {
    shop_day: Number.isInteger(day) && day >= 1 && day <= 7 ? day : DEFAULT_SETTINGS.shop_day,
    weekly_budget: v.weekly_budget !== null && v.weekly_budget !== undefined && Number.isFinite(budget) && budget > 0 ? budget : DEFAULT_SETTINGS.weekly_budget,
  };
}

export async function saveGrocerySettings(s: GrocerySettings): Promise<void> {
  const { error } = await db().from('align_settings').upsert({ key: SETTINGS_KEY, value: s, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (error) throw new Error('Could not save.');
}

// ---------------------------------------------------------------------------
// Receipt photos
// ---------------------------------------------------------------------------

// Short-lived links to view receipt photos. The bucket itself is private.
export async function receiptLinks(paths: string[]): Promise<string[]> {
  if (!paths.length) return [];
  const { data, error } = await db().storage.from(RECEIPT_BUCKET).createSignedUrls(paths, 60 * 30);
  if (error || !data) return [];
  return data.map((d) => d.signedUrl).filter((u): u is string => Boolean(u));
}

export async function removeReceipts(paths: string[]): Promise<void> {
  if (!paths.length) return;
  await db().storage.from(RECEIPT_BUCKET).remove(paths);
}

// Photos scanned but never saved as a trip are cleared after a day.
export async function sweepPendingReceipts(): Promise<void> {
  try {
    const store = db().storage.from(RECEIPT_BUCKET);
    const { data: folders } = await store.list('pending', { limit: 100 });
    if (!folders?.length) return;
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const stale: string[] = [];
    for (const f of folders) {
      const { data: files } = await store.list(`pending/${f.name}`, { limit: 20 });
      for (const file of files ?? []) {
        const at = new Date(file.created_at ?? file.updated_at ?? 0).getTime();
        if (at && at < cutoff) stale.push(`pending/${f.name}/${file.name}`);
      }
    }
    if (stale.length) await store.remove(stale);
  } catch {
    // Cleanup never blocks a scan.
  }
}

// Moves a scan's photos from pending into the trip's own folder. Returns the new paths.
export async function claimReceipts(paths: string[], tripId: string): Promise<string[]> {
  const store = db().storage.from(RECEIPT_BUCKET);
  const out: string[] = [];
  for (const p of paths) {
    if (!/^pending\/[0-9a-f-]{36}\/\d+\.(jpg|png|webp)$/.test(p)) continue;
    const to = `trips/${tripId}/${p.split('/').pop()}`;
    const { error } = await store.move(p, to);
    out.push(error ? p : to);
  }
  return out;
}

// ---------------------------------------------------------------------------
// The receipt reader
// ---------------------------------------------------------------------------

export class ReceiptError extends Error {}

export function receiptModel(): string {
  return (process.env.ALIGN_RECEIPT_MODEL || brainModel()).trim();
}

const SYSTEM = `You read grocery and store receipts from photos and return every purchased line as clean data.

RULES
- One item per purchased product line. Skip non-product lines: subtotal, tax, total, change, card or payment lines, loyalty points, balance, savings summaries, store address and survey text.
- If several photos are given they are parts of the same long receipt, top to bottom, and may overlap. Never count an overlapping line twice.
- price is the final amount paid for that line, after any discount or coupon printed directly under it (a discount line like "SC 1.00-" or "Kroger Savings 0.50" lowers the item above it). Use a negative price only for a store-wide discount or coupon that is not tied to one item, as its own line named like "Store coupon".
- quantity: the count or weight bought. "2 @ 3.49" means quantity 2. "1.32 lb @ 2.99/lb" means quantity 1.32 and unit "lb". Otherwise quantity 1 and unit "".
- name: a clear, human name for the product in Title Case, expanding receipt abbreviations ("KRO 2% MLK GAL" becomes "Kroger 2% Milk, Gallon"; "BNLS SKNLS CKN BRST" becomes "Boneless Skinless Chicken Breast"). Keep the brand when it is printed. Never invent a product you cannot read.
- raw_name: the line exactly as printed.
- category: produce, meat_seafood, dairy_eggs, bakery, pantry (dry goods, canned, sauces, spices, cereal, pasta, rice, oils), frozen, snacks (chips, candy, cookies, bars), drinks (water, soda, juice, coffee, alcohol), prepared (deli meals, hot food, sushi, rotisserie), household (cleaning, paper towels, trash bags, foil), personal_care (toiletries, medicine, cosmetics), other.
- is_food: true for anything eaten or drunk, false for household, personal care and other non-food.
- store: the store name as a person would say it ("Kroger", "Publix", "Walmart", "Aldi"). Empty if unreadable.
- purchased_on: the purchase date as YYYY-MM-DD, or null if no date is printed. Receipts print dates like 12/01/26; the year is 20xx.
- subtotal, tax, total: as printed, or null when not printed. total is the amount actually charged.
- warnings: short plain notes about anything uncertain (a blurry section, a line you could not read, a cut-off top or bottom, items that do not add up to the subtotal). Empty when the read is clean.
If the photo is not a receipt at all, return no items and say so in warnings.`;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['store', 'purchased_on', 'subtotal', 'tax', 'total', 'items', 'warnings'],
  properties: {
    store: { type: 'string' },
    purchased_on: { type: ['string', 'null'], description: 'YYYY-MM-DD or null' },
    subtotal: { type: ['number', 'null'] },
    tax: { type: ['number', 'null'] },
    total: { type: ['number', 'null'] },
    items: {
      type: 'array',
      maxItems: 200,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'raw_name', 'category', 'quantity', 'unit', 'price', 'is_food'],
        properties: {
          name: { type: 'string' },
          raw_name: { type: 'string' },
          category: { type: 'string', enum: CATEGORY_VALUES },
          quantity: { type: 'number' },
          unit: { type: 'string' },
          price: { type: 'number' },
          is_food: { type: 'boolean' },
        },
      },
    },
    warnings: { type: 'array', maxItems: 10, items: { type: 'string' } },
  },
};

export async function readReceipt(images: { mime: string; data: Buffer }[]): Promise<ReceiptDraft> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new ReceiptError('Receipt reading needs OPENAI_API_KEY in Vercel.');

  const content = [
    { type: 'text' as const, text: `Read ${images.length === 1 ? 'this receipt' : `these ${images.length} photos of one receipt, in order from top to bottom`}. Today is ${todayISO()}.` },
    ...images.map((img) => ({
      type: 'image_url' as const,
      image_url: { url: `data:${img.mime};base64,${img.data.toString('base64')}`, detail: 'high' as const },
    })),
  ];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 110_000);
  let res: Response;
  try {
    res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: receiptModel(),
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content },
        ],
        response_format: { type: 'json_schema', json_schema: { name: 'receipt', strict: true, schema: SCHEMA } },
      }),
      signal: controller.signal,
      cache: 'no-store',
    });
  } catch (e) {
    throw new ReceiptError((e as Error).name === 'AbortError' ? 'Reading the receipt took too long. Try again.' : 'Could not reach OpenAI. Try again in a moment.');
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    let detail = '';
    try {
      const j = (await res.json()) as { error?: { message?: string; code?: string } };
      detail = j.error?.code === 'model_not_found' ? `The model "${receiptModel()}" is not available on this OpenAI key. Set ALIGN_RECEIPT_MODEL in Vercel.` : j.error?.message ?? '';
    } catch {}
    if (res.status === 401) throw new ReceiptError('OpenAI rejected the key. Check OPENAI_API_KEY in Vercel.');
    if (res.status === 429) throw new ReceiptError('OpenAI is rate limiting or the account is out of credit. Try again shortly.');
    throw new ReceiptError(detail ? `OpenAI error: ${detail.slice(0, 240)}` : `OpenAI error (${res.status}). Try again.`);
  }

  const json = (await res.json()) as { choices?: { message?: { content?: string | null; refusal?: string | null }; finish_reason?: string }[] };
  const choice = json.choices?.[0];
  if (choice?.message?.refusal) throw new ReceiptError('The receipt could not be read. Try a clearer photo.');
  if (choice?.finish_reason === 'length') throw new ReceiptError('The receipt was too long to read in one go. Try fewer photos at a time.');
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(choice?.message?.content ?? '') as Record<string, unknown>;
  } catch {
    throw new ReceiptError('The receipt came back unreadable. Try again.');
  }
  return cleanDraft(raw);
}

function cleanDraft(raw: Record<string, unknown>): ReceiptDraft {
  const items = (Array.isArray(raw.items) ? raw.items : [])
    .map((i) => cleanItem(i as Record<string, unknown>))
    .filter((i): i is GroceryItem => i !== null);
  const warnings = (Array.isArray(raw.warnings) ? raw.warnings : []).map((w) => String(w).trim()).filter(Boolean).slice(0, 10);
  let date = typeof raw.purchased_on === 'string' && isISODate(raw.purchased_on) ? raw.purchased_on : null;
  // A date in the future or more than a year back is almost always a misread year.
  if (date && (date > todayISO() || date < new Date(Date.now() - 370 * 86_400_000).toISOString().slice(0, 10))) {
    warnings.push(`The date read as ${date}, which looks wrong. Check it.`);
    date = null;
  }
  const subtotal = toMoney(raw.subtotal);
  const tax = toMoney(raw.tax);
  const total = toMoney(raw.total);
  const sum = Math.round(items.reduce((n, i) => n + i.price, 0) * 100) / 100;
  if (subtotal !== null && items.length && Math.abs(sum - subtotal) > 0.05) {
    warnings.push(`The items add up to $${sum.toFixed(2)} but the receipt subtotal is $${subtotal.toFixed(2)}. A line may be missing or misread.`);
  }
  return { store: String(raw.store ?? '').trim().slice(0, 120), purchased_on: date, subtotal, tax, total, items, warnings };
}

'use server';

import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { hasSession } from '@/lib/auth';
import { isId } from '@/lib/ids';
import { isISODate, todayISO } from '@/lib/format';
import { claimReceipts, getTrips, receiptLinks, removeReceipts, saveGrocerySettings } from '@/lib/grocery-data';
import { cleanItem, looksLikeTopUp, toMoney, type GroceryItem, type GrocerySettings } from '@/lib/groceries';
import type { ActionResult } from '@/lib/types';

// Saving, editing and deleting grocery trips, and the shopping-day settings.

const SIGNED_OUT = 'You were signed out. Enter your PIN again.';
const err = <T = undefined,>(error: string): ActionResult<T> => ({ ok: false, error });
const refresh = () => revalidatePath('/groceries');
const PENDING = /^pending\/[0-9a-f-]{36}\/\d+\.(jpg|png|webp)$/;

export interface TripInput {
  id?: string | null;
  store: string;
  purchased_on: string;
  subtotal: number | string | null;
  tax: number | string | null;
  total: number | string | null;
  top_up: boolean | null; // null lets Align decide from the total
  ran_out_on: string | null;
  notes: string;
  items: Partial<GroceryItem>[];
  receipt_paths?: string[]; // pending photos from a scan, new trips only
}

export async function saveTrip(input: TripInput): Promise<ActionResult<{ id: string; top_up: boolean }>> {
  if (!(await hasSession())) return err(SIGNED_OUT);
  const editing = input.id ? input.id : null;
  if (editing && !isId(editing)) return err('That trip no longer exists.');
  if (!isISODate(input.purchased_on)) return err('Pick the date of the trip.');
  if (input.purchased_on > todayISO()) return err('The trip date is in the future.');
  if (input.ran_out_on && (!isISODate(input.ran_out_on) || input.ran_out_on < input.purchased_on)) return err('The ran-out date has to be on or after the trip.');

  const items = (input.items ?? []).map((i) => cleanItem(i as Record<string, unknown>)).filter((i): i is GroceryItem => i !== null).slice(0, 300);
  const itemSum = Math.round(items.reduce((n, i) => n + i.price, 0) * 100) / 100;
  const total = toMoney(input.total) ?? (items.length ? itemSum : null);
  if (total === null || total < 0) return err('Enter what the trip cost.');
  if (total > 10000) return err('That total looks too high. Check it.');

  let topUp = input.top_up;
  if (topUp === null) {
    try {
      topUp = looksLikeTopUp(total, (await getTrips(120)).filter((t) => t.id !== editing));
    } catch {
      topUp = false;
    }
  }

  const pending = editing ? [] : (input.receipt_paths ?? []).filter((p) => PENDING.test(p)).slice(0, 4);
  const trip = {
    id: editing ?? '',
    store: String(input.store ?? '').trim().replace(/\s+/g, ' ').slice(0, 120),
    purchased_on: input.purchased_on,
    subtotal: toMoney(input.subtotal),
    tax: toMoney(input.tax),
    total,
    top_up: topUp,
    ran_out_on: input.ran_out_on || '',
    notes: String(input.notes ?? '').trim().slice(0, 2000),
    receipt_paths: pending,
    source: pending.length ? 'receipt' : 'manual',
  };

  const { data, error } = await db().rpc('align_grocery_save', { p_trip: trip, p_items: items });
  if (error || !data) return err(error?.code === 'P0002' ? 'That trip no longer exists.' : 'Could not save the trip. Try again.');
  const id = data as string;

  // Move the scan's photos into the trip's folder now that it is saved.
  if (pending.length) {
    const moved = await claimReceipts(pending, id);
    if (moved.join('|') !== pending.join('|')) await db().from('align_grocery_trips').update({ receipt_paths: moved }).eq('id', id);
  }
  refresh();
  return { ok: true, data: { id, top_up: topUp } };
}

export async function deleteTrip(id: string): Promise<ActionResult> {
  if (!(await hasSession())) return err(SIGNED_OUT);
  if (!isId(id)) return err('That trip no longer exists.');
  const { data } = await db().from('align_grocery_trips').select('receipt_paths').eq('id', id).maybeSingle();
  const { error } = await db().from('align_grocery_trips').delete().eq('id', id);
  if (error) return err('Could not delete the trip.');
  await removeReceipts(((data?.receipt_paths as string[]) ?? []).filter(Boolean));
  refresh();
  return { ok: true };
}

// Throws away the photos of a scan that was not saved.
export async function discardScan(paths: string[]): Promise<ActionResult> {
  if (!(await hasSession())) return err(SIGNED_OUT);
  await removeReceipts((paths ?? []).filter((p) => PENDING.test(p)).slice(0, 4));
  return { ok: true };
}

export async function setTripFlags(id: string, patch: { top_up?: boolean; ran_out_on?: string | null }): Promise<ActionResult> {
  if (!(await hasSession())) return err(SIGNED_OUT);
  if (!isId(id)) return err('That trip no longer exists.');
  const update: Record<string, unknown> = {};
  if (typeof patch.top_up === 'boolean') update.top_up = patch.top_up;
  if (patch.ran_out_on !== undefined) {
    if (patch.ran_out_on !== null && !isISODate(patch.ran_out_on)) return err('That is not a date.');
    if (patch.ran_out_on && patch.ran_out_on > todayISO()) return err('That day has not happened yet.');
    update.ran_out_on = patch.ran_out_on;
  }
  if (!Object.keys(update).length) return { ok: true };
  const { error } = await db().from('align_grocery_trips').update(update).eq('id', id);
  if (error) return err(error.code === '23514' ? 'The food cannot run out before the trip.' : 'Could not save.');
  refresh();
  return { ok: true };
}

// "Out of food today": marks the latest full trip.
export async function markRanOut(): Promise<ActionResult<{ days: number }>> {
  if (!(await hasSession())) return err(SIGNED_OUT);
  const today = todayISO();
  const { data } = await db()
    .from('align_grocery_trips')
    .select('id, purchased_on')
    .eq('top_up', false)
    .lte('purchased_on', today)
    .order('purchased_on', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return err('Log a grocery trip first.');
  const { error } = await db().from('align_grocery_trips').update({ ran_out_on: today }).eq('id', data.id);
  if (error) return err('Could not save.');
  refresh();
  const days = Math.round((new Date(`${today}T12:00:00Z`).getTime() - new Date(`${data.purchased_on}T12:00:00Z`).getTime()) / 86_400_000);
  return { ok: true, data: { days } };
}

export async function saveSettings(s: GrocerySettings): Promise<ActionResult> {
  if (!(await hasSession())) return err(SIGNED_OUT);
  const day = s.shop_day === null ? null : Number(s.shop_day);
  if (day !== null && !(Number.isInteger(day) && day >= 1 && day <= 7)) return err('Pick a day of the week.');
  const budget = s.weekly_budget === null ? null : toMoney(s.weekly_budget);
  if (budget !== null && (budget <= 0 || budget > 5000)) return err('Enter a weekly budget between $1 and $5,000, or leave it empty.');
  try {
    await saveGrocerySettings({ shop_day: day, weekly_budget: budget });
  } catch {
    return err('Could not save.');
  }
  refresh();
  return { ok: true };
}

export async function tripPhotos(id: string): Promise<ActionResult<string[]>> {
  if (!(await hasSession())) return err(SIGNED_OUT);
  if (!isId(id)) return err('That trip no longer exists.');
  const { data } = await db().from('align_grocery_trips').select('receipt_paths').eq('id', id).maybeSingle();
  return { ok: true, data: await receiptLinks(((data?.receipt_paths as string[]) ?? []).filter(Boolean)) };
}

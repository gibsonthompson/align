'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Loader2, Plus, X } from 'lucide-react';
import Sheet from '@/components/Sheet';
import Dropdown from '@/components/Dropdown';
import { saveTrip } from '@/app/grocery-actions';
import { money, todayISO } from '@/lib/format';
import { GROCERY_CATEGORIES, NON_FOOD, type GroceryCategory, type GroceryItem } from '@/lib/groceries';

export interface TripDraft {
  id?: string;
  store: string;
  purchased_on: string | null;
  subtotal: number | null;
  tax: number | null;
  total: number | null;
  top_up: boolean | null;
  notes: string;
  items: GroceryItem[];
  warnings?: string[];
  paths?: string[];
}

type Row = { key: number; name: string; category: GroceryCategory; quantity: string; unit: string; price: string; raw_name: string; is_food: boolean };

const CATEGORY_OPTIONS = GROCERY_CATEGORIES.map((c) => ({ value: c.value, label: c.label }));
let seq = 0;

const str = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v));
const parse = (v: string) => {
  const n = Number(v.replace(/[$,\s]/g, ''));
  return v.trim() === '' || !Number.isFinite(n) ? null : n;
};

function toRows(items: GroceryItem[]): Row[] {
  return items.map((i) => ({
    key: ++seq,
    name: i.name,
    category: i.category,
    quantity: str(i.quantity === 1 && !i.unit ? null : i.quantity),
    unit: i.unit,
    price: i.price.toFixed(2),
    raw_name: i.raw_name,
    is_food: i.is_food,
  }));
}

// Review a scanned receipt, enter a trip by hand, or edit a saved one.
export default function TripForm({
  open,
  draft,
  photos = [],
  title,
  onClose,
  onSaved,
}: {
  open: boolean;
  draft: TripDraft | null;
  photos?: string[];
  title: string;
  onClose: () => void;
  onSaved: (topUp: boolean) => void;
}) {
  const router = useRouter();
  const [store, setStore] = useState('');
  const [date, setDate] = useState('');
  const [total, setTotal] = useState('');
  const [tax, setTax] = useState('');
  const [subtotal, setSubtotal] = useState('');
  const [topUp, setTopUp] = useState<boolean | null>(null);
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  useEffect(() => {
    if (!open || !draft) return;
    setStore(draft.store);
    setDate(draft.purchased_on ?? todayISO());
    setTotal(str(draft.total));
    setTax(str(draft.tax));
    setSubtotal(str(draft.subtotal));
    setTopUp(draft.top_up);
    setNotes(draft.notes);
    setRows(toRows(draft.items));
    setError(null);
  }, [open, draft]);

  const itemSum = useMemo(() => Math.round(rows.reduce((n, r) => n + (parse(r.price) ?? 0), 0) * 100) / 100, [rows]);
  const totalNum = parse(total);
  const taxNum = parse(tax) ?? 0;
  const subNum = parse(subtotal);
  // Items should match the subtotal, or the total less tax when no subtotal is printed.
  const compareTo = subNum ?? (totalNum !== null ? Math.round((totalNum - taxNum) * 100) / 100 : null);
  const off = rows.length && compareTo !== null ? Math.round((itemSum - compareTo) * 100) / 100 : 0;

  function edit(key: number, patch: Partial<Row>) {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function addRow() {
    setRows((rs) => [...rs, { key: ++seq, name: '', category: 'other', quantity: '', unit: '', price: '', raw_name: '', is_food: true }]);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setError(null);
    const bad = rows.find((r) => (r.name.trim() && parse(r.price) === null) || (!r.name.trim() && r.price.trim()));
    if (bad) return setError('Every item needs a name and a price. Remove the empty ones.');
    const items = rows
      .filter((r) => r.name.trim())
      .map((r) => ({
        name: r.name,
        raw_name: r.raw_name,
        category: r.category,
        quantity: parse(r.quantity) ?? 1,
        unit: r.unit,
        price: parse(r.price) ?? 0,
        is_food: NON_FOOD.includes(r.category) ? false : r.category === 'other' ? r.is_food : true,
      }));
    start(async () => {
      const res = await saveTrip({
        id: draft.id ?? null,
        store,
        purchased_on: date,
        subtotal: subtotal || null,
        tax: tax || null,
        total: total || null,
        top_up: topUp,
        ran_out_on: null,
        notes,
        items,
        receipt_paths: draft.paths,
      });
      if (!res.ok) return setError(res.error);
      router.refresh();
      onSaved(res.data?.top_up ?? false);
    });
  }

  return (
    <Sheet open={open} title={title} onClose={() => !busy && onClose()}>
      <form className="gr-form" onSubmit={submit}>
        {photos.length > 0 && (
          <div className="gr-thumbs">
            {photos.map((src, i) => (
              <a key={src} href={src} target="_blank" rel="noreferrer" className="gr-thumb" aria-label={`Receipt photo ${i + 1}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="" />
              </a>
            ))}
          </div>
        )}

        {draft?.warnings && draft.warnings.length > 0 && (
          <div className="gr-warn">
            <AlertTriangle size={14} />
            <div>
              {draft.warnings.map((w) => (
                <p key={w}>{w}</p>
              ))}
            </div>
          </div>
        )}

        <div className="gr-fields">
          <label className="field gr-store">
            <span className="field-label">Store</span>
            <input className="input" value={store} onChange={(e) => setStore(e.target.value)} placeholder="Kroger" maxLength={120} data-autofocus />
          </label>
          <label className="field">
            <span className="field-label">Date</span>
            <input className="input" type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label className="field">
            <span className="field-label">Subtotal</span>
            <input className="input" inputMode="decimal" value={subtotal} onChange={(e) => setSubtotal(e.target.value)} placeholder="118.40" />
          </label>
          <label className="field">
            <span className="field-label">Tax</span>
            <input className="input" inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} placeholder="0.00" />
          </label>
          <label className="field">
            <span className="field-label">Total Paid</span>
            <input className="input" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} placeholder={itemSum ? itemSum.toFixed(2) : '0.00'} />
          </label>
        </div>

        <div className="field">
          <span className="field-label">What Kind of Trip</span>
          <div className="segmented">
            <button type="button" aria-pressed={topUp === false} onClick={() => setTopUp(topUp === false ? null : false)}>
              Full Grocery Run
            </button>
            <button type="button" aria-pressed={topUp === true} onClick={() => setTopUp(topUp === true ? null : true)}>
              Quick Top-Up
            </button>
          </div>
          {topUp === null && <span className="gr-hint">Leave both unpicked and Align decides from the total. Top-ups do not reset how long your food lasts.</span>}
        </div>

        <div className="gr-items-head">
          <span className="field-label">
            Items <span className="dim">{rows.length}</span>
          </span>
          <button type="button" className="btn ghost" onClick={addRow}>
            <Plus size={14} /> Add Item
          </button>
        </div>
        {rows.length ? (
          <div className="gr-items">
            {rows.map((r) => (
              <div key={r.key} className="gr-item">
                <input className="input gr-name" value={r.name} onChange={(e) => edit(r.key, { name: e.target.value })} placeholder="Eggs, 18 count" maxLength={160} title={r.raw_name || undefined} aria-label="Item name" />
                <div className="gr-cat">
                  <Dropdown label="Category" value={r.category} options={CATEGORY_OPTIONS} onChange={(v) => edit(r.key, { category: v as GroceryCategory, is_food: !NON_FOOD.includes(v as GroceryCategory) })} />
                </div>
                <label className="gr-qty" data-unit={r.unit ? 'true' : 'false'}>
                  <input className="input" inputMode="decimal" value={r.quantity} onChange={(e) => edit(r.key, { quantity: e.target.value })} placeholder="Qty" aria-label={r.unit ? `Quantity in ${r.unit}` : 'Quantity'} />
                  {r.unit && <span aria-hidden>{r.unit}</span>}
                </label>
                <input className="input gr-price" inputMode="decimal" value={r.price} onChange={(e) => edit(r.key, { price: e.target.value })} placeholder="0.00" aria-label="Price" />
                <button type="button" className="btn ghost icon" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} aria-label={`Remove ${r.name || 'item'}`}>
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="gr-hint" style={{ marginBottom: 14 }}>
            No items. You can save just the total, or add items to see what you spend on.
          </p>
        )}

        <div className="gr-sum">
          <span>
            Items add up to <b>{money(itemSum) || '$0'}</b>
          </span>
          {off !== 0 && Math.abs(off) > 0.05 && (
            <span className="late">
              {money(Math.abs(off))} {off > 0 ? 'more' : 'less'} than the receipt {subNum !== null ? 'subtotal' : 'total before tax'}
            </span>
          )}
        </div>

        <label className="field">
          <span className="field-label">Notes</span>
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Stocked up on chicken, freezer is full" maxLength={2000} />
        </label>

        {error && (
          <div className="form-error" style={{ marginBottom: 12 }}>
            {error}
          </div>
        )}
        <div className="btn-row">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            {draft?.paths?.length ? 'Discard' : 'Cancel'}
          </button>
          <button type="submit" className="btn primary" disabled={busy}>
            {busy && <Loader2 size={14} className="spin" />} Save Trip
          </button>
        </div>
      </form>
    </Sheet>
  );
}

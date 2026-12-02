'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, PenLine, Receipt, ShoppingBasket, Trash2 } from 'lucide-react';
import Sheet from '@/components/Sheet';
import EmptyState from '@/components/EmptyState';
import TripForm, { type TripDraft } from '@/components/groceries/TripForm';
import { deleteTrip, setTripFlags, tripPhotos } from '@/app/grocery-actions';
import { money, shortDate, todayISO } from '@/lib/format';
import { categoryLabel, daysBetween, GROCERY_CATEGORIES, type GroceryTrip, type Stretch } from '@/lib/groceries';

// Every trip, newest first. Click one to see its items and receipt, mark it a
// top-up, record when the food ran out, edit or delete it.
export default function TripList({ trips, stretches }: { trips: GroceryTrip[]; stretches: Stretch[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<TripDraft | null>(null);
  const [showAll, setShowAll] = useState(false);
  const lasted = useMemo(() => new Map(stretches.map((s) => [s.trip_id, s])), [stretches]);
  const open = trips.find((t) => t.id === openId) ?? null;
  const shown = showAll ? trips : trips.slice(0, 12);

  if (!trips.length) {
    return (
      <EmptyState
        Icon={ShoppingBasket}
        title="No Trips Yet"
        body="Scan your next grocery receipt. Align reads every item, adds up what you spend each week and month, and learns how long a trip lasts you."
      />
    );
  }

  return (
    <>
      <div className="rows">
        {shown.map((t) => {
          const s = lasted.get(t.id);
          return (
            <button key={t.id} type="button" className="row" onClick={() => setOpenId(t.id)}>
              <span className="row-icon">
                <Receipt size={15} />
              </span>
              <span className="row-main">
                <span className="row-title">{t.store || 'Grocery trip'}</span>
                <span className="row-sub">
                  {shortDate(t.purchased_on)}
                  {t.items.length > 0 && <span>{t.items.length} items</span>}
                  {s && <span>Lasted {s.days} days</span>}
                </span>
              </span>
              <span className="row-end">
                {t.top_up && <span className="tag">Top-Up</span>}
                <b className="gr-money">{money(t.total)}</b>
              </span>
            </button>
          );
        })}
      </div>
      {trips.length > 12 && (
        <div className="gr-more">
          <button type="button" className="btn ghost" onClick={() => setShowAll((v) => !v)}>
            {showAll ? 'Show Fewer' : `Show All ${trips.length} Trips`}
          </button>
        </div>
      )}

      <TripSheet
        trip={open}
        lasted={open ? lasted.get(open.id) ?? null : null}
        onClose={() => setOpenId(null)}
        onEdit={(t) => {
          setOpenId(null);
          setEditing({
            id: t.id,
            store: t.store,
            purchased_on: t.purchased_on,
            subtotal: t.subtotal,
            tax: t.tax,
            total: t.total,
            top_up: t.top_up,
            notes: t.notes,
            items: t.items,
          });
        }}
      />
      <TripForm open={editing !== null} draft={editing} title="Edit Trip" onClose={() => setEditing(null)} onSaved={() => setEditing(null)} />
    </>
  );
}

function TripSheet({ trip, lasted, onClose, onEdit }: { trip: GroceryTrip | null; lasted: Stretch | null; onClose: () => void; onEdit: (t: GroceryTrip) => void }) {
  const router = useRouter();
  const [links, setLinks] = useState<string[]>([]);
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const id = trip?.id ?? null;
  const hasPhotos = (trip?.receipt_paths.length ?? 0) > 0;

  useEffect(() => {
    setLinks([]);
    setConfirmDelete(false);
    setError(null);
    if (!id || !hasPhotos) return;
    let live = true;
    setLoadingPhotos(true);
    tripPhotos(id).then((res) => {
      if (!live) return;
      setLoadingPhotos(false);
      if (res.ok) setLinks(res.data ?? []);
    });
    return () => {
      live = false;
    };
  }, [id, hasPhotos]);

  // Items grouped by category, biggest spend first.
  const groups = useMemo(() => {
    if (!trip) return [];
    return GROCERY_CATEGORIES.map((c) => {
      const items = trip.items.filter((i) => i.category === c.value);
      return { category: c.value, items, total: items.reduce((n, i) => n + i.price, 0) };
    })
      .filter((g) => g.items.length)
      .sort((a, b) => b.total - a.total);
  }, [trip]);

  function flags(patch: { top_up?: boolean; ran_out_on?: string | null }) {
    if (!trip) return;
    setError(null);
    start(async () => {
      const res = await setTripFlags(trip.id, patch);
      if (!res.ok) return setError(res.error);
      router.refresh();
    });
  }

  function remove() {
    if (!trip) return;
    start(async () => {
      const res = await deleteTrip(trip.id);
      if (!res.ok) return setError(res.error);
      router.refresh();
      onClose();
    });
  }

  const foodTotal = trip ? trip.items.filter((i) => i.is_food).reduce((n, i) => n + i.price, 0) : 0;

  return (
    <Sheet open={trip !== null} title={trip ? `${trip.store || 'Grocery Trip'}, ${shortDate(trip.purchased_on)}` : 'Trip'} onClose={onClose}>
      {trip && (
        <div className="gr-trip">
          <div className="bal four gr-trip-stats">
            <div className="stat">
              <div className="stat-label">Total</div>
              <div className="stat-value">{money(trip.total)}</div>
            </div>
            <div className="stat">
              <div className="stat-label">Food</div>
              <div className="stat-value">{trip.items.length ? money(Math.round(foodTotal * 100) / 100) || '$0' : '-'}</div>
            </div>
            <div className="stat">
              <div className="stat-label">Items</div>
              <div className="stat-value">{trip.items.length}</div>
            </div>
            <div className="stat">
              <div className="stat-label">Lasted</div>
              <div className="stat-value">{trip.top_up ? '-' : lasted ? `${lasted.days} Days` : 'Still Going'}</div>
            </div>
          </div>

          {hasPhotos && (
            <div className="gr-thumbs">
              {loadingPhotos && <Loader2 size={16} className="spin dim" />}
              {links.map((src, i) => (
                <a key={src} href={src} target="_blank" rel="noreferrer" className="gr-thumb" aria-label={`Open receipt photo ${i + 1}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt="" />
                </a>
              ))}
            </div>
          )}

          <div className="field">
            <span className="field-label">What Kind of Trip</span>
            <div className="segmented">
              <button type="button" aria-pressed={!trip.top_up} disabled={busy} onClick={() => trip.top_up && flags({ top_up: false })}>
                Full Grocery Run
              </button>
              <button type="button" aria-pressed={trip.top_up} disabled={busy} onClick={() => !trip.top_up && flags({ top_up: true })}>
                Quick Top-Up
              </button>
            </div>
          </div>

          {!trip.top_up && (
            <div className="field">
              <span className="field-label">Day the Food Ran Out</span>
              <div className="gr-ranout">
                <input
                  className="input"
                  type="date"
                  value={trip.ran_out_on ?? ''}
                  min={trip.purchased_on}
                  max={todayISO()}
                  disabled={busy}
                  onChange={(e) => flags({ ran_out_on: e.target.value || null })}
                />
                {trip.ran_out_on && (
                  <button type="button" className="btn ghost" disabled={busy} onClick={() => flags({ ran_out_on: null })}>
                    Clear
                  </button>
                )}
              </div>
              <span className="gr-hint">
                {trip.ran_out_on
                  ? `Lasted ${Math.max(1, daysBetween(trip.purchased_on, trip.ran_out_on))} days. This is used instead of the gap to your next trip.`
                  : 'Optional. More accurate than the gap to your next trip, since you might shop before you run out.'}
              </span>
            </div>
          )}

          {groups.length > 0 ? (
            <div className="gr-groups" data-odd={groups.length % 2 === 1}>
              {groups.map((g) => (
                <div key={g.category} className="gr-group">
                  <div className="gr-group-head">
                    <span>{categoryLabel(g.category)}</span>
                    <span>{money(Math.round(g.total * 100) / 100)}</span>
                  </div>
                  {g.items.map((it, i) => (
                    <div key={it.id ?? i} className="gr-line" title={it.raw_name || undefined}>
                      <span className="gr-line-name">
                        {it.name}
                        {(it.quantity !== 1 || it.unit) && (
                          <span className="dim">
                            {' '}
                            {it.quantity}
                            {it.unit ? ` ${it.unit}` : ''}
                          </span>
                        )}
                      </span>
                      <span className="gr-money">{money(it.price)}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <p className="gr-hint" style={{ marginBottom: 14 }}>
              No items on this trip, just the total.
            </p>
          )}

          {(trip.subtotal !== null || trip.tax !== null) && (
            <div className="gr-sum">
              {trip.subtotal !== null && (
                <span>
                  Subtotal <b>{money(trip.subtotal)}</b>
                </span>
              )}
              {trip.tax !== null && (
                <span>
                  Tax <b>{money(trip.tax)}</b>
                </span>
              )}
            </div>
          )}
          {trip.notes && <p className="gr-hint" style={{ marginBottom: 14 }}>{trip.notes}</p>}

          {error && (
            <div className="form-error" style={{ marginBottom: 12 }}>
              {error}
            </div>
          )}
          <div className="btn-row">
            {confirmDelete ? (
              <button type="button" className="btn danger" disabled={busy} onClick={remove}>
                {busy ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />} Delete for Good
              </button>
            ) : (
              <button type="button" className="btn danger" disabled={busy} onClick={() => setConfirmDelete(true)}>
                <Trash2 size={14} /> Delete Trip
              </button>
            )}
            <button type="button" className="btn primary" disabled={busy} onClick={() => onEdit(trip)}>
              <PenLine size={14} /> Edit Trip
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

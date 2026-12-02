'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, Loader2, PenLine, ScanText, X } from 'lucide-react';
import Sheet from '@/components/Sheet';
import TripForm, { type TripDraft } from '@/components/groceries/TripForm';
import { prepareReceiptPhoto } from '@/components/groceries/photo';
import { discardScan } from '@/app/grocery-actions';
import { todayISO } from '@/lib/format';
import type { ReceiptDraft } from '@/lib/groceries';

type Photo = { blob: Blob; url: string };
const MAX_PHOTOS = 4;

// Scan a receipt (one to four photos of it), review what was read, then save.
// Or enter a trip by hand.
export default function GroceryActions() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [reading, setReading] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [draft, setDraft] = useState<TripDraft | null>(null);
  const [formTitle, setFormTitle] = useState('Review Receipt');
  const [note, setNote] = useState<string | null>(null);

  // Free the photo previews when they are no longer shown.
  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  function clearPhotos() {
    photos.forEach((p) => URL.revokeObjectURL(p.url));
    setPhotos([]);
  }

  function openScan() {
    setScanError(null);
    setNote(null);
    setScanOpen(true);
    // Straight to the camera or photo picker; the sheet shows what was picked.
    window.setTimeout(() => fileRef.current?.click(), 50);
  }

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length) return;
    setScanError(null);
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0) return setScanError(`Up to ${MAX_PHOTOS} photos per receipt.`);
    setPreparing(true);
    try {
      const next: Photo[] = [];
      for (const f of files.slice(0, room)) {
        const blob = await prepareReceiptPhoto(f);
        next.push({ blob, url: URL.createObjectURL(blob) });
      }
      setPhotos((p) => [...p, ...next]);
      if (files.length > room) setScanError(`Only the first ${room} ${room === 1 ? 'photo was' : 'photos were'} added. Up to ${MAX_PHOTOS} per receipt.`);
    } catch (err) {
      setScanError((err as Error).message || 'That photo could not be opened.');
    } finally {
      setPreparing(false);
    }
  }

  async function read() {
    if (!photos.length) return;
    setReading(true);
    setScanError(null);
    try {
      const body = new FormData();
      photos.forEach((p, i) => body.append('images', p.blob, `receipt-${i + 1}.jpg`));
      const res = await fetch('/api/groceries/scan', { method: 'POST', body });
      let json: { ok: boolean; error?: string; draft?: ReceiptDraft; paths?: string[] };
      try {
        json = await res.json();
      } catch {
        json = { ok: false, error: res.status === 413 ? 'The photos are too large. Try fewer at a time.' : 'Could not read the receipt. Try again.' };
      }
      if (!json.ok || !json.draft) {
        setScanError(json.error ?? 'Could not read the receipt. Try again.');
        return;
      }
      const d = json.draft;
      setDraft({
        store: d.store,
        purchased_on: d.purchased_on,
        subtotal: d.subtotal,
        tax: d.tax,
        total: d.total,
        top_up: null,
        notes: '',
        items: d.items,
        warnings: d.purchased_on ? d.warnings : [...d.warnings, 'No date was found on the receipt, so it is set to today. Change it if needed.'],
        paths: json.paths ?? [],
      });
      setFormTitle(d.items.length ? `Review Receipt, ${d.items.length} Items` : 'Review Receipt');
      setScanOpen(false);
    } catch {
      setScanError('Could not reach Align. Check your connection and try again.');
    } finally {
      setReading(false);
    }
  }

  function closeScan() {
    if (reading) return;
    setScanOpen(false);
    clearPhotos();
  }

  function addByHand() {
    setNote(null);
    clearPhotos();
    setDraft({ store: '', purchased_on: todayISO(), subtotal: null, tax: null, total: null, top_up: null, notes: '', items: [] });
    setFormTitle('Add Trip');
  }

  function closeForm() {
    if (draft?.paths?.length) void discardScan(draft.paths);
    setDraft(null);
    clearPhotos();
  }

  function saved(topUp: boolean) {
    setNote(topUp ? 'Saved as a quick top-up.' : 'Trip saved.');
    setDraft(null);
    clearPhotos();
  }

  return (
    <div className="progress-actions">
      {note && <span className="dim gr-note">{note}</span>}
      <button type="button" className="btn" onClick={addByHand}>
        <PenLine size={14} /> Add By Hand
      </button>
      <button type="button" className="btn primary" onClick={openScan}>
        <ScanText size={14} /> Scan Receipt
      </button>

      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={onPick} />

      <Sheet open={scanOpen} title="Scan Receipt" onClose={closeScan}>
        <div className="gr-scan">
          {photos.length ? (
            <div className="gr-thumbs big">
              {photos.map((p, i) => (
                <div key={p.url} className="gr-thumb">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt={`Receipt photo ${i + 1}`} />
                  {!reading && (
                    <button
                      type="button"
                      className="gr-thumb-x"
                      aria-label={`Remove photo ${i + 1}`}
                      onClick={() => {
                        URL.revokeObjectURL(p.url);
                        setPhotos((ps) => ps.filter((x) => x.url !== p.url));
                      }}
                    >
                      <X size={12} strokeWidth={2.6} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <button type="button" className="gr-drop" onClick={() => fileRef.current?.click()} disabled={preparing}>
              {preparing ? <Loader2 size={20} className="spin" /> : <Camera size={20} />}
              <b>{preparing ? 'Getting the photo ready' : 'Take or Choose a Photo'}</b>
              <span>Lay the receipt flat in good light. A long receipt can go in up to four photos, top to bottom.</span>
            </button>
          )}

          {scanError && <div className="form-error">{scanError}</div>}
          {reading && (
            <p className="gr-hint" style={{ textAlign: 'center' }}>
              Reading every line. This usually takes 20 to 40 seconds.
            </p>
          )}

          {photos.length > 0 && (
            <div className="btn-row">
              <button type="button" className="btn" onClick={() => fileRef.current?.click()} disabled={reading || preparing || photos.length >= MAX_PHOTOS}>
                {preparing ? <Loader2 size={14} className="spin" /> : <ImagePlus size={14} />} Add Another Photo
              </button>
              <button type="button" className="btn primary" onClick={read} disabled={reading || preparing}>
                {reading ? <Loader2 size={14} className="spin" /> : <ScanText size={14} />} {reading ? 'Reading' : 'Read Receipt'}
              </button>
            </div>
          )}
        </div>
      </Sheet>

      <TripForm open={draft !== null} draft={draft} photos={draft?.paths ? photos.map((p) => p.url) : []} title={formTitle} onClose={closeForm} onSaved={saved} />
    </div>
  );
}

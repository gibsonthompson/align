'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, X } from 'lucide-react';
import { saveLifestyleAction } from '@/app/plan-actions';
import type { Lifestyle } from '@/lib/types';

// The life he is building overall, in his words, and what every plan must protect.
export default function LifestyleEditor({ lifestyle }: { lifestyle: Lifestyle }) {
  const router = useRouter();
  const [vision, setVision] = useState(lifestyle.vision);
  const [items, setItems] = useState(lifestyle.non_negotiables);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();

  useEffect(() => {
    if ((document.activeElement as HTMLElement | null)?.dataset?.field !== 'vision') setVision(lifestyle.vision);
    setItems(lifestyle.non_negotiables);
  }, [lifestyle.vision, lifestyle.non_negotiables]);

  function save(patch: { vision?: string; non_negotiables?: string[] }) {
    setError(null);
    start(async () => {
      const res = await saveLifestyleAction(patch);
      if (!res.ok) setError(res.error);
      else router.refresh();
    });
  }

  function add() {
    const t = draft.trim();
    if (!t || items.includes(t)) return setDraft('');
    const next = [...items, t];
    setItems(next);
    setDraft('');
    save({ non_negotiables: next });
  }

  return (
    <div className="life-grid">
      <section className="panel">
        <div className="panel-head">
          <h2 className="panel-title">The Life You Want</h2>
        </div>
        <div className="panel-body">
          <textarea
            data-field="vision"
            className="textarea life-vision"
            value={vision}
            maxLength={8000}
            placeholder="Barefoot in the grass at 6, Lifetime by 6:30, building until 4 with support handled without me. Guitar after dinner, friends every Friday, one trip a quarter."
            onChange={(e) => setVision(e.target.value)}
            onBlur={() => vision !== lifestyle.vision && save({ vision })}
          />
        </div>
      </section>
      <section className="panel">
        <div className="panel-head">
          <h2 className="panel-title">
            Never Give Up <span className="count">{items.length}</span>
          </h2>
          <span className="panel-note">Off limits</span>
        </div>
        <div className="panel-body">
          <div className="nn-list">
            {items.map((t) => (
              <span key={t} className="nn-chip">
                {t}
                <button
                  type="button"
                  aria-label={`Remove ${t}`}
                  onClick={() => {
                    const next = items.filter((x) => x !== t);
                    setItems(next);
                    save({ non_negotiables: next });
                  }}
                >
                  <X size={12} />
                </button>
              </span>
            ))}
            {!items.length && <span className="dim">What you will not trade for any goal.</span>}
          </div>
          <form
            className="nn-add"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <input className="input" value={draft} maxLength={200} placeholder="Lifetime every morning" onChange={(e) => setDraft(e.target.value)} />
            <button type="submit" className="btn" disabled={!draft.trim()}>
              <Plus size={14} /> Add
            </button>
          </form>
          {error && <div className="inline-error">{error}</div>}
        </div>
      </section>
    </div>
  );
}

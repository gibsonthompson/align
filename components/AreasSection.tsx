'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Plus } from 'lucide-react';
import { createArea } from '@/app/actions';
import { examplesFor } from '@/lib/examples';
import type { Sector } from '@/lib/types';

// Splits a sector up further. One small line under what is already there.
export default function AddArea({ sector }: { sector: Sector }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, startSave] = useTransition();

  function save() {
    if (!name.trim()) return;
    setError(null);
    startSave(async () => {
      const res = await createArea(sector.id, name);
      if (!res.ok) return setError(res.error);
      setName('');
      router.refresh();
    });
  }

  return (
    <form
      className="ol-quick ol-area"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {saving ? <Loader2 size={12} className="spin" /> : <Plus size={12} aria-hidden />}
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder={`Add an area, like ${examplesFor(sector.slug).area}`} aria-label="Add an area" maxLength={80} />
      {error && <span className="inline-error">{error}</span>}
    </form>
  );
}

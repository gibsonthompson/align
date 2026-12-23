'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { MeasureRow } from '@/lib/progress';
import type { SectorLookup } from '@/components/ObjectRow';
import { examplesFor, like } from '@/lib/examples';
import MeasureForm from '@/components/progress/MeasureForm';
import NumberRow from '@/components/progress/NumberRow';

// The numbers that tell whether this page is actually moving.
export default function MeasuresPanel({ nodeId, measures, today, sectors, archived, topSlug }: { nodeId: string; measures: MeasureRow[]; today: string; sectors: SectorLookup; archived: boolean; topSlug: string | null }) {
  const [adding, setAdding] = useState(false);
  const ex = examplesFor(topSlug);
  return (
    <section className="panel">
      <div className="panel-head">
        <h2 className="panel-title">Numbers</h2>
        {measures.length === 0 && <span className="panel-note">{like(ex.number)}</span>}
        {!archived && (
          <button type="button" className="btn ghost" style={{ marginLeft: 'auto' }} onClick={() => setAdding(true)}>
            <Plus size={13} /> Track A Number
          </button>
        )}
      </div>
      {measures.map((m) => (
        <NumberRow key={m.id} m={m} today={today} sectors={sectors} />
      ))}
      <MeasureForm open={adding} onClose={() => setAdding(false)} nodeId={nodeId} topSlug={topSlug} />
    </section>
  );
}

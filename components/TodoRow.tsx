'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check } from 'lucide-react';
import { updateNode } from '@/app/actions';

// A to-do you can finish from the list, without opening it.
export default function TodoRow({ id, title, colour, tag, tone = '', from, done: was = false }: { id: string; title: string; colour: string; tag: string; tone?: string; from?: string; done?: boolean }) {
  const router = useRouter();
  const [done, setDone] = useState(was);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setDone(was), [was]);

  async function toggle() {
    const next = !done;
    setDone(next);
    setError(null);
    const res = await updateNode(id, { status: next ? 'done' : 'active' });
    if (!res.ok) {
      setDone(!next);
      setError(res.error);
    } else router.refresh();
  }

  return (
    <div className="ol-row td" data-done={done} style={{ ['--c' as string]: colour }}>
      <button type="button" className="check" role="checkbox" aria-checked={done} aria-label={`Mark ${title} done`} onClick={toggle}>
        <Check size={11} strokeWidth={3.4} />
      </button>
      <Link href={`/n/${id}`} title={from ? `${title}, in ${from}` : title}>
        {title}
      </Link>
      {tag && <span className={`ol-tag ${tone}`}>{tag}</span>}
      {error && <span className="inline-error">{error}</span>}
    </div>
  );
}

import Link from 'next/link';
import { getLifeOverview, getSectors } from '@/lib/data';
import TopBar from '@/components/TopBar';

export const dynamic = 'force-dynamic';

function Meter({ v }: { v: number | null }) {
  if (!v) return <span className="dim">-</span>;
  return (
    <span className="meter" aria-label={`${v} of 10`}>
      {Array.from({ length: 10 }, (_, i) => (
        <i key={i} className={i < v ? 'on' : undefined} />
      ))}
    </span>
  );
}

export default async function LifePage() {
  const [sectors, all] = await Promise.all([getLifeOverview(), getSectors()]);

  return (
    <>
      <TopBar title="All Sectors" />
      <div className="content fit">
        <section className="panel ltable">
          <div className="lhead" aria-hidden>
            <span>Sector</span>
            <span>Inside</span>
            <span>Doing</span>
            <span>Late</span>
            <span className="c-wide">Right now</span>
            <span className="c-wide">Happy with it</span>
            <span className="c-wide">Areas</span>
          </div>
          {sectors.map((s) => {
            const areas = all.filter((a) => a.parent_id === s.id);
            return (
              <Link key={s.id} href={`/s/${s.slug}`} className="lrow" style={{ ['--c' as string]: s.colour }}>
                <span className="name">
                  <i className="swatch" aria-hidden />
                  <span>{s.name}</span>
                </span>
                <span className="num">{s.pages}</span>
                <span className="num">{s.active}</span>
                <span className="num" style={s.overdue ? { color: 'var(--red)' } : undefined}>
                  {s.overdue}
                </span>
                <span className="c-wide">{s.mode ? <span className="tag">{s.mode === 'priority' ? 'Push It' : 'Steady'}</span> : <span className="dim">-</span>}</span>
                <span className="c-wide">
                  <Meter v={s.satisfaction} />
                </span>
                <span className="areas c-wide">{areas.map((a) => a.name).join(', ') || 'No areas'}</span>
              </Link>
            );
          })}
        </section>
      </div>
    </>
  );
}

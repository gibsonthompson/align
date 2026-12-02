'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { money, shortDate } from '@/lib/format';
import type { Period } from '@/lib/groceries';

// Grocery spending, one bar per week or per month. The budget is a dashed line.
export default function SpendChart({
  weeks,
  months,
  weeklyBudget,
  height = 250,
}: {
  weeks: Period[];
  months: Period[];
  weeklyBudget: number | null;
  height?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const [view, setView] = useState<'week' | 'month'>('week');

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const pts = view === 'week' ? weeks.map((p) => ({ ...p, label: shortDate(p.key) })) : months;
  const target = weeklyBudget ? (view === 'week' ? weeklyBudget : Math.round((weeklyBudget * 52) / 12)) : null;
  const empty = pts.every((p) => p.total === 0);

  const L = 46;
  const R = 10;
  const T = 14;
  const B = 20;
  const iw = Math.max(0, w - L - R);
  const ih = height - T - B;
  const hi = niceMax(Math.max(...pts.map((p) => p.total), target ?? 0, 10));
  const ticks = [0, hi / 2, hi];
  const y = (v: number) => T + ih - (v / hi) * ih;
  const n = pts.length;
  const step = iw / n;
  const x = (i: number) => L + step * i + step / 2;
  const bw = Math.max(4, Math.min(26, step - 4));
  const h = hover !== null ? pts[hover] : null;

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.floor((e.clientX - r.left - L) / step);
    setHover(i >= 0 && i < n ? i : null);
  }

  // The weeks or months since tracking started, for the highs and lows under the chart.
  const firstIdx = pts.findIndex((p) => p.total > 0);
  const tracked = firstIdx < 0 ? [] : pts.slice(firstIdx);
  const highest = tracked.length ? tracked.reduce((a, b) => (b.total > a.total ? b : a)) : null;
  const withSpend = tracked.filter((p) => p.total > 0);
  const lowest = withSpend.length ? withSpend.reduce((a, b) => (b.total < a.total ? b : a)) : null;
  const over = target !== null ? tracked.filter((p) => p.total > target).length : null;
  const unit = view === 'week' ? 'Week' : 'Month';
  const periodLabel = (p: { key: string; label: string }) => (view === 'week' ? `Week of ${shortDate(p.key)}` : p.label);

  return (
    <div className="gr-spend">
      <div className="gr-chart-head">
        <div className="segmented" style={{ width: 180 }}>
          <button type="button" aria-pressed={view === 'week'} onClick={() => setView('week')}>
            By Week
          </button>
          <button type="button" aria-pressed={view === 'month'} onClick={() => setView('month')}>
            By Month
          </button>
        </div>
        <span className="panel-note">{view === 'week' ? 'Last 12 weeks' : 'Last 12 months'}</span>
      </div>
      <div ref={ref} className="mchart" style={{ height }}>
        {empty ? (
          <div className="mchart-empty" style={{ height, margin: 0 }}>
            Spending shows here once you log a trip.
          </div>
        ) : (
          w > 0 && (
            <svg width={w} height={height} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={`Grocery spending ${view === 'week' ? 'by week' : 'by month'}`}>
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={L} x2={w - R} y1={y(t)} y2={y(t)} className="mchart-grid" />
                  <text x={L - 6} y={y(t) + 3.5} textAnchor="end" className="mchart-axis">
                    {money(Math.round(t))}
                  </text>
                </g>
              ))}
              {target !== null && (
                <g>
                  <line x1={L} x2={w - R} y1={y(target)} y2={y(target)} className="mchart-target" />
                  <text x={w - R} y={y(target) - 4} textAnchor="end" className="mchart-target-label">
                    Budget {money(target)}
                  </text>
                </g>
              )}
              {pts.map((p, i) => {
                const top = y(p.total);
                const hgt = Math.max(0, y(0) - top);
                return (
                  <path
                    key={p.key}
                    d={roundedTop(x(i) - bw / 2, top, bw, hgt, Math.min(4, hgt))}
                    className="mchart-bar"
                    data-over={target !== null && p.total > target}
                    data-hover={hover === i}
                  />
                );
              })}
              {h && hover !== null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={T + ih} className="mchart-cross" pointerEvents="none" />}
              <text x={x(0)} y={height - 5} textAnchor="middle" className="mchart-axis">
                {pts[0].label}
              </text>
              <text x={x(n - 1)} y={height - 5} textAnchor="middle" className="mchart-axis">
                {view === 'week' ? 'This Week' : pts[n - 1].label}
              </text>
            </svg>
          )
        )}
        {h && hover !== null && !empty && (
          <div className="mchart-tip" style={{ left: Math.min(Math.max(x(hover), 80), w - 80), top: 0 }}>
            <b>{money(h.total)}</b>
            <span>
              {view === 'week' ? `Week of ${shortDate(h.key)}` : h.label}, {h.trips} {h.trips === 1 ? 'trip' : 'trips'}
            </span>
          </div>
        )}
      </div>
      <div className="gr-spend-foot">
        <div className="gr-fact">
          <span className="stat-label">Highest {unit}</span>
          <b>{highest ? money(Math.round(highest.total)) : '-'}</b>
          {highest && <span className="gr-hint">{periodLabel(highest)}</span>}
        </div>
        <div className="gr-fact">
          <span className="stat-label">Lowest {unit}</span>
          <b>{lowest ? money(Math.round(lowest.total)) : '-'}</b>
          {lowest && <span className="gr-hint">{periodLabel(lowest)}</span>}
        </div>
        <div className="gr-fact">
          <span className="stat-label">{over !== null ? `${unit}s Over Budget` : `${unit}s Tracked`}</span>
          <b className={over ? 'late' : undefined}>{over !== null ? `${over} of ${tracked.length}` : tracked.length}</b>
          <span className="gr-hint">{over !== null ? `Budget ${money(target)} a ${view}` : 'Since your first trip'}</span>
        </div>
      </div>
    </div>
  );
}

function niceMax(v: number): number {
  const pow = Math.pow(10, Math.floor(Math.log10(v)));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((s) => s * pow).find((s) => s >= v) ?? 10 * pow;
  return step;
}

function roundedTop(x: number, y: number, w: number, h: number, r: number): string {
  if (h <= 0) return '';
  return `M${x},${y + h} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + w - r},${y} Q${x + w},${y} ${x + w},${y + r} L${x + w},${y + h} Z`;
}

import type { Metadata } from 'next';
import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { getSectors } from '@/lib/data';
import { getGrocerySettings, getTrips } from '@/lib/grocery-data';
import { categoryLabel, groceryStats } from '@/lib/groceries';
import { money, shortDate, todayISO } from '@/lib/format';
import TopBar from '@/components/TopBar';
import GroceryActions from '@/components/groceries/GroceryActions';
import SpendChart from '@/components/groceries/SpendChart';
import RhythmPanel from '@/components/groceries/RhythmPanel';
import TripList from '@/components/groceries/TripList';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Groceries · Align' };

export default async function GroceriesPage() {
  await requireSession();
  const today = todayISO();
  const [trips, settings, sectors] = await Promise.all([getTrips(), getGrocerySettings(), getSectors()]);
  const stats = groceryStats(trips, settings, today);
  const nutrition = sectors.find((s) => s.slug === 'health-nutrition') ?? sectors.find((s) => s.slug === 'health');
  const colour = nutrition?.colour ?? '#ef6b5b';
  const budget = settings.weekly_budget;
  const weekVsBudget = budget ? stats.thisWeek - budget : null;

  return (
    <>
      <TopBar title="Groceries" />
      <div className="content" style={{ ['--c' as string]: colour }}>
        <div className="page-head gr-page-head">
          <div>
            <div className="eyebrow">
              {nutrition ? (
                <Link href={`/s/${nutrition.slug}`}>
                  <i className="swatch" aria-hidden style={{ marginRight: 6 }} />
                  {nutrition.name}
                </Link>
              ) : (
                'Food and spending'
              )}
            </div>
            <h1 style={{ marginTop: 8 }}>Groceries</h1>
          </div>
          <GroceryActions />
        </div>

        <div className="bal four" style={{ marginBottom: 18 }}>
          <div className="stat">
            <div className="stat-label">This Week</div>
            <div className={`stat-value${weekVsBudget !== null && weekVsBudget > 0 ? ' late' : ''}`}>{money(stats.thisWeek) || '$0'}</div>
            <div className="gr-stat-sub">
              {budget
                ? weekVsBudget! > 0
                  ? `${money(Math.round(weekVsBudget!))} over the ${money(budget)} budget`
                  : `${money(Math.round(-weekVsBudget!))} left of ${money(budget)}`
                : `Last week ${money(stats.lastWeek) || '$0'}`}
            </div>
          </div>
          <div className="stat">
            <div className="stat-label">This Month</div>
            <div className="stat-value">{money(stats.thisMonth) || '$0'}</div>
            <div className="gr-stat-sub">Last month {money(stats.lastMonth) || '$0'}</div>
          </div>
          <div className="stat">
            <div className="stat-label">Average Week</div>
            <div className="stat-value">{stats.avgWeek !== null ? money(Math.round(stats.avgWeek)) : '-'}</div>
            <div className="gr-stat-sub">{stats.avgMonth !== null ? `About ${money(Math.round(stats.avgMonth))} a month` : 'After your first trip'}</div>
          </div>
          <div className="stat">
            <div className="stat-label">Average Full Trip</div>
            <div className="stat-value">{stats.avgTrip !== null ? money(Math.round(stats.avgTrip)) : '-'}</div>
            <div className="gr-stat-sub">
              {stats.fullTrips} full {stats.fullTrips === 1 ? 'trip' : 'trips'}, {stats.topUps} {stats.topUps === 1 ? 'top-up' : 'top-ups'}
            </div>
          </div>
        </div>

        <div className="two-col" style={{ marginBottom: 18 }}>
          <section className="panel">
            <div className="panel-head">
              <h2 className="panel-title">Spending</h2>
            </div>
            <div className="panel-body">
              <SpendChart weeks={stats.weeks} months={stats.months} weeklyBudget={budget} />
            </div>
          </section>
          <section className="panel">
            <div className="panel-head">
              <h2 className="panel-title">Shopping Rhythm</h2>
            </div>
            <div className="panel-body">
              <RhythmPanel stats={stats} settings={settings} />
            </div>
          </section>
        </div>

        <div className="two-col">
          <section className="panel">
            <div className="panel-head">
              <h2 className="panel-title">
                Trips <span className="count">{trips.length}</span>
              </h2>
              <span className="panel-note">Click one for items and the receipt</span>
            </div>
            <TripList trips={trips} stretches={stats.stretches} />
          </section>

          <div className="gr-side">
            <section className="panel">
              <div className="panel-head">
                <h2 className="panel-title">Where It Goes</h2>
                <span className="panel-note">Last 30 days</span>
              </div>
              {stats.categories.length ? (
                <div className="bal-list">
                  {stats.categories.map((c) => (
                    <div key={c.category}>
                      <div className="bal-top">
                        <span className="bal-name">{categoryLabel(c.category)}</span>
                        <span className="gr-money">
                          {money(Math.round(c.total))} <span className="dim">{Math.round(c.share * 100)}%</span>
                        </span>
                      </div>
                      <div className="bal-bar">
                        <b style={{ width: `${Math.max(2, Math.round(c.share * 100))}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="gr-empty-note">Scan a receipt to see what you spend on, by category.</p>
              )}
            </section>

            <section className="panel">
              <div className="panel-head">
                <h2 className="panel-title">Bought Most</h2>
                <span className="panel-note">Last 90 days</span>
              </div>
              {stats.topItems.length ? (
                <div className="rows">
                  {stats.topItems.map((it) => {
                    const change = it.avgPrice ? (it.lastPrice - it.avgPrice) / it.avgPrice : 0;
                    return (
                      <div key={it.name} className="row" title={`Last bought ${shortDate(it.lastDate)}`}>
                        <span className="row-main">
                          <span className="row-title">{it.name}</span>
                          <span className="row-sub">
                            {it.times} times, {money(it.spent)} in all
                          </span>
                        </span>
                        <span className="row-end">
                          {Math.abs(change) >= 0.05 && <span className={`tag ${change > 0 ? 'late' : 'good'}`}>{change > 0 ? `Up ${Math.round(change * 100)}%` : `Down ${Math.round(-change * 100)}%`}</span>}
                          <b className="gr-money">
                            {money(it.lastPrice)}
                            {it.unit && <span className="dim">/{it.unit}</span>}
                          </b>
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="gr-empty-note">Items you buy on more than one trip show here, with their latest price.</p>
              )}
            </section>
          </div>
        </div>
      </div>
    </>
  );
}

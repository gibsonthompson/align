import { requireSession } from '@/lib/auth';
import { getSectors } from '@/lib/data';
import { getCapacity, getFacts, factState } from '@/lib/profile';
import { planHealth } from '@/lib/capacity';
import { todayISO } from '@/lib/format';
import TopBar from '@/components/TopBar';
import CapacityForm from '@/components/plan/CapacityForm';
import FactsBoard from '@/components/plan/FactsBoard';
import PlanHealthPanel from '@/components/plan/PlanHealthPanel';

export const dynamic = 'force-dynamic';

export default async function ProfilePage() {
  await requireSession();
  const [facts, capacity, sectors, health] = await Promise.all([getFacts({ includeSensitive: true }), getCapacity(), getSectors(), planHealth()]);
  const today = todayISO();
  const needs = facts.filter((f) => factState(f, today) !== 'confirmed').length;
  const privateCount = facts.filter((f) => f.sensitive).length;

  return (
    <>
      <TopBar title="About Me">
        <span className="top-note">
          {facts.length} facts{needs ? `, ${needs} to double check` : ''}. {Math.round(health.hours.plannable)} hours a week to plan with
        </span>
      </TopBar>
      <div className="content fit">
        <div className="split half about">
          <CapacityForm capacity={capacity} />
          <div className="stack">
            <PlanHealthPanel health={health} compact />
            <FactsBoard facts={facts} sectors={sectors} today={today} />
          </div>
        </div>
        {privateCount > 0 && (
          <p className="dim" style={{ fontSize: 12, marginTop: 12 }}>
            {privateCount} private {privateCount === 1 ? 'fact is' : 'facts are'} shown here only. The AI and ChatGPT leave them out unless you ask.
          </p>
        )}
      </div>
    </>
  );
}

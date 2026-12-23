import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getSectorPage, recordView } from '@/lib/data';
import { sectorLookup } from '@/lib/sectors';
import { SECTOR_ROOT_TYPES } from '@/lib/kinds';
import TopBar from '@/components/TopBar';
import { SectorProperties, SectorTitle } from '@/components/SectorEditor';
import BrainPanel from '@/components/BrainPanel';
import AddArea from '@/components/AreasSection';
import Tabs from '@/components/Tabs';
import ChildrenSection from '@/components/ChildrenSection';
import LinksSection from '@/components/LinksSection';
import SectorPlan from '@/components/plan/SectorPlan';
import NotesSection from '@/components/NotesSection';
import ActivitySection from '@/components/ActivitySection';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const page = await getSectorPage(slug).catch(() => null);
  return { title: page ? `${page.sector.name} · Align` : 'Align' };
}

export default async function SectorPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ brain?: string }> }) {
  const { slug } = await params;
  const { brain: brainParam } = await searchParams;
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) notFound();
  const page = await getSectorPage(slug);
  if (!page) notFound();
  const { sector } = page;
  const isArea = Boolean(sector.parent_id);
  await recordView('sector', sector.id).catch(() => {});

  const lookup = sectorLookup(page.allSectors);
  const top = isArea ? (page.allSectors.find((x) => x.id === sector.parent_id) ?? sector) : sector;
  const more = (
    <Tabs
      key={`x-${sector.id}`}
      start={brainParam === '1' || !page.notes.length ? 'ai' : 'notes'}
      tabs={[
        {
          key: 'ai',
          label: 'Plan It With AI',
          body: (
            <BrainPanel
              key={`b-${sector.id}`}
              object={{ type: 'sector', id: sector.id }}
              title={sector.name}
              sectorId={sector.parent_id ?? sector.id}
              messages={page.brain.messages}
              facts={page.brain.facts}
              configured={page.brain.configured}
              autoRun={brainParam === '1'}
            />
          ),
        },
        { key: 'notes', label: 'Notes', count: page.notes.length, body: <NotesSection key={`t-${sector.id}`} attached={{ type: 'sector', id: sector.id }} notes={page.notes} topSlug={top.slug} /> },
        { key: 'links', label: 'Linked', count: page.links.length, body: <LinksSection key={`l-${sector.id}`} self={{ type: 'sector', id: sector.id }} selfTitle={sector.name} links={page.links} sectors={lookup} /> },
        { key: 'log', label: 'History', body: <ActivitySection rows={page.activity} /> },
      ]}
    />
  );

  // With nothing in it yet, planning takes the wide side instead of leaving it blank.
  const bare = !page.roots.length && !Object.values(page.areaRoots).some((r) => r.length);

  return (
    <>
      <TopBar path={page.path} />
      <div className="content fit">
        <SectorTitle key={sector.id} sector={sector} pinned={page.pinned} isArea={isArea} />
        <div className="split">
          <div className="split-main">
            <ChildrenSection
              key={`c-${sector.id}`}
              items={page.roots}
              inside={page.inside}
              areas={isArea ? undefined : page.areas.map((a) => ({ id: a.id, name: a.name, slug: a.slug, roots: page.areaRoots[a.id] ?? [] }))}
              parentId={null}
              sectorId={sector.id}
              topSlug={top.slug}
              defaultType={isArea || !bare ? 'project' : 'vision'}
              allowedTypes={SECTOR_ROOT_TYPES}
            />
            {!isArea && <AddArea key={`a-${sector.id}`} sector={sector} />}
            {bare && more}
          </div>
          <aside className="split-side">
            <SectorPlan key={`sp-${sector.id}`} sector={sector} topSlug={top.slug} />
            <SectorProperties key={`p-${sector.id}`} sector={sector} />
            {!bare && more}
          </aside>
        </div>
      </div>
    </>
  );
}

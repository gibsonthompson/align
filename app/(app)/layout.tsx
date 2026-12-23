import { getSidebar } from '@/lib/data';
import { requireSession } from '@/lib/auth';
import { sectorLookup } from '@/lib/sectors';
import Sidebar from '@/components/Sidebar';
import TopNav from '@/components/TopNav';
import TabBar from '@/components/TabBar';
import QuickSwitcher from '@/components/QuickSwitcher';
import RefreshOnFocus from '@/components/RefreshOnFocus';
import VoiceButton from '@/components/voice/VoiceButton';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  const side = await getSidebar();

  return (
    <div className="shell">
      <TopNav sectors={side.sectors} roots={side.roots} subs={side.subs} pinned={side.pinned} inbox={side.inbox} />
      <Sidebar sectors={side.sectors} roots={side.roots} pinned={side.pinned} inbox={side.inbox} />
      <div className="main">{children}</div>
      <TabBar />
      <QuickSwitcher sectors={sectorLookup(side.sectors)} />
      <RefreshOnFocus />
      <VoiceButton />
    </div>
  );
}

'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, Pin, Search } from 'lucide-react';
import { NODE_KINDS, sectorIcon } from '@/lib/kinds';
import { DAILY, isCurrent, MORE, shortName } from '@/lib/nav';
import type { ObjectRef, Sector } from '@/lib/types';
import type { SidebarRoot } from '@/components/Sidebar';
import LogoMark from '@/components/LogoMark';
import { HERE } from '@/components/Breadcrumbs';
import { openSwitcher } from '@/components/SearchButton';

export interface NavSub {
  id: string;
  title: string;
  parent_id: string;
}

// The computer nav: one bar across the top. Sectors first, each opening to
// everything inside it, so any goal or project is one click from anywhere.
export default function TopNav({ sectors, roots, subs, pinned, inbox }: { sectors: Sector[]; roots: SidebarRoot[]; subs: NavSub[]; pinned: ObjectRef[]; inbox: number }) {
  const pathname = usePathname();
  const [open, setOpen] = useState<string | null>(null);
  const [here, setHere] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const barRef = useRef<HTMLElement>(null);
  const tops = sectors.filter((s) => !s.parent_id);

  useEffect(() => setOpen(null), [pathname]);

  // Light up the sector this page belongs to.
  useEffect(() => {
    const slug = pathname.match(/^\/s\/([a-z0-9-]+)/)?.[1];
    if (slug) {
      const s = sectors.find((x) => x.slug === slug);
      setHere(s?.parent_id ?? s?.id ?? null);
    } else if (!pathname.startsWith('/n/')) setHere(null);
  }, [pathname, sectors]);

  // Deeper pages say which sector they are in through their path.
  useEffect(() => {
    const onHere = (e: Event) => setHere((e as CustomEvent<string | null>).detail);
    window.addEventListener(HERE, onHere);
    return () => window.removeEventListener(HERE, onHere);
  }, []);

  // Opens on hover after a beat, so crossing the bar never flashes menus.
  function hover(id: string | null) {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(id), id ? (open ? 60 : 160) : 220);
  }
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    const onDown = (e: PointerEvent) => !barRef.current?.contains(e.target as Node) && setOpen(null);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  const sector = tops.find((s) => s.id === open) ?? null;
  const moreHere = MORE.some((m) => m.href !== '/search?status=inbox' && isCurrent(pathname, m.href));

  return (
    <nav ref={barRef} className="tn" aria-label="Main" onPointerLeave={(e) => e.pointerType === 'mouse' && hover(null)}>
      <div className="tn-bar">
        <Link href="/" className="tn-logo" aria-label="Align, open Today">
          <LogoMark size={16} />
        </Link>

        <div className="tn-sectors">
          {tops.map((s) => {
            const Icon = sectorIcon(s.icon);
            return (
              <Link
                key={s.id}
                href={`/s/${s.slug}`}
                className="tn-sector"
                data-here={here === s.id}
                data-open={open === s.id}
                aria-current={pathname === `/s/${s.slug}` ? 'page' : undefined}
                title={s.name}
                style={{ ['--c' as string]: s.colour }}
                onPointerEnter={(e) => e.pointerType === 'mouse' && hover(s.id)}
                onClick={() => {
                  if (timer.current) window.clearTimeout(timer.current);
                  setOpen(null);
                }}
              >
                <Icon size={14} strokeWidth={2.2} />
                <span>{shortName(s)}</span>
              </Link>
            );
          })}
        </div>

        <div className="tn-pages" onPointerEnter={(e) => e.pointerType === 'mouse' && open !== 'more' && hover(null)}>
          {DAILY.map(({ href, label, Icon }) => (
            <Link key={href} href={href} className="tn-page" title={label} aria-current={isCurrent(pathname, href) ? 'page' : undefined}>
              <Icon size={14} strokeWidth={2.2} />
              <span>{label}</span>
            </Link>
          ))}
          <button
            type="button"
            className="tn-page"
            aria-expanded={open === 'more'}
            aria-current={moreHere ? 'page' : undefined}
            onPointerEnter={(e) => e.pointerType === 'mouse' && hover('more')}
            onClick={() => {
              if (timer.current) window.clearTimeout(timer.current);
              setOpen((o) => (o === 'more' ? null : 'more'));
            }}
          >
            <span className="tn-more">More</span>
            {inbox > 0 && <b className="tn-n">{inbox}</b>}
            <ChevronDown size={13} strokeWidth={2.4} />
          </button>
          <button type="button" className="tn-page tn-icon" onClick={openSwitcher} aria-label="Find any page" title="Find any page (⌘K)">
            <Search size={15} strokeWidth={2.2} />
          </button>
        </div>
      </div>

      {sector && <SectorMenu key={sector.id} sector={sector} sectors={sectors} roots={roots} subs={subs} pathname={pathname} onEnter={() => hover(sector.id)} />}

      {open === 'more' && (
        <div className="tn-menu tn-menu-more" onPointerEnter={() => hover('more')}>
          <div className="tn-more-grid">
            {MORE.map(({ href, label, what, Icon }) => (
              <Link key={href} href={href} className="tn-more-item">
                <Icon size={16} strokeWidth={2} />
                <span>
                  <b>
                    {label}
                    {label === 'Inbox' && inbox > 0 && <i className="tn-n">{inbox}</i>}
                  </b>
                  <em>{what}</em>
                </span>
              </Link>
            ))}
          </div>
          {pinned.length > 0 && (
            <div className="tn-pins">
              {pinned.map((p) => (
                <Link
                  key={`${p.object_type}:${p.id}`}
                  href={p.object_type === 'sector' ? `/s/${p.slug}` : `/n/${p.id}`}
                  className="tn-item"
                  style={{ ['--c' as string]: sectors.find((s) => s.id === p.sector_id)?.colour ?? '#8a8a8a' }}
                >
                  <Pin size={12} strokeWidth={2.2} />
                  <span>{p.title}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </nav>
  );
}

// Everything in one sector: each area with what is in it, side by side. Areas
// with nothing in them yet sit in one line at the bottom.
function SectorMenu({ sector, sectors, roots, subs, pathname, onEnter }: { sector: Sector; sectors: Sector[]; roots: SidebarRoot[]; subs: NavSub[]; pathname: string; onEnter: () => void }) {
  const areas = sectors.filter((a) => a.parent_id === sector.id);
  const open = (id: string) => roots.filter((r) => r.sector_id === id && r.status !== 'done' && r.status !== 'abandoned');
  const own = open(sector.id);
  const full = areas.map((a) => ({ a, pages: open(a.id) })).filter((x) => x.pages.length);
  const bare = areas.filter((a) => !full.some((x) => x.a.id === a.id));
  const groups = [...(own.length ? [{ a: sector, pages: own }] : []), ...full];

  return (
    <div className="tn-menu" style={{ ['--c' as string]: sector.colour }} onPointerEnter={onEnter}>
      {groups.length > 0 && (
        <div className="tn-cols">
          {groups.map(({ a, pages }) => (
            <div key={a.id} className="tn-col">
              <Link href={`/s/${a.slug}`} className="tn-col-head">
                {a.name}
              </Link>
              <div style={{ columns: Math.min(3, Math.ceil((pages.length + subs.filter((s) => pages.some((p) => p.id === s.parent_id)).length) / 9)) }}>
              {pages.map((r) => {
                const K = NODE_KINDS[r.type];
                return (
                  <div key={r.id} className="tn-group">
                    <Link href={`/n/${r.id}`} className="tn-item" title={r.title} aria-current={pathname === `/n/${r.id}` ? 'page' : undefined}>
                      <K.Icon size={13} strokeWidth={2} />
                      <span>{r.title}</span>
                    </Link>
                    {subs
                      .filter((s) => s.parent_id === r.id)
                      .map((s) => (
                        <Link key={s.id} href={`/n/${s.id}`} className="tn-item tn-sub" title={s.title} aria-current={pathname === `/n/${s.id}` ? 'page' : undefined}>
                          <span>{s.title}</span>
                        </Link>
                      ))}
                  </div>
                );
              })}
              </div>
            </div>
          ))}
        </div>
      )}
      {bare.length > 0 && (
        <div className="tn-bare">
          <span>{groups.length ? 'Empty so far' : 'Start here'}</span>
          {bare.map((a) => (
            <Link key={a.id} href={`/s/${a.slug}`}>
              {a.name}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

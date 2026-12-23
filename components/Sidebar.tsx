'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Pin, Search } from 'lucide-react';
import { NODE_KINDS, sectorIcon } from '@/lib/kinds';
import { DAILY, isCurrent, MORE, shortName } from '@/lib/nav';
import type { NodeType, ObjectRef, Sector } from '@/lib/types';
import LogoMark from '@/components/LogoMark';
import { openSwitcher } from '@/components/SearchButton';

export const TOGGLE_SIDEBAR = 'align:toggle-sidebar';

export interface SidebarRoot {
  id: string;
  title: string;
  type: NodeType;
  sector_id: string;
  status: string;
}

// Phones and tablets: the drawer behind the menu button. Same order as the
// computer's top bar: sectors, then what is in the one you tapped, then pages.
export default function Sidebar({ sectors, roots, pinned, inbox }: { sectors: Sector[]; roots: SidebarRoot[]; pinned: ObjectRef[]; inbox: number }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);
  const tops = sectors.filter((s) => !s.parent_id);

  useEffect(() => {
    const onToggle = () => setOpen((o) => !o);
    window.addEventListener(TOGGLE_SIDEBAR, onToggle);
    return () => window.removeEventListener(TOGGLE_SIDEBAR, onToggle);
  }, []);

  useEffect(() => {
    setOpen(false);
    const s = sectors.find((x) => x.slug === pathname.match(/^\/s\/([a-z0-9-]+)/)?.[1]);
    if (s) setFocus(s.parent_id ?? s.id);
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const sector = tops.find((s) => s.id === focus) ?? null;
  const areas = sector ? sectors.filter((a) => a.parent_id === sector.id) : [];
  const inside = sector ? roots.filter((r) => (r.sector_id === sector.id || areas.some((a) => a.id === r.sector_id)) && r.status !== 'done' && r.status !== 'abandoned') : [];
  const rem = tops.length % 3;
  const span = (i: number) => (rem === 1 && i === tops.length - 1 ? 6 : rem === 2 && i >= tops.length - 2 ? 3 : 2);
  const pages = [...DAILY, ...MORE];

  return (
    <>
      {open && <div className="side-backdrop" onClick={() => setOpen(false)} aria-hidden />}
      <aside className={`side${open ? ' open' : ''}`} aria-label="Navigation">
        <div className="side-head">
          <Link href="/" className="brand">
            <span className="brand-mark" aria-hidden>
              <LogoMark size={18} />
            </span>
            Align
          </Link>
          <button type="button" className="btn icon ghost" style={{ marginLeft: 'auto' }} onClick={openSwitcher} aria-label="Find any page">
            <Search size={16} />
          </button>
        </div>
        <div className="side-scroll">
          <div className="sec-grid">
            {tops.map((s, i) => {
              const Icon = sectorIcon(s.icon);
              return (
                <button key={s.id} type="button" className="sec-tile" aria-pressed={focus === s.id} style={{ ['--c' as string]: s.colour, gridColumn: `span ${span(i)}` }} onClick={() => setFocus(focus === s.id ? null : s.id)}>
                  <Icon size={17} strokeWidth={2} />
                  <span>{shortName(s)}</span>
                </button>
              );
            })}
          </div>
          {sector && (
            <div className="sec-open" style={{ ['--c' as string]: sector.colour }}>
              <Link href={`/s/${sector.slug}`} className="sec-open-head">
                Open {sector.name}
              </Link>
              {inside.map((r) => {
                const K = NODE_KINDS[r.type];
                return (
                  <Link key={r.id} href={`/n/${r.id}`} className="tn-item">
                    <K.Icon size={14} strokeWidth={2} />
                    <span>{r.title}</span>
                  </Link>
                );
              })}
            </div>
          )}
          <div className="nav-grid">
            {pages.map(({ href, label, Icon }) => (
              <Link key={href} href={href} className="nav-cell" aria-current={isCurrent(pathname, href) ? 'page' : undefined}>
                <Icon size={15} strokeWidth={2} />
                <span>{label}</span>
                {label === 'Inbox' && inbox > 0 && <b className="tn-n">{inbox}</b>}
              </Link>
            ))}
          </div>
          {pinned.map((p) => (
            <Link key={`${p.object_type}:${p.id}`} href={p.object_type === 'sector' ? `/s/${p.slug}` : `/n/${p.id}`} className="tn-item" style={{ ['--c' as string]: sectors.find((s) => s.id === p.sector_id)?.colour ?? '#8a8a8a' }}>
              <Pin size={13} strokeWidth={2} />
              <span>{p.title}</span>
            </Link>
          ))}
        </div>
      </aside>
    </>
  );
}

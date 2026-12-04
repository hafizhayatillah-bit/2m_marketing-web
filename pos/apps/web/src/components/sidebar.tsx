'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { allowed, MENU, type MenuGroup } from '@/lib/menu';
import { MenuIcon } from './menu-icons';
import { allowedFor, useMenuAccess } from '@/lib/menu-access';
import { applyLayout, LAYOUT_EVENT, type Layout } from '@/lib/menu-layout';
import { IconBox, IconBuilding, IconCart, IconChart, IconChevron, IconDatabase, IconGlobe, IconHome, IconKey, IconLogout } from './icons';

const ICONS = { home: IconHome, database: IconDatabase, building: IconBuilding, box: IconBox, cart: IconCart, chart: IconChart, globe: IconGlobe };

/** Sidebar persis markup preview final (.side/.nav/.sub/.who). */
export function Sidebar({ collapsed, mobileOpen, onNavigate }: { collapsed: boolean; mobileOpen?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const { me, logout } = useSession();
  // Susunan dari Manajemen Menu (urutan grup + sembunyikan grup/menu). Hak akses tetap dari peran.
  const [lay, setLay] = useState<Layout>({ order: [], hidden: [] });
  useEffect(() => {
    const load = () => api<{ key: string; value: Layout }[]>('/settings').then((r) => { const v = r.find((x) => x.key === 'menu_layout')?.value; setLay({ order: v?.order ?? [], hidden: v?.hidden ?? [], child: v?.child ?? {} }); }).catch(() => undefined);
    void load();
    // Langsung ikut berubah saat disimpan di Manajemen Menu (tab ini), dan dimuat ulang saat tab kembali aktif (tab/perangkat lain).
    const onChange = (e: Event) => setLay((e as CustomEvent<Layout>).detail);
    const onFocus = () => { if (document.visibilityState === 'visible') void load(); };
    window.addEventListener(LAYOUT_EVENT, onChange); document.addEventListener('visibilitychange', onFocus);
    return () => { window.removeEventListener(LAYOUT_EVENT, onChange); document.removeEventListener('visibilitychange', onFocus); };
  }, []);
  const [acc] = useMenuAccess();
  const can = allowedFor(me, acc); // null = Superadmin (semua)
  const groups = applyLayout(MENU, lay).filter((g) => allowed(g.roles, me.role) && !lay.hidden.includes(g.label) && (!g.href || !can || can.has(g.href)))
    .map((g) => (g.children ? { ...g, children: g.children.filter((c) => !lay.hidden.includes(c.href) && (!can || can.has(c.href))) } : g))
    .filter((g) => !g.children || g.children.length > 0);
  const initiallyOpen = groups.find((g) => g.children?.some((c) => pathname.startsWith(c.href)))?.label;
  const [open, setOpen] = useState<string | undefined>(initiallyOpen ?? 'Data Master');
  const initials = me.name.split(' ').map((s) => s[0]).slice(0, 2).join('').toUpperCase();
  let last = '';
  return (
    <nav className={`side ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'open' : ''}`} aria-label="Menu utama">
      <div className="brandrow">
        <Image src="/logo-2m.png" alt="Logo 2M Sembako" width={36} height={36} priority />
        <div><b>2M Sembako</b><small>{me.role === 'SUPERADMIN' ? 'Back office' : me.roleLabel}</small></div>
      </div>
      <div className="navwrap">
        {groups.map((g) => {
          const sec = g.section !== last ? <div className="sec">{g.section}</div> : null;
          last = g.section;
          return (
            <div key={g.label}>
              {sec}
              <Group g={g} open={open === g.label} onToggle={() => setOpen(open === g.label ? undefined : g.label)} pathname={pathname} role={me.role} onNavigate={onNavigate} />
            </div>
          );
        })}
      </div>
      <div className="who">
        <span className="avatar">{initials}</span>
        <div><b>{me.name}</b><small>{me.roleLabel}</small></div>
        <Link className="iconbtn" href="/pin-saya" aria-label="PIN Saya" title="PIN Saya"><IconKey /></Link>
        <button className="iconbtn" onClick={logout} aria-label="Keluar"><IconLogout /></button>
      </div>
    </nav>
  );
}

function Group({ g, open, onToggle, pathname, role, onNavigate }: { g: MenuGroup; open: boolean; onToggle: () => void; pathname: string; role: import('@/lib/api').Role; onNavigate?: () => void }) {
  const Icon = ICONS[g.icon];
  if (g.href) {
    const active = pathname === g.href;
    return <Link href={g.href} onClick={onNavigate} className={`nav ${active ? 'active' : ''}`} title={g.label} aria-current={active ? 'page' : undefined}><Icon /><span className="lbltext">{g.label}</span></Link>;
  }
  const kids = (g.children ?? []).filter((c) => allowed(c.roles, role));
  const hasActive = kids.some((c) => pathname === c.href);
  return (
    <>
      <button className={`nav ${hasActive ? 'has-active' : ''}`} onClick={onToggle} aria-expanded={open} title={g.label}>
        <Icon /><span className="lbltext">{g.label}</span><IconChevron className="chev" />
      </button>
      {open && (
        <div className="sub">
          {kids.map((c) => <Link key={c.href} href={c.href} onClick={onNavigate} className={pathname === c.href ? 'active' : ''} aria-current={pathname === c.href ? 'page' : undefined} title={c.label}><MenuIcon href={c.href} /><span>{c.label}</span></Link>)}
        </div>
      )}
    </>
  );
}

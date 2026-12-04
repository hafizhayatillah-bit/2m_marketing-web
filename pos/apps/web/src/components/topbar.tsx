'use client';
import { useCab } from '@/lib/branch-scope';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from '@/lib/session';
import { allowed, MENU } from '@/lib/menu';
import { IconMenu, IconMoon, IconSearch, IconSun, IconSync } from './icons';

export function Topbar({ onToggleSidebar }: { onToggleSidebar: () => void }) {
  const { me } = useSession();
  const [cab, setCab] = useCab();
  const router = useRouter();
  const [dark, setDark] = useState(false);
  const [q, setQ] = useState('');
  const [openSearch, setOpenSearch] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = document.documentElement;
    setDark(el.classList.contains('dark') || (!el.classList.contains('light') && window.matchMedia('(prefers-color-scheme: dark)').matches));
  }, []);

  // Ctrl+K / Cmd+K membuka pencarian menu
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpenSearch(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    document.documentElement.classList.toggle('light', !next);
    try {
      localStorage.setItem('theme', next ? 'dark' : 'light');
    } catch {
      /* penyimpanan tidak tersedia */
    }
  }

  const items = MENU.filter((g) => allowed(g.roles, me.role)).flatMap((g) =>
    g.href ? [{ label: g.label, href: g.href }] : (g.children ?? []).filter((c) => allowed(c.roles, me.role)).map((c) => ({ label: `${g.label} › ${c.label}`, href: c.href })),
  );
  const results = q ? items.filter((i) => i.label.toLowerCase().includes(q.toLowerCase())).slice(0, 8) : [];

  return (
    <header className="top">
      <button className="iconbtn" onClick={onToggleSidebar} aria-label="Ciutkan menu"><IconMenu /></button>
      <div className="search">
        <label className="sr" htmlFor="q">Cari menu</label>
        <div className="searchbox">
          <IconSearch />
          <input id="q" ref={inputRef} value={q} autoComplete="off" placeholder="Cari menu…"
            onChange={(e) => { setQ(e.target.value); setOpenSearch(true); }}
            onBlur={() => setTimeout(() => setOpenSearch(false), 150)}
            onKeyDown={(e) => { if (e.key === 'Enter' && results[0]) { router.push(results[0].href); setQ(''); } }} />
          <kbd>Ctrl K</kbd>
        </div>
        {openSearch && results.length > 0 && (
          <ul className="results">
            {results.map((r, i) => <li key={r.href}><button className={i === 0 ? 'hl' : ''} onMouseDown={() => { router.push(r.href); setQ(''); }}>{r.label}</button></li>)}
          </ul>
        )}
      </div>
      <div style={{ flex: 1 }} />
      <label className="sr" htmlFor="cab">Cabang</label>
      <select className="sel" id="cab" value={cab} onChange={(e) => setCab(e.target.value)} disabled={me.branches.length < 2}>
        {me.branches.length > 1 && <option value="">Semua cabang</option>}
        {me.branches.map((b) => <option key={b.id} value={b.id}>{b.name.replace('2M Sembako - ', '')}</option>)}
      </select>
      <button className="iconbtn" onClick={() => router.refresh()} aria-label="Muat ulang data"><IconSync /></button>
      <button className="iconbtn" onClick={toggleTheme} aria-label={dark ? 'Mode terang' : 'Mode gelap'}>{dark ? <IconSun /> : <IconMoon />}</button>
    </header>
  );
}

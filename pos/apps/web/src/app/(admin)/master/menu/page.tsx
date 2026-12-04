'use client';

/* Manajemen Menu — persis preview menuHTML: setiap grup & menu bisa dinaik/turunkan dan disembunyikan.
   Disimpan di setting menu_layout; sidebar langsung ikut berubah. */
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { MENU } from '@/lib/menu';
import { announceLayout, applyLayout, type Layout } from '@/lib/menu-layout';
import { Msg, PageTitle, Switch } from '@/components/ui';

export default function MenuPage() {
  const [lay, setLay] = useState<Layout>({ order: [], hidden: [], child: {} });
  const [msg, setMsg] = useState({ t: '', ok: false });
  const load = useCallback(() => api<{ key: string; value: Layout }[]>('/settings').then((r) => { const v = r.find((x) => x.key === 'menu_layout')?.value; setLay({ order: v?.order ?? [], hidden: v?.hidden ?? [], child: v?.child ?? {} }); }).catch((e: Error) => setMsg({ t: e.message, ok: false })), []);
  useEffect(() => { void load(); }, [load]);
  const groups = applyLayout(MENU, lay);
  const save = async (next: Layout, t: string) => {
    const prev = lay; setLay(next); announceLayout(next);
    try { await api('/settings/menu_layout', { method: 'PATCH', json: { value: next } }); setMsg({ t, ok: true }); }
    catch (e) { setLay(prev); announceLayout(prev); setMsg({ t: (e as Error).message, ok: false }); }
  };
  const swap = <T,>(a: T[], i: number, j: number) => { const o = [...a]; [o[i], o[j]] = [o[j]!, o[i]!]; return o; };
  const moveGroup = (i: number, d: number) => void save({ ...lay, order: swap(groups.map((g) => g.label), i, i + d) }, 'Urutan menu disimpan');
  const moveChild = (g: string, kids: string[], i: number, d: number) => void save({ ...lay, child: { ...(lay.child ?? {}), [g]: swap(kids, i, i + d) } }, 'Urutan menu disimpan');
  const vis = (k: string, v: boolean, n: string) => void save({ ...lay, hidden: v ? lay.hidden.filter((x) => x !== k) : [...lay.hidden, k] }, `${n} ${v ? 'ditampilkan' : 'disembunyikan'}`);
  const Upd = ({ up, dn, name }: { up?: () => void; dn?: () => void; name: string }) => (
    <div className="upd"><button disabled={!up} onClick={up} aria-label={`Naikkan ${name}`}>▲</button><button disabled={!dn} onClick={dn} aria-label={`Turunkan ${name}`}>▼</button></div>
  );
  return (
    <>
      <PageTitle title="Manajemen Menu" desc="Atur urutan dan tampil/sembunyi menu sidebar. Hak akses tetap mengikuti peran dan Izin Aksi." />
      <Msg text={msg.t} ok={msg.ok} />
      <div className="panel" style={{ padding: 0 }}>
        {groups.map((g, i) => {
          const kids = (g.children ?? []).map((c) => c.href);
          return (
            <div key={g.label}>
              <div className="menurow" style={lay.hidden.includes(g.label) ? { opacity: 0.5 } : undefined}>
                <span className="pill" style={{ background: 'var(--brand-50)', color: 'var(--brand)' }}>Grup menu</span><b style={{ flex: 1 }}>{g.label}</b>
                {g.label !== 'Dashboard' && <Switch checked={!lay.hidden.includes(g.label)} onChange={(v) => vis(g.label, v, g.label)} />}
                <Upd name={g.label} up={i > 0 ? () => moveGroup(i, -1) : undefined} dn={i < groups.length - 1 ? () => moveGroup(i, 1) : undefined} />
              </div>
              {(g.children ?? []).map((c, j) => (
                <div className="menurow child" key={c.href} style={lay.hidden.includes(c.href) ? { opacity: 0.5 } : undefined}>
                  <span className="pill" style={{ background: 'var(--canvas)', color: 'var(--ink-2)' }}>Menu</span><b style={{ flex: 1 }}>{c.label}</b>
                  {c.href !== '/master/menu' && <Switch checked={!lay.hidden.includes(c.href)} onChange={(v) => vis(c.href, v, c.label)} />}
                  <Upd name={c.label} up={j > 0 ? () => moveChild(g.label, kids, j, -1) : undefined} dn={j < kids.length - 1 ? () => moveChild(g.label, kids, j, 1) : undefined} />
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <p className="hint" style={{ margin: 0 }}>Perubahan langsung terlihat di sidebar. Perangkat lain ikut berubah saat halamannya dibuka atau dimuat ulang.</p>
    </>
  );
}

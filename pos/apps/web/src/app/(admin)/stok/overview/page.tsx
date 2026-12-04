'use client';
import { usePager } from '@/components/pager';

import { Act, I } from '@/components/act';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { exportCsv } from '@/lib/csv';
import { n0, ST_LABEL, stState } from '@/lib/stock';
import { Msg, SearchBox } from '@/components/ui';
import { TransferDrawer, type TrfDraft } from '@/components/transfer-drawer';

interface Cell { onHand: number; reserved: number; min: number; available: number }
interface Ov { branches: { id: string; code: string; name: string }[]; rows: { id: string; code: string; name: string; baseUnit: string; categoryId: string | null; per: Record<string, Cell> }[] }

export default function OverviewPage() {
  const [d, setD] = useState<Ov>({ branches: [], rows: [] });
  const [cats, setCats] = useState<{ id: string; name: string }[]>([]);
  const [q, setQ] = useState('');
  const [kat, setKat] = useState('');
  const [st, setSt] = useState('');
  const [view, setView] = useState<'sedia' | 'fisik' | 'tahan'>('sedia');
  const [trf, setTrf] = useState<TrfDraft | null>(null);
  const [msg, setMsg] = useState({ t: '', ok: false });
  const load = useCallback(() => api<Ov>(`/stock-flow/overview?q=${encodeURIComponent(q)}`).then(setD).catch((e: Error) => setMsg({ t: e.message, ok: false })), [q]);
  useEffect(() => { const t = setTimeout(() => void load(), 200); return () => clearTimeout(t); }, [load]);
  useEffect(() => { void api<{ id: string; name: string }[]>('/master/categories').then(setCats).catch(() => undefined); }, []);
  const cabs = d.branches;
  const bn = (b: { name: string }) => b.name.replace('2M Sembako - ', '');
  const val = (c: Cell) => (view === 'fisik' ? c.onHand : view === 'tahan' ? c.reserved : c.available);
  const cell = (r: Ov['rows'][number], id: string): Cell => r.per[id] ?? { onHand: 0, reserved: 0, min: 0, available: 0 };
  const rows = d.rows.filter((r) => (!kat || r.categoryId === kat) && (!st || cabs.some((b) => { const c = cell(r, b.id); return stState(c.available, c.min) === st; })));
  const click = (r: Ov['rows'][number], b: { id: string; name: string }) => {
    const c = cell(r, b.id);
    if (stState(c.available, c.min) === 'ok') { setMsg({ t: `${bn(b)}: stok ${r.name} aman (${n0(c.available)} ${r.baseUnit.toLowerCase()} tersedia)`, ok: true }); return; }
    const best = cabs.filter((x) => x.id !== b.id).sort((x, y) => cell(r, y.id).available - cell(r, x.id).available)[0];
    if (!best) return;
    const need = Math.max(1, Math.max(c.min * 3, c.min) - c.onHand);
    setTrf({ from: best.id, to: b.id, rows: [{ productId: r.id, qty: Math.min(need, Math.max(1, cell(r, best.id).available - cell(r, best.id).min)), u: 0 }] });
  };
  const pg = usePager(rows, 'produk');
  return (
    <>
      <div className="row between"><div><h1 className="h1">Overview Produk</h1><p className="muted" style={{ margin: '4px 0 0', maxWidth: 720 }}>Stok semua cabang dalam satu layar. Warna mengikuti stok tersedia dibanding level minimum. Klik sel kuning/merah untuk membuat transfer dari cabang yang stoknya paling banyak.</p></div></div>
      <Msg text={msg.t} ok={msg.ok} />
      <div className="toolbar">
        <SearchBox value={q} onChange={setQ} placeholder="Cari produk…" />
        <label className="sr" htmlFor="ff">Kategori</label><select className="sel" id="ff" value={kat} onChange={(e) => setKat(e.target.value)}><option value="">Semua kategori</option>{cats.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select>
        <label className="sr" htmlFor="fst">Status</label><select className="sel" id="fst" value={st} onChange={(e) => setSt(e.target.value)}><option value="">Semua status</option><option value="low">Ada yang menipis</option><option value="out">Ada yang habis</option></select>
        <div className="segs" role="group" aria-label="Angka yang ditampilkan">{([['sedia', 'Tersedia'], ['fisik', 'Fisik'], ['tahan', 'Tertahan']] as const).map(([k, l]) => <button key={k} aria-pressed={view === k} onClick={() => setView(k)}>{l}</button>)}</div>
        <div style={{ flex: 1 }} />
        <button className="btn withic" onClick={() => exportCsv('overview-stok', ['Kode', 'Produk', 'Satuan', ...cabs.map(bn), 'Total'], rows.map((r) => [r.code, r.name, r.baseUnit, ...cabs.map((b) => val(cell(r, b.id))), cabs.reduce((a, b) => a + val(cell(r, b.id)), 0)]))}><I n="download" />Export Excel</button>
      </div>
      <div className="legend" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}><span><i style={{ background: 'var(--success-50)', border: '1px solid var(--success)' }} />Aman</span><span><i style={{ background: 'var(--warning-50)', border: '1px solid var(--warning)' }} />Menipis (di bawah minimum)</span><span><i style={{ background: 'var(--accent-50)', border: '1px solid var(--accent)' }} />Habis</span><span>Tersedia = fisik − tertahan</span></div>
      <div className="panel" style={{ padding: 0 }}><div className="scroll">
        <table className="tbl" style={{ minWidth: 260 + cabs.length * 120 }}>
          <thead><tr><th style={{ position: 'sticky', left: 0, background: 'var(--surface)' }}>Produk</th>{cabs.map((b) => <th key={b.id} className="num">{bn(b)}</th>)}<th className="num">Total</th></tr></thead>
          <tbody>
            {pg.rows.map((r) => (
              <tr key={r.id}>
                <td style={{ position: 'sticky', left: 0, background: 'var(--surface)', minWidth: 220 }}><b>{r.name}</b><br /><span className="muted" style={{ fontSize: 12 }}>{r.code} · {r.baseUnit}</span></td>
                {cabs.map((b) => { const c = cell(r, b.id), s = stState(c.available, c.min); return (
                  <td key={b.id} className="num"><button className={`qcell ${s}`} onClick={() => click(r, b)} title={`${bn(b)}: fisik ${n0(c.onHand)}, tertahan ${n0(c.reserved)}, tersedia ${n0(c.available)}, min ${n0(c.min)}`}><b>{n0(val(c))}</b><small>{c.reserved && view !== 'tahan' ? `${n0(c.reserved)} tertahan` : ST_LABEL[s][0]}</small></button></td>
                ); })}
                <td className="num"><b>{n0(cabs.reduce((a, b) => a + val(cell(r, b.id)), 0))}</b></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={cabs.length + 2} className="muted" style={{ textAlign: 'center', padding: 40 }}>Tidak ada produk yang cocok.</td></tr>}
          </tbody>
        </table>
      </div>{pg.bar}</div>
      {trf && <TransferDrawer draft={trf} onClose={() => setTrf(null)} onDone={(m) => { setTrf(null); setMsg({ t: m, ok: true }); void load(); }} />}
    </>
  );
}

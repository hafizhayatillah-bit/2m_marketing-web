'use client';
import { useCab } from '@/lib/branch-scope';

/* Laporan Laba — persis preview labaHTML: filter tanggal, 9 tab, KPI, ringkasan per tipe pembeli (Rekanan/Konsumen). */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { I } from '@/components/act';
import { Bars, Donut, PAL } from '@/components/charts';
import { api } from '@/lib/api';
import { exportCsv } from '@/lib/csv';
import { dateID, rp } from '@/lib/fmt';
import { useSession } from '@/lib/session';

interface L { inv: string; at: string; branchId: string; kasir: string; cust: string; seg: 'rekan' | 'konsumen'; ch: string; pid: string; prod: string; kat: string; m: string; jual: number; hpp: number; qty: number; tgl: string }
interface D { rows: Omit<L, 'tgl'>[]; adj: { inv: string; at: string; seg: string; amount: number }[]; expenses: Record<string, number>; urm: number }
type Agg = { k: string; n: number; qty: number; jual: number; hpp: number; laba: number };
const LTABS: [string, string][] = [['ringkas', 'Ringkasan'], ['bersih', 'Laba Bersih'], ['kat', 'Per Kategori'], ['tren', 'Tren'], ['rendah', 'Produk Laba Rendah'], ['produk', 'Per Produk'], ['metode', 'Per Metode Bayar'], ['invoice', 'Per Invoice'], ['detail', 'Detail Per Produk']];
const SEGN = { rekan: 'Rekanan', konsumen: 'Konsumen' } as const;
const SEGS = ['rekan', 'konsumen'] as const;
const CH: Record<string, string> = { KASIR: 'Kasir', KIOSK: 'Kiosk', ECOMMERCE: 'Toko online' };
const iso = (d: Date) => new Date(d.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
const add = (s: string, n: number) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const days = (a: string, b: string) => { const o: string[] = []; for (let d = a; d <= b && o.length < 400; d = add(d, 1)) o.push(d); return o; };
const n0 = (n: number) => Math.round(n).toLocaleString('id-ID');
const rpS = (v: number) => (v < 0 ? '−' : '') + rp(Math.abs(v));
const mg = (l: number, j: number) => (j ? `${((l / j) * 100).toFixed(1)}%` : '0%');
const Lc = ({ v }: { v: number }) => <b className={v < 0 ? 'minus' : ''} style={{ color: v < 0 ? undefined : 'var(--success)' }}>{rpS(v)}</b>;
const sm = (rs: L[]) => ({ jual: rs.reduce((a, r) => a + r.jual, 0), hpp: rs.reduce((a, r) => a + r.hpp, 0), qty: rs.reduce((a, r) => a + r.qty, 0), n: new Set(rs.map((r) => r.inv)).size });
function agg(rs: L[], kf: (r: L) => string): Agg[] {
  const g = new Map<string, { k: string; inv: Set<string>; qty: number; jual: number; hpp: number }>();
  for (const r of rs) { const k = kf(r); const o = g.get(k) ?? { k, inv: new Set(), qty: 0, jual: 0, hpp: 0 }; o.inv.add(r.inv); o.qty += r.qty; o.jual += r.jual; o.hpp += r.hpp; g.set(k, o); }
  return [...g.values()].map((o) => ({ k: o.k, n: o.inv.size, qty: o.qty, jual: o.jual, hpp: o.hpp, laba: o.jual - o.hpp }));
}
function Ltbl({ rows, label, invT, fk }: { rows: Agg[]; label: string; invT?: number; fk?: (k: string) => string }) {
  const mx = Math.max(1, ...rows.map((r) => r.laba)), T = { qty: rows.reduce((a, r) => a + r.qty, 0), jual: rows.reduce((a, r) => a + r.jual, 0), hpp: rows.reduce((a, r) => a + r.hpp, 0) };
  return (
    <div className="panel" style={{ padding: 0 }}><div className="scroll"><table className="tbl" style={{ minWidth: 700 }}>
      <thead><tr><th>{label}</th><th className="num">Invoice</th><th className="num">Jumlah terjual</th><th className="num">Pendapatan</th><th className="num">Total biaya</th><th className="num">Laba kotor</th><th className="num">Margin</th><th style={{ width: 110 }} /></tr></thead>
      <tbody>
        {rows.map((r) => <tr key={r.k}><td><b>{fk ? fk(r.k) : r.k}</b></td><td className="num">{r.n}</td><td className="num">{n0(r.qty)}</td><td className="num">{rp(r.jual)}</td><td className="num">{rp(r.hpp)}</td><td className="num"><Lc v={r.laba} /></td><td className="num">{mg(r.laba, r.jual)}</td><td><div className="mbar"><i style={{ width: `${Math.max(2, (Math.max(0, r.laba) / mx) * 100)}%` }} /></div></td></tr>)}
        {rows.length === 0 && <tr><td colSpan={8} className="muted" style={{ textAlign: 'center', padding: 22 }}>Tidak ada penjualan pada periode ini.</td></tr>}
      </tbody>
      {rows.length > 0 && <tfoot><tr><td><b>Total</b></td><td className="num">{invT ?? ''}</td><td className="num">{n0(T.qty)}</td><td className="num">{rp(T.jual)}</td><td className="num">{rp(T.hpp)}</td><td className="num"><Lc v={T.jual - T.hpp} /></td><td className="num">{mg(T.jual - T.hpp, T.jual)}</td><td /></tr></tfoot>}
    </table></div></div>
  );
}
const Split = ({ rs, kf, label, fk, sort }: { rs: L[]; kf: (r: L) => string; label: string; fk?: (k: string) => string; sort?: (a: Agg[]) => Agg[] }) => (
  <>{SEGS.map((sg) => { const x = rs.filter((r) => r.seg === sg); const a = agg(x, kf); return <div key={sg}><h2 className="h3s" style={{ margin: '14px 0 6px' }}>{SEGN[sg]}</h2><Ltbl rows={sort ? sort(a) : a.sort((p, q) => q.laba - p.laba)} label={label} invT={sm(x).n} fk={fk} /></div>; })}</>
);
const Mcard = ({ l, v, s }: { l: string; v: React.ReactNode; s?: string }) => <div className="mcard"><span>{l}</span><b>{v}</b>{s && <span>{s}</span>}</div>;

export default function LabaPage() {
  const { me } = useSession();
  const short = (id: string) => (me.branches.find((b) => b.id === id)?.name ?? '-').replace('2M Sembako - ', '');
  const today = iso(new Date());
  const [d1, setD1] = useState(`${today.slice(0, 8)}01`); const [d2, setD2] = useState(today);
  const [cab, setCab] = useCab(); const [tab, setTab] = useState('ringkas');
  const [grp, setGrp] = useState('kat'); const [lmin, setLmin] = useState('5'); const [lq, setLq] = useState(''); const [lseg, setLseg] = useState(''); const [lprod, setLprod] = useState('');
  const [d, setD] = useState<D | null>(null); const [prev, setPrev] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const [exps, setExps] = useState<{ id: string; date: string; branchId: string; category: string; note: string; amount: number; source: string }[]>([]);
  const [a, b] = d1 <= d2 ? [d1, d2] : [d2, d1];
  const q = (x: string, y: string) => `from=${encodeURIComponent(new Date(`${x}T00:00:00+07:00`).toISOString())}&to=${encodeURIComponent(new Date(`${y}T23:59:59+07:00`).toISOString())}${cab ? `&branchId=${cab}` : ''}`;
  const load = useCallback(async () => {
    try {
      setD(await api<D>(`/reports/lines?${q(a, b)}`)); setErr('');
      void api<typeof exps>(`/finance/expenses-all?${q(a, b)}`).then(setExps).catch(() => setExps([]));
      const n = days(a, b).length, p = await api<D>(`/reports/lines?${q(add(a, -n), add(a, -1))}`);
      const j = p.rows.reduce((s, r) => s + r.jual - r.hpp, 0) + p.adj.reduce((s, r) => s + r.amount, 0);
      setPrev(j - Object.values(p.expenses).reduce((s, v) => s + v, 0) + p.urm);
    } catch (e) { setErr((e as Error).message); }
  }, [a, b, cab]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);

  const rs: L[] = useMemo(() => (d?.rows ?? []).map((r) => ({ ...r, tgl: iso(new Date(r.at)) })), [d]);
  const T = sm(rs), lab = T.jual - T.hpp;
  const pemb = (d?.adj ?? []).reduce((s, x) => s + x.amount, 0);
  const expTot = Object.values(d?.expenses ?? {}).reduce((s, v) => s + v, 0), urm = d?.urm ?? 0;
  const S = { jual: T.jual + pemb, hpp: T.hpp, kotor: T.jual + pemb - T.hpp }; const bersih = S.kotor - expTot + urm;
  const dl = days(a, b).slice(-45);
  const GRP: Record<string, [string, (r: L) => string]> = { kat: ['Kategori', (r) => r.kat], cabang: ['Cabang', (r) => short(r.branchId)], kasir: ['Kasir', (r) => r.kasir], pelanggan: ['Pelanggan', (r) => r.cust], channel: ['Channel', (r) => CH[r.ch] ?? r.ch], hari: ['Tanggal', (r) => r.tgl] };
  const prods = [...new Map(rs.map((r) => [r.pid, r.prod])).entries()].sort((x, y) => x[1].localeCompare(y[1]));
  const pk = lprod || prods[0]?.[0] || '';

  const exportTab = () => {
    const head = ['Kelompok', 'Invoice', 'Jumlah terjual', 'Pendapatan', 'Total biaya', 'Laba kotor', 'Margin'];
    const by = tab === 'produk' || tab === 'rendah' ? (r: L) => r.prod : tab === 'metode' ? (r: L) => r.m : tab === 'invoice' ? (r: L) => r.inv : tab === 'kat' ? GRP[grp][1] : (r: L) => `${SEGN[r.seg]} · ${r.m}`;
    const rows = tab === 'detail' ? rs.filter((r) => r.pid === pk).map((r) => [r.tgl, r.inv, SEGN[r.seg], r.cust, r.qty, r.jual, r.hpp, r.jual - r.hpp]) : agg(rs, by).map((o) => [o.k, o.n, o.qty, o.jual, o.hpp, o.laba, mg(o.laba, o.jual)]);
    exportCsv(`laporan-laba-${tab}-${a}_${b}`, tab === 'detail' ? ['Tanggal', 'Invoice', 'Tipe', 'Pelanggan', 'Qty', 'Pendapatan', 'Biaya', 'Laba kotor'] : head, rows);
  };

  let body: React.ReactNode = null;
  if (tab === 'ringkas') {
    const dj = dl.map((x) => sm(rs.filter((r) => r.tgl === x)));
    body = <>
      <section className="panel"><h2 className="h3s">Pendapatan dan laba kotor per hari</h2><div className="row hint" style={{ gap: 14 }}><span><i className="dot" style={{ background: PAL[0] }} />Pendapatan</span><span><i className="dot" style={{ background: PAL[4] }} />Laba kotor</span></div><Bars series={[dj.map((x) => x.jual), dj.map((x) => (x.jual - x.hpp) * 8)]} labels={dl} colors={[PAL[0], PAL[4]]} /><p className="hint" style={{ margin: '4px 0 0' }}>Batang laba diperbesar 8x supaya terlihat.</p></section>
      <h2 className="h3s" style={{ margin: '6px 0 0' }}>Laba per Tipe Pembeli &amp; Metode Pembayaran</h2>
      <Ltbl rows={SEGS.flatMap((sg) => agg(rs.filter((r) => r.seg === sg), (r) => r.m).map((o) => ({ ...o, k: `${SEGN[sg]} · ${o.k}` })))} label="Tipe pembeli · metode" invT={T.n} />
    </>;
  } else if (tab === 'bersih') {
    const ex = Object.entries(d?.expenses ?? {}).sort((x, y) => y[1] - x[1]);
    const rowz: [string, number, 0 | 1 | 2][] = [['Penjualan (termasuk pembulatan)', S.jual, 0], ['HPP', -S.hpp, 0], ['Laba kotor', S.kotor, 1], ['Total pengeluaran', -expTot, 1], ...ex.map(([k, v]) => [k, -v, 2] as [string, number, 2]), ['URM (selisih modal)', urm, 0], ['Laba bersih', bersih, 1]];
    const mx = Math.max(1, ...rowz.map((r) => Math.abs(r[1])));
    body = <>
      <div className="grid2w">
        <div className="panel" style={{ padding: 0 }}><table className="tbl" style={{ minWidth: 0 }}><tbody>{rowz.map(([l, v, k]) => (
          <tr key={l} style={k === 2 ? { background: 'color-mix(in srgb, var(--canvas) 55%, transparent)' } : undefined}>
            <td style={k === 1 ? { fontWeight: 800 } : k === 2 ? { paddingLeft: 32, fontSize: 13, color: 'var(--ink-2)' } : undefined}>{k === 2 ? `· ${l}` : l}{l === 'Total pengeluaran' && !ex.length && <span className="hint"> · tidak ada pengeluaran di periode ini</span>}</td>
            <td className={`num ${v < 0 && k !== 0 ? 'minus' : ''}`} style={k === 1 ? { fontWeight: 800 } : k === 2 ? { fontSize: 13 } : undefined}>{v < 0 ? '−' : ''}{rp(Math.abs(v))}</td>
          </tr>))}</tbody></table></div>
        <section className="panel"><h2 className="h3s">Komponen laba bersih</h2><div className="hbars">{rowz.filter((r) => r[2] !== 2).map(([l, v]) => <div className="hb" key={l}><span>{l}</span><i style={{ width: `${Math.max(2, (Math.abs(v) / mx) * 100)}%`, ...(v < 0 ? { background: 'var(--accent)' } : {}) }} /><b>{rp(Math.abs(v))}</b></div>)}</div>
          <div className="preview-box" style={{ marginTop: 12 }}>
            <div className="row between"><span>Laba kotor</span><b>{rp(S.kotor)}</b></div>
            <div className="row between"><span>− Pengeluaran</span><b className="minus">{rp(expTot)}</b></div>
            <div className="row between"><span>{urm >= 0 ? '+' : '−'} URM</span><b>{rp(Math.abs(urm))}</b></div>
            <div className="row between" style={{ borderTop: '1px solid var(--line)', paddingTop: 6 }}><span>= Laba bersih</span><b style={{ fontSize: 16, color: bersih < 0 ? 'var(--accent)' : 'var(--success)' }}>{rpS(bersih)}</b></div>
          </div>
        </section>
      </div>
      <h2 className="h3s" style={{ margin: '6px 0 0' }}>Rincian pengeluaran · {rp(expTot)}</h2>
      <div className="panel" style={{ padding: 0 }}><div className="scroll"><table className="tbl" style={{ minWidth: 760 }}>
        <thead><tr><th>Tanggal</th><th>Cabang</th><th>Kategori</th><th>Keterangan</th><th>Sumber</th><th className="num">Nilai</th></tr></thead>
        <tbody>
          {exps.map((e) => <tr key={e.id}><td className="nw">{dateID(e.date)}</td><td>{short(e.branchId)}</td><td>{e.category}{e.source.startsWith('Otomatis') || e.source.startsWith('Kas laci') ? <> <span className="pill st-arc">Otomatis</span></> : null}</td><td>{e.note}</td><td>{e.source}</td><td className="num"><b>{rp(e.amount)}</b></td></tr>)}
          {exps.length === 0 && <tr><td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 24 }}>Tidak ada pengeluaran di periode ini. Catat di Administrasi → Data Pengeluaran.</td></tr>}
        </tbody>
        {exps.length > 0 && <tfoot><tr><td colSpan={5}><b>Total pengeluaran</b></td><td className="num"><b>{rp(exps.reduce((t, e) => t + e.amount, 0))}</b></td></tr></tfoot>}
      </table></div></div>
      <p className="hint">Laba kotor = penjualan − HPP. Laba Bersih = Laba Kotor − Pengeluaran + URM. Pengeluaran termasuk yang otomatis (Stok Tidak Layak Jual, kas keluar laci kasir) dan dihitung per cabang, jadi tidak dipisah Rekanan/Konsumen.{prev !== null && ` Pada periode sebelumnya: ${rpS(prev)}.`}</p>
    </>;
  } else if (tab === 'kat') {
    const g = GRP[grp];
    body = <>
      <div className="toolbar"><label className="hint" htmlFor="lgrp">Kelompokkan per</label><select className="sel" id="lgrp" value={grp} onChange={(e) => setGrp(e.target.value)}>{Object.entries(GRP).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select></div>
      <div className="grid2w">
        <section className="panel"><h2 className="h3s">Kontribusi laba kotor per {g[0].toLowerCase()}</h2><Donut parts={agg(rs, g[1]).filter((o) => o.laba > 0).sort((x, y) => y.laba - x.laba).slice(0, 6).map((o) => [grp === 'hari' ? dateID(o.k) : o.k, o.laba])} /></section>
        <section className="panel"><h2 className="h3s">Pendapatan rekanan vs konsumen</h2><Donut parts={SEGS.map((sg) => [SEGN[sg], sm(rs.filter((r) => r.seg === sg)).jual])} /></section>
      </div>
      <Split rs={rs} kf={g[1]} label={g[0]} {...(grp === 'hari' ? { fk: dateID, sort: (x: Agg[]) => x.sort((p, q2) => q2.k.localeCompare(p.k)) } : {})} />
    </>;
  } else if (tab === 'tren') {
    const per = (x: string) => SEGS.map((sg) => sm(rs.filter((r) => r.tgl === x && r.seg === sg)));
    body = <>
      <section className="panel"><h2 className="h3s">Tren laba kotor harian</h2><div className="row hint" style={{ gap: 14 }}><span><i className="dot" style={{ background: PAL[0] }} />Laba kotor rekanan</span><span><i className="dot" style={{ background: PAL[3] }} />Laba kotor konsumen</span></div><Bars series={[dl.map((x) => { const y = per(x)[0]; return y.jual - y.hpp; }), dl.map((x) => { const y = per(x)[1]; return y.jual - y.hpp; })]} labels={dl} colors={[PAL[0], PAL[3]]} /></section>
      <div className="panel" style={{ padding: 0 }}><div className="scroll"><table className="tbl" style={{ minWidth: 720 }}><thead><tr><th>Tanggal</th><th className="num">Pendapatan rekanan</th><th className="num">Pendapatan konsumen</th><th className="num">Laba kotor rekanan</th><th className="num">Laba kotor konsumen</th><th className="num">Total laba kotor</th></tr></thead>
        <tbody>{[...dl].reverse().map((x) => { const [r1, c1] = per(x); return <tr key={x}><td>{dateID(x)}</td><td className="num">{rp(r1.jual)}</td><td className="num">{rp(c1.jual)}</td><td className="num">{rpS(r1.jual - r1.hpp)}</td><td className="num">{rpS(c1.jual - c1.hpp)}</td><td className="num"><b>{rpS(r1.jual - r1.hpp + c1.jual - c1.hpp)}</b></td></tr>; })}</tbody></table></div></div>
    </>;
  } else if (tab === 'rendah') {
    const mn = Number(lmin.replace(',', '.')) || 0;
    body = <>
      <div className="toolbar"><label className="hint" htmlFor="lmin">Margin di bawah (%)</label><input className="sel" id="lmin" inputMode="decimal" value={lmin} onChange={(e) => setLmin(e.target.value)} style={{ width: 90 }} /><span className="hint">Kandidat untuk naikkan harga atau cari modal lebih murah.</span></div>
      {SEGS.map((sg) => <div key={sg}><h2 className="h3s" style={{ margin: '14px 0 6px' }}>{SEGN[sg]}</h2><Ltbl rows={agg(rs.filter((r) => r.seg === sg), (r) => r.prod).filter((o) => o.jual && (o.laba / o.jual) * 100 < mn).sort((x, y) => x.laba / x.jual - y.laba / y.jual)} label="Produk" /></div>)}
    </>;
  } else if (tab === 'produk') {
    const top = agg(rs, (r) => r.prod).sort((x, y) => y.laba - x.laba).slice(0, 10), mx = Math.max(1, ...top.map((o) => o.laba));
    body = <><section className="panel"><h2 className="h3s">10 produk dengan laba kotor terbesar</h2><div className="hbars">{top.map((o) => <div className="hb" key={o.k}><span>{o.k}</span><i style={{ width: `${Math.max(2, (o.laba / mx) * 100)}%` }} /><b>{rp(o.laba)}</b></div>)}</div></section><Split rs={rs} kf={(r) => r.prod} label="Produk" /></>;
  } else if (tab === 'metode') {
    body = <><section className="panel"><h2 className="h3s">Pendapatan per metode bayar</h2><Donut parts={agg(rs, (r) => r.m).sort((x, y) => y.jual - x.jual).map((o) => [o.k, o.jual])} /></section><Split rs={rs} kf={(r) => r.m} label="Metode pembayaran" /></>;
  } else if (tab === 'invoice') {
    const first = new Map(rs.map((r) => [r.inv, r]));
    const inv = agg(rs.filter((r) => !lseg || r.seg === lseg), (r) => r.inv).map((o) => ({ ...o, t: first.get(o.k)! })).filter((o) => !lq || `${o.k} ${o.t.cust}`.toLowerCase().includes(lq.toLowerCase())).sort((x, y) => +new Date(y.t.at) - +new Date(x.t.at));
    body = <>
      <div className="toolbar"><label className="sr" htmlFor="lseg2">Tipe</label><select className="sel" id="lseg2" value={lseg} onChange={(e) => setLseg(e.target.value)}><option value="">Semua tipe</option><option value="rekan">Rekanan</option><option value="konsumen">Konsumen</option></select><label className="sr" htmlFor="lq2">Cari</label><input className="sel" id="lq2" placeholder="Cari invoice / pelanggan" value={lq} onChange={(e) => setLq(e.target.value)} style={{ minWidth: 220 }} /></div>
      <div className="panel" style={{ padding: 0 }}><div className="scroll"><table className="tbl" style={{ minWidth: 860 }}><thead><tr><th>Invoice</th><th>Tanggal</th><th>Tipe</th><th>Pelanggan</th><th>Kasir</th><th className="num">Pendapatan</th><th className="num">Biaya</th><th className="num">Laba kotor</th><th className="num">Margin</th></tr></thead>
        <tbody>{inv.slice(0, 100).map((o) => <tr key={o.k}><td>{o.k}</td><td>{dateID(o.t.tgl)}</td><td>{SEGN[o.t.seg]}</td><td>{o.t.cust}</td><td>{o.t.kasir}</td><td className="num">{rp(o.jual)}</td><td className="num">{rp(o.hpp)}</td><td className="num"><Lc v={o.laba} /></td><td className="num">{mg(o.laba, o.jual)}</td></tr>)}
          {inv.length === 0 && <tr><td colSpan={9} className="muted" style={{ textAlign: 'center', padding: 22 }}>Tidak ada invoice.</td></tr>}</tbody></table></div></div>
      {inv.length > 100 && <p className="hint">Menampilkan 100 terbaru dari {inv.length} invoice.</p>}
    </>;
  } else {
    const x = rs.filter((r) => r.pid === pk).sort((p, q2) => +new Date(q2.at) - +new Date(p.at)), t = sm(x);
    body = <>
      <div className="toolbar"><label className="hint" htmlFor="lprod">Produk</label><select className="sel" id="lprod" value={pk} onChange={(e) => setLprod(e.target.value)}>{prods.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select><span className="hint">{n0(t.qty)} terjual · laba {rp(t.jual - t.hpp)} · margin {mg(t.jual - t.hpp, t.jual)}</span></div>
      <div className="panel" style={{ padding: 0 }}><div className="scroll"><table className="tbl" style={{ minWidth: 760 }}><thead><tr><th>Tanggal</th><th>Invoice</th><th>Tipe</th><th>Pelanggan</th><th className="num">Qty (satuan dasar)</th><th className="num">Pendapatan</th><th className="num">Biaya</th><th className="num">Laba kotor</th></tr></thead>
        <tbody>{x.slice(0, 100).map((r, i) => <tr key={`${r.inv}-${i}`}><td>{dateID(r.tgl)}</td><td>{r.inv}</td><td>{SEGN[r.seg]}</td><td>{r.cust}</td><td className="num">{n0(r.qty)}</td><td className="num">{rp(r.jual)}</td><td className="num">{rp(r.hpp)}</td><td className="num"><Lc v={r.jual - r.hpp} /></td></tr>)}
          {x.length === 0 && <tr><td colSpan={8} className="muted" style={{ textAlign: 'center', padding: 22 }}>Produk ini belum terjual pada periode ini.</td></tr>}</tbody></table></div></div>
    </>;
  }

  return (
    <>
      <div><h1 className="h1">Laporan Laba</h1><p className="muted" style={{ margin: '4px 0 0', maxWidth: 780 }}>Laba kotor (penjualan dikurangi HPP) dan laba bersih, dipisah antara rekanan dan konsumen. Void tidak dihitung, retur mengurangi penjualan.</p></div>
      <section className="panel"><b>Filter Laporan</b>
        <div className="toolbar" style={{ marginTop: 10 }}>
          {me.branches.length > 1 && <><label className="sr" htmlFor="pcab2">Cabang</label><select className="sel" id="pcab2" value={cab} onChange={(e) => setCab(e.target.value)}><option value="">Semua cabang</option>{me.branches.map((x) => <option key={x.id} value={x.id}>{x.name.replace('2M Sembako - ', '')}</option>)}</select></>}
          <label className="hint" htmlFor="ld1">Tanggal mulai</label><input className="sel" type="date" id="ld1" value={d1} onChange={(e) => setD1(e.target.value || today)} />
          <label className="hint" htmlFor="ld2">Tanggal akhir</label><input className="sel" type="date" id="ld2" value={d2} onChange={(e) => setD2(e.target.value || today)} />
          <div className="segs" role="group" aria-label="Rentang cepat">{[['1', 'Hari ini'], ['7', '7 Hari'], ['30', '30 Hari'], ['90', '90 Hari']].map(([k, l]) => <button key={k} onClick={() => { setD2(today); setD1(add(today, -(Number(k) - 1))); }}>{l}</button>)}</div>
          <button className="ibtn" onClick={() => void load()} aria-label="Segarkan" title="Segarkan"><I n="refresh" /></button>
          <div style={{ flex: 1 }} />
          <button className="btn withic" onClick={exportTab}><I n="download" />Export Excel</button>
        </div>
      </section>
      {err && <p className="alert" role="alert">{err}</p>}
      <div className="segs" role="tablist" style={{ flexWrap: 'wrap', alignSelf: 'flex-start' }}>{LTABS.map(([k, l]) => <button key={k} role="tab" aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
      <div className="cards5">
        <Mcard l="Invoice" v={n0(T.n)} s={`${n0(T.qty)} item terjual`} />
        <Mcard l="Total pendapatan" v={rp(T.jual)} />
        <Mcard l="Total biaya (HPP)" v={rp(T.hpp)} />
        <Mcard l="Laba kotor" v={<i style={{ fontStyle: 'normal', color: 'var(--success)' }}>{rpS(lab)}</i>} s={`margin ${mg(lab, T.jual)}`} />
        <Mcard l="Laba bersih" v={<i style={{ fontStyle: 'normal', color: bersih < 0 ? 'var(--accent)' : 'var(--success)' }}>{rpS(bersih)}</i>} s={`laba kotor − pengeluaran ${rp(expTot)}${urm ? ` ${urm > 0 ? "+" : "−"} URM ${rp(Math.abs(urm))}` : ""}`} />
      </div>
      {tab !== 'detail' && <>
        <h2 className="h3s" style={{ margin: '6px 0 0' }}>Ringkasan per Tipe Pembeli</h2>
        <div className="grid2e">{SEGS.map((sg) => { const x = rs.filter((r) => r.seg === sg), t = sm(x), l = t.jual - t.hpp, mt = agg(x, (r) => r.m).sort((p, q2) => q2.jual - p.jual); return (
          <section className="panel" key={sg}>
            <div className="row between"><b>{SEGN[sg]}</b><span className={`pill ${l > 0 ? 'st-on' : 'st-red'}`}>{mg(l, t.jual)}</span></div>
            <div className="kv" style={{ marginTop: 8 }}><div><span>Pendapatan</span><b>{rp(t.jual)}</b></div><div><span>Laba kotor</span><Lc v={l} /></div><div><span>Kontribusi pendapatan</span><b>{mg(t.jual, T.jual)}</b></div></div>
            <div style={{ borderTop: '1px solid var(--line)', marginTop: 10, paddingTop: 8 }}><span className="hint">Per metode pembayaran</span>{mt.length ? mt.map((m) => <div className="row between" key={m.k} style={{ padding: '3px 0' }}><span>{m.k}</span><span>{rp(m.jual)} <span className="hint">· laba kotor {rp(m.laba)}</span></span></div>) : <div className="hint">Tidak ada penjualan pada periode ini</div>}</div>
            <div className="row between hint" style={{ borderTop: '1px solid var(--line)', marginTop: 8, paddingTop: 8 }}><span>Invoice: {t.n}</span><span>Jumlah terjual: {n0(t.qty)}</span></div>
          </section>); })}</div>
      </>}
      {body}
    </>
  );
}

'use client';
import { useCab } from '@/lib/branch-scope';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { IconChevron } from '@/components/icons';
import { Bars, Delta, Donut, PAL, usePeriodBar } from '@/components/charts';
import { H3, Cards } from '@/components/ui';
import { IChip } from '@/components/deco';
import { api } from '@/lib/api';
import { rp } from '@/lib/fmt';
import { useSession } from '@/lib/session';

interface Seg { omzet: number; labaKotor: number; trx: number }
interface Dash {
  omzet: number; omzetChange: number | null; trx: number; trxChange: number | null;
  labaKotor: number; labaKotorChange: number | null; labaBersih: number; labaBersihChange: number | null;
  konsumen: Seg; rekan: Seg;
  perDay: { date: string; omzet: number; kotor: number; bersih: number }[]; lowStock: number; poWaiting: number; methods: { method: string; amount: number }[];
  topProducts: { name: string; omzet: number; qty: number }[]; lowItems: { name: string; unit: string; onHand: number }[];
  piutang: { amount: number; count: number };
}
const MN: Record<string, string> = { TUNAI: 'Tunai', QRIS: 'QRIS', TRANSFER: 'Transfer', PIUTANG: 'Piutang' };

/** Kartu metrik gaya preview (mcard + delta + sub). */
function M({ l, v, sub, d, i = 0, neg }: { l: string; v: string; sub?: string; d?: number | null; i?: number; neg?: boolean }) {
  return (
    <div className="mcard hasic">
      <IChip label={l} i={i} />
      <span>{l}</span>
      <b>{neg ? <i className="minus" style={{ fontStyle: 'normal' }}>{v}</i> : v}</b>
      <div className="msub"><Delta pct={d} /> {sub}</div>
    </div>
  );
}

export default function DashboardPage() {
  const { me } = useSession();
  const [cab, setCab] = useCab();
  const cabSel = me.branches.length> 1 ? (
    <><label className="sr" htmlFor="pcab2">Cabang</label>
      <select className="sel" id="pcab2" value={cab} onChange={(e) => setCab(e.target.value)}>
        <option value="">Semua cabang</option>
        {me.branches.map((b) => <option key={b.id} value={b.id}>{b.name.replace('2M Sembako - ', '')}</option>)}
      </select></>
  ) : null;
  const { from, to, bar, label } = usePeriodBar(cabSel);
  const [d, setD] = useState<Dash | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    api<Dash>(`/reports/dashboard?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${cab ? `&branchId=${cab}` : ''}`).then((x) => { setD(x); setErr(''); }).catch((e: Error) => setErr(e.message));
  }, [from, to, cab]);

  const days = d?.perDay ?? [];
  const top = d?.topProducts ?? [], mx = top[0]?.omzet || 1;
  const cabName = cab ? me.branches.find((b) => b.id === cab)?.name.replace('2M Sembako - ', '') : 'semua cabang yang kamu akses';
  const attn: [string, number, string][] = [
    [`${d?.poWaiting ?? 0} PO menunggu persetujuan`, d?.poWaiting ?? 0, '/transaksi/po'],
    [`${d?.piutang.count ?? 0} piutang belum lunas (${rp(d?.piutang.amount ?? 0)})`, d?.piutang.count ?? 0, '/admin/piutang'],
    [`${d?.lowStock ?? 0} produk stok menipis`, d?.lowStock ?? 0, '/stok/barang'],
  ];

  return (
    <>
      <div><h1 className="h1">Dashboard</h1><p className="muted" style={{ margin: '4px 0 0' }}>Ringkasan {cabName}, {label}. Panah membandingkan dengan periode sebelumnya yang sama panjang.</p></div>
      {bar}
      {err && <p className="alert" role="alert">{err}</p>}
      <Cards>
        <M l="Penjualan" v={rp(d?.omzet ?? 0)} d={d?.omzetChange} />
        <M l="Transaksi" v={(d?.trx ?? 0).toLocaleString('id-ID')} d={d?.trxChange} />
        <M l="Laba kotor" v={rp(d?.labaKotor ?? 0)} d={d?.labaKotorChange} />
        <M l="Laba bersih" v={rp(d?.labaBersih ?? 0)} neg={(d?.labaBersih ?? 0) < 0} sub="setelah pengeluaran + URM" d={d?.labaBersihChange} />
        <M l="Stok menipis" v={(d?.lowStock ?? 0).toLocaleString('id-ID')} sub="produk di bawah minimum" />
        <M l="Piutang belum lunas" v={rp(d?.piutang.amount ?? 0)} sub={`${d?.piutang.count ?? 0} invoice`} />
      </Cards>
      <div className="grid2w">
        <section className="panel"><H3 i={0}>Penjualan per hari</H3><Bars series={[days.map((x) => x.omzet)]} labels={days.map((x) => x.date)} colors={[PAL[0]!]} /></section>
        <section className="panel"><H3 i={1}>Metode pembayaran</H3><Donut parts={(d?.methods ?? []).filter((m) => m.amount> 0).sort((a, b) => b.amount - a.amount).map((m) => [MN[m.method] ?? m.method, m.amount])} /><p className="hint" style={{ margin: '6px 0 0' }}>Komposisi pembayaran pada periode ini.</p></section>
      </div>
      <div className="grid2w">
        <section className="panel"><H3 i={2}>Laba per hari</H3>
          <div className="row hint" style={{ gap: 14 }}><span><i className="dot" style={{ background: PAL[0] }} />Laba kotor</span><span><i className="dot" style={{ background: PAL[3] }} />Laba bersih</span></div>
          <Bars series={[days.map((x) => x.kotor), days.map((x) => x.bersih)]} labels={days.map((x) => x.date)} colors={[PAL[0]!, PAL[3]!]} />
        </section>
        <section className="panel"><H3 i={3}>Produk terlaris</H3>
          <div className="hbars">{top.length ? top.map((t) => <div className="hb" key={t.name}><span>{t.name}</span><i style={{ width: `${Math.max(3, (t.omzet / mx) * 100)}%` }} /><b>{rp(t.omzet)}</b></div>) : <span className="muted">Belum ada penjualan.</span>}</div>
        </section>
      </div>
      <section className="panel"><H3 i={4}>Konsumen vs Rekan</H3>
        <div className="grid2e">
          {([['Konsumen', d?.konsumen], ['Rekan', d?.rekan]] as [string, Seg | undefined][]).map(([l, x]) => (
            <div className="kv" key={l}>
              <div><span>Penjualan {l.toLowerCase()}</span><b>{rp(x?.omzet ?? 0)}</b></div>
              <div><span>Laba kotor</span><b>{rp(x?.labaKotor ?? 0)}</b></div>
              <div><span>Margin · transaksi</span><b>{x?.omzet ? ((x.labaKotor / x.omzet) * 100).toFixed(1) : 0}% · {(x?.trx ?? 0).toLocaleString('id-ID')}</b></div>
            </div>
          ))}
        </div>
      </section>
      <div className="grid2w">
        <section className="panel">
          <div className="row between"><H3 i={5}>Stok menipis</H3><Link className="linkbtn" href="/stok/barang">Buka Overview</Link></div>
          {(d?.lowItems ?? []).length ? (d?.lowItems ?? []).slice(0, 6).map((x) => (
            <div key={x.name + x.onHand} className="row between" style={{ padding: '7px 0', borderTop: '1px solid var(--line)' }}><span>{x.name}</span><b className={x.onHand <= 0 ? 'minus' : ''}>{x.onHand.toLocaleString('id-ID')} {x.unit}</b></div>
          )) : <p className="muted" style={{ margin: '8px 0 0' }}>Semua stok aman.</p>}
        </section>
        <section className="panel"><H3 i={6}>Perlu perhatian</H3>
          {attn.map(([t, n, h]) => <Link key={h} href={h} className={`attn ${n ? 'on' : ''}`} style={{ textDecoration: 'none' }}><span>{t}</span><IconChevron /></Link>)}
        </section>
      </div>
    </>
  );
}

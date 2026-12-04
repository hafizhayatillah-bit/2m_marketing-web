'use client';

/* Laporan Pengeluaran — persis preview lapExpHTML: periode, 3 kartu (+delta), grafik per hari, matriks kategori × cabang. */
import { useEffect, useState } from 'react';
import { I } from '@/components/act';
import { Bars, Delta, PAL, usePeriodBar } from '@/components/charts';
import { api } from '@/lib/api';
import { exportCsv } from '@/lib/csv';
import { rp } from '@/lib/fmt';
import { useSession } from '@/lib/session';

interface E { id: string; date: string; branchId: string; category: string; amount: number }
const iso = (d: Date) => new Date(d.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
const add = (s: string, n: number) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export default function LapPengeluaranPage() {
  const { me } = useSession();
  const short = (id: string) => (me.branches.find((b) => b.id === id)?.name ?? '-').replace('2M Sembako - ', '');
  const [cur, setCur] = useState<E[]>([]); const [pt, setPt] = useState(0); const [err, setErr] = useState('');
  const { from, to, bar } = usePeriodBar(<><div style={{ flex: 1 }} /><button className="btn withic" onClick={() => exportCsv('laporan-pengeluaran', ['Kategori', ...cs.map(short), 'Total'], [...cats.map((k) => [k, ...cs.map((c) => cell(k, c)), sumK(k)]), ['Total', ...cs.map((c) => cur.filter((e) => e.branchId === c).reduce((s, e) => s + e.amount, 0)), tot]])}><I n="download" />Export Excel</button></>);
  const a = iso(new Date(from)), b = iso(new Date(to));
  const n = Math.max(1, Math.round((+new Date(to) - +new Date(from)) / 86_400_000));
  useEffect(() => {
    const u = (x: string, y: string) => `/finance/expenses-all?from=${encodeURIComponent(x)}&to=${encodeURIComponent(y)}`;
    api<E[]>(u(from, to)).then((r) => { setCur(r); setErr(''); }).catch((e: Error) => setErr(e.message));
    const pa = new Date(`${add(a, -n)}T00:00:00+07:00`).toISOString(), pb = new Date(`${add(a, -1)}T23:59:59+07:00`).toISOString();
    api<E[]>(u(pa, pb)).then((r) => setPt(r.reduce((s, e) => s + e.amount, 0))).catch(() => setPt(0));
  }, [from, to]); // eslint-disable-line react-hooks/exhaustive-deps
  const tot = cur.reduce((s, e) => s + e.amount, 0);
  const sumK = (k: string) => cur.filter((e) => e.category === k).reduce((s, e) => s + e.amount, 0);
  const cats = [...new Set(cur.map((e) => e.category))].sort((x, y) => sumK(y) - sumK(x));
  const cs = [...new Set(cur.map((e) => e.branchId))];
  const cell = (k: string, c: string) => cur.filter((e) => e.category === k && e.branchId === c).reduce((s, e) => s + e.amount, 0);
  const dl: string[] = []; for (let d = a; d <= b && dl.length < 400; d = add(d, 1)) dl.push(d);
  const dl31 = dl.slice(-31);
  return (
    <>
      <div><h1 className="h1">Laporan Pengeluaran</h1><p className="muted" style={{ margin: '4px 0 0', maxWidth: 780 }}>Rekap pengeluaran per kategori dan cabang, termasuk yang otomatis (stok tidak layak jual, kas keluar kasir). Rincian dan input ada di Data Pengeluaran.</p></div>
      {bar}
      {err && <p className="alert" role="alert">{err}</p>}
      <div className="cards5">
        <div className="mcard"><span>Total pengeluaran</span><b>{rp(tot)}</b><Delta pct={pt ? ((tot - pt) / pt) * 100 : null} /></div>
        <div className="mcard"><span>Rata-rata per hari</span><b>{rp(dl31.length ? tot / dl31.length : 0)}</b><span>{dl31.length} hari</span></div>
        <div className="mcard"><span>Kategori terbesar</span><b><i style={{ fontStyle: 'normal', fontSize: 16 }}>{cats[0] ?? '-'}</i></b></div>
      </div>
      <section className="panel"><h2 className="h3s">Pengeluaran per hari</h2><Bars series={[dl31.map((d) => cur.filter((e) => iso(new Date(e.date)) === d).reduce((s, e) => s + e.amount, 0))]} labels={dl31} colors={[PAL[2]]} /></section>
      <div className="panel" style={{ padding: 0 }}><div className="scroll"><table className="tbl" style={{ minWidth: 300 + cs.length * 110 }}>
        <thead><tr><th>Kategori</th>{cs.map((c) => <th key={c} className="num">{short(c)}</th>)}<th className="num">Total</th></tr></thead>
        <tbody>
          {cats.map((k) => <tr key={k}><td>{k}</td>{cs.map((c) => <td key={c} className="num">{cell(k, c) ? rp(cell(k, c)) : '-'}</td>)}<td className="num"><b>{rp(sumK(k))}</b></td></tr>)}
          {cats.length === 0 && <tr><td className="muted" style={{ textAlign: 'center', padding: 32 }} colSpan={9}>Tidak ada pengeluaran di periode ini.</td></tr>}
        </tbody>
        {cats.length > 0 && <tfoot><tr><td><b>Total</b></td>{cs.map((c) => <td key={c} className="num">{rp(cur.filter((e) => e.branchId === c).reduce((s, e) => s + e.amount, 0))}</td>)}<td className="num"><b>{rp(tot)}</b></td></tr></tfoot>}
      </table></div></div>
    </>
  );
}

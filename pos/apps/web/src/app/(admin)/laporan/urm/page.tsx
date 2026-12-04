'use client';
import { useCab } from '@/lib/branch-scope';

/* URM — persis preview urmHTML2: periode, cari, cabang, 4 kartu, grafik per hari (naik/turun), rincian per hari. */
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { I } from '@/components/act';
import { api } from '@/lib/api';
import { exportCsv } from '@/lib/csv';
import { dateID, rp } from '@/lib/fmt';
import { useSession } from '@/lib/session';
import { SearchBox } from '@/components/ui';

interface U { id: string; branchId: string; productId: string; name: string; poNumber: string; oldCost: number; newCost: number; stockOld: number; amount: number; createdAt: string }
const iso = (d: Date) => new Date(d.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
const add = (s: string, n: number) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const rpS = (v: number) => (v < 0 ? '−' : '') + rp(Math.abs(v));
const sg = (v: number) => (v >= 0 ? '+' : '');
const PER: [string, string][] = [['hari', 'Hari ini'], ['kemarin', 'Kemarin'], ['7', '7 hari'], ['bulan', 'Bulan ini'], ['semua', 'Semua'], ['custom', 'Pilih tanggal']];

export default function UrmPage() {
  const { me } = useSession();
  const router = useRouter();
  const short = (id: string) => (me.branches.find((b) => b.id === id)?.name ?? '-').replace('2M Sembako - ', '');
  const t = iso(new Date());
  const [per, setPer] = useState('bulan'); const [d1, setD1] = useState(add(t, -6)); const [d2, setD2] = useState(t);
  const [q, setQ] = useState(''); const [cab, setCab] = useCab();
  const [rows, setRows] = useState<U[]>([]); const [err, setErr] = useState('');
  const [a, b] = per === 'hari' ? [t, t] : per === 'kemarin' ? [add(t, -1), add(t, -1)] : per === '7' ? [add(t, -6), t] : per === 'bulan' ? [`${t.slice(0, 8)}01`, t] : per === 'semua' ? ['2000-01-01', t] : d1 <= d2 ? [d1, d2] : [d2, d1];
  useEffect(() => { api<{ rows: U[] }>(`/reports/urm?from=${encodeURIComponent(new Date(`${a}T00:00:00+07:00`).toISOString())}&to=${encodeURIComponent(new Date(`${b}T23:59:59+07:00`).toISOString())}${cab ? `&branchId=${cab}` : ''}`).then((r) => { setRows(r.rows); setErr(''); }).catch((e: Error) => setErr(e.message)); }, [a, b, cab]);
  const shown = rows.map((r) => ({ ...r, tgl: iso(new Date(r.createdAt)) })).filter((r) => !q || `${r.name} ${r.poNumber}`.toLowerCase().includes(q.toLowerCase())).sort((x, y) => y.tgl.localeCompare(x.tgl));
  const days = [...new Set(shown.map((r) => r.tgl))];
  const tot = shown.reduce((s, r) => s + r.amount, 0), naik = shown.filter((r) => r.amount > 0), turun = shown.filter((r) => r.amount < 0);
  const perD = days.map((d) => [d, shown.filter((r) => r.tgl === d).reduce((s, r) => s + r.amount, 0)] as [string, number]).reverse();
  const mx = Math.max(1, ...perD.map((x) => Math.abs(x[1]))), W = Math.max(320, perD.length * 70 + 20), H = 150, mid = H / 2;
  const first = per === 'semua' ? (shown.map((r) => r.tgl).sort()[0] ?? t) : a;

  return (
    <>
      <div className="row between"><div><h1 className="h1">URM</h1><p className="muted" style={{ margin: '4px 0 0', maxWidth: 780 }}>Untung/rugi modal. Saat barang PO masuk dengan modal berbeda, seluruh stok lama ikut modal baru: <b>URM = (modal baru − modal lama) × stok lama</b>. Rincian dikelompokkan per hari.</p></div></div>
      <div className="toolbar">
        <div className="segs" role="group" aria-label="Periode">{PER.map(([k, l]) => <button key={k} aria-pressed={per === k} onClick={() => setPer(k)}>{l}</button>)}</div>
        {per === 'custom' ? <><label className="sr" htmlFor="ud1">Dari</label><input className="sel" type="date" id="ud1" value={d1} onChange={(e) => setD1(e.target.value)} /><span className="muted">s/d</span><label className="sr" htmlFor="ud2">Sampai</label><input className="sel" type="date" id="ud2" value={d2} onChange={(e) => setD2(e.target.value)} /></> : <span className="hint">{dateID(first)} – {dateID(b)}</span>}
      </div>
      <div className="toolbar">
        <SearchBox value={q} onChange={setQ} placeholder="Produk atau No. PO…" />
        {me.branches.length > 1 && <><label className="sr" htmlFor="ucab2">Cabang</label><select className="sel" id="ucab2" value={cab} onChange={(e) => setCab(e.target.value)}><option value="">Semua cabang</option>{me.branches.map((x) => <option key={x.id} value={x.id}>{x.name.replace('2M Sembako - ', '')}</option>)}</select></>}
        <div style={{ flex: 1 }} />
        <button className="btn withic" onClick={() => exportCsv(`urm-${a}_${b}`, ['Tanggal', 'No. PO', 'Cabang', 'Produk', 'Modal lama', 'Modal baru', 'Selisih/unit', 'Stok lama', 'URM'], shown.map((r) => [r.tgl, r.poNumber, short(r.branchId), r.name, r.oldCost, r.newCost, r.newCost - r.oldCost, r.stockOld, r.amount]))}><I n="download" />Export Excel</button>
      </div>
      {err && <p className="alert" role="alert">{err}</p>}
      <div className="cards5">
        <div className="mcard"><span>Total URM periode ini</span><b className={tot >= 0 ? 'plus' : 'minus'}>{sg(tot)}{rpS(tot)}</b><span>{shown.length} perubahan modal · {days.length} hari</span></div>
        <div className="mcard"><span>Modal naik (untung)</span><b style={{ color: 'var(--success)' }}>+{rp(naik.reduce((s, r) => s + r.amount, 0))}</b><span>{naik.length} produk</span></div>
        <div className="mcard"><span>Modal turun (rugi)</span><b style={{ color: 'var(--accent)' }}>{rpS(turun.reduce((s, r) => s + r.amount, 0))}</b><span>{turun.length} produk</span></div>
        <div className="mcard"><span>Rata-rata per hari</span><b>{rpS(days.length ? Math.round(tot / days.length) : 0)}</b><span>Hari yang ada perubahan modal</span></div>
      </div>
      {perD.length > 0 && (
        <section className="panel"><h2>URM per hari</h2><div className="scroll">
          <svg viewBox={`0 0 ${W} ${H + 24}`} width={W} height={H + 24} style={{ display: 'block', marginTop: 8, maxWidth: 'none' }} role="img" aria-label="Grafik URM per hari">
            <line x1="0" x2={W} y1={mid} y2={mid} stroke="var(--line)" />
            {perD.map(([d, v], i) => { const h = Math.max(2, (Math.abs(v) / mx) * (mid - 14)), x = i * 70 + 20; return (
              <g key={d}><rect x={x} y={v >= 0 ? mid - h : mid} width="30" height={h} rx="4" fill={v >= 0 ? 'var(--success)' : 'var(--accent)'}><title>{dateID(d)}: {rpS(v)}</title></rect>
                <text x={x + 15} y={v >= 0 ? mid - h - 4 : mid + h + 12} textAnchor="middle" fontSize="10.5" fill="var(--ink-2)">{(v >= 0 ? '+' : '−') + Math.round(Math.abs(v) / 1000).toLocaleString('id-ID')}rb</text>
                <text x={x + 15} y={H + 18} textAnchor="middle" fontSize="11" fill="var(--muted)">{new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' }).format(new Date(`${d}T00:00:00`))}</text></g>); })}
          </svg>
        </div></section>
      )}
      <div className="panel" style={{ padding: 0 }}><div className="scroll"><table className="tbl" style={{ minWidth: 980 }}>
        <thead><tr><th>Tanggal</th><th>No. PO</th><th>Cabang</th><th>Produk</th><th className="num">Modal lama</th><th className="num">Modal baru</th><th className="num">Selisih / unit</th><th className="num">Stok lama</th><th className="num">URM</th></tr></thead>
        <tbody>
          {days.map((d) => { const rs = shown.filter((r) => r.tgl === d), s = rs.reduce((x, r) => x + r.amount, 0); return [
            <tr className="dayrow" key={d}><td colSpan={8}><b>{new Date(`${d}T00:00:00`).toLocaleDateString('id-ID', { weekday: 'long' })}, {dateID(d)}</b> <span className="muted">· {rs.length} perubahan</span></td><td className="num"><b className={s >= 0 ? 'plus' : 'minus'}>{sg(s)}{rpS(s)}</b></td></tr>,
            ...rs.map((r) => <tr key={r.id}><td className="muted nw">{dateID(r.tgl)}</td><td className="nw">{r.poNumber !== '-' ? <button className="linkbtn" style={{ padding: 0 }} onClick={() => router.push(`/transaksi/po?q=${encodeURIComponent(r.poNumber)}`)}>{r.poNumber}</button> : '-'}</td><td>{short(r.branchId)}</td><td>{r.name}</td><td className="num">{rp(r.oldCost)}</td><td className="num">{rp(r.newCost)}</td><td className="num">{sg(r.newCost - r.oldCost)}{rpS(r.newCost - r.oldCost)}</td><td className="num">{r.stockOld.toLocaleString('id-ID')}</td><td className="num"><b className={r.amount >= 0 ? 'plus' : 'minus'}>{sg(r.amount)}{rpS(r.amount)}</b></td></tr>)]; })}
          {shown.length === 0 && <tr><td colSpan={9} className="muted" style={{ textAlign: 'center', padding: 40 }}>Tidak ada perubahan modal di periode ini. Coba pilih periode lain.</td></tr>}
        </tbody>
        {shown.length > 0 && <tfoot><tr><td colSpan={8}><b>Total {shown.length} perubahan</b></td><td className="num"><b className={tot >= 0 ? 'plus' : 'minus'}>{sg(tot)}{rpS(tot)}</b></td></tr></tfoot>}
      </table></div></div>
    </>
  );
}

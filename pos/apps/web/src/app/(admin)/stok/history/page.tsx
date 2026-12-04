'use client';
import { usePager } from '@/components/pager';
import { useCab } from '@/lib/branch-scope';

import { Act, I } from '@/components/act';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { exportCsv } from '@/lib/csv';
import { rp } from '@/lib/fmt';
import { fmtQty, n0, type StockRow } from '@/lib/stock';
import { useSession } from '@/lib/session';
import { Msg } from '@/components/ui';

interface Mv { id: string; type: string; qty: number; balanceAfter: number; refType: string | null; refId: string | null; note: string | null; branchId: string; createdAt: string; reversed?: boolean }
const JENIS: Record<string, string> = { PEMBELIAN: 'PO diterima', PENJUALAN: 'Penjualan', RETUR_JUAL: 'Penjualan (retur)', TRANSFER_KELUAR: 'Transfer keluar', TRANSFER_MASUK: 'Transfer masuk', PENYESUAIAN: 'Penyesuaian', OPNAME: 'Penyesuaian (opname)', STOK_TIDAK_LAYAK: 'Penyesuaian (tidak layak jual)' };
const jenis = (m: Mv) => (m.type === 'PENYESUAIAN' ? (m.qty >= 0 ? 'Penyesuaian +' : 'Penyesuaian −') : JENIS[m.type] ?? m.type);

export default function HistoryPage() {
  const { me } = useSession();
  const sa = me.role === 'SUPERADMIN';
  const [cab, setCab] = useCab();
  const qb = cab || 'all';
  const [prods, setProds] = useState<StockRow[]>([]);
  const [pid, setPid] = useState('');
  const [hj, setHj] = useState('');
  const [rows, setRows] = useState<Mv[]>([]);
  const [msg, setMsg] = useState({ t: '', ok: false });
  useEffect(() => { const u = new URLSearchParams(window.location.search); const b = u.get('branchId'), p = u.get('productId'); if (b) setCab(b === 'all' ? '' : b); if (p) setPid(p); }, []);
  useEffect(() => { if (me.branches.length) api<StockRow[]>(`/stock?branchId=${qb}&q=`).then((r) => { setProds(r); setPid((x) => x || r[0]?.id || ''); }).catch(() => undefined); }, [qb]); // eslint-disable-line react-hooks/exhaustive-deps
  const load = useCallback(() => { if (pid) api<Mv[]>(`/stock/history?branchId=${qb}&productId=${pid}`).then(setRows).catch((e: Error) => setMsg({ t: e.message, ok: false })); }, [qb, pid]);
  useEffect(() => { load(); }, [load]);
  const p = prods.find((x) => x.id === pid);
  const bn = (id: string) => me.branches.find((b) => b.id === id)?.name.replace('2M Sembako - ', '') ?? id;
  // Semua cabang: saldo berjalan gabungan dihitung mundur dari total stok sekarang.
  const all = (() => { if (cab || !p) return rows; let bal = p.onHand; return rows.map((m) => { const r = { ...m, balanceAfter: bal }; bal -= m.qty; return r; }); })();
  const shown = all.filter((m) => !hj || jenis(m).startsWith(hj));
  const chrono = [...all].reverse();
  const W = 680, H = 150, maxv = Math.max(1, ...chrono.map((m) => m.balanceAfter)), X = (i: number) => 40 + (i * (W - 60)) / Math.max(1, chrono.length - 1), Y = (v: number) => H - 20 - (Math.max(0, v) / maxv) * (H - 40);
  const t = (s: string) => new Date(s).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const reverse = async (m: Mv) => { if (!window.confirm(`Batalkan penyesuaian ${m.refId ?? ''}? Stok dikembalikan ${m.qty >= 0 ? '−' : '+'}${n0(Math.abs(m.qty))}.`)) return; try { await api(`/stock/movements/${m.id}/reverse`, { method: 'POST' }); setMsg({ t: 'Penyesuaian dibatalkan', ok: true }); load(); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); } };
  const pg = usePager(shown, 'pergerakan');
  return (
    <>
      <div><h1 className="h1">History Barang</h1><p className="muted" style={{ margin: '4px 0 0' }}>Pergerakan stok seperti rekening koran dengan saldo berjalan. Klik referensi untuk membuka dokumennya.</p></div>
      <Msg text={msg.t} ok={msg.ok} />
      <div className="toolbar">
        <label className="sr" htmlFor="hc">Cabang</label><select className="sel" id="hc" value={cab} disabled={me.branches.length < 2} onChange={(e) => { setCab(e.target.value); setPid(''); }}>{me.branches.length > 1 && <option value="">Semua cabang</option>}{me.branches.map((b) => <option key={b.id} value={b.id}>{bn(b.id)}</option>)}</select>
        <label className="sr" htmlFor="hp">Produk</label><select className="sel" id="hp" value={pid} onChange={(e) => setPid(e.target.value)}>{prods.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <label className="sr" htmlFor="hj">Jenis</label><select className="sel" id="hj" value={hj} onChange={(e) => setHj(e.target.value)}><option value="">Semua jenis</option>{['Penjualan', 'PO diterima', 'Transfer', 'Penyesuaian'].map((j) => <option key={j}>{j}</option>)}</select>
        <div style={{ flex: 1 }} />
        <button className="btn withic" onClick={() => exportCsv(`history-${p?.code ?? 'barang'}`, ['Tanggal', 'Jenis', 'Referensi', 'Saldo awal', 'Perubahan', 'Saldo berjalan', 'Biaya satuan', 'Catatan'], shown.map((m) => [t(m.createdAt), jenis(m), m.refId ?? '', m.balanceAfter - m.qty, m.qty, m.balanceAfter, p?.modal ?? 0, m.note ?? '']))}><I n="download" />Export Excel</button>
      </div>
      {p && (
        <section className="panel">
          <div className="row between"><h2>Saldo {p.name} · {cab ? bn(cab) : 'Semua cabang'}</h2><span className="muted" style={{ fontSize: 13 }}>Saat ini {n0(p.onHand)} {p.baseUnit.toLowerCase()} ({fmtQty(p.units, p.onHand)})</span></div>
          <div className="scroll">
            <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', minWidth: 520, height: 'auto', display: 'block', marginTop: 8 }} role="img" aria-label={`Grafik saldo stok ${p.name}`}>
              <line x1="40" x2={W - 20} y1={H - 20} y2={H - 20} stroke="var(--line)" /><line x1="40" x2={W - 20} y1={Y(maxv)} y2={Y(maxv)} stroke="var(--line)" strokeDasharray="3 4" />
              <text x="34" y={Y(maxv) + 4} textAnchor="end" fontSize="11" fill="var(--muted)">{n0(maxv)}</text><text x="34" y={H - 16} textAnchor="end" fontSize="11" fill="var(--muted)">0</text>
              {chrono.length > 1 && <polyline fill="none" stroke="var(--brand)" strokeWidth="2" points={chrono.map((m, i) => `${X(i)},${Y(m.balanceAfter)}`).join(' ')} />}
              {chrono.map((m, i) => <circle key={m.id} cx={X(i)} cy={Y(m.balanceAfter)} r={i === chrono.length - 1 ? 4.5 : 3} fill={i === chrono.length - 1 ? 'var(--brand)' : 'var(--surface)'} stroke="var(--brand)" strokeWidth="1.5"><title>{`${t(m.createdAt)}: ${jenis(m)} → saldo ${n0(m.balanceAfter)}`}</title></circle>)}
            </svg>
          </div>
        </section>
      )}
      <div className="panel" style={{ padding: 0 }}><div className="scroll">
        <table className="tbl" style={{ minWidth: 900 }}>
          <thead><tr><th>Tanggal</th><th>Jenis</th><th>Referensi</th><th className="num">Saldo awal</th><th className="num">Perubahan</th><th className="num">Saldo berjalan</th><th className="num">Biaya satuan</th><th>Catatan</th><th className="act"><span className="sr">Aksi</span></th></tr></thead>
          <tbody>
            {pg.rows.map((m) => (
              <tr key={m.id}>
                <td style={{ whiteSpace: 'nowrap' }}>{t(m.createdAt)}</td>
                <td><span className="pill" style={{ background: m.qty >= 0 ? 'var(--success-50)' : 'var(--accent-50)', color: m.qty >= 0 ? 'var(--success)' : 'var(--accent)' }}>{jenis(m)}</span></td>
                <td>{m.refId ?? '-'}</td><td className="num">{n0(m.balanceAfter - m.qty)}</td>
                <td className="num"><span className={m.qty >= 0 ? 'plus' : 'minus'}>{m.qty >= 0 ? '+' : ''}{n0(m.qty)}</span></td>
                <td className="num"><b>{n0(m.balanceAfter)}</b></td><td className="num">{rp(p?.modal ?? 0)}</td>
                <td style={{ fontSize: 12.5 }}>{!cab && <><b>{bn(m.branchId)}</b><br /></>}{m.note ?? ''}{m.reversed && <><br /><span className="pill st-off">Dibatalkan</span></>}</td>
                <td className="act">{sa && ['PENYESUAIAN', 'STOK_TIDAK_LAYAK'].includes(m.type) && !m.reversed && !(m.refId ?? '').endsWith('-BATAL') && <Act label="Batalkan penyesuaian" onClick={() => void reverse(m)} />}</td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={9} className="muted" style={{ textAlign: 'center', padding: 30 }}>Tidak ada pergerakan.</td></tr>}
          </tbody>
        </table>
      </div>{pg.bar}<div className="tblfoot"><span>{shown.length} baris</span><span>Maksimal 200 pergerakan terbaru</span></div></div>
    </>
  );
}

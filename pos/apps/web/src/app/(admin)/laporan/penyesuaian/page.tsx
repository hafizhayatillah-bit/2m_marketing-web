'use client';
import { usePager } from '@/components/pager';
import { useCab } from '@/lib/branch-scope';

/* Laporan Penyesuaian Stok — persis preview lapAdjHTML (Superadmin): cabang, alasan, 3 kartu, tabel 80 terbaru. */
import { useEffect, useState } from 'react';
import { I } from '@/components/act';
import { api } from '@/lib/api';
import { exportCsv } from '@/lib/csv';
import { rp } from '@/lib/fmt';
import { useSession } from '@/lib/session';

interface A { id: string; branchId: string; name: string; qty: number; value: number; reason: string; note: string | null; refId: string | null; type: string; reversed: boolean; createdAt: string }
const when = (d: string) => new Date(d).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function LapPenyesuaianPage() {
  const { me } = useSession();
  const short = (id: string) => (me.branches.find((b) => b.id === id)?.name ?? '-').replace('2M Sembako - ', '');
  const [all, setAll] = useState<A[]>([]); const [cab, setCab] = useCab(); const [al, setAl] = useState(''); const [err, setErr] = useState('');
  useEffect(() => { api<A[]>(`/reports/adjustments?from=2000-01-01T00:00:00Z&to=${encodeURIComponent(new Date().toISOString())}${cab ? `&branchId=${cab}` : ''}`).then((r) => { setAll(r); setErr(''); }).catch((e: Error) => setErr(e.message)); }, [cab]);
  const rows = all.filter((r) => !r.reversed && (!al || r.reason === al));
  const plus = rows.filter((r) => r.qty > 0), minus = rows.filter((r) => r.qty < 0), reasons = [...new Set(all.map((r) => r.reason))];
  const pg = usePager(rows, 'penyesuaian');
  return (
    <>
      <div><h1 className="h1">Laporan Penyesuaian Stok</h1><p className="muted" style={{ margin: '4px 0 0', maxWidth: 780 }}>Semua koreksi stok manual, massal, dan hasil stok opname. Hanya Superadmin yang bisa membuat penyesuaian; yang berkurang karena rusak, kedaluwarsa, atau hilang otomatis menjadi pengeluaran.</p></div>
      <div className="toolbar">
        {me.branches.length > 1 && <><label className="sr" htmlFor="pcab2">Cabang</label><select className="sel" id="pcab2" value={cab} onChange={(e) => setCab(e.target.value)}><option value="">Semua cabang</option>{me.branches.map((x) => <option key={x.id} value={x.id}>{x.name.replace('2M Sembako - ', '')}</option>)}</select></>}
        <label className="sr" htmlFor="aal">Alasan</label><select className="sel" id="aal" value={al} onChange={(e) => setAl(e.target.value)}><option value="">Semua alasan</option>{reasons.map((r) => <option key={r}>{r}</option>)}</select>
        <div style={{ flex: 1 }} />
        <button className="btn withic" onClick={() => exportCsv('penyesuaian-stok', ['Waktu', 'Cabang', 'Produk', 'Alasan', 'Qty', 'Nilai', 'Referensi'], rows.map((r) => [when(r.createdAt), short(r.branchId), r.name, r.note ?? '-', r.qty, r.value, r.refId ?? '']))}><I n="download" />Export Excel</button>
      </div>
      {err && <p className="alert" role="alert">{err}</p>}
      <div className="cards5">
        <div className="mcard"><span>Penyesuaian</span><b>{rows.length.toLocaleString('id-ID')}</b><span>catatan</span></div>
        <div className="mcard"><span>Stok bertambah</span><b>{rp(plus.reduce((s, r) => s + r.value, 0))}</b><span>{plus.length} catatan</span></div>
        <div className="mcard"><span>Stok berkurang</span><b><i className="minus" style={{ fontStyle: 'normal' }}>{rp(minus.reduce((s, r) => s + r.value, 0))}</i></b><span>{minus.length} catatan</span></div>
      </div>
      <div className="panel" style={{ padding: 0 }}><div className="scroll"><table className="tbl" style={{ minWidth: 820 }}>
        <thead><tr><th>Waktu</th><th>Cabang</th><th>Produk</th><th>Alasan</th><th className="num">Qty</th><th className="num">Nilai</th><th>Referensi</th></tr></thead>
        <tbody>
          {pg.rows.map((r) => <tr key={r.id}><td className="nw">{when(r.createdAt)}</td><td>{short(r.branchId)}</td><td>{r.name}</td><td>{r.note ?? '-'}</td><td className={`num ${r.qty < 0 ? 'minus' : ''}`}>{r.qty > 0 ? '+' : ''}{r.qty.toLocaleString('id-ID')}</td><td className="num">{rp(r.value)}</td><td>{r.refId ?? '-'}</td></tr>)}
          {rows.length === 0 && <tr><td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 32 }}>Belum ada penyesuaian.</td></tr>}
        </tbody>
      </table></div>{pg.bar}</div>
    </>
  );
}

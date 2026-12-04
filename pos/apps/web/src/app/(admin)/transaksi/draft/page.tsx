'use client';
import { usePager } from '@/components/pager';

import { Act, I } from '@/components/act';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { IconTrash } from '@/components/icons';
import { api } from '@/lib/api';
import { rp } from '@/lib/fmt';
import { useSession } from '@/lib/session';

interface Row { id: string; number: string; createdAt: string; expiresAt: string; branchId: string; terminal: string; cashierName: string; customer: { name: string } | null; cart: { p: { name: string }; unitName: string; qty: number }[]; total: number }

const hhmm = (s: string) => new Date(s).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

export default function DraftPage() {
  const { me } = useSession();
  const [rows, setRows] = useState<Row[]>([]);
  const [err, setErr] = useState('');
  const [now, setNow] = useState(Date.now());
  const load = useCallback(() => api<Row[]>('/sales/held').then(setRows).catch((e: Error) => setErr(e.message)), []);
  useEffect(() => { void load(); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [load]);
  const bname = (id: string) => me.branches.find((b) => b.id === id)?.name.replace('2M Sembako - ', '') ?? id;
  const ttl = (s: string) => { const ms = new Date(s).getTime() - now; if (ms <= 0) return null; const m = Math.floor(ms / 60000), d = Math.floor((ms % 60000) / 1000); return `${m}:${String(d).padStart(2, '0')}`; };
  const del = async (r: Row) => { if (!window.confirm(`Hapus ${r.number}? Kunci stok dilepas, barang kembali tersedia di semua channel.`)) return; try { await api(`/sales/held/${r.id}`, { method: 'DELETE' }); void load(); } catch (e) { setErr((e as Error).message); } };

  const pg = usePager(rows, 'draft');
  return (
    <>
      <div><h1 className="h1">Draft Invoice</h1><p className="muted" style={{ margin: '4px 0 0', maxWidth: 760 }}>Transaksi yang ditahan kasir (F9). Stoknya tetap dikunci sampai dilanjutkan, dihapus, atau lewat batas waktu. Keranjang pembeli online diproses lewat menu Pesanan Masuk.</p></div>
      {err && <p className="alert" role="alert">{err}</p>}
      <div className="panel" style={{ padding: 0 }}><div className="scroll">
        <table className="tbl" style={{ minWidth: 820 }}>
          <thead><tr><th>ID</th><th>Ditahan</th><th>Kasir</th><th>Cabang</th><th>Pelanggan</th><th>Barang</th><th className="num">Total</th><th>Sisa kunci</th><th className="act"><span className="sr">Aksi</span></th></tr></thead>
          <tbody>
            {pg.rows.map((r) => { const t = ttl(r.expiresAt); return (
              <tr key={r.id}>
                <td className="nw"><b>{r.number}</b></td><td>{hhmm(r.createdAt)}</td><td>{r.cashierName || '-'}</td><td>{bname(r.branchId)}</td><td>{r.customer?.name ?? 'Pelanggan umum'}</td>
                <td style={{ fontSize: 12.5 }}>{r.cart.map((l, i) => <div key={i}>{l.p.name} ×{l.qty} {l.unitName}</div>)}</td>
                <td className="num">{rp(r.total)}</td>
                <td>{t ? <span className={`ttl ${new Date(r.expiresAt).getTime() - now < 120000 ? 'soon' : ''}`}>{t}</span> : <span className="pill st-off">Kunci lepas</span>}</td>
                <td className="act"><Act label="Lanjutkan di kasir" onClick={() => { window.location.href = '/kasir'; }} /><button className="ibtn danger" onClick={() => void del(r)} aria-label="Hapus" title="Hapus"><IconTrash /></button></td>
              </tr>
            ); })}
            {rows.length === 0 && <tr><td colSpan={9} className="muted" style={{ textAlign: 'center', padding: 36 }}>Tidak ada transaksi yang ditahan. Tahan transaksi di kasir dengan F9.</td></tr>}
          </tbody>
        </table>
      </div>{pg.bar}</div>
    </>
  );
}

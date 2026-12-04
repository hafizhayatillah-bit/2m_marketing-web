'use client';

import { Act } from '@/components/act';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { fmtQty, type StockRow } from '@/lib/stock';
import { useSession } from '@/lib/session';
import { Drawer } from './ui';

export interface TrfDraft { id?: string; from: string; to: string; note?: string; rows: { productId: string; qty: number; u: number }[] }

/** Panel "Transfer stok antar cabang" (preview trfDrawerHTML). Superadmin: langsung disetujui & stok asal berkurang. */
export function TransferDrawer({ draft, onClose, onDone }: { draft: TrfDraft; onClose: () => void; onDone: (msg: string) => void }) {
  const { me } = useSession();
  const sa = me.role === 'SUPERADMIN';
  const [d, setD] = useState<TrfDraft>(draft);
  const [brs, setBrs] = useState<{ id: string; name: string }[]>(me.branches);
  const [stock, setStock] = useState<StockRow[]>([]);
  const [err, setErr] = useState('');
  useEffect(() => { api<{ id: string; name: string }[]>('/branches').then((b) => b.length && setBrs(b)).catch(() => undefined); }, []);
  useEffect(() => { if (d.from) api<StockRow[]>(`/stock?branchId=${d.from}&q=`).then(setStock).catch(() => setStock([])); }, [d.from]);
  const bn = (id: string) => brs.find((b) => b.id === id)?.name.replace('2M Sembako - ', '') ?? id;
  const p = (id: string) => stock.find((x) => x.id === id);
  const set = (i: number, patch: Partial<TrfDraft['rows'][number]>) => setD({ ...d, rows: d.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const save = async () => {
    setErr('');
    if (d.from === d.to) return setErr('Cabang asal dan tujuan harus berbeda');
    const lines = d.rows.map((r) => ({ productId: r.productId, qty: r.qty * (p(r.productId)?.units[r.u]?.conversion ?? 1) })).filter((l) => l.productId && l.qty > 0);
    if (!lines.length) return setErr('Isi minimal satu produk');
    for (const l of lines) { const x = p(l.productId); if (x && l.qty > x.available) return setErr(`Stok ${x.name} di ${bn(d.from)} tidak cukup`); }
    try {
      const body = { from: d.from, to: d.to, note: d.note || undefined, lines };
      const t = d.id ? await api<{ id: string }>(`/stock-flow/transfers/${d.id}`, { method: 'PATCH', json: body }) : await api<{ id: string }>('/stock-flow/transfers', { method: 'POST', json: body });
      if (sa) await api(`/stock-flow/transfers/${t.id}/approve`, { method: 'POST' });
      onDone(sa ? 'Transfer dibuat dan dikirim, stok asal berkurang' : d.id ? 'Transfer diperbarui' : 'Transfer diajukan, menunggu persetujuan Superadmin');
    } catch (e) { setErr((e as Error).message); }
  };
  return (
    <Drawer wide title="Transfer stok antar cabang" onClose={onClose} footer={<><span className="err" style={{ marginRight: 'auto' }}>{err}</span><button className="btn" onClick={onClose}>Batal</button><button className="btn btn-blue" onClick={() => void save()}>{sa ? 'Buat & kirim' : d.id ? 'Simpan' : 'Ajukan transfer'}</button></>}>
      <div className="grid2">
        <div className="fld"><label className="lbl" htmlFor="tf-a">Dari cabang</label><select className="inp" id="tf-a" value={d.from} onChange={(e) => setD({ ...d, from: e.target.value })}>{brs.map((b) => <option key={b.id} value={b.id}>{bn(b.id)}</option>)}</select></div>
        <div className="fld"><label className="lbl" htmlFor="tf-b">Ke cabang</label><select className="inp" id="tf-b" value={d.to} onChange={(e) => setD({ ...d, to: e.target.value })}>{brs.map((b) => <option key={b.id} value={b.id}>{bn(b.id)}</option>)}</select></div>
      </div>
      <div className="scroll panel" style={{ padding: 0 }}>
        <table className="tbl pricegrid" style={{ minWidth: 700 }}>
          <thead><tr><th>Produk</th><th className="num">Tersedia di asal</th><th className="num">Jumlah</th><th>Satuan</th><th /></tr></thead>
          <tbody>{d.rows.map((r, i) => { const x = p(r.productId); return (
            <tr key={i}>
              <td><select className="cellinp left" aria-label={`Produk baris ${i + 1}`} style={{ minWidth: 220 }} value={r.productId} onChange={(e) => set(i, { productId: e.target.value, u: 0 })}><option value="">Pilih produk…</option>{stock.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></td>
              <td className="num">{x ? fmtQty(x.units, x.available) : '-'}</td>
              <td className="num"><input className="cellinp" inputMode="numeric" aria-label={`Jumlah baris ${i + 1}`} value={r.qty || ''} onChange={(e) => set(i, { qty: Number(e.target.value.replace(/\D/g, '')) || 0 })} /></td>
              <td><select className="cellinp left" aria-label={`Satuan baris ${i + 1}`} value={r.u} onChange={(e) => set(i, { u: Number(e.target.value) })}>{(x?.units ?? [{ unitName: '-', conversion: 1 }]).map((u, j) => <option key={j} value={j}>{u.unitName}</option>)}</select></td>
              <td>{d.rows.length > 1 && <Act label="Hapus" onClick={() => setD({ ...d, rows: d.rows.filter((_, j) => j !== i) })} />}</td>
            </tr>
          ); })}</tbody>
        </table>
      </div>
      <button className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setD({ ...d, rows: [...d.rows, { productId: '', qty: 1, u: 0 }] })}>+ Tambah produk</button>
      <div className="fld"><label className="lbl" htmlFor="tf-c">Catatan</label><input className="inp" id="tf-c" value={d.note ?? ''} onChange={(e) => setD({ ...d, note: e.target.value })} /></div>
      <p className="hint" style={{ margin: 0 }}>{sa ? 'Dibuat Superadmin = langsung disetujui dan stok asal berkurang.' : 'Perlu persetujuan Superadmin. Stok asal berkurang saat disetujui, stok tujuan bertambah saat diterima.'}</p>
    </Drawer>
  );
}

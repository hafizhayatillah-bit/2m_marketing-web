'use client';

import { Act, I } from '@/components/act';
import { useCallback, useEffect, useState } from 'react';
import { IconEdit } from '@/components/icons';
import { api } from '@/lib/api';
import { exportCsv } from '@/lib/csv';
import { useShopEnabled } from '@/lib/shop';
import { FormDrawer, IconBtn, Msg, PageTitle, SearchBox, Switch, Table, useBranch } from '@/components/ui';

interface Row { id: string; code: string; name: string; baseUnit: string; available: number }
interface Cat { online?: boolean; kiosk?: boolean; title?: string; desc?: string }

export default function KatalogKioskPage() {
  const { branchId, picker } = useBranch();
  const shopOn = useShopEnabled(); // toko online bawaan mati bawaannya (WP-10): kolom dan aksi online disembunyikan
  // Saat toko online mati, hanya tampil/sembunyi di kiosk yang diubah; pilihan untuk toko online dibiarkan apa adanya.
  const tampil = (v: boolean): Cat => (shopOn ? { online: v, kiosk: v } : { kiosk: v });
  const [rows, setRows] = useState<Row[]>([]);
  const [cat, setCat] = useState<Record<string, Cat>>({});
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Row | null>(null);
  const [msg, setMsg] = useState({ t: '', ok: false });
  const load = useCallback(async () => {
    if (!branchId) return;
    try { const [r, c] = await Promise.all([api<Row[]>(`/stock?branchId=${branchId}&q=`), api<Record<string, Cat>>('/commerce/catalog')]); setRows(r); setCat(c); }
    catch (e) { setMsg({ t: (e as Error).message, ok: false }); }
  }, [branchId]);
  useEffect(() => { void load(); }, [load]);
  const set = async (pid: string, patch: Cat, t?: string) => {
    setCat((c) => ({ ...c, [pid]: { ...c[pid], ...patch } }));
    try { await api(`/commerce/catalog/${pid}`, { method: 'PATCH', json: patch }); if (t) setMsg({ t, ok: true }); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); void load(); }
  };
  const bulk = async (list: Row[], patch: Cat, t: string) => { for (const r of list) await set(r.id, patch); setMsg({ t, ok: true }); };
  const shown = rows.filter((r) => `${r.name} ${r.code} ${cat[r.id]?.title ?? ''}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageTitle title="Katalog Kiosk" desc={shopOn ? 'Atur produk mana yang tampil di toko online dan di kiosk. Stok, harga retail, dan harga grosir mengikuti Master Barang; stok yang terlihat pembeli online sudah dikurangi cadangan toko.' : 'Atur produk mana yang tampil di kiosk dan judul tampilannya. Stok dan harga retail mengikuti Master Barang.'} />
      <Msg text={msg.t} ok={msg.ok} />
      <div className="toolbar">
        {picker}
        <SearchBox value={q} onChange={setQ} placeholder="Cari nama atau kode" />
        <div style={{ flex: 1 }} />
        <button className="btn" onClick={() => void bulk(rows, tampil(true), 'Semua produk ditampilkan')}>Tampilkan semua</button>
        <button className="btn" onClick={() => void bulk(rows.filter((r) => r.available <= 0), tampil(false), 'Produk stok habis disembunyikan')}>Sembunyikan stok habis</button>
        <button className="btn withic" onClick={() => exportCsv(shopOn ? 'katalog-online' : 'katalog-kiosk', ['Kode', 'Produk', 'Judul tampil', 'Stok', ...(shopOn ? ['Toko online'] : []), 'Kiosk'], rows.map((r) => [r.code, r.name, cat[r.id]?.title ?? '', r.available, ...(shopOn ? [cat[r.id]?.online === false ? 'Tidak' : 'Ya'] : []), cat[r.id]?.kiosk === false ? 'Tidak' : 'Ya']))}><I n="download" />Export Excel</button>
      </div>
      <Table head={shopOn ? ['Produk', 'Stok tersedia', 'Toko online', 'Kiosk', ''] : ['Produk', 'Stok tersedia', 'Kiosk', '']} num={[1]} foot={<span>{shown.length} produk</span>}>
        {shown.map((r) => { const c = cat[r.id] ?? {}; return (
          <tr key={r.id}>
            <td><b>{c.title || r.name}</b>{c.title && <><br /><span className="hint">Master: {r.name}</span></>}<br /><span className="hint">{r.code}</span></td>
            <td className="num">{r.available <= 0 ? <span className="minus">Habis</span> : `${r.available.toLocaleString('id-ID')} ${r.baseUnit}`}</td>
            {shopOn && <td><Switch checked={c.online !== false} onChange={(v) => void set(r.id, { online: v }, `${r.name}: toko online ${v ? 'tampil' : 'disembunyikan'}`)} /></td>}
            <td><Switch checked={c.kiosk !== false} onChange={(v) => void set(r.id, { kiosk: v }, `${r.name}: kiosk ${v ? 'tampil' : 'disembunyikan'}`)} /></td>
            <td className="act"><IconBtn label="Ubah tampilan" onClick={() => setEdit(r)}><IconEdit /></IconBtn></td>
          </tr>
        ); })}
        {shown.length === 0 && <tr><td colSpan={shopOn ? 5 : 4} className="muted" style={{ textAlign: 'center', padding: 36 }}>Tidak ada produk.</td></tr>}
      </Table>
      {edit && (
        <FormDrawer title={`Ubah tampilan ${edit.name}`} onClose={() => setEdit(null)} initial={{ title: cat[edit.id]?.title ?? '', desc: cat[edit.id]?.desc ?? '' }}
          fields={[{ key: 'title', label: shopOn ? 'Judul di toko online' : 'Judul di kiosk', hint: 'Kosongkan untuk memakai nama dari Master Barang.' }, { key: 'desc', label: 'Deskripsi singkat' }]}
          onSave={async (v) => { await set(edit.id, { title: v.title ?? '', desc: v.desc ?? '' }, 'Tampilan produk diperbarui'); }} />
      )}
    </>
  );
}

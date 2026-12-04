'use client';
import { usePager } from '@/components/pager';

/* Data Cabang — persis preview crudHTML(ENT['admin-cabang']) + modal "Salin produk & harga". Lokasi & radius toko online ada di form. */
import { useCallback, useEffect, useState } from 'react';
import { Act, I } from '@/components/act';
import { api } from '@/lib/api';
import { exportCsv, pickCsv } from '@/lib/csv';
import { useSession } from '@/lib/session';
import { useShopEnabled } from '@/lib/shop';
import { Drawer, Modal, Msg, PageTitle, SearchBox, Switch } from '@/components/ui';

interface Br { id: string; code: string; name: string; type: string; address: string | null; phone: string | null; foundedAt: string | null; bankName: string | null; bankAccount: string | null; lat: number | null; lng: number | null; radiusKm: number; ecomEnabled: boolean; isActive: boolean }
const TYPE: Record<string, string> = { RETAIL: 'Retail', DISTRIBUTOR: 'Distributor', PABRIK: 'Pabrik' };
const short = (n: string) => n.replace(/^2M Sembako\s*-\s*/i, '');
type F = Record<string, string> & { ecom?: string };
const toF = (b?: Br): F => ({ code: b?.code ?? '', name: b ? short(b.name) : '', type: b?.type ?? 'RETAIL', phone: b?.phone ?? '', foundedAt: b?.foundedAt?.slice(0, 10) ?? '', bankName: b?.bankName ?? '', bankAccount: b?.bankAccount ?? '', address: b?.address ?? '', lat: b?.lat?.toString() ?? '', lng: b?.lng?.toString() ?? '', radiusKm: String(b?.radiusKm ?? 12), ecom: b && !b.ecomEnabled ? '0' : '1' });

export default function CabangPage() {
  const { me } = useSession();
  const sa = me.role === 'SUPERADMIN';
  const shopOn = useShopEnabled(); // lokasi/radius hanya untuk toko online bawaan, yang mati bawaannya (WP-10)
  const [rows, setRows] = useState<Br[]>([]);
  const [banks, setBanks] = useState<string[]>([]);
  const [q, setQ] = useState(''); const [st, setSt] = useState('aktif');
  const [form, setForm] = useState<null | { b?: Br; f: F }>(null);
  const [copy, setCopy] = useState<null | { from: string; to: string; prices: boolean; minmax: boolean }>(null);
  const [del, setDel] = useState<Br | null>(null);
  const [sync, setSync] = useState<null | { b: Br; d?: { overrides: number; products: number; rows: { productId: string; code: string; name: string; unitName: string; field: string; cabang: number; pusat: number }[] }; busy?: boolean }>(null);
  const openSync = (b: Br) => { setSync({ b }); void api<NonNullable<typeof sync>['d']>(`/branches/${b.id}/price-diff`).then((d) => setSync({ b, d })).catch((e: Error) => { setSync(null); setMsg({ t: e.message, ok: false }); }); };
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState({ t: '', ok: false });
  const load = useCallback(async () => setRows(await api<Br[]>('/branches')), []);
  useEffect(() => { void load(); api<{ name: string; isActive: boolean }[]>('/master/items?kind=BANK').then((r) => setBanks(r.filter((x) => x.isActive).map((x) => x.name))).catch(() => undefined); }, [load]);
  const run = async (fn: () => Promise<unknown>, t: string) => { try { const r = await fn(); setMsg({ t: typeof r === 'string' ? r : t, ok: true }); await load(); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); } };
  const body = (f: F) => ({ code: f.code, name: f.name, type: f.type, phone: f.phone || null, foundedAt: f.foundedAt || null, bankName: f.bankName || null, bankAccount: f.bankAccount || null, address: f.address || null });
  const save = async () => {
    if (!form) return; const f = form.f; setErr('');
    if (!f.code.trim() || !f.name.trim()) return setErr('Kode dan nama cabang wajib diisi');
    try {
      const b = form.b ? await api<Br>(`/branches/${form.b.id}`, { method: 'PATCH', json: body(f) }) : await api<Br>('/branches', { method: 'POST', json: body(f) });
      if (shopOn) await api(`/commerce/branches/${b.id}/geo`, { method: 'PATCH', json: { lat: f.lat === '' ? null : Number(f.lat), lng: f.lng === '' ? null : Number(f.lng), radiusKm: Number(f.radiusKm) || 12, ecomEnabled: f.ecom === '1' } });
      setForm(null); setMsg({ t: form.b ? 'Perubahan disimpan' : 'Cabang ditambahkan. Atur akses user di Data User.', ok: true }); await load();
    } catch (e) { setErr((e as Error).message); }
  };
  const shown = rows.filter((r) => (st === 'semua' || (st === 'aktif') === r.isActive) && `${r.code} ${r.name} ${r.address ?? ''} ${r.phone ?? ''}`.toLowerCase().includes(q.toLowerCase()));
  const set = (p: F) => form && setForm({ ...form, f: { ...form.f, ...p } });
  const fld = (k: string, l: string, o: { hint?: string; req?: boolean; mode?: 'numeric' | 'decimal' | 'tel'; type?: string } = {}) => (
    <div className="fld"><label className="lbl" htmlFor={`fd-${k}`}>{l}{o.req ? ' *' : ''}</label><input className="inp" id={`fd-${k}`} type={o.type ?? 'text'} inputMode={o.mode} readOnly={!sa} value={form?.f[k] ?? ''} onChange={(e) => set({ [k]: e.target.value })} />{o.hint && <span className="hint">{o.hint}</span>}</div>);
  const imp = async () => {
    const data = await pickCsv(); if (!data.length) return; let ok = 0; const bad: string[] = [];
    for (const r of data) {
      const type = Object.entries(TYPE).find(([, l]) => l.toLowerCase() === (r.tipe ?? 'retail').toLowerCase())?.[0];
      if (!type || !r.kode || !r.nama) { bad.push(r.kode || r.nama || '?'); continue; }
      try { await api('/branches', { method: 'POST', json: { code: r.kode, name: r.nama, type, phone: r.telepon || null, address: r.alamat || null } }); ok++; } catch { bad.push(r.kode); }
    }
    setMsg({ t: `${ok} cabang ditambahkan${bad.length ? `, ${bad.length} dilewati (kode/nama dobel atau tipe tidak dikenal)` : ''}`, ok: true }); await load();
  };

  const pg = usePager(shown, 'cabang');
  return (
    <>
      <PageTitle title="Data Cabang" desc="Retail, distributor, dan pabrik. Cabang baru bisa menyalin daftar produk dan harga dari cabang lain (stok tidak ikut)." action={sa ? undefined : <span className="ro">Hanya lihat · Kepala Cabang</span>} />
      <Msg text={msg.t} ok={msg.ok} />
      <div className="toolbar">
        <SearchBox value={q} onChange={setQ} placeholder="Cari kode, nama, alamat" />
        <label className="sr" htmlFor="fs">Status</label>
        <select className="sel" id="fs" value={st} onChange={(e) => setSt(e.target.value)}><option value="semua">Semua status</option><option value="aktif">Aktif</option><option value="arsip">Diarsipkan</option></select>
        <div style={{ flex: 1 }} />
        {sa && <button className="btn withic" onClick={() => void imp()}><I n="upload" />Import</button>}
        <button className="btn withic" onClick={() => exportCsv('data-cabang', ['kode', 'nama', 'tipe', 'telepon', 'didirikan', 'bank', 'rek_no', 'alamat', 'status'], shown.map((r) => [r.code, short(r.name), TYPE[r.type], r.phone ?? '', r.foundedAt?.slice(0, 10) ?? '', r.bankName ?? '', r.bankAccount ?? '', r.address ?? '', r.isActive ? 'aktif' : 'arsip']))}><I n="download" />Export Excel</button>
        {sa && rows.length > 1 && <button className="btn" onClick={() => setCopy({ from: rows[0].id, to: rows[1].id, prices: true, minmax: true })}>Salin produk &amp; harga</button>}
        {sa && <button className="btn btn-blue withic" onClick={() => { setErr(''); setForm({ f: toF() }); }}><I n="plus" />Tambah</button>}
      </div>
      <div className="panel" style={{ padding: 0 }}><div className="scroll"><table className="tbl">
        <thead><tr><th>Kode</th><th>Nama cabang</th><th>Tipe</th><th>Alamat</th><th>Telepon</th><th>Didirikan</th>{shopOn && <th>Toko online</th>}<th>Status</th><th className="act"><span className="sr">Aksi</span></th></tr></thead>
        <tbody>
          {pg.rows.map((r) => (
            <tr key={r.id}>
              <td>{r.code}</td><td><b>2M Sembako - {short(r.name)}</b></td>
              <td><span className="pill" style={{ background: r.type === 'RETAIL' ? 'var(--brand-50)' : 'var(--warning-50)', color: r.type === 'RETAIL' ? 'var(--brand)' : 'var(--warning)' }}>{TYPE[r.type]}</span></td>
              <td><span style={{ fontSize: 12.5 }}>{r.address ?? ''}</span></td><td>{r.phone ?? ''}</td><td>{r.foundedAt ? new Date(r.foundedAt).getFullYear() : ''}</td>
              {shopOn && <td>{r.ecomEnabled && r.lat != null ? <span className="pill st-on">{r.radiusKm} km</span> : <span className="pill st-off">Tidak</span>}</td>}
              <td><span className={`pill ${r.isActive ? 'st-on' : 'st-off'}`}>{r.isActive ? 'Aktif' : 'Diarsipkan'}</span></td>
              <td className="act">
                {sa && <Act label="Sinkron harga ke pusat" onClick={() => openSync(r)} />}
                <Act label={sa ? 'Ubah' : 'Lihat'} onClick={() => { setErr(''); setForm({ b: r, f: toF(r) }); }} />
                {sa && (r.isActive ? <Act label="Hapus" onClick={() => setDel(r)} /> : <Act label="Aktifkan" onClick={() => void run(() => api(`/branches/${r.id}`, { method: 'PATCH', json: { isActive: true } }), 'Cabang diaktifkan')} />)}
              </td>
            </tr>
          ))}
          {shown.length === 0 && <tr><td colSpan={shopOn ? 9 : 8} style={{ textAlign: 'center', padding: 40 }} className="muted">Tidak ada data yang cocok. Ubah pencarian atau filter.</td></tr>}
        </tbody></table></div>{pg.bar}
      </div>

      {form && (
        <Drawer wide title={form.b ? (sa ? 'Ubah data cabang' : 'Lihat data cabang') : 'Tambah data cabang'} onClose={() => setForm(null)}
          footer={<><span style={{ marginRight: 'auto' }} /><button className="btn" onClick={() => setForm(null)}>{sa ? 'Batal' : 'Tutup'}</button>{sa && <button className="btn btn-blue" onClick={save}>Simpan</button>}</>}>
          <div className="grid2">
            {fld('code', 'Kode cabang', { req: true, hint: 'Dipakai di nomor PO, invoice, dan transfer' })}
            {fld('name', 'Nama cabang', { req: true, hint: 'Tanpa awalan "2M Sembako -"' })}
            <div className="fld"><label className="lbl" htmlFor="fd-type">Tipe *</label><select className="inp" id="fd-type" disabled={!sa} value={form.f.type} onChange={(e) => set({ type: e.target.value })}>{Object.entries(TYPE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            {fld('phone', 'Telepon', { mode: 'tel' })}
            {fld('foundedAt', 'Didirikan', { type: 'date' })}
            <div className="fld"><label className="lbl" htmlFor="fd-bank">Bank</label><select className="inp" id="fd-bank" disabled={!sa} value={form.f.bankName} onChange={(e) => set({ bankName: e.target.value })}><option value="">Pilih…</option>{[...new Set([...banks, form.f.bankName].filter(Boolean))].map((b) => <option key={b}>{b}</option>)}</select></div>
            {fld('bankAccount', 'Nomor rekening', { mode: 'numeric' })}
            <div className="fld" style={{ gridColumn: '1/-1' }}><label className="lbl" htmlFor="fd-address">Alamat</label><textarea className="inp" id="fd-address" readOnly={!sa} value={form.f.address} onChange={(e) => set({ address: e.target.value })} /></div>
          </div>
          {shopOn && <>
          <h3 className="h3" style={{ margin: '6px 0 0' }}>Toko online</h3>
          <p className="hint" style={{ margin: 0 }}>Toko online memilih cabang terdekat yang lokasinya terisi dan pelanggan berada dalam radiusnya. Titik lokasi: buka Google Maps, klik kanan lokasi toko, salin angka lat, lng.</p>
          <div className="grid2">
            {fld('lat', 'Latitude', { mode: 'decimal' })}{fld('lng', 'Longitude', { mode: 'decimal' })}{fld('radiusKm', 'Radius layanan (km)', { mode: 'decimal' })}
            <div className="fld" style={{ justifyContent: 'flex-end' }}><Switch checked={form.f.ecom === '1'} disabled={!sa} onChange={(v) => set({ ecom: v ? '1' : '0' })} label="Melayani toko online" /></div>
          </div>
          </>}
          {err && <p role="alert" className="alert">{err}</p>}
        </Drawer>
      )}
      {copy && (
        <Modal title="Salin produk & harga antar cabang" onClose={() => setCopy(null)} footer={<><button className="btn" onClick={() => setCopy(null)}>Batal</button><button className="btn btn-blue" disabled={copy.from === copy.to || (!copy.prices && !copy.minmax)} onClick={() => { const c = copy; setCopy(null); void (async () => { try { const r = await api<{ prices: number; minmax: number }>('/branches/copy', { method: 'POST', json: c }); setMsg({ t: `Disalin: harga khusus ${r.prices} produk, min/max ${r.minmax} produk`, ok: true }); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); } })(); }}>Salin</button></>}>
          <div className="grid2">
            <div className="fld"><label className="lbl" htmlFor="sl-a">Dari cabang</label><select className="inp" id="sl-a" value={copy.from} onChange={(e) => setCopy({ ...copy, from: e.target.value })}>{rows.map((b) => <option key={b.id} value={b.id}>{short(b.name)}</option>)}</select></div>
            <div className="fld"><label className="lbl" htmlFor="sl-b">Ke cabang</label><select className="inp" id="sl-b" value={copy.to} onChange={(e) => setCopy({ ...copy, to: e.target.value })}>{rows.map((b) => <option key={b.id} value={b.id}>{short(b.name)}</option>)}</select></div>
          </div>
          <Switch checked={copy.prices} onChange={(v) => setCopy({ ...copy, prices: v })} label="Harga khusus cabang" />
          <Switch checked={copy.minmax} onChange={(v) => setCopy({ ...copy, minmax: v })} label="Level stok minimum & maksimum" />
          <p className="warnbox" style={{ margin: 0 }}>Stok tidak ikut disalin. Stok cabang tujuan tetap seperti sekarang.</p>
          {copy.from === copy.to && <span className="err">Cabang asal dan tujuan harus berbeda</span>}
        </Modal>
      )}
      {sync && (
        <Modal title={`Sinkron harga · ${short(sync.b.name)}`} width={760} onClose={() => setSync(null)}
          footer={<><button className="btn" style={{ marginRight: 'auto' }} onClick={() => setSync(null)}>Batal</button>
            {sync.d && sync.d.overrides === 0
              ? <button className="btn btn-blue" onClick={() => { setSync(null); setMsg({ t: `${short(sync.b.name)} sudah sama dengan pusat`, ok: true }); }}>Kembali ke Data Cabang</button>
              : <button className="btn btn-blue withic" disabled={!sync.d || sync.busy} onClick={() => { setSync({ ...sync, busy: true }); void api<{ removed: number }>(`/branches/${sync.b.id}/sync-prices`, { method: 'POST' }).then((r) => { setSync(null); setMsg({ t: `Sinkron selesai: ${short(sync.b.name)} sudah sama dengan pusat (${r.removed} harga khusus dihapus)`, ok: true }); void load(); window.scrollTo({ top: 0, behavior: 'smooth' }); }).catch((e: Error) => { setSync({ ...sync, busy: false }); setMsg({ t: e.message, ok: false }); }); }}><I n="refresh" />{sync.busy ? 'Menyinkron…' : 'Sinkronkan sekarang'}</button>}</>}>
          <p className="muted" style={{ margin: 0 }}>Nama, kode, satuan, dan harga barang di cabang ini disamakan dengan <b>Master Barang (pusat)</b>. Semua harga khusus cabang dihapus, jadi kasir, kiosk{shopOn ? ', dan toko online' : ''} cabang ini langsung memakai harga pusat. Stok tidak berubah.</p>
          {!sync.d ? <p className="muted">Memeriksa selisih harga…</p>
            : sync.d.overrides === 0 ? <div className="warnbox" style={{ background: 'var(--success-50)', color: 'var(--success)' }}>Cabang ini sudah sama persis dengan pusat. Tidak ada yang perlu disinkron.</div>
            : <>
              <div className="preview-box"><div className="row between"><span>Harga khusus cabang yang dihapus</span><b>{sync.d.overrides} baris</b></div><div className="row between"><span>Barang yang harganya berubah</span><b>{sync.d.products} barang</b></div></div>
              {sync.d.rows.length > 0 && <div className="panel" style={{ padding: 0, maxHeight: 320, overflow: 'auto' }}><table className="tbl" style={{ minWidth: 0 }}>
                <thead><tr><th>Barang</th><th>Satuan</th><th>Harga</th><th className="num">Cabang sekarang</th><th className="num">Jadi (pusat)</th></tr></thead>
                <tbody>{sync.d.rows.map((x, i) => <tr key={i}><td><b>{x.name}</b><br /><span className="hint">{x.code}</span></td><td>{x.unitName}</td><td>{x.field}</td><td className="num">{x.field === 'Min. grosir' ? x.cabang : `Rp${x.cabang.toLocaleString('id-ID')}`}</td><td className="num"><b>{x.field === 'Min. grosir' ? x.pusat : `Rp${x.pusat.toLocaleString('id-ID')}`}</b></td></tr>)}</tbody>
              </table></div>}
              {sync.d.rows.length === 0 && <p className="hint" style={{ margin: 0 }}>Harga khusus yang tersimpan nilainya sudah sama dengan pusat; sinkron hanya merapikan datanya.</p>}
            </>}
        </Modal>
      )}
      {del && (
        <Modal title={`Hapus ${short(del.name)}?`} width={460} onClose={() => setDel(null)} footer={<><button className="btn" onClick={() => setDel(null)} style={{ marginRight: 'auto' }}>Batal</button><button className="btn btn-danger" onClick={() => { const d = del; setDel(null); void run(async () => { const r = await api<{ archived?: boolean }>(`/branches/${d.id}/delete`, { method: 'POST' }); return r.archived ? 'Cabang sudah punya riwayat, jadi diarsipkan' : undefined; }, 'Cabang dihapus'); }}>Hapus</button></>}>
          <p className="muted" style={{ margin: 0 }}>Cabang yang sudah punya transaksi, stok, atau user diarsipkan supaya riwayatnya tetap utuh.</p>
        </Modal>
      )}
    </>
  );
}

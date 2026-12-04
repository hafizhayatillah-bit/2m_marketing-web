'use client';
import { editAllowed, useMenuAccess } from '@/lib/menu-access';
import { usePathname } from 'next/navigation';
import { usePager } from '@/components/pager';

import { Act, I } from '@/components/act';
import { useCallback, useEffect, useState } from 'react';
import { IconArchive, IconBox, IconEdit } from '@/components/icons';
import { api } from '@/lib/api';
import { rp, roundUp100, unitPrice, type Tier, type UnitRow } from '@/lib/fmt';
import { ImportExport } from '@/components/import-export';
import { Drawer, IconBtn, Msg, PageTitle, Pill, SearchBox, Switch, Table } from '@/components/ui';
import { useSession } from '@/lib/session';

interface Cat { id: string; name: string }
interface Sub { id: string; code: string; name: string; categoryId: string; isActive?: boolean }
interface UnitM { id: string; name: string; code: string }
type URow = UnitRow & { barcode?: string | null; rel?: 'big' | 'small'; n?: number };
/** Perbandingan satuan baris ini terhadap satuan baris pertama: lebih besar = isi n, lebih kecil = 1/n. */
const fac = (u: URow, i: number) => (i === 0 ? 1 : u.rel === 'small' ? 1 / Math.max(1, u.n ?? 1) : Math.max(1, u.n ?? u.conversion ?? 1));
interface Product { id: string; code: string; name: string; baseUnit: string; subCategoryId: string; isActive: boolean; barcode?: string | null; productType?: string; allowWarung?: boolean; description?: string | null; imageUrl?: string | null; units: URow[] }
type Ov = { unitName: string; priceRetail: number | null; priceWarung: number | null; priceRekan: number | null; grosirMinQty: number | null; priceGrosir: number | null };

const blank = (unitName = ''): URow => ({ unitName, conversion: 1, costPrice: 0, priceRetail: 0, priceWarung: 0, priceRekan: 0, grosirMinQty: 0, priceGrosir: 0, barcode: '' });
const num = (v: string) => Number(v.replace(/\D/g, '')) || 0;
const PF: [keyof Ov & keyof UnitRow, string][] = [['priceRetail', 'Harga Retail'], ['priceWarung', 'Harga Warung/Agen'], ['priceRekan', 'Harga Rekan'], ['grosirMinQty', 'Harga grosir: minimal beli'], ['priceGrosir', 'Harga grosir']];

/** Perkecil foto ke maks 800px JPEG supaya ringan disimpan. */
function shrink(file: File): Promise<string> {
  return new Promise((res, rej) => {
    if (file.size > 2 * 1024 * 1024) return rej(new Error('Foto maksimal 2 MB'));
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, 800 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.82)); };
    img.onerror = () => rej(new Error('File bukan gambar'));
    img.src = url;
  });
}

export default function BarangPage() {
  const { me } = useSession();
  // Superadmin, atau Kepala Cabang yang diberi izin Kelola di Akses Menu.
  const [macc] = useMenuAccess();
  const sa = editAllowed(me, macc, usePathname());
  const [rows, setRows] = useState<Product[]>([]);
  const [cats, setCats] = useState<Cat[]>([]);
  const [subs, setSubs] = useState<Sub[]>([]);
  const [units, setUnits] = useState<UnitM[]>([]);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState('');
  const [mode, setMode] = useState<'auto' | 'manual'>('auto');
  const [f, setF] = useState({ code: '', name: '', categoryId: '', subCategoryId: '', productType: 'RETAIL', allowWarung: true, description: '', imageUrl: '', isActive: true });
  const [us, setUs] = useState<URow[]>([blank()]);
  const [scope, setScope] = useState('pusat');
  const [ov, setOv] = useState<Record<string, Ov[]>>({});
  const [preview, setPreview] = useState('');
  const [sim, setSim] = useState({ tier: 'RETAIL' as Tier, u: 0, q: 1 });
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState({ t: '', ok: false });

  const load = useCallback(async () => setRows(await api<Product[]>(`/master/products?q=${encodeURIComponent(q)}`)), [q]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    void api<Cat[]>('/master/categories').then(setCats);
    void api<Sub[]>('/master/sub-categories').then(setSubs);
    void api<UnitM[]>('/master/units').then(setUnits);
  }, []);
  const base = us[0]?.unitName ?? '';
  useEffect(() => {
    if (!open || editId || mode !== 'auto' || !base) return setPreview('');
    const url = f.subCategoryId ? `/master/products/next-code?subCategoryId=${f.subCategoryId}&baseUnit=${encodeURIComponent(base)}` : f.categoryId ? `/master/products/next-code-cat?categoryId=${f.categoryId}&baseUnit=${encodeURIComponent(base)}` : '';
    if (!url) return setPreview('');
    api<{ code: string }>(url).then((r) => setPreview(r.code)).catch(() => setPreview(''));
  }, [open, editId, mode, f.categoryId, f.subCategoryId, base]);

  const setUnit = (i: number, patch: Partial<URow>) => setUs((a) => a.map((u, j) => (j === i ? { ...u, ...patch } : u)));
  const reset = (p?: Product) => {
    const sub = p ? subs.find((s) => s.id === p.subCategoryId) : undefined;
    setF({ code: p?.code ?? '', name: p?.name ?? '', categoryId: sub?.categoryId ?? cats[0]?.id ?? '', subCategoryId: p?.subCategoryId ?? '', productType: p?.productType ?? 'RETAIL', allowWarung: p?.allowWarung ?? true, description: p?.description ?? '', imageUrl: p?.imageUrl ?? '', isActive: p?.isActive ?? true });
    const sorted = p ? [...p.units].sort((a, b) => a.conversion - b.conversion) : [blank(units[0]?.name ?? '')];
    setUs(sorted.map((u, i) => ({ ...u, barcode: u.barcode ?? '', rel: 'big', n: i === 0 ? 1 : u.conversion }))); setScope('pusat'); setOv({}); setErr(''); setSim({ tier: 'RETAIL', u: 0, q: 1 });
  };
  const openNew = () => { setEditId(''); setMode('auto'); reset(); setOpen(true); };
  const openEdit = async (p0: Product) => { const p = await api<Product>(`/master/products/${p0.id}/detail`).catch(() => p0); setEditId(p.id); setMode('manual'); reset(p); setOpen(true); try { const o = await api<(Ov & { branchId: string })[]>(`/master/products/${p.id}/branch-prices`); const g: Record<string, Ov[]> = {}; for (const x of o) (g[x.branchId] ??= []).push(x); setOv(g); } catch { /* tanpa harga cabang */ } };
  const close = () => { setOpen(false); setEditId(''); };

  const save = async () => {
    setErr('');
    if (!f.name.trim()) return setErr('Nama produk wajib diisi');
    if (!base) return setErr('Pilih satuan dasar');
    if (mode === 'manual' && !editId && !f.code.trim()) return setErr('Isi kode produk atau pilih Otomatis');
    // Satuan dasar = satuan terkecil. Contoh: baris pertama Dus, Pcs "lebih kecil" isi 10 → dasar Pcs, Dus isi 10.
    const fs = us.map((u, i) => fac(u, i)), m = Math.min(...fs);
    const conv = fs.map((x) => x / m);
    const badU = conv.findIndex((c) => Math.abs(c - Math.round(c)) > 1e-6);
    if (badU >= 0) return setErr(`Isi ${us[badU]!.unitName} tidak bisa dihitung dari satuan terkecil. Periksa angka isinya.`);
    if (us.some((u) => !u.unitName)) return setErr('Pilih nama satuan di setiap baris');
    const order = us.map((u, i) => ({ u, c: Math.round(conv[i]!) })).sort((a, b) => a.c - b.c);
    if (order.filter((x) => x.c === 1).length > 1) return setErr('Hanya satu satuan yang boleh berisi 1 (satuan dasar)');
    const newBase = order[0]!.u.unitName;
    const units = order.map(({ u, c }) => { const { rel: _r, n: _n, ...rest } = u; return { ...rest, conversion: c, barcode: u.barcode || null }; });
    if (editId && newBase !== base && !window.confirm(`Satuan dasar berubah dari ${base} ke ${newBase}. Stok yang ada dikonversi otomatis (jumlah barang fisik tetap sama). Lanjut?`)) return;
    const body = { name: f.name, subCategoryId: f.subCategoryId, categoryId: f.categoryId, baseUnit: newBase, productType: f.productType, allowWarung: f.allowWarung, description: f.description || null, imageUrl: f.imageUrl || null, units };
    try {
      const r = editId ? await api<Product>(`/master/products/${editId}`, { method: 'PATCH', json: { ...body, isActive: f.isActive } })
        : await api<Product>('/master/products', { method: 'POST', json: { ...body, code: mode === 'manual' ? f.code : undefined } });
      for (const [branchId, list] of Object.entries(ov)) await api(`/master/products/${r.id}/branch-prices`, { method: 'PUT', json: { branchId, units: list } });
      setMsg({ t: editId ? 'Produk diperbarui' : 'Produk disimpan', ok: true }); close(); await load();
    } catch (e) { setErr((e as Error).message); }
  };
  const archive = async (p: Product) => { await api(`/master/products/${p.id}`, { method: 'PATCH', json: { isActive: !p.isActive } }); await load(); };

  // Harga per cabang: kolom kosong = ikut pusat (placeholder abu-abu).
  const ovOf = (i: number): Ov => { const u = us[i]!; return ov[scope]?.find((x) => x.unitName === u.unitName) ?? { unitName: u.unitName, priceRetail: null, priceWarung: null, priceRekan: null, grosirMinQty: null, priceGrosir: null }; };
  const setOvCell = (i: number, k: keyof Ov, v: string) => setOv((all) => { const list = [...(all[scope] ?? [])]; const cur = { ...ovOf(i), [k]: v.trim() === '' ? null : num(v) }; const j = list.findIndex((x) => x.unitName === cur.unitName); if (j >= 0) list[j] = cur; else list.push(cur); return { ...all, [scope]: list }; });

  const modal = us[0]?.costPrice ?? 0;
  const simU = us[sim.u] ?? us[0];
  const simP = simU ? unitPrice({ ...simU, priceWarung: f.allowWarung ? simU.priceWarung : 0 }, sim.tier, sim.q) : 0;
  const isNew = !editId;
  const cat = cats.find((c) => c.id === f.categoryId);
  const subOpts = subs.filter((s) => s.categoryId === f.categoryId && s.isActive !== false && s.name !== 'Umum');
  const sec = (t: string, d?: string, first?: boolean) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, ...(first ? {} : { paddingTop: 18, borderTop: '1px solid var(--line)' }) }}><h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>{t}</h3>{d && <span className="hint">{d}</span>}</div>
  );

  const pg = usePager(rows, 'barang');
  return (
    <>
      <PageTitle title="Master Barang" desc="Satu produk punya satu satuan dasar dan beberapa satuan turunan. Harga diisi per satuan, per kategori konsumen, per jumlah beli, dan bisa beda per cabang." action={sa ? <button className="btn btn-blue withic" onClick={openNew}><I n="plus" />Tambah</button> : <span className="ro">Hanya lihat · Kepala Cabang</span>} />
      <Msg text={msg.t} ok={msg.ok} />
      <div className="toolbar"><SearchBox value={q} onChange={setQ} placeholder="Cari nama / kode / barcode" /><div style={{ flex: 1 }} /><ImportExport kind="products" onDone={() => void load()} canImport={sa} /></div>
      <Table head={['Kode', 'Nama', 'Satuan & harga retail', 'Status', '']} foot={<span>{rows.length} produk</span>}>
        {pg.rows.map((p) => (
          <tr key={p.id}>
            <td className="nw" style={{ fontVariantNumeric: 'tabular-nums' }}>{p.code}</td>
            <td><b>{p.name}</b></td>
            <td style={{ fontSize: 12.5 }}>{p.units.map((u) => `${u.unitName} ${rp(u.priceRetail)}`).join(' · ')}</td>
            <td><Pill tone={p.isActive ? 'on' : 'warn'}>{p.isActive ? 'Aktif' : 'Diarsipkan'}</Pill></td>
            <td className="act"><IconBtn label={sa ? 'Ubah' : 'Lihat'} onClick={() => void openEdit(p)}><IconEdit /></IconBtn>{sa && <IconBtn label={p.isActive ? 'Arsipkan' : 'Aktifkan'} danger={p.isActive} onClick={() => void archive(p)}><IconArchive /></IconBtn>}</td>
          </tr>
        ))}
      </Table>
      {pg.bar}

      {open && (
        <Drawer wide title={isNew ? 'Tambah produk' : f.name || 'Ubah produk'} onClose={close}
          footer={<><span className="err" style={{ marginRight: 'auto' }}>{err}</span><button className="btn" onClick={close}>{sa ? 'Batal' : 'Tutup'}</button>{sa && <button className="btn btn-blue" onClick={() => void save()}>Simpan</button>}</>}>
          {sec('Info produk', undefined, true)}
          <div className="grid2">
            <div className="fld">
              <label className="lbl" htmlFor="p-kode">Kode produk *</label>
              {isNew && sa && <div className="row" role="radiogroup" aria-label="Cara mengisi kode" style={{ gap: 6 }}>
                <button type="button" className="chip" role="radio" aria-pressed={mode === 'auto'} aria-checked={mode === 'auto'} style={{ height: 30, fontSize: 12.5 }} onClick={() => setMode('auto')}>Otomatis</button>
                <button type="button" className="chip" role="radio" aria-pressed={mode === 'manual'} aria-checked={mode === 'manual'} style={{ height: 30, fontSize: 12.5 }} onClick={() => setMode('manual')}>Manual / scan barcode</button>
              </div>}
              <input className="inp" id="p-kode" value={isNew && mode === 'auto' ? preview : f.code} readOnly={!isNew || mode === 'auto' || !sa} placeholder={isNew && mode === 'manual' ? 'Ketik atau scan barcode pabrik' : isNew ? 'Pilih kategori & satuan dasar' : ''} onChange={(e) => setF({ ...f, code: e.target.value })} />
              <span className="hint">{!isNew ? 'Tidak bisa diubah setelah disimpan' : mode === 'auto' ? <>{f.subCategoryId ? <>Sub kategori <b>{subs.find((s) => s.id === f.subCategoryId)?.code}</b></> : <>Kategori <b>{cat?.name ?? '-'}</b> + <b>00</b> (belum pilih sub)</>} · Satuan {base || '-'} · Urut otomatis</> : 'Barcode pabrik bisa langsung discan ke kolom ini'}</span>
            </div>
            <div className="fld"><label className="lbl" htmlFor="p-nama">Nama produk *</label><input className="inp" id="p-nama" value={f.name} disabled={!sa} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
            <div className="fld"><label className="lbl" htmlFor="p-kat">Kategori *</label><select className="inp" id="p-kat" value={f.categoryId} disabled={!isNew || !sa} onChange={(e) => setF({ ...f, categoryId: e.target.value, subCategoryId: '' })}>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>{!isNew && <span className="hint">Tidak bisa diubah setelah disimpan</span>}</div>
            <div className="fld"><label className="lbl" htmlFor="p-sub">Sub kategori</label><select className="inp" id="p-sub" value={f.subCategoryId} disabled={!isNew || !sa} onChange={(e) => setF({ ...f, subCategoryId: e.target.value })}><option value="">-</option>{(isNew ? subOpts : subs.filter((s) => s.id === f.subCategoryId || s.categoryId === f.categoryId)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
            <div className="fld"><label className="lbl" htmlFor="p-tipe">Tipe produk</label><select className="inp" id="p-tipe" value={f.productType} disabled={!sa} onChange={(e) => setF({ ...f, productType: e.target.value })}><option value="RETAIL">Retail</option><option value="GROSIR">Grosir</option></select><span className="hint">Produk tampil di cabang yang tipenya cocok</span></div>
            <div className="fld"><span className="lbl">Harga rendah</span><Switch checked={f.allowWarung} disabled={!sa} onChange={(v) => setF({ ...f, allowWarung: v })} label="Izinkan harga Warung/Agen" /></div>
            <div className="fld" style={{ gridColumn: '1/-1' }}><label className="lbl" htmlFor="p-desk">Deskripsi</label><textarea className="inp" id="p-desk" value={f.description} disabled={!sa} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
          </div>
          {!isNew && <Switch checked={f.isActive} disabled={!sa} onChange={(v) => setF({ ...f, isActive: v })} label="Aktif" />}

          {sec('Satuan & harga', 'Baris pertama satuan utama. Tambah satuan lain dan pilih lebih besar (isi berapa satuan utama) atau lebih kecil (1 satuan utama berisi berapa). Contoh: Dus isi 10 → Pcs lebih kecil, isi 10. Sistem otomatis memakai satuan terkecil sebagai satuan dasar stok.')}
          <div className="row between" style={{ alignItems: 'flex-end' }}>
            <div className="fld" style={{ flex: '1 1 220px' }}><label className="lbl" htmlFor="p-modal">Modal per satuan dasar ({base.toLowerCase() || '-'})</label><input className="inp" id="p-modal" inputMode="numeric" readOnly={!isNew || !sa} value={isNew ? (modal || '') : rp(modal)} placeholder="Rp0" onChange={(e) => setUs((a) => a.map((u, j) => ({ ...u, costPrice: Math.round(num(e.target.value) * fac(u, j)) })))} /><span className="hint">{isNew ? 'Modal awal. Selanjutnya otomatis dari PO terakhir.' : 'Otomatis dari PO terakhir.'} Harga di bawah modal ditandai merah.</span></div>
            <div className="fld" style={{ flex: '1 1 220px' }}><label className="lbl" htmlFor="p-scope">Harga untuk</label><select className="inp" id="p-scope" value={scope} onChange={(e) => setScope(e.target.value)}><option value="pusat">Standar pusat (semua cabang)</option>{me.branches.map((b) => <option key={b.id} value={b.id}>{b.name.replace('2M Sembako - ', '')}{ov[b.id]?.length ? ' · khusus' : ''}</option>)}</select></div>
          </div>
          {scope !== 'pusat' && <p className="hint" style={{ margin: 0 }}>Kosongkan kolom supaya cabang ini ikut harga standar pusat (tampil abu-abu).</p>}
          <div className="scroll panel" style={{ padding: 0 }}>
            <table className="tbl pricegrid" style={{ minWidth: 780 }}>
              <thead><tr><th>Satuan</th><th className="num">Ukuran & isi</th><th>Barcode satuan</th>{PF.map(([, l]) => <th key={l} className="num">{l}</th>)}{scope === 'pusat' && sa && <th />}</tr></thead>
              <tbody>
                {us.map((u, i) => { const pus = scope === 'pusat'; const o = pus ? null : ovOf(i); const ed = pus && sa; return [
                  <tr key={`u${i}`}>
                    <td>{ed ? <select className="cellinp left" aria-label={i === 0 ? 'Satuan dasar' : `Satuan baris ${i + 1}`} value={u.unitName} onChange={(e) => setUnit(i, { unitName: e.target.value })}>{!u.unitName && <option value="">Pilih…</option>}{units.map((m) => <option key={m.id}>{m.name}</option>)}</select> : <b>{u.unitName}</b>}{i === 0 && <> <span className="pill st-blue">dasar</span></>}</td>
                    <td className="num">{i === 0 ? '1' : ed ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-end' }}>
                        <select className="cellinp left" aria-label={`Ukuran ${u.unitName}`} value={u.rel ?? 'big'} onChange={(e) => { const rel = e.target.value as 'big' | 'small'; const nu = { ...u, rel }; setUnit(i, { rel, costPrice: Math.round(modal * fac(nu, i)) }); }}>
                          <option value="big">Lebih besar</option><option value="small">Lebih kecil</option>
                        </select>
                        <input className="cellinp" inputMode="numeric" aria-label={`Isi ${u.unitName}`} value={u.n ?? u.conversion} onChange={(e) => { const n = num(e.target.value) || 1; setUnit(i, { n, conversion: n, costPrice: Math.round(modal * fac({ ...u, n }, i)) }); }} />
                      </div>) : u.conversion}</td>
                    <td>{ed ? <input className="cellinp left" placeholder="opsional" aria-label={`Barcode ${u.unitName}`} value={u.barcode ?? ''} onChange={(e) => setUnit(i, { barcode: e.target.value })} /> : (u.barcode || '-')}</td>
                    {PF.map(([k]) => { const v = u[k] as number; const low = k !== 'grosirMinQty' && v > 0 && v < u.costPrice; return (
                      <td key={k} className="num">{o
                        ? <input className="cellinp" inputMode="numeric" disabled={!sa} aria-label={`${k} ${u.unitName}`} value={o[k] ?? ''} placeholder={v ? v.toLocaleString('id-ID') : ''} onChange={(e) => setOvCell(i, k, e.target.value)} />
                        : <input className={`cellinp ${low ? 'bad' : ''}`} inputMode="numeric" disabled={!sa} aria-label={`${k} ${u.unitName}`} value={v || ''} placeholder={k === 'priceRekan' && u.costPrice ? roundUp100(u.costPrice * 1.03).toLocaleString('id-ID') : ''} onChange={(e) => setUnit(i, { [k]: num(e.target.value) })} />}</td>
                    ); })}
                    {ed && <td>{i > 0 && <Act label="Hapus" onClick={() => setUs(us.filter((_, j) => j !== i))} />}</td>}
                  </tr>,
                  <tr key={`h${i}`}><td colSpan={9} style={{ padding: '0 8px 8px', borderBottom: '1px solid var(--line)' }}><span className="hint">{i > 0 && u.unitName && us[0]?.unitName ? <b>{u.rel === 'small' ? `1 ${us[0].unitName} = ${u.n ?? 1} ${u.unitName}` : `1 ${u.unitName} = ${u.n ?? u.conversion} ${us[0].unitName}`} · </b> : null}Modal {u.unitName.toLowerCase() || 'satuan'}: {rp(u.costPrice)}{i === 0 && ' · Harga Rekan kosong = modal + 3%'}</span></td></tr>,
                ]; })}
              </tbody>
            </table>
          </div>
          {scope === 'pusat' && sa && <button className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setUs([...us, { ...blank(), conversion: 1, rel: 'big', n: 1, costPrice: modal }])}>+ Tambah satuan</button>}
          <div className="panel" style={{ background: 'var(--canvas)', border: 'none' }}>
            <b style={{ fontSize: 13.5 }}>Cek harga di kasir</b>
            <div className="row" style={{ marginTop: 10, gap: 8 }}>
              <label className="sr" htmlFor="sim-k">Kategori konsumen</label><select className="sel" id="sim-k" value={sim.tier} onChange={(e) => setSim({ ...sim, tier: e.target.value as Tier })}><option value="RETAIL">Retail</option><option value="WARUNG">Warung/Agen</option><option value="REKAN">Rekan</option></select>
              <label className="sr" htmlFor="sim-u">Satuan</label><select className="sel" id="sim-u" value={sim.u} onChange={(e) => setSim({ ...sim, u: Number(e.target.value) })}>{us.map((x, i) => <option key={i} value={i}>{x.unitName || '-'}</option>)}</select>
              <label className="sr" htmlFor="sim-q">Jumlah</label><input className="sel" id="sim-q" type="number" min={1} value={sim.q} style={{ width: 90 }} onChange={(e) => setSim({ ...sim, q: Math.max(1, Number(e.target.value) || 1) })} />
              <span style={{ fontWeight: 700 }}>{sim.q} {simU?.unitName.toLowerCase()} × {rp(simP)} = {rp(sim.q * simP)} <span className="hint">· harga {sim.tier === 'REKAN' ? 'Rekan' : simU && simU.grosirMinQty > 0 && sim.q >= simU.grosirMinQty && simU.priceGrosir > 0 ? 'grosir' : sim.tier === 'WARUNG' && f.allowWarung && simU?.priceWarung ? 'Warung/Agen' : 'Retail'}</span></span>
            </div>
          </div>

          {sec('Foto')}
          <div className="panel dashed" style={{ textAlign: 'center', padding: 24, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
            {f.imageUrl ? <img src={f.imageUrl} alt="Foto produk" style={{ width: 96, height: 96, borderRadius: 14, objectFit: 'cover' }} /> : <div style={{ width: 96, height: 96, borderRadius: 14, background: 'var(--brand-50)', color: 'var(--brand)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><IconBox /></div>}
            <b>Foto produk</b><span className="muted" style={{ fontSize: 13 }}>Tampil di katalog kasir dan layar pelanggan. JPG/PNG maksimal 2 MB.</span>
            {sa && <div className="row" style={{ justifyContent: 'center' }}>
              <label className="btn btn-sm" htmlFor="p-foto" style={{ cursor: 'pointer' }}>Pilih foto</label>
              <input type="file" id="p-foto" accept="image/png,image/jpeg,image/webp" className="sr" onChange={(e) => { const file = e.target.files?.[0]; if (file) shrink(file).then((d) => setF((x) => ({ ...x, imageUrl: d }))).catch((er: Error) => setErr(er.message)); e.target.value = ''; }} />
              {f.imageUrl && <button className="btn btn-sm btn-danger" onClick={() => setF({ ...f, imageUrl: '' })}>Hapus foto</button>}
            </div>}
          </div>
        </Drawer>
      )}
    </>
  );
}

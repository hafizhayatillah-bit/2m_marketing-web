'use client';

import { Act, I } from '@/components/act';
import { useCallback, useEffect, useState } from 'react';
import { IconEdit, IconTrash } from '@/components/icons';
import { api } from '@/lib/api';
import { rp } from '@/lib/fmt';
import { useSession } from '@/lib/session';
import { useShopEnabled } from '@/lib/shop';
import { FormDrawer, H3, IconBtn, Msg, PageTitle, Switch } from '@/components/ui';

// cetakStrukKiosk sengaja opsional dan tidak ada di DEF: selama belum diatur, nilainya ikut swalayan (API: store-rules.ts).
interface StoreCfg { online: boolean; kiosk: boolean; swalayan: boolean; cetakStrukKiosk?: boolean; idleDetik?: number; ambil: boolean; antar: boolean; jam: string; minOrder: number; akses: 'Semua' | 'Hanya terdaftar' }
interface Zone { id: string; branchId: string; name: string; fee: number; freeAbove: number }
interface Banner { id: string; title: string; text: string; active: boolean }
interface Pay { provider: 'manual' | 'midtrans' | 'xendit'; manualQrisUrl: string; midtrans: { env: 'sandbox' | 'production'; serverKey: string; clientKey: string; serverKeySet: boolean }; xendit: { secretKey: string; secretKeySet: boolean; callbackTokenSet: boolean }; webhooks: { midtrans: string; xendit: string } }
const DEF: StoreCfg = { online: true, kiosk: true, swalayan: false, ambil: true, antar: true, jam: '07.00–21.00', minOrder: 0, akses: 'Semua' };

export default function PengaturanTokoPage() {
  const { me } = useSession();
  const shopOn = useShopEnabled(); // toko online bawaan mati bawaannya: setelan khusus online disembunyikan (WP-10)
  const [cab, setCab] = useState(me.branches[0]?.id ?? '');
  const [st, setSt] = useState<{ branches: Record<string, StoreCfg>; zones: Zone[] }>({ branches: {}, zones: [] });
  const [banners, setBanners] = useState<Banner[]>([]);
  const [pay, setPay] = useState<Pay | null>(null);
  const [pf, setPf] = useState({ provider: 'manual' as Pay['provider'], env: 'sandbox' as 'sandbox' | 'production', serverKey: '', clientKey: '', secretKey: '', callbackToken: '', manualQrisUrl: '' });
  const [form, setForm] = useState<null | { kind: 'zone'; z?: Zone } | { kind: 'banner'; b?: Banner }>(null);
  const [msg, setMsg] = useState({ t: '', ok: false });
  const [test, setTest] = useState('');
  const origin = typeof window === 'undefined' ? '' : window.location.origin;

  const load = useCallback(async () => {
    try {
      const s = await api<{ store: { branches?: Record<string, StoreCfg>; zones?: Zone[] }; banners: Banner[] }>('/commerce/store');
      setSt({ branches: s.store.branches ?? {}, zones: s.store.zones ?? [] }); setBanners(s.banners ?? []);
      const p = await api<Pay>('/commerce/payment-config'); setPay(p);
      setPf({ provider: p.provider, env: p.midtrans.env, serverKey: p.midtrans.serverKey, clientKey: p.midtrans.clientKey, secretKey: p.xendit.secretKey, callbackToken: p.xendit.callbackTokenSet ? '••••' : '', manualQrisUrl: p.manualQrisUrl });
    } catch (e) { setMsg({ t: (e as Error).message, ok: false }); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const c = { ...DEF, ...st.branches[cab] };
  const saveStore = async (next: typeof st, t = 'Pengaturan disimpan') => { setSt(next); try { await api('/commerce/store', { method: 'PATCH', json: { store: next } }); setMsg({ t, ok: true }); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); } };
  const setC = (patch: Partial<StoreCfg>, t?: string) => void saveStore({ ...st, branches: { ...st.branches, [cab]: { ...c, ...patch } } }, t);
  const saveBanners = async (next: Banner[], t: string) => { setBanners(next); try { await api('/commerce/store', { method: 'PATCH', json: { banners: next } }); setMsg({ t, ok: true }); } catch (e) { setMsg({ t: (e as Error).message, ok: false }); } };
  const savePay = async () => {
    try {
      await api('/commerce/payment-config', { method: 'PATCH', json: { provider: pf.provider, manualQrisUrl: pf.manualQrisUrl, midtrans: { env: pf.env, serverKey: pf.serverKey, clientKey: pf.clientKey }, xendit: { secretKey: pf.secretKey, callbackToken: pf.callbackToken } } });
      setMsg({ t: 'Koneksi pembayaran disimpan', ok: true }); setTest(''); void load();
    } catch (e) { setMsg({ t: (e as Error).message, ok: false }); }
  };
  const testPay = async () => { setTest('Menguji…'); try { const r = await api<{ ok: boolean; message: string }>('/commerce/payment-config/test', { method: 'POST', json: { provider: pf.provider } }); setTest(`${r.ok ? '✓' : '✕'} ${r.message}`); } catch (e) { setTest(`✕ ${(e as Error).message}`); } };
  const zs = st.zones.filter((z) => z.branchId === cab);
  const sw = (k: keyof StoreCfg, l: string, t: string) => (
    <div className="row between" style={{ padding: '8px 0', borderTop: '1px solid var(--line)', flexWrap: 'nowrap' }}><span style={{ minWidth: 0 }}><b>{l}</b><br /><span className="hint">{t}</span></span><Switch checked={!!c[k]} onChange={(v) => setC({ [k]: v } as Partial<StoreCfg>, `${l} ${v ? 'aktif' : 'nonaktif'}`)} /></div>
  );
  const fld = (id: string, label: string, v: string, on: (v: string) => void, hint?: string, type = 'text') => (
    <div className="fld"><label className="lbl" htmlFor={id}>{label}</label><input id={id} className="inp" type={type} autoComplete="off" value={v} onChange={(e) => on(e.target.value)} />{hint && <span className="hint">{hint}</span>}</div>
  );

  return (
    <>
      <PageTitle title="Pengaturan Kiosk & Pembayaran" desc={shopOn ? 'Aktifkan channel per cabang, atur layanan, ongkos kirim, banner promo, dan koneksi payment gateway. Batas waktu kunci stok dan cadangan toko ada di Global Settings.' : 'Atur kiosk per cabang (mode swalayan, cetak struk, batas diam) dan koneksi pembayaran QRIS. Batas waktu kunci stok ada di Global Settings.'}
        action={<>{me.branches.length > 1 ? <select className="sel" aria-label="Cabang" value={cab} onChange={(e) => setCab(e.target.value)}>{me.branches.map((b) => <option key={b.id} value={b.id}>{b.name.replace('2M Sembako - ', '')}</option>)}</select> : null}
          {shopOn && <a className="btn" href="/toko" target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>Buka toko online</a>}<a className="btn" href="/kiosk" target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>Buka layar kiosk</a></>} />
      <Msg text={msg.t} ok={msg.ok} />

      <section className="panel">
        <H3 i={0}>Payment gateway (QRIS)</H3>
        <p className="muted" style={{ margin: '4px 0 12px', fontSize: 13 }}>Pilih penyedia, tempel kunci API dari dashboard Midtrans atau Xendit, simpan, lalu tekan Tes koneksi. Kunci disimpan di server dan hanya ditampilkan sebagian.</p>
        <div className="segs" role="group" aria-label="Penyedia" style={{ marginBottom: 14 }}>
          {([['manual', 'Manual (staf konfirmasi)'], ['midtrans', 'Midtrans'], ['xendit', 'Xendit']] as const).map(([k, l]) => <button key={k} aria-pressed={pf.provider === k} onClick={() => setPf({ ...pf, provider: k })}>{l}</button>)}
        </div>
        {pf.provider === 'midtrans' && (<>
          <div className="grid2">
            <div className="fld"><label className="lbl" htmlFor="mt-env">Mode</label><select id="mt-env" className="inp" value={pf.env} onChange={(e) => setPf({ ...pf, env: e.target.value as 'sandbox' | 'production' })}><option value="sandbox">Sandbox (uji coba)</option><option value="production">Production (live)</option></select></div>
            {fld('mt-sk', 'Server Key *', pf.serverKey, (v) => setPf({ ...pf, serverKey: v }), pay?.midtrans.serverKeySet ? 'Sudah terisi. Biarkan untuk tidak mengubah.' : 'Dashboard Midtrans › Settings › Access Keys', 'password')}
            {fld('mt-ck', 'Client Key', pf.clientKey, (v) => setPf({ ...pf, clientKey: v }), 'Opsional (untuk Snap di kemudian hari)')}
          </div>
          <div className="preview-box" style={{ marginTop: 12 }}><span className="hint">Payment Notification URL (isi di Midtrans › Settings › Payment › Notification URL)</span><code style={{ wordBreak: 'break-all' }}>{origin}{pay?.webhooks.midtrans}</code></div>
        </>)}
        {pf.provider === 'xendit' && (<>
          <div className="grid2">
            {fld('xd-sk', 'Secret Key *', pf.secretKey, (v) => setPf({ ...pf, secretKey: v }), pay?.xendit.secretKeySet ? 'Sudah terisi. Biarkan untuk tidak mengubah.' : 'Dashboard Xendit › Settings › API Keys (izin Money-in: Write)', 'password')}
            {fld('xd-cb', 'Callback Verification Token *', pf.callbackToken, (v) => setPf({ ...pf, callbackToken: v }), 'Dashboard Xendit › Settings › Webhooks', 'password')}
          </div>
          <div className="preview-box" style={{ marginTop: 12 }}><span className="hint">Webhook URL untuk event QR Code (qr.payment) di Xendit › Settings › Webhooks</span><code style={{ wordBreak: 'break-all' }}>{origin}{pay?.webhooks.xendit}</code></div>
        </>)}
        <div className="fld" style={{ marginTop: 12 }}>
          <span className="lbl">QRIS statis toko {pf.provider === 'manual' ? `(dipakai di kasir, kiosk${shopOn ? ' & toko online' : ''})` : '(cadangan bila gateway bermasalah)'}</span>
          <div className="row" style={{ gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
            {pf.manualQrisUrl && <img src={pf.manualQrisUrl} alt="QRIS toko" style={{ width: 140, height: 140, objectFit: 'contain', background: '#fff', border: '1px solid var(--line)', borderRadius: 10 }} />}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label className="btn withic" style={{ cursor: 'pointer' }}>{pf.manualQrisUrl ? 'Ganti gambar QRIS' : 'Upload gambar QRIS'}
                <input type="file" accept="image/png,image/jpeg,image/webp" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; const img = new Image(), u = URL.createObjectURL(f); img.onload = () => { const k = Math.min(1, 900 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); setPf((x) => ({ ...x, manualQrisUrl: c.toDataURL('image/png') })); }; img.src = u; }} /></label>
              {pf.manualQrisUrl && <button type="button" className="linkbtn" style={{ padding: 0, color: 'var(--accent)', alignSelf: 'flex-start' }} onClick={() => setPf({ ...pf, manualQrisUrl: '' })}>Hapus gambar</button>}
              <span className="hint">Foto/screenshot QRIS statis dari bank/e-wallet toko. Pembeli scan lalu mengetik nominal; kasir konfirmasi manual. Klik Simpan setelah upload.</span>
            </div>
          </div>
        </div>
        <div className="row" style={{ marginTop: 14 }}>
          {test && <span className={test.startsWith('✓') ? 'plus' : test.startsWith('✕') ? 'minus' : 'muted'} style={{ marginRight: 'auto' }}>{test}</span>}
          <div style={{ flex: 1 }} />
          {pf.provider !== 'manual' && <button className="btn" onClick={() => void testPay()}>Tes koneksi</button>}
          <button className="btn btn-blue" onClick={() => void savePay()}>Simpan koneksi</button>
        </div>
        <p className="hint" style={{ margin: '8px 0 0' }}>Tes koneksi memakai kunci yang sudah disimpan. Simpan dulu bila baru mengubah kunci.</p>
      </section>

      <section className="panel">
        <H3 i={1}>{`${shopOn ? 'Channel dan layanan' : 'Kiosk'} · ${me.branches.find((b) => b.id === cab)?.name.replace('2M Sembako - ', '') ?? ''}`}</H3>
        {shopOn && sw('online', 'Toko online (E-commerce)', 'Pembeli bisa memesan dan membayar dari HP')}
        {sw('kiosk', 'Kiosk self-order', 'Pelanggan pesan sendiri di layar kiosk toko')}
        {me.role === 'SUPERADMIN' && sw('swalayan', 'Kiosk swalayan (tanpa petugas)', 'Kunci layar, offline, cetak struk, dan PIN staf. Hanya Superadmin.')}
        <div className="row between" style={{ padding: '8px 0', borderTop: '1px solid var(--line)', flexWrap: 'nowrap' }}><span style={{ minWidth: 0 }}><b>Cetak struk otomatis di kiosk</b><br /><span className="hint">Struk tercetak sendiri setelah lunas. Bawaan ikut kiosk swalayan. Lebar kertas diatur per perangkat di Perangkat Kiosk.</span></span><Switch checked={c.cetakStrukKiosk ?? c.swalayan} onChange={(v) => setC({ cetakStrukKiosk: v }, `Cetak struk otomatis ${v ? 'aktif' : 'nonaktif'}`)} /></div>
        {shopOn && sw('ambil', 'Ambil di toko', 'Pembeli mengambil pesanan yang sudah disiapkan')}
        {shopOn && sw('antar', 'Antar ke alamat', 'Ongkos kirim mengikuti zona di bawah')}
        <div className="grid2" style={{ marginTop: 10 }}>
          {shopOn && <div className="fld"><label className="lbl" htmlFor="cf-jam">Jam layanan</label><input className="inp" id="cf-jam" defaultValue={c.jam} key={`j${cab}`} onBlur={(e) => e.target.value.trim() && e.target.value !== c.jam && setC({ jam: e.target.value.trim() }, 'Jam layanan disimpan')} /></div>}
          {shopOn && <div className="fld"><label className="lbl" htmlFor="cf-min">Minimal belanja (Rp)</label><input className="inp" id="cf-min" inputMode="numeric" defaultValue={c.minOrder} key={`m${cab}`} onBlur={(e) => { const v = Number(e.target.value.replace(/\D/g, '')) || 0; if (v !== c.minOrder) setC({ minOrder: v }, 'Minimal belanja disimpan'); }} /></div>}
          <div className="fld"><label className="lbl" htmlFor="cf-idle">Kiosk: tanya "Masih belanja?" setelah (detik)</label><input className="inp" id="cf-idle" inputMode="numeric" defaultValue={c.idleDetik ?? 90} key={`i${cab}`} onBlur={(e) => { const v = Math.min(600, Math.max(30, Number(e.target.value.replace(/\D/g, '')) || 90)); e.target.value = String(v); if (v !== (c.idleDetik ?? 90)) setC({ idleDetik: v }, 'Batas diam kiosk disimpan'); }} /><span className="hint">Bawaan 90, boleh 30–600. Setelah itu ada hitung mundur 15 detik sebelum keranjang dikosongkan.</span></div>
          {shopOn && <div className="fld"><label className="lbl" htmlFor="cf-akses">Siapa boleh belanja online</label><select className="inp" id="cf-akses" value={c.akses} onChange={(e) => setC({ akses: e.target.value as StoreCfg['akses'] }, 'Akses belanja disimpan')}><option>Semua</option><option>Hanya terdaftar</option></select><span className="hint">Terdaftar = nomor HP sudah ada di Data Konsumen</span></div>}
        </div>
        {shopOn && <p className="hint" style={{ margin: '10px 0 0' }}>Lokasi dan radius layanan cabang diatur di Administrasi › Data Cabang.</p>}
      </section>

      {shopOn && <section className="panel">
        <div className="row between"><H3 i={2}>Zona ongkos kirim</H3><button className="btn btn-blue withic" onClick={() => setForm({ kind: 'zone' })}><I n="plus" />Tambah zona</button></div>
        <div className="scroll" style={{ marginTop: 8 }}><table className="tbl" style={{ minWidth: 520 }}>
          <thead><tr><th>Zona</th><th className="num">Ongkos kirim</th><th className="num">Gratis ongkir mulai</th><th className="act"><span className="sr">Aksi</span></th></tr></thead>
          <tbody>
            {zs.map((z) => <tr key={z.id}><td><b>{z.name}</b></td><td className="num">{rp(z.fee)}</td><td className="num">{z.freeAbove ? rp(z.freeAbove) : '-'}</td><td className="act"><IconBtn label="Ubah" onClick={() => setForm({ kind: 'zone', z })}><IconEdit /></IconBtn><IconBtn label="Hapus" danger onClick={() => window.confirm(`Hapus zona ${z.name}?`) && void saveStore({ ...st, zones: st.zones.filter((x) => x.id !== z.id) }, 'Zona dihapus')}><IconTrash /></IconBtn></td></tr>)}
            {zs.length === 0 && <tr><td colSpan={4} className="muted" style={{ textAlign: 'center', padding: 24 }}>Belum ada zona. Tanpa zona, ongkir memakai tarif rata di Global Settings.</td></tr>}
          </tbody>
        </table></div>
      </section>}

      {shopOn && <section className="panel">
        <div className="row between"><H3 i={3}>Banner dan promo (semua cabang)</H3><button className="btn btn-blue withic" onClick={() => setForm({ kind: 'banner' })}><I n="plus" />Tambah banner</button></div>
        <div className="scroll" style={{ marginTop: 8 }}><table className="tbl" style={{ minWidth: 520 }}>
          <thead><tr><th>Judul</th><th>Teks</th><th>Status</th><th className="act"><span className="sr">Aksi</span></th></tr></thead>
          <tbody>
            {banners.map((b) => <tr key={b.id}><td><b>{b.title}</b></td><td>{b.text}</td><td><Switch checked={b.active} onChange={(v) => void saveBanners(banners.map((x) => (x.id === b.id ? { ...x, active: v } : x)), `Banner ${v ? 'aktif' : 'nonaktif'}`)} /></td><td className="act"><IconBtn label="Ubah" onClick={() => setForm({ kind: 'banner', b })}><IconEdit /></IconBtn><IconBtn label="Hapus" danger onClick={() => window.confirm(`Hapus banner ${b.title}?`) && void saveBanners(banners.filter((x) => x.id !== b.id), 'Banner dihapus')}><IconTrash /></IconBtn></td></tr>)}
            {banners.length === 0 && <tr><td colSpan={4} className="muted" style={{ textAlign: 'center', padding: 24 }}>Belum ada banner.</td></tr>}
          </tbody>
        </table></div>
      </section>}

      {form?.kind === 'zone' && (
        <FormDrawer title={form.z ? 'Ubah zona ongkir' : 'Tambah zona ongkir'} onClose={() => setForm(null)}
          initial={{ name: form.z?.name ?? '', fee: String(form.z?.fee ?? ''), freeAbove: form.z?.freeAbove ? String(form.z.freeAbove) : '' }}
          fields={[{ key: 'name', label: 'Nama zona', required: true }, { key: 'fee', label: 'Ongkos kirim (Rp)', type: 'number', required: true }, { key: 'freeAbove', label: 'Gratis ongkir mulai belanja (Rp)', type: 'number', hint: 'Kosongkan kalau tidak ada gratis ongkir.' }]}
          onSave={async (v) => { const z: Zone = { id: form.z?.id ?? crypto.randomUUID().slice(0, 8), branchId: cab, name: v.name!, fee: Number(v.fee) || 0, freeAbove: Number(v.freeAbove) || 0 }; await saveStore({ ...st, zones: form.z ? st.zones.map((x) => (x.id === z.id ? z : x)) : [...st.zones, z] }, form.z ? 'Zona diperbarui' : 'Zona ditambahkan'); }} />
      )}
      {form?.kind === 'banner' && (
        <FormDrawer title={form.b ? 'Ubah banner' : 'Tambah banner'} onClose={() => setForm(null)}
          initial={{ title: form.b?.title ?? '', text: form.b?.text ?? '' }}
          fields={[{ key: 'title', label: 'Judul', required: true }, { key: 'text', label: 'Teks', required: true }]}
          onSave={async (v) => { const b: Banner = { id: form.b?.id ?? crypto.randomUUID().slice(0, 8), title: v.title!, text: v.text!, active: form.b?.active ?? true }; await saveBanners(form.b ? banners.map((x) => (x.id === b.id ? b : x)) : [...banners, b], form.b ? 'Banner diperbarui' : 'Banner ditambahkan'); }} />
      )}
    </>
  );
}

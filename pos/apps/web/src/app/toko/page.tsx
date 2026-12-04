'use client';
import { ProdImg } from '@/components/prod-img';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { rp } from '@/lib/fmt';

interface Unit { unitName: string; conversion: number; price: number; available: number }
interface Prod { id: string; name: string; img?: string | null; desc?: string; category: string; units: Unit[] }
interface Line { productId: string; name: string; img?: string | null; unit: Unit; qty: number }
interface Order { number: string; status: string; total: number; subtotal: number; deliveryFee: number; fulfilment: string; payment: { status: string; qrUrl: string | null } | null }
interface Near { branchId: string | null; name?: string; km?: number }
interface Cfg { enabled: boolean; flat: number; freeAbove: number; store?: { ambil: boolean; antar: boolean; jam: string; minOrder: number; online: boolean }; zones?: { id: string; name: string; fee: number; freeAbove: number }[]; banners?: { title: string; text: string }[] }

const LABEL: Record<string, string> = { MENUNGGU_BAYAR: 'Menunggu pembayaran', DIBAYAR: 'Dibayar, menunggu diproses', DISIAPKAN: 'Sedang disiapkan', SIAP_DIAMBIL: 'Siap diambil di toko', DIKIRIM: 'Sedang dikirim', SELESAI: 'Selesai', BATAL: 'Dibatalkan', KEDALUWARSA: 'Waktu bayar habis' };

async function jf<T>(path: string, init?: { method?: string; json?: unknown }): Promise<T> {
  const res = await fetch(`/api${path}`, { method: init?.method ?? 'GET', headers: init?.json ? { 'Content-Type': 'application/json' } : undefined, body: init?.json ? JSON.stringify(init.json) : undefined });
  if (!res.ok) {
    let m = 'Terjadi kesalahan. Coba lagi.';
    try { const b = await res.json(); m = Array.isArray(b.message) ? b.message[0] : b.message ?? m; } catch { /* bukan JSON */ }
    throw new Error(m);
  }
  return (await res.json()) as T;
}

export default function TokoPage() {
  const [near, setNear] = useState<Near | null>(null);
  const [locMsg, setLocMsg] = useState('');
  const [cfg, setCfg] = useState<Cfg>({ enabled: true, flat: 0, freeAbove: 0 });
  // null = belum tahu. Toko online bawaan mati secara bawaan (WP-10): API /shop/* menjawab 404, dan halaman ini menampilkan "Belum tersedia".
  const [tutup, setTutup] = useState<boolean | null>(null);
  const [prods, setProds] = useState<Prod[]>([]);
  const [q, setQ] = useState('');
  const [cart, setCart] = useState<Line[]>([]);
  const [form, setForm] = useState({ name: '', phone: '', fulfilment: 'AMBIL' as 'AMBIL' | 'ANTAR', address: '', zoneId: '' });
  const [order, setOrder] = useState<Order | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [track, setTrack] = useState({ number: '', phone: '' });
  const key = useRef(typeof crypto !== 'undefined' ? crypto.randomUUID() : '');

  useEffect(() => {
    void jf<Cfg>('/shop/settings').then((c) => { setCfg(c); setTutup(false); }).catch(() => setTutup(true));
    try { const s = localStorage.getItem('shop-order'); if (s) { const o = JSON.parse(s) as { number: string; phone: string }; setTrack({ number: o.number, phone: o.phone }); void jf<Order>(`/shop/orders/${o.number}?phone=${o.phone}`).then(setOrder).catch(() => undefined); } } catch { /* abaikan */ }
  }, []);

  const locate = () => {
    setLocMsg('Mencari lokasi…');
    if (!navigator.geolocation) { setLocMsg('Peramban tidak mendukung lokasi.'); return; }
    navigator.geolocation.getCurrentPosition(
      async (p) => { const r = await jf<Near>(`/shop/nearest?lat=${p.coords.latitude}&lng=${p.coords.longitude}`).catch(() => ({ branchId: null })); setNear(r); setLocMsg(r.branchId ? '' : 'Maaf, lokasi Anda belum terjangkau toko kami.'); },
      () => setLocMsg('Izin lokasi ditolak. Aktifkan lokasi lalu coba lagi.'),
      { timeout: 10000 },
    );
  };

  const loadCatalog = useCallback(async () => { if (near?.branchId) { setProds(await jf<Prod[]>(`/shop/catalog?branchId=${near.branchId}`)); void jf<Cfg>(`/shop/settings?branchId=${near.branchId}`).then(setCfg).catch(() => undefined); } }, [near?.branchId]);
  useEffect(() => { void loadCatalog(); }, [loadCatalog]);

  useEffect(() => {
    if (!order || order.status !== 'MENUNGGU_BAYAR') return;
    const t = setInterval(async () => { try { setOrder(await jf<Order>(`/shop/orders/${order.number}?phone=${form.phone || track.phone}`)); } catch { /* coba lagi */ } }, 4000);
    return () => clearInterval(t);
  }, [order, form.phone, track.phone]);

  const shown = useMemo(() => prods.filter((p) => p.name.toLowerCase().includes(q.toLowerCase())), [prods, q]);
  const sub = cart.reduce((s, l) => s + l.unit.price * l.qty, 0);
  const zone = cfg.zones?.find((z) => z.id === form.zoneId);
  const [fFlat, fFree] = zone ? [zone.fee, zone.freeAbove] : [cfg.flat, cfg.freeAbove];
  const fee = form.fulfilment === 'ANTAR' && !(fFree > 0 && sub >= fFree) ? fFlat : 0;
  const minOrder = cfg.store?.minOrder ?? 0;
  const total = Math.ceil((sub + fee) / 100) * 100;

  const add = (p: Prod, u: Unit) => setCart((c) => { const i = c.findIndex((l) => l.productId === p.id && l.unit.unitName === u.unitName); return i >= 0 ? c.map((l, k) => (k === i ? { ...l, qty: Math.min(l.qty + 1, u.available) } : l)) : [...c, { productId: p.id, name: p.name, img: p.img ?? null, unit: u, qty: 1 }]; });
  const bump = (i: number, d: number) => setCart((c) => c.flatMap((l, k) => (k !== i ? [l] : l.qty + d <= 0 ? [] : [{ ...l, qty: Math.min(l.qty + d, l.unit.available) }])));

  const checkout = async () => {
    if (!near?.branchId) return;
    setBusy(true); setErr('');
    try {
      const o = await jf<Order>('/shop/orders', { method: 'POST', json: { clientKey: key.current, branchId: near.branchId, lines: cart.map((l) => ({ productId: l.productId, unitName: l.unit.unitName, qty: l.qty })), fulfilment: form.fulfilment, zoneId: form.zoneId || undefined, customerName: form.name, customerPhone: form.phone, address: form.fulfilment === 'ANTAR' ? form.address : undefined } });
      setOrder(o); setCart([]); key.current = crypto.randomUUID();
      try { localStorage.setItem('shop-order', JSON.stringify({ number: o.number, phone: form.phone })); } catch { /* abaikan */ }
    } catch (e) { setErr((e as Error).message); void loadCatalog(); } finally { setBusy(false); }
  };

  const lookup = async () => { setErr(''); try { setOrder(await jf<Order>(`/shop/orders/${track.number.trim()}?phone=${track.phone.trim()}`)); } catch (e) { setErr((e as Error).message); } };

  const [view, setView] = useState<'home' | 'cart' | 'checkout' | 'track'>('home');
  const [kat, setKat] = useState('');
  const [uSel, setUSel] = useState<Record<string, number>>({});
  const cats = [...new Set(prods.map((p) => p.category))];
  const n = cart.reduce((a, l) => a + l.qty, 0);
  const lineOf = (p: Prod, u: Unit) => cart.findIndex((l) => l.productId === p.id && l.unit.unitName === u.unitName);
  const stok = (a: number): [string, string] => (a <= 0 ? ['Habis', 'out'] : a <= 12 ? [`Sisa ${a}`, 'low'] : ['Tersedia', '']);

  const shell = (main: React.ReactNode) => (
    <div className="shop">
      <header className="shead">
        <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}><img src="/logo-2m.png" width={34} height={34} style={{ borderRadius: 7 }} alt="Logo 2M Sembako" /><b style={{ fontSize: 16 }}>2M Sembako</b></div>
        <button className="hbtn" onClick={() => { setNear(null); setView('home'); }} aria-label="Ubah lokasi"><TruckI /><span>{near?.branchId ? `Dilayani ${near.name?.replace('2M Sembako - ', '')}` : 'Pilih lokasi'}</span></button>
        <div style={{ flex: 1 }} />
        <button className="hbtn" onClick={() => setView('track')}><TruckI /><span>Pesanan saya</span></button>
        <button className="hbtn" onClick={() => setView('cart')} aria-label="Keranjang"><CartI /><span>Keranjang</span>{n > 0 && <i className="bdg">{n}</i>}</button>
      </header>
      <main className="sbody">{main}</main>
      {view === 'home' && n > 0 && near?.branchId && <button className="cbar" onClick={() => setView('cart')}><span><CartI /> {n} barang</span><b>{rp(sub)}</b><span>Lihat keranjang ›</span></button>}
    </div>
  );

  const polos = (isi: React.ReactNode) => (
    <div className="shop">
      <header className="shead"><div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}><img src="/logo-2m.png" width={34} height={34} style={{ borderRadius: 7 }} alt="Logo 2M Sembako" /><b style={{ fontSize: 16 }}>2M Sembako</b></div></header>
      <main className="sbody">{isi}</main>
    </div>
  );
  if (tutup === null) return polos(<p className="muted" style={{ textAlign: 'center', marginTop: 40 }}>Memuat…</p>);
  if (tutup || !cfg.enabled || cfg.store?.online === false) return polos(<section className="panel" style={{ maxWidth: 640, margin: '20px auto', textAlign: 'center' }}><h1 className="h1">Belum tersedia</h1><p className="muted">Toko online belum dibuka. Silakan kembali lagi nanti.</p></section>);

  if (order) {
    const steps = ['MENUNGGU_BAYAR', 'DIBAYAR', 'DISIAPKAN', order.fulfilment === 'ANTAR' ? 'DIKIRIM' : 'SIAP_DIAMBIL'];
    const at = Math.max(0, steps.indexOf(order.status === 'SELESAI' ? steps[3]! : order.status));
    return shell(<>
      <div className="row between"><div><span className="hint">Nomor pesanan</span><h1 className="h1" style={{ margin: 0 }}>{order.number}</h1></div><span className="pill st-blue">{LABEL[order.status]}</span></div>
      <ol className="steps">{['Bayar', 'Dibayar', 'Disiapkan', order.fulfilment === 'ANTAR' ? 'Dikirim' : 'Siap diambil'].map((t, i) => <li key={t} className={i <= at ? 'on' : ''}>{t}</li>)}</ol>
      <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center', textAlign: 'center' }}>
        <div className="totalbar" style={{ justifyContent: 'center' }}><span>Total</span><b>{rp(order.total)}</b></div>
        {order.status === 'MENUNGGU_BAYAR' && (order.payment?.qrUrl
          ? <><img src={order.payment.qrUrl} alt="QRIS" style={{ width: 240, height: 240, objectFit: 'contain', background: '#fff', borderRadius: 12 }} /><p className="hint" style={{ margin: 0 }}>Scan dengan aplikasi bank atau e-wallet. Halaman ini otomatis diperbarui.</p></>
          : <div className="warnbox">QR belum tersedia. Hubungi toko dengan menyebut nomor pesanan.</div>)}
        {order.status === 'DIBAYAR' && <p className="muted" style={{ margin: 0 }}>Pembayaran diterima. Kami akan memproses pesanan kamu.</p>}
      </section>
      <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={() => { setOrder(null); setView('home'); try { localStorage.removeItem('shop-order'); } catch { /* abaikan */ } }}>Kembali belanja</button></div>
    </>);
  }

  if (view === 'track') return shell(<>
    <div className="row between"><h1 className="h1" style={{ margin: 0 }}>Lacak pesanan</h1><button className="btn" onClick={() => setView('home')}>Kembali</button></div>
    <section className="panel"><div className="grid2">
      <div className="fld"><label className="lbl" htmlFor="tn">Nomor pesanan</label><input id="tn" className="inp" value={track.number} onChange={(e) => setTrack({ ...track, number: e.target.value })} /></div>
      <div className="fld"><label className="lbl" htmlFor="tp">Nomor HP</label><input id="tp" className="inp" inputMode="numeric" value={track.phone} onChange={(e) => setTrack({ ...track, phone: e.target.value })} /></div>
    </div>{err && <p className="err">{err}</p>}<div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}><button className="btn btn-blue" onClick={lookup}>Lacak</button></div></section>
  </>);

  if (!near?.branchId) return shell(
    <section className="panel" style={{ maxWidth: 640, margin: '20px auto', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
      <TruckI />
      <h1 className="h1" style={{ margin: '8px 0 4px' }}>{near ? 'Belum ada toko di areamu' : 'Mau dikirim ke mana?'}</h1>
      <p className="muted" style={{ margin: '0 0 14px' }}>{near ? 'Belum ada toko 2M Sembako yang melayani lokasimu.' : 'Stok dan harga yang tampil ikut toko 2M Sembako terdekat dari lokasimu.'}</p>
      <button className="btn btn-blue withic" onClick={locate}>Gunakan lokasi saya</button>
      {locMsg && <p className="err" role="alert">{locMsg}</p>}
    </section>,
  );

  if (view === 'cart') return shell(cart.length === 0
    ? <div className="empty" style={{ minHeight: 300 }}><CartI /><b>Keranjang masih kosong</b><button className="btn btn-blue" onClick={() => setView('home')}>Mulai belanja</button></div>
    : <>
      <div className="row between"><h1 className="h1" style={{ margin: 0 }}>Keranjang</h1><button className="btn" onClick={() => setView('home')}>Tambah barang</button></div>
      <section className="panel" style={{ padding: 0 }}>{cart.map((l, i) => (
        <div className="cl" key={`${l.productId}-${l.unit.unitName}`}>
          <div className="row" style={{ minWidth: 0, flexWrap: 'nowrap', gap: 10 }}><ProdImg src={l.img} name={l.name} size={52} radius={10} i={i} /><div style={{ minWidth: 0 }}><b>{l.name}</b><br /><span className="hint">{l.unit.unitName} · {rp(l.unit.price)}</span></div></div>
          <div className="qty"><button onClick={() => bump(i, -1)} aria-label="Kurangi">−</button><input value={l.qty} readOnly aria-label="Jumlah" /><button onClick={() => bump(i, 1)} aria-label="Tambah">+</button></div>
          <b className="nw">{rp(l.qty * l.unit.price)}</b>
          <button className="ibtn danger" onClick={() => bump(i, -l.qty)} aria-label="Hapus">✕</button>
        </div>))}</section>
      <section className="panel"><div className="row between"><span>Subtotal</span><b>{rp(sub)}</b></div><p className="hint" style={{ margin: '6px 0 0' }}>Ongkos kirim dihitung di langkah berikutnya. Stok baru dikunci setelah kamu menekan Buat pesanan.</p>{sub < minOrder && <div className="warnbox" style={{ marginTop: 10 }}>Minimal belanja {rp(minOrder)}. Tambah {rp(minOrder - sub)} lagi.</div>}</section>
      <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn btn-blue" disabled={sub < minOrder} onClick={() => setView('checkout')}>Lanjut ke checkout</button></div>
    </>);

  if (view === 'checkout') return shell(<>
    <div className="row between"><h1 className="h1" style={{ margin: 0 }}>Checkout</h1><button className="btn" onClick={() => setView('cart')}>Kembali</button></div>
    <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="segs" role="group" style={{ alignSelf: 'flex-start' }}>{(['AMBIL', 'ANTAR'] as const).filter((f) => (f === 'AMBIL' ? cfg.store?.ambil !== false : cfg.store?.antar !== false)).map((f) => <button key={f} aria-pressed={form.fulfilment === f} onClick={() => setForm({ ...form, fulfilment: f })}>{f === 'AMBIL' ? 'Ambil di toko' : 'Antar'}</button>)}</div>
      <div className="grid2">
        <div className="fld"><label className="lbl" htmlFor="cn">Nama *</label><input id="cn" className="inp" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
        <div className="fld"><label className="lbl" htmlFor="cp">Nomor HP *</label><input id="cp" className="inp" inputMode="numeric" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '') })} /><span className="hint">Untuk lacak pesanan</span></div>
      </div>
      {form.fulfilment === 'ANTAR' && (cfg.zones?.length ?? 0) > 0 && <div className="fld"><label className="lbl" htmlFor="cz">Zona pengiriman *</label><select id="cz" className="inp" value={form.zoneId} onChange={(e) => setForm({ ...form, zoneId: e.target.value })}><option value="">Pilih zona…</option>{cfg.zones!.map((z) => <option key={z.id} value={z.id}>{z.name} · {z.fee ? rp(z.fee) : 'Gratis'}{z.freeAbove ? ` (gratis mulai ${rp(z.freeAbove)})` : ''}</option>)}</select></div>}
      {form.fulfilment === 'ANTAR' && <div className="fld"><label className="lbl" htmlFor="ca">Alamat lengkap *</label><textarea id="ca" className="inp" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>}
    </section>
    <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <b>Pesanan kamu</b>
      {cart.map((l, i) => <div key={`${l.productId}-${l.unit.unitName}`} className="row" style={{ flexWrap: 'nowrap', gap: 10 }}><ProdImg src={l.img} name={l.name} size={44} radius={8} i={i} /><span style={{ flex: 1, minWidth: 0 }}>{l.name}<br /><span className="hint">{l.qty} {l.unit.unitName} × {rp(l.unit.price)}</span></span><b className="nw">{rp(l.qty * l.unit.price)}</b></div>)}
      <div className="row between" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}><span>Subtotal</span><span>{rp(sub)}</span></div>
      <div className="row between"><span>Ongkos kirim</span><span>{form.fulfilment === 'ANTAR' ? (fee ? rp(fee) : 'Gratis') : '-'}</span></div>
      <div className="row between" style={{ fontSize: 18, marginTop: 4 }}><b>Total</b><b style={{ color: 'var(--brand)' }}>{rp(total)}</b></div>
      <span className="hint">Pembayaran QRIS. Stok dikunci 30 menit setelah pesanan dibuat.</span>
    </section>
    {err && <p className="alert" role="alert">{err}</p>}
    <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn btn-red" disabled={busy || !form.name.trim() || form.phone.length < 8 || (form.fulfilment === 'ANTAR' && (!form.address.trim() || ((cfg.zones?.length ?? 0) > 0 && !form.zoneId)))} onClick={checkout}>{busy ? 'Memproses…' : 'Buat pesanan · bayar QRIS'}</button></div>
  </>);

  const list = shown.filter((p) => !kat || p.category === kat);
  return shell(<>
    {(cfg.banners?.length ?? 0) > 0 && <div className="banners">{cfg.banners!.map((b) => <div className="bn" key={b.title}><b>{b.title}</b><span>{b.text}</span></div>)}</div>}
    <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
      <div className="shopsearch"><SearchI /><label className="sr" htmlFor="sq">Cari produk</label><input id="sq" placeholder="Cari produk" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" /></div>
      <span className="hint">Stok dari toko terdekat (±{near.km} km) · {cfg.store?.jam ?? ''} · {[cfg.store?.ambil !== false && 'Ambil di toko', cfg.store?.antar !== false && 'Antar'].filter(Boolean).join(' / ')}{minOrder ? ` · min. belanja ${rp(minOrder)}` : ''}{!cfg.zones?.length && cfg.freeAbove ? ` · gratis ongkir di atas ${rp(cfg.freeAbove)}` : ''}</span>
    </div>
    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }} role="group" aria-label="Kategori">
      {['', ...cats].map((c) => <button key={c || 'all'} className="chip" aria-pressed={kat === c} onClick={() => setKat(c)}>{c || 'Semua'}</button>)}
    </div>
    <div className="sgrid">
      {list.map((p) => { const ui = uSel[p.id] ?? 0, u = p.units[ui]!, st = stok(u.available), li = lineOf(p, u), ex = cart[li]; return (
        <article className="sc" key={p.id}>
          <ProdImg src={p.img} name={p.name} h={140} radius={12} i={p.name.length} />
          <b>{p.name}</b>{p.desc && <span className="hint">{p.desc}</span>}
          <div className="row" style={{ gap: 6 }} role="group" aria-label={`Satuan ${p.name}`}>{p.units.map((x, i) => <button key={x.unitName} className="uchip" aria-pressed={ui === i} onClick={() => setUSel({ ...uSel, [p.id]: i })}>{x.unitName}{x.conversion > 1 ? ` (${x.conversion})` : ''}</button>)}</div>
          <span className="pp">{rp(u.price)} <small>/ {u.unitName.toLowerCase()}</small></span>
          <span className={`ps ${st[1]}`}>{st[0]}</span>
          {u.available <= 0 ? <button className="btn" disabled>Tidak tersedia</button>
            : ex ? <div className="qty" role="group" aria-label="Jumlah"><button onClick={() => bump(li, -1)} aria-label="Kurangi">−</button><input value={ex.qty} readOnly aria-label="Jumlah" /><button onClick={() => bump(li, 1)} aria-label="Tambah">+</button></div>
            : <button className="btn btn-blue withic" onClick={() => add(p, u)}>+ Tambah</button>}
        </article>
      ); })}
      {list.length === 0 && <p className="muted">Produk tidak ditemukan.</p>}
    </div>
  </>);
}

const sv = { width: 17, height: 17, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
const TruckI = () => <svg {...sv}><path d="M2 6h11v10H2zM13 9h4l4 3v4h-8" /><circle cx="7" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></svg>;
const CartI = () => <svg {...sv}><circle cx="9" cy="20" r="1.4" /><circle cx="18" cy="20" r="1.4" /><path d="M2 3h3l2.4 11.4a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 2-1.5L21 7H6" /></svg>;
const SearchI = () => <svg {...sv}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>;

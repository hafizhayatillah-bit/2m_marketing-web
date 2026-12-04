'use client';
import { ProdImg } from '@/components/prod-img';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { rp } from '@/lib/fmt';
import { kunciKiosk } from '@/lib/kiosk-kunci';
import { clearKioskConfig, KioskModeProvider, saveKioskConfig, toKioskMode, useKioskMode } from '@/lib/kiosk-mode';
import { KioskStruk } from '@/components/kiosk-struk';
import { perluCetak, strukData, strukKey, type StrukItem, type StrukOrder } from '@/lib/kiosk-struk-rules';
import { bacaKatalog, hapusKatalog, pasangSwKiosk, simpanKatalog } from '@/lib/kiosk-offline';
import { dianggapOffline, jedaKatalog, PING_MS, potongKeranjang } from '@/lib/kiosk-offline-rules';
import { kfetch } from '@/lib/kiosk-api';
import { PinPad, StaffPanel, useTombolStaf, type StaffOrder, type StaffSesi } from '@/components/kiosk-staff';
import { ketuk, TAP_GEAR, TAP_GEAR_MS } from '@/lib/kiosk-staff-rules';
import { bagianSorot, cariBarang } from '@/lib/kiosk-cari';
import { mmss, sisaDetik } from '@/lib/kiosk-ux-rules';
import { useIdle } from '@/lib/kiosk-idle';
import { KeyboardCari, KeypadJumlah } from '@/components/kiosk-input';

interface Unit { unitName: string; conversion: number; price: number; available: number }
interface Prod { id: string; code: string; name: string; img?: string | null; category: string; units: Unit[] }
interface CartLine { productId: string; name: string; img?: string | null; unit: Unit; qty: number }
interface Order { number: string; status: string; total: number; subtotal?: number; deliveryFee?: number; items?: StrukItem[]; createdAt?: string; payment: { status: string; qrUrl: string | null; provider: string; paidAt?: string | null } | null; expiresAt: string }
interface Pairing { token: string; deviceName: string; branchName: string; swalayan?: boolean; cetakStruk?: boolean; paperMm?: number }

const KEY = 'kiosk-pairing';

/** Nama barang dengan kata yang dicari ditebalkan (#6). */
function Sorot({ teks, cari }: { teks: string; cari: string }) {
  return <>{bagianSorot(teks, cari).map(([t, on], i) => (on ? <mark key={i} className="k2mark">{t}</mark> : <span key={i}>{t}</span>))}</>;
}

/** Hitung mundur sisa waktu bayar dari `expiresAt` (#10). */
function HitungBayar({ expiresAt }: { expiresAt: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);
  const s = sisaDetik(expiresAt, now);
  return <div className={`kpay-time${s <= 60 ? ' low' : ''}`} role="timer"><span>{s <= 0 ? 'Waktu habis' : 'Sisa waktu bayar'}</span><b>{mmss(s)}</b></div>;
}

export default function KioskPage() {
  const [pair, setPair] = useState<Pairing | null>(null);
  const [ready, setReady] = useState(false);
  // Skala layar (#12): ukuran huruf dasar mengikuti layar, hanya selama halaman /kiosk terbuka.
  useEffect(() => {
    document.documentElement.classList.add('kiosk-page');
    return () => document.documentElement.classList.remove('kiosk-page');
  }, []);
  useEffect(() => {
    try { const raw = localStorage.getItem(KEY); if (raw) setPair(JSON.parse(raw) as Pairing); } catch { /* abaikan */ }
    setReady(true);
  }, []);
  if (!ready) return null;
  const unpair = () => { try { localStorage.removeItem(KEY); } catch { /* abaikan */ } clearKioskConfig(); hapusKatalog(); setPair(null); };
  if (!pair) return <PairScreen onDone={(p) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* abaikan */ } saveKioskConfig(toKioskMode(p)); setPair(p); }} />;
  return (
    <KioskModeProvider token={pair.token} initial={toKioskMode(pair)} onUnauthorized={unpair}>
      <Shop pair={pair} onUnpair={unpair} />
    </KioskModeProvider>
  );
}

function PairScreen({ onDone }: { onDone: (p: Pairing) => void }) {
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (c: string) => {
    setBusy(true); setErr('');
    try { onDone(await kfetch<Pairing>('/kiosk/pair', null, { method: 'POST', json: { code: c } })); }
    catch (e) { setErr((e as Error).message); setCode(''); }
    finally { setBusy(false); }
  };
  const ok = () => { if (code.length === 6) void submit(code); };
  return (
    <div className="kiosk kpairw">
      <div className="kpair">
        <img src="/logo-2m.png" width={72} height={72} style={{ borderRadius: 14 }} alt="Logo 2M Sembako" />
        <h1>Pasangkan perangkat kiosk</h1>
        <p>Masukkan kode pairing 6 digit dari menu Perangkat Kiosk di back office.</p>
        <div className="kdots" role="img" aria-label={`${code.length} dari 6 digit`}>{Array.from({ length: 6 }).map((_, i) => <i key={i} className={i < code.length ? 'on' : ''} />)}</div>
        {err && <div className="warnbox" role="alert">{err}</div>}
        <div className="kkeys">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => <button key={k} disabled={busy} onClick={() => setCode((code + k).slice(0, 6))}>{k}</button>)}
          <button aria-label="Hapus" onClick={() => setCode(code.slice(0, -1))}>✕</button>
          <button disabled={busy} onClick={() => setCode((code + '0').slice(0, 6))}>0</button>
          <button className="ok" disabled={busy || code.length < 6} onClick={ok}>Pasangkan</button>
        </div>
        <p className="hint">Kode hanya berlaku sekali, salah 5 kali terkunci 30 detik.</p>
      </div>
    </div>
  );
}

function Shop({ pair, onUnpair }: { pair: Pairing; onUnpair: () => void }) {
  const mode = useKioskMode();
  const [prods, setProds] = useState<Prod[]>([]);
  const [cat, setCat] = useState('Semua');
  const [q, setQ] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [order, setOrder] = useState<Order | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const clientKey = useRef(crypto.randomUUID());
  // Offline (WP-06): hanya berpengaruh ke tampilan saat swalayan; cabang lain tetap seperti sebelumnya.
  const [offline, setOffline] = useState(false);
  const [dimuat, setDimuat] = useState(false);
  const dimuatRef = useRef(false);
  const [katalogAt, setKatalogAt] = useState<number | null>(null);
  const [info, setInfo] = useState('');
  // Keyboard pencarian (#6) dan keypad jumlah (#7)
  const [kb, setKb] = useState(false);
  const [padJumlah, setPadJumlah] = useState<string | null>(null);
  const swalayan = useRef(mode.swalayan);
  swalayan.current = mode.swalayan;
  const cartRef = useRef<CartLine[]>([]);
  cartRef.current = cart;
  const unpairRef = useRef(onUnpair);
  unpairRef.current = onUnpair;
  const offlineAktif = mode.swalayan && offline;

  /** `diam`: pembaruan berkala, kegagalannya tidak ditampilkan sebagai pesan error. */
  const loadCatalog = useCallback(async (diam = false) => {
    try {
      const p = await kfetch<Prod[]>('/kiosk/catalog', pair.token);
      dimuatRef.current = true; setProds(p); setDimuat(true); setOffline(false); setKatalogAt(null);
      if (swalayan.current) simpanKatalog(p);
      // jumlah di keranjang dipotong kalau stok turun
      const r = potongKeranjang(cartRef.current, p);
      if (r.cart !== cartRef.current) { cartRef.current = r.cart; setCart(r.cart); }
      if (r.pesan) setInfo(r.pesan);
    } catch (e) {
      const status = (e as Error & { status?: number }).status;
      if (status === 401) { unpairRef.current(); return; }
      if (dianggapOffline(status)) {
        setOffline(true);
        if (swalayan.current) {
          // pakai katalog terakhir kalau belum ada data di layar
          if (!dimuatRef.current) { const k = bacaKatalog<Prod>(); if (k) { dimuatRef.current = true; setProds(k.prods); setKatalogAt(k.at); setDimuat(true); } }
          return;
        }
      }
      if (!diam) setErr((e as Error).message);
    }
  }, [pair.token]);
  useEffect(() => { void loadCatalog(); }, [loadCatalog]);

  // Katalog diperbarui berkala (semua cabang): 60 dtk keranjang kosong, 15 dtk ada isi; 10 dtk saat offline swalayan.
  const adaIsi = cart.length > 0;
  useEffect(() => {
    if (order) return;
    const t = setInterval(() => { void loadCatalog(true); }, jedaKatalog(adaIsi, offlineAktif));
    return () => clearInterval(t);
  }, [order, adaIsi, offlineAktif, loadCatalog]);
  useEffect(() => {
    const balik = () => { void loadCatalog(true); };
    window.addEventListener('online', balik);
    return () => window.removeEventListener('online', balik);
  }, [loadCatalog]);

  // Sinyal hidup (semua cabang): Perangkat Kiosk tetap melihat kiosk yang diam sebagai Online.
  useEffect(() => {
    const kirim = () => { kfetch<{ ok: boolean }>('/kiosk/ping', pair.token, { method: 'POST' }).catch((e: Error & { status?: number }) => { if (e.status === 401) unpairRef.current(); }); };
    kirim();
    const t = setInterval(kirim, PING_MS);
    return () => clearInterval(t);
  }, [pair.token]);

  // Service worker /kiosk: hanya swalayan.
  useEffect(() => { if (mode.swalayan) pasangSwKiosk(); }, [mode.swalayan]);

  // Pesan stok berubah hilang sendiri.
  useEffect(() => { if (!info) return; const t = setTimeout(() => setInfo(''), 8000); return () => clearTimeout(t); }, [info]);

  // Kunci layar: hanya kiosk swalayan. Muat ulang harian hanya saat keranjang kosong dan tidak ada pesanan aktif.
  const sepi = useRef(true);
  // Panel staf / keypad PIN terbuka = kiosk sedang dipakai petugas, jangan dimuat ulang (WP-08).
  const [pad, setPad] = useState<'staf' | 'lepas' | null>(null);
  const [sesi, setSesi] = useState<StaffSesi | null>(null);
  useEffect(() => { sepi.current = cart.length === 0 && !order && !pad && !sesi; }, [cart.length, order, pad, sesi]);
  useEffect(() => {
    if (!mode.swalayan) return;
    return kunciKiosk({ bolehMuatUlang: () => sepi.current });
  }, [mode.swalayan]);

  const reset = useCallback(() => { setCart([]); cartRef.current = []; setOrder(null); setErr(''); setInfo(''); setQ(''); setCat('Semua'); setKb(false); setPadJumlah(null); clientKey.current = crypto.randomUUID(); void loadCatalog(); }, [loadCatalog]);

  // "Masih belanja?" (#8): diam sampai batas cabang → peringatan + hitung mundur 15 detik → keranjang dikosongkan.
  // Tidak saat menunggu bayar, dan tidak saat petugas memakai keypad PIN / panel staf.
  const idle = useIdle({ aktif: cart.length > 0 && !order && !pad && !sesi, batasDetik: mode.idleDetik, habis: reset });

  // Cek status pembayaran tiap 3 detik.
  useEffect(() => {
    if (!order || order.status !== 'MENUNGGU_BAYAR') return;
    const t = setInterval(async () => { try { setOrder(await kfetch<Order>(`/kiosk/orders/${order.number}`, pair.token)); } catch { /* coba lagi */ } }, 3000);
    return () => clearInterval(t);
  }, [order, pair.token]);

  // Setelah sukses/gagal, kembali ke awal sendiri.
  useEffect(() => {
    if (order && order.status !== 'MENUNGGU_BAYAR') { const t = setTimeout(reset, order.status === 'SELESAI' ? 8000 : 6000); return () => clearTimeout(t); }
  }, [order, reset]);

  // Cetak struk otomatis (WP-07): sekali per pesanan, ditandai di sessionStorage sebelum dicetak.
  const [struk, setStruk] = useState<Order | null>(null);
  const sudahCetak = (n: string) => { try { return sessionStorage.getItem(strukKey(n)) !== null; } catch { return false; } };
  useEffect(() => {
    if (!order || !perluCetak(order, mode.cetakStruk, offlineAktif, sudahCetak(order.number))) return;
    try { sessionStorage.setItem(strukKey(order.number), String(Date.now())); } catch { /* tetap cetak sekali di sesi ini */ }
    setStruk(order);
  }, [order, mode.cetakStruk, offlineAktif]);
  const dicetak = useRef<string | null>(null);
  const cetakSekarang = useCallback(() => {
    if (!struk || dicetak.current === struk.number) return;
    dicetak.current = struk.number;
    // beri waktu browser menata struk sebelum dialog cetak (atau --kiosk-printing langsung cetak)
    setTimeout(() => { window.print(); }, 200);
  }, [struk]);
  const strukEl = struk && <KioskStruk d={strukData(struk)} mm={mode.paperMm} cabang={mode.branchName || pair.branchName} alamat={mode.branchAddress} telp={mode.branchPhone} onSiap={cetakSekarang} />;
  useEffect(() => { if (!order) setStruk(null); }, [order]);

  // Cetak ulang struk dari panel staf (WP-08): tanpa cek sessionStorage, bisa di layar mana pun.
  const [ulang, setUlang] = useState<StaffOrder | null>(null);
  const dicetakUlang = useRef(false);
  const cetakUlangSekarang = useCallback(() => {
    if (dicetakUlang.current) return;
    dicetakUlang.current = true;
    setTimeout(() => { window.print(); setUlang(null); }, 200);
  }, []);
  const ulangEl = ulang && !struk && <KioskStruk key={ulang.id} d={strukData(ulang)} mm={mode.paperMm} cabang={mode.branchName || pair.branchName} alamat={mode.branchAddress} telp={mode.branchPhone} onSiap={cetakUlangSekarang} />;

  // Panel staf (WP-08): hanya kiosk swalayan. Lepas pairing pakai PIN: semua cabang.
  const sesiRef = useRef<StaffSesi | null>(null);
  sesiRef.current = sesi;
  const orderRef = useRef<Order | null>(null);
  orderRef.current = order;
  const gear = useRef<number[]>([]);
  const bukaStaf = useCallback(() => { if (!sesiRef.current) setPad('staf'); }, []);
  const tombolStaf = useTombolStaf(bukaStaf, mode.swalayan);
  const keluarStaf = useCallback((pesan?: string) => {
    const s = sesiRef.current;
    if (s) kfetch('/kiosk/staff/logout', pair.token, { method: 'POST', staff: s.token }).catch(() => undefined);
    setSesi(null);
    if (pesan) setInfo(pesan);
  }, [pair.token]);
  useEffect(() => { if (pad || sesi) { setKb(false); setPadJumlah(null); } }, [pad, sesi]);
  useEffect(() => { if (!mode.swalayan) { setSesi(null); setPad((p) => (p === 'staf' ? null : p)); } }, [mode.swalayan]);
  // Pesanan yang sedang tampil di kiosk ini ditandai lunas → langsung layar sukses (dan cetak struk otomatis).
  const lunasKiosk = useCallback((o: StrukOrder) => {
    const cur = orderRef.current;
    if (cur && cur.number === o.number) { setOrder({ ...cur, ...(o as Partial<Order>) }); keluarStaf(); }
  }, [keluarStaf]);
  const stafEl = (<>
    {pad === 'staf' && <PinPad judul="PIN staf" ket="Masukkan PIN pribadimu untuk membuka panel konfirmasi pembayaran." tutup={() => setPad(null)}
      kirim={async (pin) => { const s = await kfetch<StaffSesi>('/kiosk/staff/login', pair.token, { method: 'POST', json: { pin } }); setPad(null); setSesi(s); }} />}
    {pad === 'lepas' && <PinPad judul="Lepas pairing" ket="Masukkan PIN Kepala Cabang atau Superadmin. Setelah dilepas, perangkat ini perlu kode pairing baru dari Perangkat Kiosk." tutup={() => setPad(null)}
      kirim={async (pin) => { await kfetch('/kiosk/staff/unpair', pair.token, { method: 'POST', json: { pin } }); setPad(null); onUnpair(); }} />}
    {sesi && <StaffPanel deviceToken={pair.token} sesi={sesi} keluar={keluarStaf} lunasKiosk={lunasKiosk} cetakUlang={mode.cetakStruk ? (o) => { dicetakUlang.current = false; setUlang(o); } : null} />}
    {ulangEl}
  </>);

  const cats = useMemo(() => ['Semua', ...Array.from(new Set(prods.map((p) => p.category).filter(Boolean)))], [prods]);
  const shown = cariBarang(prods.filter((p) => cat === 'Semua' || p.category === cat), q);
  const total = cart.reduce((s, l) => s + l.unit.price * l.qty, 0);

  const add = (p: Prod, u: Unit) => {
    setCart((c) => {
      const i = c.findIndex((l) => l.productId === p.id && l.unit.unitName === u.unitName);
      if (i >= 0) return c.map((l, k) => (k === i ? { ...l, qty: Math.min(l.qty + 1, u.available) } : l));
      return [...c, { productId: p.id, name: p.name, img: p.img ?? null, unit: u, qty: 1 }];
    });
  };
  const bump = (i: number, d: number) => { setCart((c) => c.flatMap((l, k) => (k !== i ? [l] : l.qty + d <= 0 ? [] : [{ ...l, qty: Math.min(l.qty + d, l.unit.available) }]))); };

  const pay = async () => {
    if (offlineAktif) return;
    setBusy(true); setErr('');
    try { setOrder(await kfetch<Order>('/kiosk/orders', pair.token, { method: 'POST', json: { clientKey: clientKey.current, lines: cart.map((l) => ({ productId: l.productId, unitName: l.unit.unitName, qty: l.qty })) } })); }
    catch (e) {
      if (dianggapOffline((e as Error & { status?: number }).status)) setOffline(true);
      if (!(swalayan.current && dianggapOffline((e as Error & { status?: number }).status))) setErr((e as Error).message);
      void loadCatalog(true);
    }
    finally { setBusy(false); }
  };

  // Swalayan, offline, dan belum pernah ada katalog: layar offline yang mencoba lagi sendiri.
  if (offlineAktif && !dimuat) {
    return (
      <div className="kiosk kpairw" data-swalayan="ya">
        <div className="kpair koffline" role="status">
          <img src="/logo-2m.png" width={72} height={72} style={{ borderRadius: 14 }} alt="Logo 2M Sembako" />
          <h1>Kiosk sedang offline</h1>
          <p>Internet atau server belum tersambung. Layar mencoba lagi otomatis setiap 10 detik.</p>
          <button className="kbtn" onClick={() => { void loadCatalog(true); }}>Coba sekarang</button>
        </div>
      </div>
    );
  }

  if (order) {
    const done = order.status === 'SELESAI' || order.status === 'DIBAYAR';
    return (
      <div className="kiosk">
        <header className="khd"><div className="row" style={{ gap: 12 }}><img src="/logo-2m.png" width={40} height={40} style={{ borderRadius: 8 }} alt="Logo 2M Sembako" draggable={false} {...tombolStaf} /><b style={{ fontSize: 20 }}>{order.status === 'MENUNGGU_BAYAR' ? 'Bayar pesananmu' : done ? 'Pembayaran berhasil' : 'Pembayaran tidak berhasil'}</b></div><span />{order.status === 'MENUNGGU_BAYAR' && <button className="kbtn ghost" onClick={reset}>Batalkan</button>}</header>
        <div className="kpick">
          {done ? (<>
            <span className="cfic pop" style={{ width: 84, height: 84, borderRadius: '50%', background: 'var(--success-50)', color: 'var(--success)', fontSize: 42, fontWeight: 800 }}>✓</span>
            <h1 className="h1">Terima kasih!</h1>{struk?.number === order.number && <p style={{ fontSize: 18, margin: 0, fontWeight: 700 }} role="status">Struk sedang dicetak. Ambil struk di printer.</p>}<p className="muted" style={{ fontSize: 18, margin: 0 }}>Tunjukkan nomor ini di meja pengambilan:</p><span className="kcode">{order.number}</span>
          </>) : order.status === 'MENUNGGU_BAYAR' && order.payment?.provider === 'manual' ? (
            <div className="kpay">
              <div className="kpay-qr">
                {order.payment.qrUrl ? <img src={order.payment.qrUrl} alt="QRIS" /> : <div className="warnbox">QR belum tersedia. Mohon hubungi petugas.</div>}
              </div>
              <div className="kpay-info">
                <span className="kpay-lbl">Total yang harus dibayar</span>
                <b className="kpay-total">{rp(order.total)}</b>
                <ol className="kpay-steps">
                  <li>Scan QRIS di layar dengan aplikasi bank atau e-wallet.</li>
                  <li>Ketik nominal persis <b>{rp(order.total)}</b>.</li>
                  <li>Setelah berhasil, <b>tunjukkan bukti bayar ke petugas</b>.</li>
                </ol>
                <HitungBayar expiresAt={order.expiresAt} />
                <p className="muted kpay-no" role="status">Nomor pesanan {order.number}. Layar berubah setelah petugas mengonfirmasi pembayaranmu.</p>
              </div>
            </div>
          ) : order.status === 'MENUNGGU_BAYAR' ? (<>
            <div className="paytotal" style={{ width: 'min(640px,100%)' }}><span>Total</span><b>{rp(order.total)}</b></div>
            {order.payment?.qrUrl ? <img src={order.payment.qrUrl} alt="QRIS" className="qrbox kbig" style={{ display: 'block', width: 280, height: 280, objectFit: 'contain' }} /> : <div className="warnbox">QR belum tersedia. Mohon hubungi petugas.</div>}
            <p className="muted" style={{ margin: 0, fontSize: 16 }}>Scan dengan aplikasi bank atau e-wallet. Nomor pesanan {order.number}. Layar berubah otomatis setelah pembayaran diterima.</p>
          </>) : (<>
            <span className="cfic danger" style={{ width: 84, height: 84, borderRadius: '50%', fontSize: 42, fontWeight: 800 }}>!</span>
            <h1 className="h1">{order.status === 'KEDALUWARSA' ? 'Waktu pembayaran habis' : 'Pembayaran tidak berhasil'}</h1><p className="muted" style={{ margin: 0 }}>Silakan ulangi belanja.</p>
          </>)}
        </div>
        {strukEl}
        {stafEl}
      </div>
    );
  }

  const PAST = ['#C9DAFB', '#C7E5F8', '#DAD0F8', '#FBCDD3', '#C2EADF'];
  const qtyOf = (id: string) => cart.filter((l) => l.productId === id).reduce((s, l) => s + l.qty, 0);
  const n = cart.reduce((a, l) => a + l.qty, 0);
  const padLine = padJumlah ? cart.find((l) => `${l.productId}|${l.unit.unitName}` === padJumlah) ?? null : null;
  return (
    <div className="k2" data-swalayan={mode.swalayan ? 'ya' : 'tidak'} data-offline={offlineAktif ? 'ya' : undefined}>
      <div className="k2l">
        {offlineAktif && <div className="kofl" role="status"><b>Offline</b><span>Katalog {katalogAt ? `terakhir ${new Date(katalogAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}` : 'terakhir'}. Pembayaran dikunci sampai internet tersambung lagi.</span></div>}
        <header className="k2h">
          <img src="/logo-2m.png" width={56} height={56} style={{ borderRadius: 10 }} alt="Logo 2M Sembako" draggable={false} {...tombolStaf} />
          <div style={{ minWidth: 0 }}><h1>Belanja sendiri, bayar QRIS</h1><p>2M Sembako {(mode.branchName || pair.branchName).replace('2M Sembako - ', '')} · ambil barang di meja pengambilan</p></div>
          <input className={`shopsearch k2search${kb ? ' on' : ''}`} value={q} readOnly inputMode="none" onClick={() => setKb(true)} placeholder="Cari barang…" aria-label="Cari barang (sentuh untuk membuka keyboard)" />
          <button className="k2x" aria-label="Lepas pairing (tekan 7 kali)" onClick={() => { const r = ketuk(gear.current, Date.now(), TAP_GEAR, TAP_GEAR_MS); gear.current = r.riwayat; if (r.cukup) setPad('lepas'); }}>⚙</button>
        </header>
        <nav className="k2c" aria-label="Kategori">{cats.map((c) => <button key={c} className="k2chip" aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}</nav>
        <section className="k2g">
          {shown.map((p, ix) => { const u = p.units[0]!; const k = qtyOf(p.id); const off = u.available <= 0; return (
            <article key={p.id} className={`k2p ${off ? 'off' : ''}`}>
              <div className="k2i" style={{ background: PAST[ix % 5], overflow: 'hidden' }}>{p.img ? <img src={p.img} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : p.name.replace(/^\(.*?\)\s*/, '').charAt(0).toUpperCase()}{k > 0 && <span className="k2n">{k}</span>}</div>
              <b><Sorot teks={p.name} cari={q} /></b>
              {p.units.length > 1
                ? <div className="row" style={{ gap: 5 }}>{p.units.map((x) => <button key={x.unitName} className="uchip" onClick={() => add(p, x)}>+ {x.unitName}</button>)}</div>
                : <small>per {u.unitName.toLowerCase()}{!off && u.available <= 5 ? ` · sisa ${u.available}` : ''}</small>}
              <div className="k2b"><span className="k2pr">{rp(u.price)}</span>{off ? <span className="ps out">Habis</span> : <button className="k2add" onClick={() => add(p, u)} aria-label={`Tambah ${p.name}`}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg></button>}</div>
            </article>
          ); })}
          {shown.length === 0 && <p className="muted">Barang tidak ditemukan.</p>}
        </section>
        {kb && <KeyboardCari nilai={q} ubah={setQ} selesai={() => setKb(false)} jumlahHasil={shown.length} />}
      </div>
      <aside className="k2cart" aria-label="Keranjang">
        <h2>Keranjang</h2>
        <div className="k2lines">
          {cart.length === 0 && <div className="k2empty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="9" cy="20" r="1.4" /><circle cx="18" cy="20" r="1.4" /><path d="M2 3h3l2.4 11.4a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 2-1.5L21 7H6" /></svg><span>Sentuh <b>+</b> pada barang<br />untuk mulai belanja.</span></div>}
          {cart.map((l, i) => (
            <div className="kl" key={`${l.productId}-${l.unit.unitName}`}>
              <ProdImg src={l.img} name={l.name} size={44} radius={8} i={i} />
              <div style={{ minWidth: 0, flex: 1 }}><b>{l.name}</b><br /><span className="hint">{l.unit.unitName} · {rp(l.unit.price)}</span></div>
              <div className="qty big"><button onClick={() => bump(i, -1)} aria-label="Kurangi">−</button><input className="k2qtyv" value={l.qty} readOnly inputMode="none" aria-label={`Jumlah ${l.name}, sentuh untuk mengetik`} onClick={() => setPadJumlah(`${l.productId}|${l.unit.unitName}`)} /><button onClick={() => bump(i, 1)} aria-label="Tambah">+</button></div>
            </div>
          ))}
        </div>
        {info && <div className="warnbox" role="status">{info}</div>}
        {err && <div className="warnbox" role="alert">{err}</div>}
        {offlineAktif && cart.length > 0 && <div className="warnbox" role="status">Kiosk sedang offline. Tombol bayar aktif lagi otomatis setelah internet tersambung.</div>}
        <div className="k2tot"><span>Total ({n} barang)</span><b>{rp(Math.ceil(total / 100) * 100)}</b></div>
        <button className="kbtn big" disabled={cart.length === 0 || busy || offlineAktif} onClick={pay}>{busy ? 'Memproses…' : offlineAktif ? 'Bayar dikunci (offline)' : 'Bayar dengan QRIS'}</button>
      </aside>
      {padLine && <KeypadJumlah key={padJumlah} nama={padLine.name} harga={padLine.unit.price} jumlah={padLine.qty} maks={padLine.unit.available}
        simpan={(n) => { setCart((c) => c.map((l) => (l === padLine ? { ...l, qty: Math.min(n, l.unit.available) } : l))); setPadJumlah(null); }} tutup={() => setPadJumlah(null)} />}
      {idle.peringatan && (
        <div className="kstaf-ov kidle-ov" role="alertdialog" aria-modal="true" aria-labelledby="kidle-j">
          <div className="kstaf-ask">
            <h2 id="kidle-j">Masih belanja?</h2>
            <p className="muted" style={{ margin: 0 }}>Keranjang dikosongkan otomatis kalau layar tidak disentuh.</p>
            <span className="kso-t" role="timer" aria-live="off">{idle.sisa}</span>
            <button className="kbtn big" onClick={idle.lanjut}>Lanjut belanja</button>
            <button className="kbatal" onClick={reset}>Kosongkan keranjang</button>
          </div>
        </div>
      )}
      {stafEl}
    </div>
  );
}

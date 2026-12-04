'use client';

/**
 * Panel staf kiosk swalayan (#4) dan keypad PIN lepas pairing (#11), WP-08.
 * PIN tidak pernah disimpan: dikirim sekali ke API, lalu yang dipegang hanya token sesi 5 menit di memori.
 */
import { createPortal } from 'react-dom';
import { useCallback, useEffect, useRef, useState } from 'react';
import { rp } from '@/lib/fmt';
import { kfetch, statusOf } from '@/lib/kiosk-api';
import { dianggapOffline } from '@/lib/kiosk-offline-rules';
import { lunas, type StrukOrder } from '@/lib/kiosk-struk-rules';
import {
  ketuk, LABEL_STATUS, PANEL_DIAM_MS, PANEL_MUAT_MS, PIN_DIAM_MS, ringkasBarang, sisaSesi, TAHAN_LOGO_MS, TAP_LOGO, TAP_LOGO_MS,
} from '@/lib/kiosk-staff-rules';

export interface StaffSesi { token: string; name: string; expiresAt: string }
export interface StaffOrder extends StrukOrder { id: string }

/** Props untuk logo: tekan-tahan 1,5 detik atau tap 5× → `buka`. Tidak aktif = props kosong. */
export function useTombolStaf(buka: () => void, aktif: boolean) {
  const riwayat = useRef<number[]>([]);
  const tahan = useRef<number | null>(null);
  const bukaRef = useRef(buka);
  bukaRef.current = buka;
  const batal = useCallback(() => { if (tahan.current !== null) { clearTimeout(tahan.current); tahan.current = null; } }, []);
  useEffect(() => batal, [batal]);
  if (!aktif) return {};
  return {
    onPointerDown: () => { batal(); tahan.current = window.setTimeout(() => { tahan.current = null; riwayat.current = []; bukaRef.current(); }, TAHAN_LOGO_MS); },
    onPointerUp: batal, onPointerLeave: batal, onPointerCancel: batal,
    onClick: () => { const r = ketuk(riwayat.current, Date.now(), TAP_LOGO, TAP_LOGO_MS); riwayat.current = r.riwayat; if (r.cukup) { batal(); bukaRef.current(); } },
  };
}

function Portal({ children }: { children: React.ReactNode }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => setEl(document.body), []);
  return el ? createPortal(children, el) : null;
}

/** Keypad PIN layar sentuh. Tertutup sendiri setelah 30 detik tidak disentuh. */
export function PinPad({ judul, ket, kirim, tutup }: { judul: string; ket: string; kirim: (pin: string) => Promise<void>; tutup: () => void }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const sentuh = useRef(Date.now());
  const tutupRef = useRef(tutup);
  tutupRef.current = tutup;
  useEffect(() => { const t = setInterval(() => { if (Date.now() - sentuh.current > PIN_DIAM_MS) tutupRef.current(); }, 2000); return () => clearInterval(t); }, []);
  const ok = useCallback(async (p: string) => {
    if (p.length < 4 || busy) return;
    setBusy(true); setErr('');
    try { await kirim(p); } catch (e) { setErr((e as Error).message); setPin(''); } finally { setBusy(false); }
  }, [busy, kirim]);
  const tekan = useCallback((k: string) => {
    sentuh.current = Date.now();
    if (busy) return;
    if (k === 'hapus') setPin((p) => p.slice(0, -1));
    else if (k === 'ok') void ok(pin);
    else setPin((p) => (p.length < 8 ? p + k : p));
  }, [busy, ok, pin]);
  // keyboard fisik (kalau ada)
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) tekan(e.key);
      else if (e.key === 'Backspace') tekan('hapus');
      else if (e.key === 'Enter') tekan('ok');
      else if (e.key === 'Escape') tutupRef.current();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [tekan]);
  return (
    <Portal>
      <div className="kstaf-ov" role="dialog" aria-modal="true" aria-label={judul} onPointerDown={() => { sentuh.current = Date.now(); }}>
        <div className="kpair kstaf-pin">
          <h1>{judul}</h1>
          <p>{ket}</p>
          <div className="kdots" role="img" aria-label={`${pin.length} angka PIN`}>{Array.from({ length: Math.max(4, pin.length) }).map((_, i) => <i key={i} className={i < pin.length ? 'on' : ''} />)}</div>
          {err && <div className="warnbox" role="alert">{err}</div>}
          <div className="kkeys">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => <button key={k} disabled={busy} onClick={() => tekan(k)}>{k}</button>)}
            <button aria-label="Hapus" onClick={() => tekan('hapus')}>✕</button>
            <button disabled={busy} onClick={() => tekan('0')}>0</button>
            <button className="ok" disabled={busy || pin.length < 4} onClick={() => tekan('ok')}>{busy ? '…' : 'OK'}</button>
          </div>
          <button className="kbatal" onClick={tutup}>Batal</button>
        </div>
      </div>
    </Portal>
  );
}

const jam = (s?: string) => (s ? new Date(s).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '');

/**
 * Panel pesanan kiosk cabang ini: tandai lunas / batalkan pesanan menunggu bayar, cetak ulang struk.
 * Tertutup sendiri kalau sesi habis (5 menit) atau 60 detik tidak disentuh.
 */
export function StaffPanel({ deviceToken, sesi, keluar, lunasKiosk, cetakUlang }: {
  deviceToken: string;
  sesi: StaffSesi;
  /** Tutup panel; `pesan` ditampilkan di kiosk (mis. sesi berakhir). */
  keluar: (pesan?: string) => void;
  /** Pesanan dikonfirmasi lunas; dipakai kiosk untuk langsung pindah ke layar sukses kalau itu pesanan yang sedang tampil. */
  lunasKiosk: (o: StrukOrder) => void;
  /** null = cetak struk tidak aktif di cabang ini. */
  cetakUlang: ((o: StaffOrder) => void) | null;
}) {
  const [data, setData] = useState<{ pending: StaffOrder[]; recent: StaffOrder[] } | null>(null);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [tanya, setTanya] = useState<{ o: StaffOrder; aksi: 'lunas' | 'batal' } | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const sentuh = useRef(Date.now());
  const keluarRef = useRef(keluar);
  keluarRef.current = keluar;

  const muat = useCallback(async () => {
    try {
      const r = await kfetch<{ pending: StaffOrder[]; recent: StaffOrder[] }>('/kiosk/staff/orders', deviceToken, { staff: sesi.token });
      setData(r); setErr('');
    } catch (e) {
      const s = statusOf(e);
      if (s === 401 || s === 403) { keluarRef.current((e as Error).message); return; }
      setErr(dianggapOffline(s) ? 'Kiosk sedang offline. Panel staf butuh internet; coba lagi sebentar.' : (e as Error).message);
    }
  }, [deviceToken, sesi.token]);
  useEffect(() => { void muat(); const t = setInterval(() => { void muat(); }, PANEL_MUAT_MS); return () => clearInterval(t); }, [muat]);

  // Hitung mundur sesi + tutup sendiri kalau habis atau lama tidak disentuh.
  useEffect(() => {
    const t = setInterval(() => {
      const n = Date.now(); setNow(n);
      if (Date.parse(sesi.expiresAt) <= n) keluarRef.current('Sesi staf berakhir (5 menit). Masukkan PIN lagi untuk membuka panel.');
      else if (n - sentuh.current > PANEL_DIAM_MS) keluarRef.current();
    }, 1000);
    return () => clearInterval(t);
  }, [sesi.expiresAt]);
  useEffect(() => { if (!info) return; const t = setTimeout(() => setInfo(''), 6000); return () => clearTimeout(t); }, [info]);

  const jalankan = async () => {
    if (!tanya) return;
    setBusy(true); setErr('');
    try {
      const path = `/kiosk/staff/orders/${encodeURIComponent(tanya.o.id)}/${tanya.aksi === 'lunas' ? 'confirm' : 'cancel'}`;
      const r = await kfetch<StrukOrder>(path, deviceToken, { method: 'POST', staff: sesi.token });
      setInfo(`${tanya.o.number}: ${tanya.aksi === 'lunas' ? 'ditandai lunas' : 'dibatalkan'}.`);
      if (tanya.aksi === 'lunas') lunasKiosk(r);
    } catch (e) {
      const s = statusOf(e);
      if (s === 401 || s === 403) { keluarRef.current((e as Error).message); return; }
      setErr((e as Error).message);
    } finally {
      setBusy(false); setTanya(null); void muat();
    }
  };

  const baris = (o: StaffOrder, aksi: React.ReactNode) => (
    <li className="kso" key={o.id}>
      <div className="kso-i">
        <b>{o.number}</b> <span className={`pill ${o.status === 'MENUNGGU_BAYAR' ? 'st-arc' : lunas(o.status) ? 'st-on' : 'st-red'}`}>{LABEL_STATUS[o.status] ?? o.status}</span>
        <small>{jam(o.createdAt)} · {ringkasBarang(o.items)}</small>
      </div>
      <span className="kso-t">{rp(o.total)}</span>
      <div className="row">{aksi}</div>
    </li>
  );

  return (
    <Portal>
      <div className="kstaf" role="dialog" aria-modal="true" aria-label="Panel staf" onPointerDown={() => { sentuh.current = Date.now(); }}>
        <header className="khd">
          <span className="kstaf-tag">Mode staf</span>
          <b style={{ fontSize: 20, marginRight: 'auto' }}>Konfirmasi pembayaran QRIS</b>
          <span>{sesi.name} · tutup otomatis {sisaSesi(sesi.expiresAt, now)}</span>
          <button className="kbtn ghost" onClick={() => keluar()}>Tutup panel</button>
        </header>
        <div className="kstaf-body">
          <p className="warnbox kstaf-warn" role="note"><b>Cocokkan nominal di aplikasi merchant sebelum tandai lunas.</b> Tandai lunas hanya kalau uang dengan jumlah persis sama sudah masuk. Konfirmasi tercatat atas namamu.</p>
          {err && <div className="warnbox" role="alert">{err}</div>}
          {info && <div className="kstaf-ok" role="status">{info}</div>}
          <h2>Menunggu pembayaran{data ? ` (${data.pending.length})` : ''}</h2>
          {!data && !err && <p className="muted">Memuat…</p>}
          {data && data.pending.length === 0 && <p className="muted">Tidak ada pesanan yang menunggu pembayaran.</p>}
          <ul className="kso-list">{data?.pending.map((o) => baris(o, <>
            <button className="kbtn sec" onClick={() => setTanya({ o, aksi: 'batal' })}>Batalkan</button>
            <button className="kbtn" onClick={() => setTanya({ o, aksi: 'lunas' })}>Tandai lunas</button>
          </>))}</ul>
          <h2>10 pesanan terakhir</h2>
          {data && data.recent.length === 0 && <p className="muted">Belum ada pesanan.</p>}
          <ul className="kso-list">{data?.recent.map((o) => baris(o, cetakUlang && lunas(o.status) ? <button className="kbtn sec" onClick={() => cetakUlang(o)}>Cetak ulang struk</button> : null))}</ul>
        </div>
        {tanya && (
          <div className="kstaf-ov" role="alertdialog" aria-modal="true" aria-label={tanya.aksi === 'lunas' ? 'Tandai lunas' : 'Batalkan pesanan'}>
            <div className="kstaf-ask">
              <h2 style={{ margin: 0 }}>{tanya.aksi === 'lunas' ? `Tandai lunas ${tanya.o.number}?` : `Batalkan ${tanya.o.number}?`}</h2>
              <span className="kso-t">{rp(tanya.o.total)}</span>
              {tanya.aksi === 'lunas'
                ? <p className="warnbox kstaf-warn" style={{ margin: 0 }}>Sudah cek di aplikasi merchant? Uang <b>{rp(tanya.o.total)}</b> harus sudah masuk dengan jumlah persis sama.</p>
                : <p className="muted" style={{ margin: 0 }}>Pesanan dibatalkan dan stok barangnya tersedia lagi. Pembeli perlu mengulang belanja.</p>}
              <div className="row" style={{ justifyContent: 'center' }}>
                <button className="kbtn sec" disabled={busy} onClick={() => setTanya(null)}>{tanya.aksi === 'lunas' ? 'Belum, kembali' : 'Jangan batalkan'}</button>
                <button className={`kbtn ${tanya.aksi === 'batal' ? 'red' : ''}`} disabled={busy} onClick={() => void jalankan()}>{busy ? 'Memproses…' : tanya.aksi === 'lunas' ? 'Ya, uang sudah masuk' : 'Ya, batalkan'}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Portal>
  );
}

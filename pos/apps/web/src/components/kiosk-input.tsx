'use client';

/**
 * Input layar sentuh untuk kiosk (WP-09): keyboard pencarian (#6) dan keypad jumlah barang (#7).
 * Keyboard sentuh Windows sering tidak muncul di Chrome mode kiosk, jadi huruf dan angka diketik di sini.
 * Port dari `kiosk-web/src/components/SearchKeyboard.tsx` dan `QtyPad.tsx`.
 */
import { useEffect, useRef, useState } from 'react';
import { rp } from '@/lib/fmt';
import { CARI_MAKS } from '@/lib/kiosk-cari';
import { ketikAngka } from '@/lib/kiosk-ux-rules';

const BARIS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm', '-', '.'],
];

/**
 * Keyboard huruf di layar. Ditaruh di kolom kiri (bukan menutup keranjang), jadi tombol bayar tetap terlihat.
 * Keyboard fisik (USB) tetap bisa dipakai selama keyboard layar terbuka.
 */
export function KeyboardCari({ nilai, ubah, selesai, jumlahHasil }: { nilai: string; ubah: (v: string) => void; selesai: () => void; jumlahHasil: number }) {
  const ketik = (ch: string) => {
    if (nilai.length >= CARI_MAKS) return;
    // tanpa spasi di awal dan tanpa dua spasi berturut-turut
    if (ch === ' ' && (nilai === '' || nilai.endsWith(' '))) return;
    ubah(nilai + ch.toLowerCase());
  };
  const hapus = () => ubah(nilai.slice(0, -1));
  // handler selalu versi terbaru lewat ref, supaya listener keyboard fisik dipasang sekali
  const ref = useRef({ ketik, hapus, selesai });
  ref.current = { ketik, hapus, selesai };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const r = ref.current;
      if (e.key === 'Backspace') r.hapus();
      else if (e.key === 'Enter' || e.key === 'Escape') r.selesai();
      else if (e.key.length === 1 && /[\p{L}\p{N} .-]/u.test(e.key)) r.ketik(e.key);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="k2kb" role="group" aria-label="Keyboard pencarian">
      {BARIS.map((baris, r) => (
        <div key={r} className="k2kb-r">
          {baris.map((k) => <button key={k} type="button" className={`k2kb-k${r === 0 ? ' num' : ''}`} onClick={() => ketik(k)}>{k.toUpperCase()}</button>)}
          {r === 2 && <button type="button" className="k2kb-k wide" aria-label="Hapus satu huruf" onClick={hapus}>⌫</button>}
        </div>
      ))}
      <div className="k2kb-r">
        <button type="button" className="k2kb-k wide sm" disabled={!nilai} onClick={() => ubah('')}>Hapus semua</button>
        <button type="button" className="k2kb-k grow sm" aria-label="Spasi" onClick={() => ketik(' ')}>spasi</button>
        <button type="button" className="k2kb-k done" onClick={selesai}>{nilai ? `Lihat ${jumlahHasil} hasil` : 'Tutup'}</button>
      </div>
    </div>
  );
}

/**
 * Keypad angka untuk jumlah barang. Ketukan pertama mengganti angka lama; angka di atas stok langsung
 * dipotong ke stok (`maks`) dengan pesan "Stok hanya N".
 */
export function KeypadJumlah({ nama, harga, jumlah, maks, simpan, tutup }: { nama: string; harga: number; jumlah: number; maks: number; simpan: (n: number) => void; tutup: () => void }) {
  const [nilai, setNilai] = useState(String(jumlah));
  const [segar, setSegar] = useState(true);
  const [terpotong, setTerpotong] = useState(false);
  const n = Number(nilai) || 0;
  const tekan = (k: string) => {
    if (k === 'ok') { if (n > 0) simpan(n); return; }
    const r = ketikAngka(nilai, segar, k, maks);
    setNilai(r.nilai); setSegar(r.segar); setTerpotong(r.terpotong);
  };
  return (
    <div className="kstaf-ov" onPointerDown={(e) => { if (e.target === e.currentTarget) tutup(); }}>
      <div className="kqty" role="dialog" aria-modal="true" aria-label={`Jumlah ${nama}`}>
        <div className="kqty-h">
          <div style={{ minWidth: 0 }}><h2>{nama}</h2><p>{rp(harga)} · stok {maks}</p></div>
          <button type="button" className="k2x" aria-label="Tutup" onClick={tutup}>✕</button>
        </div>
        <div className={`kqty-v${segar ? ' segar' : ''}`} aria-live="polite">{nilai || <span>Ketik jumlah</span>}</div>
        <p className={`kqty-ket${terpotong ? ' warn' : ''}`} role="status">
          {terpotong ? `Stok hanya ${maks}, jumlah diatur ke ${maks}.` : n >= maks && n > 0 ? `Stok maksimal · subtotal ${rp(harga * n)}` : n > 0 ? `Subtotal ${rp(harga * n)}` : ' '}
        </p>
        <div className="kkeys">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => <button key={k} type="button" onClick={() => tekan(k)}>{k}</button>)}
          <button type="button" aria-label="Hapus" onClick={() => tekan('hapus')}>⌫</button>
          <button type="button" onClick={() => tekan('0')}>0</button>
          <button type="button" className="ok" disabled={n <= 0} onClick={() => tekan('ok')}>OK</button>
        </div>
      </div>
    </div>
  );
}

'use client';

import { createPortal } from 'react-dom';
import { useEffect } from 'react';
import { rp } from '@/lib/fmt';
import type { StrukData } from '@/lib/kiosk-struk-rules';

const num = (n: number) => Math.round(n).toLocaleString('id-ID');
const waktu = (s: string) => new Date(s).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });

/**
 * Struk kiosk, tata letak sama dengan struk THERMAL kasir (lib/invoice.ts), ditambah logo.
 * Dirender ke `body` dan hanya terlihat saat dicetak (`body.kstruk-cetak`, lihat preview.css).
 * `onSiap` dipanggil sekali setelah logo selesai dimuat (atau gagal), supaya logo ikut tercetak.
 */
export function KioskStruk({ d, mm, cabang, alamat, telp, onSiap }: {
  d: StrukData; mm: 58 | 80; cabang: string; alamat: string; telp: string; onSiap: () => void;
}) {
  useEffect(() => {
    document.body.classList.add('kstruk-cetak');
    return () => document.body.classList.remove('kstruk-cetak');
  }, []);
  // Cadangan: logo tidak memicu load/error (mis. sudah di cache sebelum listener terpasang).
  useEffect(() => { const t = setTimeout(onSiap, 1500); return () => clearTimeout(t); }, [onSiap]);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="kstruk" aria-hidden="true">
      <style>{`@page{size:${mm}mm auto;margin:0}`}</style>
      <div className="th" style={{ width: `${mm - 6}mm` }}>
        <div className="c">
          <img src="/logo-2m.png" alt="" width={mm === 80 ? 40 : 32} height={mm === 80 ? 40 : 32} onLoad={onSiap} onError={onSiap} />
          <br /><b>{cabang}</b>
          {alamat && <><br />{alamat}</>}
          {telp && <><br />{telp}</>}
        </div>
        <hr />
        <div>{d.number}<br />{waktu(d.waktu)}<br />Kiosk swalayan</div>
        <hr />
        {d.baris.map((b, i) => (
          <div key={i}><div>{b.name}</div><div className="r">{b.ket} <b>{num(b.jumlah)}</b></div></div>
        ))}
        <hr />
        <div className="r">Subtotal {num(d.subtotal)}</div>
        {d.pembulatan !== 0 && <div className="r">Pembulatan {num(d.pembulatan)}</div>}
        <div className="r"><b>TOTAL {rp(d.total)}</b></div>
        <div className="r">{d.metode} {num(d.total)}</div>
        <hr />
        <div className="c">LUNAS<br />Terima kasih<br />Simpan struk ini sebagai bukti bayar</div>
      </div>
    </div>,
    document.body,
  );
}

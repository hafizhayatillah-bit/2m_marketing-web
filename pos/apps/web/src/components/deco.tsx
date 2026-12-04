/* Ikon kartu & judul seksi persis preview final (decorIcons): .ichip c0..c4 dipilih dari kata kunci label. */
import { Children, cloneElement, isValidElement } from 'react';

const SI: Record<string, string> = {cart:'<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h3l2.4 11.4a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 2-1.5L21 7H6"/>', receipt:'<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 8h6M9 12h6"/>', trend:'<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>', box:'<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>', wallet:'<path d="M3 7a2 2 0 0 1 2-2h13v4"/><rect x="3" y="7" width="18" height="13" rx="2"/><circle cx="16.5" cy="13.5" r="1.2"/>', cash:'<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>', users:'<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5.5a3 3 0 0 1 0 5.5M18 14.5c1.8.8 3 2.5 3 5.5"/>', tag:'<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>', clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', pie:'<path d="M12 3v9h9a9 9 0 1 1-9-9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>', alert:'<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>', store:'<path d="M4 9l1.5-5h13L20 9"/><path d="M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0A2.7 2.7 0 0 0 20 9"/><path d="M5 12v8h14v-8"/>', percent:'<path d="M19 5L5 19"/><circle cx="7" cy="7" r="2.2"/><circle cx="17" cy="17" r="2.2"/>', truck:'<path d="M2 6h11v10H2zM13 9h4l4 3v4h-8"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>', star:'<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>', list:'<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>', palette:'<path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 1.5-2.2-.5-1.2.3-2.3 1.6-2.3H17a4 4 0 0 0 4-4c0-5-4-9.5-9-9.5z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7" r="1"/>', gift:'<rect x="3" y="8" width="18" height="4"/><path d="M12 8v13M5 12v9h14v-9"/><path d="M12 8c-2 0-4-1-4-3a2 2 0 0 1 4 0 2 2 0 0 1 4 0c0 2-2 3-4 3z"/>', calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'};
const KW: [RegExp, string][] = [[/penjualan|pendapatan|omzet/, 'cart'], [/transaksi|invoice|faktur/, 'receipt'], [/laba|margin|naik|tren/, 'trend'], [/stok|barang|produk|item/, 'box'], [/piutang|utang|hutang|tagihan/, 'wallet'], [/pengeluaran|biaya|hpp|kas/, 'cash'], [/konsumen|pelanggan|rekan|user|kasir|member/, 'users'], [/harga|poin|diskon|nilai/, 'tag'], [/shift|jam|waktu|tempo|umur|rata/, 'clock'], [/metode|kategori|kontribusi|per /, 'pie'], [/menipis|perlu|selisih|kedaluwarsa|rusak|void/, 'alert'], [/cabang|toko|kiosk/, 'store'], [/pesanan|kirim|antar/, 'truck'], [/tanggal|periode|hari/, 'calendar']];

export const iconFor = (t: string) => { const s = (t || '').toLowerCase(); const k = KW.find(([re]) => re.test(s)); return k ? k[1] : 'star'; };

export function IChip({ label, i = 0 }: { label: string; i?: number }) {
  return (
    <span className={`ichip c${i % 5}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: SI[iconFor(label)] ?? SI.star }} />
    </span>
  );
}

/** Judul seksi panel (.h3s) dengan ikon. */
export function H3({ children, i = 0, style }: { children: string; i?: number; style?: React.CSSProperties }) {
  return <h3 className="h3s hasic" style={style}><IChip label={children} i={i + 1} />{children}</h3>;
}

/** Deret kartu metrik (.cards5): warna latar & ikon berurutan seperti preview. */
export function Cards({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  let n = 0;
  return <div className="cards5" style={style}>{Children.map(children, (c) => (isValidElement(c) ? cloneElement(c as React.ReactElement<{ i?: number }>, { i: n++ }) : c))}</div>;
}

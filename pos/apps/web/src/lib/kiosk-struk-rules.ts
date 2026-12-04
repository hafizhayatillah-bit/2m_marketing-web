/** Aturan murni struk kiosk (WP-07). Tanpa React/DOM, dites dari `apps/api/test/kiosk-struk.test.ts`. */

export interface StrukItem { productId?: string; name?: string; unitName?: string; qty?: number; unitPrice?: number }
export interface StrukOrder {
  number: string; status: string; total: number; subtotal?: number; deliveryFee?: number;
  items?: StrukItem[]; createdAt?: string; payment?: { provider?: string; paidAt?: string | null } | null;
}
export interface StrukBaris { name: string; ket: string; jumlah: number }
export interface StrukData {
  number: string; waktu: string; baris: StrukBaris[];
  subtotal: number; pembulatan: number; total: number; metode: string;
}

/** Status pesanan yang dianggap lunas di layar kiosk. */
export const lunas = (status: string) => status === 'DIBAYAR' || status === 'SELESAI';

/** Kunci sessionStorage penanda struk pesanan ini sudah dicetak. */
export const strukKey = (number: string) => `kiosk-struk:${number}`;

/**
 * Cetak otomatis hanya kalau: cetak struk aktif untuk cabang ini, pesanan lunas,
 * kiosk tidak sedang offline, dan struk pesanan ini belum pernah dicetak.
 */
export function perluCetak(o: { status: string } | null, cetakAktif: boolean, offline: boolean, sudah: boolean): boolean {
  return !!o && cetakAktif && !offline && !sudah && lunas(o.status);
}

/** Isi struk dari respons pesanan kiosk. Pembulatan = total − subtotal − ongkir. */
export function strukData(o: StrukOrder): StrukData {
  const baris = (o.items ?? []).map((l) => {
    const qty = Number(l.qty) || 0, harga = Number(l.unitPrice) || 0;
    return { name: l.name || 'Barang', ket: `${qty} ${l.unitName ?? ''} x ${harga.toLocaleString('id-ID')}`.replace(/\s+x/, ' x'), jumlah: qty * harga };
  });
  const subtotal = o.subtotal ?? baris.reduce((s, b) => s + b.jumlah, 0);
  const pembulatan = o.total - subtotal - (o.deliveryFee ?? 0);
  return { number: o.number, waktu: o.payment?.paidAt ?? o.createdAt ?? new Date().toISOString(), baris, subtotal, pembulatan, total: o.total, metode: 'QRIS' };
}

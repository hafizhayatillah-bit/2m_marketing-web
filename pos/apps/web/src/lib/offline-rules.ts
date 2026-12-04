/** Aturan antrean offline (murni, mudah dites). */
export const offlineNo = (terminal: string, seq: number) => `OFL-${terminal}-${String(seq).padStart(4, '0')}`;

/** Jeda antar percobaan sinkron: 5, 10, 20, 40, ... detik, maksimal 5 menit. */
export const backoffMs = (attempts: number) => Math.min(300_000, 5_000 * 2 ** Math.max(0, attempts));

export interface QueuedSale { clientUuid: string; offlineNo: string; attempts: number; nextTryAt: number }
export const dueForSync = (q: QueuedSale[], now: number) => q.filter((x) => x.nextTryAt <= now);

/** Pencarian katalog lokal saat offline (nama / kode / barcode). */
export function filterCatalog<T extends { name: string; code: string; barcode: string | null }>(items: T[], q: string): T[] {
  const s = q.trim().toLowerCase();
  if (!s) return items.slice(0, 120);
  return items.filter((p) => p.name.toLowerCase().includes(s) || p.code.toLowerCase().includes(s) || p.barcode === q.trim()).slice(0, 120);
}

/** Transaksi offline hanya boleh Tunai. */
export const offlineAllowed = (method: string) => method === 'TUNAI';

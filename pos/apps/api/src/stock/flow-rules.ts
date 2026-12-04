/** Aturan alur transfer stok & opname (murni). */
export type TransferStatus = 'DIAJUKAN' | 'DISETUJUI' | 'DIKIRIM' | 'DITERIMA' | 'DITOLAK' | 'DIBATALKAN';

const NEXT: Record<TransferStatus, TransferStatus[]> = {
  DIAJUKAN: ['DISETUJUI', 'DITOLAK', 'DIBATALKAN'],
  DISETUJUI: ['DIKIRIM', 'DIBATALKAN'],
  DIKIRIM: ['DITERIMA'],
  DITERIMA: [], DITOLAK: [], DIBATALKAN: [],
};
export const canTransfer = (from: TransferStatus, to: TransferStatus) => NEXT[from].includes(to);

/** Yang menerima tidak boleh lebih dari yang dikirim; selisih = susut di jalan. */
export function receiveCheck(sent: number, received: number): { ok: boolean; shortage: number; message?: string } {
  if (!Number.isInteger(received) || received < 0) return { ok: false, shortage: 0, message: 'Jumlah diterima tidak valid' };
  if (received > sent) return { ok: false, shortage: 0, message: 'Jumlah diterima melebihi yang dikirim' };
  return { ok: true, shortage: sent - received };
}

export type CountStatus = 'DRAFT' | 'DIKIRIM' | 'FINAL' | 'DITOLAK';
const CN: Record<CountStatus, CountStatus[]> = { DRAFT: ['DIKIRIM'], DIKIRIM: ['FINAL', 'DITOLAK', 'DRAFT'], FINAL: [], DITOLAK: [] };
export const canCount = (from: CountStatus, to: CountStatus) => CN[from].includes(to);

/** Ringkasan selisih opname (untuk ditampilkan sebelum finalisasi). */
export function opnameDiff(system: Map<string, number>, lines: { productId: string; counted: number }[]) {
  return lines.map((l) => ({ productId: l.productId, system: system.get(l.productId) ?? 0, counted: l.counted, delta: l.counted - (system.get(l.productId) ?? 0) }));
}

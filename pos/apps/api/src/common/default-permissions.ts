import type { Role } from './roles';

/** Izin per aksi bawaan (bisa diubah Superadmin di halaman Izin Aksi). */
export const DEFAULT_ACTION_PERMISSIONS: {
  key: string; label: string; category: string; description: string; allowedRoles: Role[];
}[] = [
  { key: 'transactions.change_payment_method', label: 'Ubah Metode Pembayaran', category: 'transactions', description: 'Mengubah metode pembayaran pada invoice yang sudah dibuat. Perubahan dicatat dan piutang disesuaikan otomatis.', allowedRoles: ['KEPALA_CABANG'] },
  { key: 'transactions.sell', label: 'Berjualan di layar kasir', category: 'transactions', description: 'Membuat transaksi penjualan.', allowedRoles: ['KEPALA_CABANG', 'KASIR'] },
  { key: 'transactions.return', label: 'Retur penjualan', category: 'transactions', description: 'Membuat retur dari invoice.', allowedRoles: ['KEPALA_CABANG', 'KASIR'] },
  { key: 'purchase.create', label: 'Buat & ajukan PO', category: 'purchase', description: 'Membuat dan mengajukan pesanan pembelian, termasuk antar cabang.', allowedRoles: ['KEPALA_CABANG'] },
  { key: 'purchase.approve', label: 'Setujui / tolak / batalkan PO', category: 'purchase', description: 'Hanya Superadmin.', allowedRoles: [] },
  { key: 'purchase.receive', label: 'Rilis stok (terima barang PO)', category: 'purchase', description: 'Mencatat barang yang datang.', allowedRoles: ['KEPALA_CABANG'] },
  { key: 'stock.adjust', label: 'Penyesuaian stok', category: 'stock', description: 'Manual, massal, import, dan finalisasi stok opname. Hanya Superadmin.', allowedRoles: [] },
  { key: 'stock.count', label: 'Input hitungan stok opname', category: 'stock', description: 'Mengisi hasil hitung fisik; penyesuaian tetap oleh Superadmin.', allowedRoles: ['KEPALA_CABANG', 'KASIR'] },
  { key: 'stock.transfer', label: 'Ajukan, kirim, terima transfer stok', category: 'stock', description: 'Alur transfer antar cabang. Persetujuan tetap oleh Superadmin.', allowedRoles: ['KEPALA_CABANG'] },
  { key: 'finance.expense', label: 'Catat pengeluaran', category: 'finance', description: 'Menambah data pengeluaran cabang.', allowedRoles: ['KEPALA_CABANG'] },
  { key: 'finance.pay_debt', label: 'Bayar hutang', category: 'finance', description: 'Mencatat pembayaran hutang supplier.', allowedRoles: ['KEPALA_CABANG'] },
  { key: 'kiosk.confirm_payment', label: 'Konfirmasi bayar kiosk', category: 'kiosk', description: 'Membuka panel staf di kiosk swalayan dengan PIN pribadi: tandai lunas / batalkan pesanan QRIS manual. Kasir yang diberi izin ini bisa membuat PIN di menu PIN Saya.', allowedRoles: ['KEPALA_CABANG'] },
  { key: 'finance.receive_receivable', label: 'Terima pembayaran piutang', category: 'finance', description: 'Mencatat pembayaran piutang pelanggan.', allowedRoles: ['KEPALA_CABANG', 'KASIR'] },
];

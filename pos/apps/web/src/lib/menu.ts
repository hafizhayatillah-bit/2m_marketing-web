import type { Role } from './api';

export interface MenuLeaf {
  label: string;
  href: string;
  roles?: Role[];
  /** Fase pengerjaan (spesifikasi bagian 10) supaya halaman yang belum jadi memberi info yang jelas. */
  phase: number;
}
export interface MenuGroup {
  section: string;
  label: string;
  icon: 'home' | 'database' | 'building' | 'box' | 'cart' | 'chart' | 'globe';
  href?: string;
  roles?: Role[];
  phase?: number;
  children?: MenuLeaf[];
}

const SA: Role[] = ['SUPERADMIN'];
const SA_KC: Role[] = ['SUPERADMIN', 'KEPALA_CABANG'];

/** Struktur menu mengikuti sistem lama + tambahan di spesifikasi. */
export const MENU: MenuGroup[] = [
  { section: 'Beranda', label: 'Dashboard', icon: 'home', href: '/dashboard', roles: SA_KC, phase: 0 },
  {
    section: 'Manajemen', label: 'Data Master', icon: 'database', roles: SA_KC, children: [
      { label: 'Kategori Barang', href: '/master/kategori', phase: 1 },
      { label: 'Sub Kategori Barang', href: '/master/subkategori', phase: 1 },
      { label: 'Master Satuan', href: '/master/satuan', phase: 1 },
      { label: 'Master Barang', href: '/master/barang', phase: 1 },
      { label: 'Master Bank', href: '/master/bank', phase: 1 },
      { label: 'Kategori Konsumen', href: '/master/kategori-konsumen', phase: 1 },
      { label: 'Metode Pembayaran', href: '/master/metode-pembayaran', phase: 1 },
      { label: 'Opsi Pengiriman', href: '/master/opsi-pengiriman', phase: 1 },
      { label: 'Master Supplier', href: '/master/supplier', phase: 1 },
      { label: 'Kategori Pengeluaran', href: '/master/kategori-pengeluaran', phase: 1 },
      { label: 'Program Poin', href: '/master/program-poin', roles: SA, phase: 1 },
      { label: 'Manajemen Menu', href: '/master/menu', roles: SA, phase: 1 },
      { label: 'Akses Menu', href: '/master/akses-menu', roles: SA, phase: 1 },
      { label: 'Global Settings', href: '/master/pengaturan', roles: SA, phase: 1 },
      { label: 'Izin Aksi', href: '/master/izin-aksi', roles: SA, phase: 1 },
    ],
  },
  {
    section: 'Manajemen', label: 'Administrasi', icon: 'building', roles: SA_KC, children: [
      { label: 'Data Cabang', href: '/admin/cabang', roles: SA, phase: 2 },
      { label: 'Data User', href: '/admin/user', roles: SA, phase: 5 },
      { label: 'Data Pengeluaran', href: '/admin/pengeluaran', phase: 5 },
      { label: 'Data Konsumen', href: '/admin/konsumen', phase: 5 },
      { label: 'Data Utang', href: '/admin/utang', phase: 3 },
      { label: 'Data Piutang', href: '/admin/piutang', phase: 5 },
    ],
  },
  {
    section: 'Data Cabang', label: 'Stok Cabang', icon: 'box', roles: SA_KC, children: [
      { label: 'Overview Produk', href: '/stok/overview', phase: 2 },
      { label: 'Data Barang', href: '/stok/barang', phase: 2 },
      { label: 'Stok Tertahan', href: '/stok/tertahan', phase: 2 },
      { label: 'History Barang', href: '/stok/history', phase: 2 },
      { label: 'Stok Opname', href: '/stok/opname', phase: 2 },
      { label: 'Transfer Stok', href: '/stok/transfer', phase: 2 },
    ],
  },
  {
    section: 'Transaksi', label: 'Transaksi', icon: 'cart', roles: SA_KC, children: [
      { label: 'Layar Kasir', href: '/kasir', phase: 4 },
      { label: 'Pemesanan Barang (PO)', href: '/transaksi/po', phase: 3 },
      { label: 'Riwayat Transaksi', href: '/transaksi/riwayat', phase: 4 },
      { label: 'Draft Invoice', href: '/transaksi/draft', phase: 4 },
      { label: 'Laporan Shift', href: '/transaksi/shift', phase: 4 },
    ],
  },
  {
    section: 'Transaksi', label: 'Kiosk', icon: 'globe', roles: SA_KC, children: [
      { label: 'Pesanan Masuk', href: '/transaksi/pesanan', phase: 4 },
      { label: 'Katalog Kiosk', href: '/toko-online/katalog', phase: 4 },
      { label: 'Pengaturan Kiosk & Pembayaran', href: '/admin/toko', roles: SA, phase: 4 },
      { label: 'Perangkat Kiosk', href: '/admin/kiosk', roles: SA, phase: 4 },
    ],
  },
  {
    section: 'Laporan', label: 'Laporan', icon: 'chart', roles: SA_KC, children: [
      { label: 'Laba', href: '/laporan/laba', phase: 6 },
      { label: 'URM', href: '/laporan/urm', phase: 6 },
      { label: 'Pengeluaran', href: '/laporan/pengeluaran', phase: 6 },
      { label: 'Penyesuaian Stok', href: '/laporan/penyesuaian', roles: SA, phase: 6 },
      { label: 'Poin', href: '/laporan/poin', phase: 6 },
    ],
  },
];

export function allowed(roles: Role[] | undefined, role: Role) {
  return !roles || roles.includes(role);
}

export function findLeaf(pathname: string): MenuLeaf | undefined {
  for (const g of MENU) for (const c of g.children ?? []) if (c.href === pathname) return c;
  return undefined;
}

export const PHASE_LABEL: Record<number, string> = {
  0: 'Fase 0 · Fondasi',
  1: 'Fase 1 · Data Master',
  2: 'Fase 2 · Stok & Cabang',
  3: 'Fase 3 · Pembelian',
  4: 'Fase 4 · Kasir & Penjualan',
  5: 'Fase 5 · Administrasi & Keuangan',
  6: 'Fase 6 · Dashboard & Laporan',
};

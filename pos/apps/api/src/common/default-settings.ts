/** Global Settings bawaan, dikelompokkan seperti rencana UI (Branding, Kasir, Harga & Diskon, Poin, Stok). */
export const DEFAULT_SETTINGS: {
  key: string; label: string; group: string; type: 'boolean' | 'string' | 'number' | 'json' | 'select';
  value: unknown; description: string;
}[] = [
  { key: 'app_name', label: 'Nama aplikasi', group: 'Branding', type: 'string', value: '2M Sembako', description: 'Tampil di judul, struk, dan kartu member.' },
  { key: 'shift_require_kacab_pin', label: 'Wajib PIN Kepala Cabang bila selisih kas besar', group: 'Kasir', type: 'boolean', value: true, description: 'Tutup shift dengan selisih di atas toleransi harus disetujui Kepala Cabang cabang itu dengan PIN pribadinya.' },
  { key: 'qr_scanner_lock', label: 'Kunci scan QR saat pembayaran', group: 'Kasir', type: 'boolean', value: true, description: 'Aktif: scan barcode diabaikan selama jendela pembayaran terbuka. Mati: barang yang di-scan langsung ditambah ke belanja.' },
  { key: 'cart_lock_enabled', label: 'Kunci keranjang saat checkout', group: 'Kasir', type: 'boolean', value: false, description: 'Selama jendela pembayaran terbuka, isi belanja tidak bisa diubah sama sekali (qty, hapus, harga, diskon).' },
  { key: 'cart_lock_timeout', label: 'Durasi kunci keranjang (menit)', group: 'Kasir', type: 'number', value: 30, description: 'Lama stok transaksi yang ditahan (Draft Invoice) dikunci sebelum dilepas otomatis.' },
  { key: 'remove_item_lock', label: 'Kunci hapus item saat pembayaran', group: 'Kasir', type: 'boolean', value: false, description: 'Barang tidak bisa dihapus dari rincian di jendela pembayaran.' },
  { key: 'quantity_controls_lock', label: 'Kunci tombol qty saat pembayaran', group: 'Kasir', type: 'boolean', value: false, description: 'Tombol − / + di rincian jendela pembayaran dimatikan.' },
  { key: 'price_input_disabled', label: 'Harga baku', group: 'Harga & Diskon', type: 'boolean', value: false, description: 'Aktif: harga tidak bisa diubah manual di kasir. Mati: kasir boleh mengubah harga per barang, termasuk di bawah modal (mis. telur saat harga turun); selisihnya mengurangi laba.' },
  { key: 'discount_controls_mode', label: 'Mode kontrol diskon', group: 'Harga & Diskon', type: 'select', value: 'force_disabled', description: 'Siapa yang boleh memberi diskon nota di kasir. Aktif bersyarat = hanya Kepala Cabang & Superadmin.' },
  { key: 'discount_controls_lock', label: 'Kunci kontrol diskon saat pembayaran', group: 'Harga & Diskon', type: 'boolean', value: false, description: 'Diskon hanya bisa diisi di keranjang, tidak bisa diubah di jendela pembayaran.' },
  { key: 'additional_branch_price', label: 'Biaya tambahan jual ke cabang lain (per unit)', group: 'Harga & Diskon', type: 'number', value: 0, description: 'Ditambahkan ke harga modal saat menjual ke cabang lain.' },
  { key: 'allow_negative_stock', label: 'Izinkan stok minus', group: 'Stok', type: 'boolean', value: false, description: 'Aktif: kasir tetap bisa menjual walau stok sistem habis (transaksi ditandai untuk dicek). Default tidak boleh.' },
  { key: 'stock_cutoff_time', label: 'Jam kunci nilai stok harian', group: 'Stok', type: 'string', value: '20:00', description: 'Format JJ:MM (WIB). Setiap hari pada jam ini stok semua cabang dikunci sebagai histori di Data Barang.' },
  { key: 'ttl_kasir', label: 'Batas waktu kunci stok Kasir', group: 'Omnichannel & Shift', type: 'number', value: 30, description: 'Menit tanpa aktivitas sebelum kunci dilepas.' },
  { key: 'ttl_kiosk', label: 'Batas waktu kunci stok Kiosk', group: 'Omnichannel & Shift', type: 'number', value: 15, description: 'Menit menunggu dibayar.' },
  { key: 'ttl_online', label: 'Batas waktu kunci stok E-commerce', group: 'Omnichannel & Shift', type: 'number', value: 30, description: 'Menit menunggu pembayaran online.' },
  { key: 'cash_tolerance', label: 'Toleransi selisih kas', group: 'Omnichannel & Shift', type: 'number', value: 5000, description: 'Di atas ini wajib alasan dan verifikasi Kepala Cabang (Rp).' },
  { key: 'drawer_limit', label: 'Batas uang di laci', group: 'Omnichannel & Shift', type: 'number', value: 5000000, description: 'Lewat dari ini kasir diminta setor ke brankas (Rp).' },
  { key: 'shop_enabled', label: 'Toko online bawaan buka', group: 'Toko Online', type: 'boolean', value: false, description: 'Mati (bawaan): halaman /toko dan API /api/shop/* ditutup, serta menu dan setelan khusus online disembunyikan. Kiosk dan kasir tidak terpengaruh.' },
  { key: 'shop_delivery_flat', label: 'Ongkir flat (Rp)', group: 'Toko Online', type: 'number', value: 10000, description: 'Berlaku untuk pesanan diantar.' },
  { key: 'shop_free_delivery_above', label: 'Gratis ongkir mulai belanja (Rp)', group: 'Toko Online', type: 'number', value: 0, description: '0 = tidak ada gratis ongkir.' },
  { key: 'shop_ecom_buffer', label: 'Cadangan stok untuk pembeli di toko', group: 'Omnichannel & Shift', type: 'number', value: 5, description: 'E-commerce melihat stok tersedia dikurangi angka ini (satuan dasar).' },
  { key: 'loyalty', label: 'Program poin', group: 'Poin', type: 'json', description: 'Saklar dan aturan program poin (spesifikasi 5.7).', value: {
    enabled: false, appliesTo: ['WARUNG_AGEN'], branchCodes: 'ALL', spendPerPoint: 10000, pointValue: 100,
    minRedeem: 50, maxRedeemPercent: 50, expireMonthsInactive: 6,
  } },
  { key: 'menu_access', label: 'Akses menu per peran & user', group: 'Sistem', type: 'json', description: 'Diatur dari halaman Akses Menu.', value: { roles: {}, users: {} } },
  { key: 'menu_layout', label: 'Susunan menu sidebar', group: 'Sistem', type: 'json', description: 'Diatur dari halaman Manajemen Menu (urutan & tampil/sembunyi).', value: { order: [], hidden: [] } },
];

/** Kunci lama yang sudah diganti: dihapus saat seed supaya tidak muncul lagi di Global Settings. */
export const OBSOLETE_SETTINGS = ['shift_override_pin', 'ecom_buffer'];

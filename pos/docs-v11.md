## v11 — Kiosk, Toko Online, Pembayaran QRIS
- API: modul `commerce` (Payment/Order/KioskDevice di schema; Branch.ecomEnabled). Penyedia pembayaran: `midtrans` (QRIS Core API, diverifikasi dari dokumen) dan `manual` (staf konfirmasi). Xendit BELUM diimplementasi (API tidak terverifikasi); tinggal implement interface `PaymentProvider`.
- Webhook publik `POST /api/payments/webhook/midtrans`: cek signature SHA512, lalu tanya ulang status ke Midtrans. Signature formula belum terkonfirmasi di dokumen yang dibaca; karena status selalu dicek ulang, aman.
- Kiosk: pairing kode 6 digit sekali pakai (5 salah = kunci 30 dtk per IP), token header `x-kiosk-token`. Tahan stok 15 mnt; setelah bayar: komit stok + catat Sale channel KIOSK (SELESAI).
- Toko online: `/toko` (lokasi GPS -> cabang terdekat dalam radius, buffer stok 5, tahan 30 mnt, ongkir flat/gratis di atas X di Global Settings grup Toko Online).
- Back office: Pesanan Masuk, Perangkat Kiosk, Toko & Pembayaran, Data Cabang (lat/lng/radius/ecomEnabled).
- Env baru: PAYMENT_PROVIDER, MIDTRANS_ENV, MIDTRANS_SERVER_KEY, MANUAL_QRIS_IMAGE_URL.
- Belum diuji build penuh (npm diblokir di cloud); logika murni lulus 59 tes, sintaks web bersih.
- Sisa: program poin + laporan poin, layar daftar penjualan offline bertanda, import/export halaman lain, update Spec Doc.

## v12 — Penyamaan UI dengan preview final
- Fondasi: mode gelap lembut (ikut perangkat + tombol tema), tabel gaya preview, tombol aksi ikon (IconBtn), Pill status, Drawer/FormDrawer (tambah/ubah), Modal, Switch, SearchBox, KPI dengan penanda.
- Layar Kasir ditulis ulang: full-screen 100dvh, chip kategori, kartu produk, keranjang gaya preview, tahan/lanjutkan (F3/F9, disimpan di perangkat), kas laci (F6), Laporan X (F7), bayar F8 (Tunai/QRIS/Transfer/Piutang/Campuran), tutup shift hitung per pecahan (F10, blind count), buka shift hitung pecahan.
- Layar Pelanggan: dua kolom (biru kiri, daftar kanan), live ikut keranjang kasir lewat BroadcastChannel, layar terima kasih + kembalian.
- Dashboard: 6 kartu, donat metode bayar, produk terlaris, stok menipis, perlu perhatian (API dashboard + topProducts/lowItems).
- Kategori jadi pohon (kategori > sub), Satuan/Konsumen/Kategori: tambah & ubah lewat panel geser, aksi ikon.
- Kiosk: gaya baru (header, chip, kartu dengan badge jumlah, keranjang kanan).
- BELUM disamakan: form tambah di Master Barang/User/Pengeluaran/PO (masih form di halaman), halaman Laporan (9 tab laba), Draft Invoice, serah terima shift (sisa laci), PIN kacab saat selisih besar (butuh backend).

## v13
- Data User: tambah & ubah (nama, peran, akses cabang) lewat panel geser. Master Barang: ubah barang (panel lebar), kode tidak bisa diubah. Data Pengeluaran: catat lewat panel geser.
- Laporan Laba: 8 tab (Ringkasan, Laba Bersih, Per Kategori, Tren, Per Produk, Produk Laba Rendah, Per Metode Bayar, Per Invoice); API profit menambah perCategory/perMethod/perInvoice. Tanpa Import.
- Sisa: serah terima sisa laci + PIN kacab (butuh backend), Draft Invoice, form PO/transfer/opname gaya panel, tahan transaksi mengunci stok, layar toko online disamakan.

## v14–v15 (26 Nov 2026)
- v14: serah-terima shift (leftInDrawer/deposited, GET /sales/shifts/last-left), setting `shift_override_pin` (PIN Kepala Cabang bila selisih > toleransi). Fix duplikat `ids` di reports profit.
- v15: UI disamakan PERSIS dengan preview: `apps/web/src/app/preview.css` = salinan CSS preview (tema Permen, `html[data-skin=permen]`, gelap via .dark/.light), di-import sebagai layer(components). Token Tailwind → var preview (@theme inline). Shell (sidebar/topbar), komponen ui.tsx (btn, ibtn, pill, drawer, modal, switch, searchbox, tbl, mcard+ichip), login, dashboard (segs periode, bars, donut, hbars, kv, attn) pakai markup preview. API dashboard: perDay {omzet,kotor,bersih}, piutang.
- Berikutnya: kasir, layar pelanggan, kiosk, toko, master/stok/transaksi/laporan ke markup preview per halaman.

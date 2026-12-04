# Daftar tambahan kiosk 2m-sembako-pos

Tanggal: 4 Desember 2026

**Status 5 Des 2026 (WP-15): seluruh tambahan #0–#12 sudah dikerjakan** (WP-04 sampai WP-09, diuji di WP-12). Yang belum adalah uji di perangkat toko sungguhan dan peralihan Jatibening Baru: lihat bagian Maintenance di `plan.md` dan [runbook](runbook-peralihan-jatibening-baru.md).

Dokumen ini menggantikan [port-kiosk-web-ke-web2m-kiosk.md](port-kiosk-web-ke-web2m-kiosk.md). Acuan kiosk sekarang adalah **2m-sembako-pos**, bukan web2m-kiosk.

## Prinsip

- **Base: kiosk 2m-sembako-pos** (`apps/web/src/app/kiosk/page.tsx`, API `apps/api/src/commerce/`). Kiosk ini dirancang untuk cabang yang punya **kasir dan karyawan aktif**. Itu jadi perilaku bawaan, dan cabang lain tetap begitu.
- **Jatibening Baru berbeda:** kiosknya **swalayan**, dipakai pelanggan tanpa petugas yang selalu berdiri di sebelahnya. Fitur swalayan **hanya menyala di cabang yang diberi tanda swalayan**. Sekarang itu cuma Jatibening Baru.
- Fitur swalayan diambil dari kiosk project ini (`kiosk-web/`) yang sudah jalan di Jatibening. Yang dibawa logika dan perilakunya. Kodenya ditulis ulang di stack 2m-sembako-pos (Next.js 16 + NestJS + Prisma).

## Dua mode kiosk

| | **Kiosk dengan petugas** (bawaan, semua cabang lain) | **Kiosk swalayan** (Jatibening Baru) |
|---|---|---|
| Siapa di dekat kiosk | Kasir / karyawan aktif | Pelanggan sendiri; karyawan tidak selalu di dekat kiosk |
| Layar | Browser biasa, boleh keluar / zoom | Dikunci: layar penuh, tetap menyala, tanpa zoom / klik kanan |
| Internet putus | Karyawan yang menangani | Kiosk tetap terbuka, menampilkan layar offline, pulih sendiri |
| Bayar manual (QRIS statis) | Dikonfirmasi kasir di back office | Dikonfirmasi karyawan lewat panel PIN di kiosk, atau di back office |
| PC kiosk | Setup biasa | Autostart + watchdog, Chrome `--kiosk --kiosk-printing` |

## Sakelar swalayan per cabang (dasar semua fitur swalayan) — ✅ selesai di WP-04

2m-sembako-pos sudah menyimpan setelan toko **per cabang** di Setting `shop_store` → `branches[branchId]` (tipe `StoreCfg`: `online`, `kiosk`, `ambil`, `antar`, …). Setelan ini diatur di **Admin → Toko & Pembayaran**, dan di sana sudah ada sakelar "Kiosk self-order".

Tambahan:
- `StoreCfg.swalayan: boolean`, bawaan `false` (di `DEFAULT_STORE`, `apps/api/src/commerce/commerce.service.ts`, dan di salinannya di `admin/toko/page.tsx`).
- Sakelar baru di bawah "Kiosk self-order": **"Kiosk swalayan (tanpa petugas)"**. Hanya Superadmin, tercatat di audit log.
- Nyalakan untuk cabang Jatibening Baru.
- Kiosk perlu tahu modenya. Tambah field `swalayan` di respons `POST /kiosk/pair` (disimpan di `localStorage`), plus endpoint ringan `GET /kiosk/config` yang dibaca setiap kali kiosk dibuka. Dengan begitu perubahan sakelar berlaku tanpa pairing ulang.

Tidak perlu migration database, karena setelannya disimpan di JSON Setting yang sudah ada.

---

## Ringkasan

Kolom **Berlaku**: *Semua* = semua cabang yang memakai kiosk; *Swalayan* = hanya cabang dengan `swalayan = true` (Jatibening Baru).

Prioritas:
- **P1** = wajib sebelum Jatibening Baru pindah ke kiosk ini.
- **P2** = sangat membantu.
- **P3** = bagus kalau ada.

Ukuran kerja:
- **S** = setengah hari.
- **M** = 1–2 hari.
- **L** = 3+ hari.

| # | Tambahan | Berlaku | Prioritas | Ukuran | Status |
|---|---|---|---|---|---|
| 0 | Sakelar swalayan per cabang (bagian di atas) | — | P1 | S | ✅ WP-04 |
| 1 | Kunci layar: fullscreen, wake lock, anti-zoom / klik kanan, reload harian | Swalayan | P1 | S | ✅ WP-05 |
| 2 | Kiosk tetap terbuka saat offline (service worker `/kiosk` + layar offline) | Swalayan | P1 | M | ✅ WP-06 |
| 3 | Cetak struk otomatis setelah bayar | Swalayan (opsional untuk semua) | P1 | M | ✅ WP-07 |
| 4 | Panel staf di kiosk (PIN) untuk konfirmasi bayar manual | Swalayan | P1 | M | ✅ WP-08 |
| 5 | Paket setup PC toko (autostart + watchdog + panduan) | Swalayan | P1 | S | ✅ WP-05 |
| 6 | Keyboard di layar untuk kotak cari | Semua | P2 | M | ✅ WP-09 |
| 7 | Keypad jumlah barang | Semua | P2 | S | ✅ WP-09 |
| 8 | Peringatan "Masih belanja?" dengan hitung mundur | Semua | P2 | S | ✅ WP-09 |
| 9 | Sinyal hidup + katalog/stok diperbarui berkala | Semua | P2 | S | ✅ WP-06 |
| 10 | Petunjuk bayar manual yang lebih jelas di layar QR | Semua | P2 | S | ✅ WP-09 |
| 11 | Lepas pairing pakai dialog layar + PIN, bukan `window.confirm` | Semua | P3 | S | ✅ WP-08 |
| 12 | Ukuran tampilan mengikuti besar layar | Semua | P3 | S | ✅ WP-09 |

Kolom **Status**: ✅ = sudah dikerjakan di WP tersebut (lihat `plan.md`).

Perkiraan kasar: **P1 ±6–8 hari kerja**, semua **±10–13 hari kerja**.

---

## Sudah ada di 2m-sembako-pos (tidak perlu dibangun)

- **Bayar manual QRIS statis**: `ManualProvider`, gambar QRIS diatur di Toko & Pembayaran. Konfirmasi lunas lewat back office di `POST /commerce/orders/:id/confirm-payment`.
- Midtrans dan Xendit, beserta webhook.
- Pairing kiosk dengan kode 6 digit sekali pakai, token per perangkat, dan halaman Perangkat Kiosk (online / offline, nonaktif, ganti nama, hapus).
- Stok ditahan saat pesanan dibuat, dilepas kalau batal atau kedaluwarsa, dan dikomit saat lunas sambil tercatat sebagai Sale channel KIOSK.
- Pesanan tidak tercatat dua kali saat tombol bayar ditekan berulang (`clientKey`).
- Kotak cari barang dan pilihan satuan (pcs / dus).
- Kalau diam 90 detik, keranjang dikosongkan dan layar kembali ke awal (perlu diperhalus di #8).

---

## Detail per tambahan

### 1. Kunci layar (Swalayan, P1) — ✅ selesai di WP-05
Rujukan: `kiosk-web/src/lib/kiosk.ts` (`lockDownKiosk`). Versi yang sudah dirapikan dengan fungsi pelepas ada di `web2m-kiosk/web2m-kiosk/src/lib/kiosk/kunci.ts` (commit `e6b3872`, branch `kunci-layar-per-cabang`). Isinya bisa dipakai hampir apa adanya.

Yang dikunci:
- Blokir menu tekan-lama / klik kanan, pinch zoom, Ctrl+scroll, Ctrl +/-/0/P/S/O, dan drag gambar.
- Fullscreen otomatis saat sentuhan pertama.
- **Wake Lock**, diminta ulang setiap layar terlihat lagi.
- Muat ulang sekali sehari jam 04.00 kalau keranjang kosong dan tidak ada pesanan.
- CSS `user-select: none`, `touch-action: manipulation`, `overscroll-behavior: none`, hanya lewat kelas di `<html>` saat swalayan.

Tempat: `apps/web/src/lib/kiosk-kunci.ts`, dipanggil di `Shop` dalam `kiosk/page.tsx` hanya kalau `swalayan`.

### 2. Tetap terbuka saat offline (Swalayan, P1) — ✅ selesai di WP-06
Masalah: `public/sw.js` sekarang hanya menangani `/kasir`. Kalau internet mati lalu kiosk swalayan di-reload, Chrome menampilkan halaman error dan tidak ada yang membukanya lagi.

Yang dibawa (rujukan `kiosk-web/public/sw.js`, `kiosk-web/src/components/States.tsx`):
- Tambah cabang `/kiosk` di `sw.js`. Untuk halaman: jaringan dulu, cache sebagai cadangan. Untuk `/_next/static/*`: cache dulu. `/api/*` tidak pernah di-cache.
- Simpan katalog terakhir di `localStorage`. Kalau offline, katalog tetap tampil dan tombol bayar dikunci dengan pesan.
- Kalau belum ada data sama sekali, tampilkan layar "Kiosk sedang offline" yang mencoba lagi otomatis.

Registrasi service worker di `/kiosk` cukup saat swalayan. Cache kiosk tidak boleh mengganggu cache kasir.

### 3. Cetak struk otomatis (Swalayan, P1; opsional untuk semua) — ✅ selesai di WP-07
Masalah: kiosk 2m-sembako-pos sekarang hanya menampilkan nomor pesanan. Di Jatibening, struk adalah bukti bayar bagi pelanggan dan pegangan karyawan.

Yang dibawa (rujukan `kiosk-web/src/components/Receipt.tsx`, `kiosk-web/src/index.css` bagian `@media print`):
- Setelah status lunas, render struk (logo, cabang, nomor, item, total, waktu) lalu panggil `window.print()` **sekali per pesanan** (tandai di `sessionStorage`).
- Lebar kertas 58 / 80 mm per perangkat. Saran: kolom `paperMm` di `KioskDevice`, diatur dari Perangkat Kiosk. Ini butuh migration Prisma kecil. Alternatifnya disimpan di `localStorage` perangkat.
- Pakai format struk yang sama dengan kasir (`invoice-dialog.tsx` / format THERMAL), supaya struk kiosk dan kasir seragam.
- Cetak tanpa dialog hanya kalau Chrome dijalankan dengan `--kiosk-printing` (lihat #5).

Untuk cabang dengan petugas: sediakan sakelar "Cetak struk kiosk" per cabang di `StoreCfg`. Bawaannya mati, kecuali manager ingin semua cabang mencetak.

### 4. Panel staf di kiosk (Swalayan, P1) — ✅ selesai di WP-08
Masalah: di mode manual, lunas dikonfirmasi dari back office. Di cabang berkasir itu wajar karena kasir sedang di depan komputer. Di Jatibening, karyawan tidak selalu memegang perangkat back office, jadi pelanggan menunggu lama.

Yang dibawa (rujukan `kiosk-web/src/screens/Staff.tsx`, pemicu logo di `kiosk-web/src/app/App.tsx`):
- Logo ditekan-tahan 1,5 detik atau di-tap 5×, lalu keypad PIN, lalu daftar pesanan menunggu bayar di cabang ini dengan tombol **Tandai lunas**, **Batalkan**, dan **Cetak ulang struk**.
- PIN: pakai **PIN pribadi** (`User.pinHash`, halaman **PIN Saya**), bukan satu PIN bersama. Dengan begitu audit log mencatat siapa yang mengonfirmasi. Salah 5× langsung terkunci sementara.
  - Catatan: PIN Saya sekarang dirancang untuk Kepala Cabang / Superadmin (persetujuan selisih kas saat tutup shift). Kalau karyawan Jatibening berperan Kasir, menu PIN Saya perlu dibuka juga untuk peran itu, dengan izin aksi baru, misalnya "Konfirmasi bayar kiosk", supaya tidak semua kasir otomatis bisa menyetujui selisih kas.
- API baru di `commerce.module.ts`: endpoint kiosk dengan header `x-kiosk-token` + PIN karyawan. Endpoint ini memanggil `confirmManual` / pembatalan yang sudah ada, dan memeriksa bahwa karyawan punya akses ke cabang perangkat itu serta punya izin aksi yang sesuai.
- Teks peringatan wajib: *cocokkan nominal di aplikasi merchant sebelum tandai lunas.*

### 5. Paket setup PC toko (Swalayan, P1) — ✅ selesai di WP-05
Hampir bisa disalin dari `kiosk-web/setup/`, cukup ganti URL ke `https://<domain-2m-sembako-pos>/kiosk`:
- `install-autostart.ps1`: shortcut Startup + flag Chrome `--kiosk --kiosk-printing --no-first-run --disable-pinch --overscroll-history-navigation=0 --user-data-dir=C:\kiosk-chrome`.
- `kiosk-watchdog.ps1`: menunggu internet, membuka Chrome, membuka lagi kalau crash. File `STOP` dipakai untuk maintenance.
- `PANDUAN-PC-TOKO.md`: akun Windows khusus + auto-login, printer default, matikan gestur 3/4 jari dan edge swipe, layar tidak tidur, Windows Update di luar jam buka.

Tempat: folder baru `setup/kiosk/` di repo 2m-sembako-pos. Profil `C:\kiosk-chrome` sekaligus menyimpan pairing (`localStorage`), jadi kode pairing cukup dimasukkan sekali.

### 6. Keyboard di layar untuk kotak cari (Semua, P2) — ✅ selesai di WP-09
Masalah: kotak cari di header adalah `<input>` biasa. Di Chrome mode kiosk di Windows, keyboard sentuh sering tidak muncul, jadi kotak cari tidak bisa dipakai di layar sentuh.

Yang dibawa: `kiosk-web/src/components/SearchKeyboard.tsx` dan `kiosk-web/src/lib/search.ts`. Pencarian per kata dengan urutan bebas ("5 kg beras" ketemu "Beras Premium 5 kg"), urutan hasil yang lebih pintar, dan kata yang cocok ditebalkan. Pencarian sekarang (`name.includes(q)`) bisa diganti dengan ini.

### 7. Keypad jumlah barang (Semua, P2) — ✅ selesai di WP-09
Rujukan: `kiosk-web/src/components/QtyPad.tsx`. Tap angka jumlah di keranjang untuk membuka keypad. Ketukan pertama mengganti angka lama, dan angka di atas stok langsung dipotong ke `unit.available`. Input jumlah di keranjang sudah `readOnly`, jadi tinggal ditambah `onClick`.

### 8. Peringatan "Masih belanja?" (Semua, P2) — ✅ selesai di WP-09
Sekarang setelah 90 detik diam, keranjang langsung dikosongkan tanpa peringatan. Pelanggan yang sedang mengambil barang di rak bisa kehilangan keranjangnya.

Yang dibawa: `kiosk-web/src/lib/idle.ts` (`useIdle`). Setelah diam, muncul **"Masih belanja?"** dengan hitung mundur 15 detik. Sentuhan apa pun membatalkannya; kalau habis, keranjang dikosongkan. Batas diamnya bisa dibuat setelan (`StoreCfg.idleDetik`).

### 9. Sinyal hidup + katalog diperbarui berkala (Semua, P2) — ✅ selesai di WP-06
- `lastSeenAt` perangkat hanya diperbarui saat kiosk memanggil API, padahal katalog cuma dimuat saat kiosk dibuka atau di-reset. Akibatnya kiosk yang menyala tapi diam terlihat **Offline** di Perangkat Kiosk. Tambah `POST /kiosk/ping` tiap 60 detik.
- Katalog diperbarui berkala: tiap 60 detik saat keranjang kosong, tiap 15 detik saat ada isi. Isi keranjang dipotong kalau stok turun (pola `muatKatalog` di web2m-kiosk / `kiosk-web`).
- Opsional: perintah jarak jauh "Muat ulang" dari Perangkat Kiosk, dibalas lewat ping. Ini memudahkan menerapkan perubahan sakelar swalayan.

### 10. Petunjuk bayar manual lebih jelas (Semua, P2) — ✅ selesai di WP-09
Di mode `manual`, pelanggan harus **mengetik nominal sendiri**. Layar QR perlu menampilkan:
- total besar;
- "ketik nominal persis Rp…";
- "tunjukkan bukti bayar ke petugas";
- hitung mundur waktu bayar (`expiresAt` sudah ada).

Rujukan: `kiosk-web/src/screens/Payment.tsx`.

### 11. Lepas pairing pakai dialog layar + PIN (Semua, P3) — ✅ selesai di WP-08
Tombol ⚙ yang ditekan 7× sekarang memanggil `window.confirm`, yaitu dialog browser yang tidak pas di layar sentuh. Kalau pelanggan iseng menekan, kiosk bisa terlepas dari pairing. Ganti dengan dialog di layar yang meminta PIN karyawan (memakai keypad dari #4).

### 12. Ukuran tampilan mengikuti layar (Semua, P3) — ✅ selesai di WP-09
Rujukan: root `font-size: clamp(16px, calc(1.2vmin + 8px), 24px)` di `kiosk-web/src/index.css`. Kelas kiosk di `preview.css` (`.k2*`) masih banyak memakai px tetap, misalnya lebar keranjang `400px`. Ganti ke rem supaya pas di layar 21" 1920×1080 maupun tablet 1280×800.

---

## Tidak dibawa
- Token perangkat lewat URL (`?token=`) dari kiosk-web. Pairing 6 digit di 2m-sembako-pos lebih aman.
- PIN staf bersama dari env (`KIOSK_STAFF_PIN`). Diganti PIN pribadi (#4).
- Potong stok baru saat lunas dan stok boleh minus. Penahanan stok di 2m-sembako-pos lebih tepat.

## Perlu dijawab manager sebelum mulai

> **Ditutup 5 Des 2026.** Keputusan yang dipakai ada di `plan.md` dan runbook peralihan; daftar di bawah disimpan sebagai riwayat.
1. **Alur barang di Jatibening Baru:** pelanggan mengambil barang sendiri di rak, atau barang disiapkan karyawan di meja pengambilan? Header kiosk sekarang tertulis "ambil barang di meja pengambilan", dan pesanan kiosk langsung berstatus SELESAI setelah lunas. Kalau barang disiapkan karyawan, Jatibening perlu alur DISIAPKAN → SIAP_DIAMBIL seperti pesanan online, mungkin plus layar panggilan TV.
2. **Cetak struk (#3):** cuma Jatibening, atau semua cabang yang punya kiosk?
3. **Konfirmasi bayar manual di Jatibening (#4):** cukup dari panel PIN di kiosk, atau karyawan di sana juga memegang back office?
4. **Peralihan:** kiosk lama (`kiosk-web` di service FastAPI) tetap jalan di Jatibening sampai semua P1 di atas selesai dan diuji. Setelah itu, PC Jatibening dipasang ulang ke 2m-sembako-pos. **Sudah tidak berlaku:** kiosk lama dinonaktifkan di WP-14 (tidak pernah dipakai jualan di cabang mana pun), dan peralihan mengikuti runbook.

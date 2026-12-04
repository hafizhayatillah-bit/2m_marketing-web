# Daftar port: fitur kiosk-web → web2m-kiosk

> **USANG (5 Des 2026, WP-15).** Dokumen ini diganti [tambahan-kiosk-2m-sembako-pos.md](tambahan-kiosk-2m-sembako-pos.md). web2m-kiosk tidak dipakai lagi (keputusan #3 `plan.md`); kiosk dan kasir semua cabang memakai 2m-sembako-pos di `pos/`. `kiosk-web/` dinonaktifkan (WP-14). Isi di bawah disimpan hanya sebagai rujukan sejarah; jangan dipakai sebagai petunjuk kerja.

Tanggal: 4 Desember 2026

Basis ke depan: **web2m-kiosk** (Next.js 14 + Supabase, folder luar `web2m-kiosk/web2m-kiosk/`, Tahap 0–9).
Subfolder `web2m-kiosk/web2m-kiosk/kiosk-2msembako/` adalah salinan lama (Tahap 0–1). Jangan dipakai sebagai basis.

Sumber fitur: **kiosk-web** di repo ini (Vite + React, backend FastAPI).

Kode kiosk-web **tidak bisa disalin mentah**. Bedanya: stack lain (Vite+React Query vs Next.js client component), nama field lain (`name/price/stock` vs `nama/harga/maks`), API lain (`/api/v1/kiosk/*` vs `/api/kiosk/*`). Yang dibawa adalah **logika dan perilakunya**. File di bawah jadi rujukan.

Prioritas:
- **P1:** wajib sebelum dipakai di toko.
- **P2:** sangat membantu pelanggan dan petugas.
- **P3:** bagus kalau ada.

Ukuran kerja:
- **S** = setengah hari.
- **M** = 1–2 hari.
- **L** = 3+ hari.

---

## Ringkasan

| # | Fitur | Prioritas | Ukuran | Butuh ubah database? |
|---|---|---|---|---|
| 1 | Mode bayar manual (QRIS statis) + konfirmasi lunas oleh staf | P1 | M | Ya, sedikit |
| 2 | Paket setup PC toko (autostart + watchdog + panduan) | P1 | S | Tidak |
| 3 | Kiosk tetap terbuka saat offline (service worker) | P1 | M | Tidak |
| 4 | Kunci perangkat: fullscreen, layar tetap nyala, anti-zoom, reload harian (**hanya Jatibening Baru**) | P1 | S | Ya, 1 kolom di `branches` |
| 5 | Pencarian produk + keyboard di layar | P2 | M | Tidak |
| 6 | Keypad jumlah barang | P2 | S | Tidak |
| 7 | Ukuran tampilan mengikuti layar | P2 | S | Tidak |
| 8 | Hitung mundur di "Masih belanja?" + reset otomatis | P2 | S | Tidak |
| 9 | Katalog lebih sering diperbarui saat ada keranjang | P3 | S | Tidak |
| 10 | PWA (manifest + ikon, bisa di-install) | P3 | S | Tidak |
| 11 | Pilihan lebar kertas 58/80 mm per kiosk | P3 | S | Mungkin (kolom di `kiosks`) |

Total kasar: **±8–11 hari kerja** untuk semua. Kalau hanya P1: **±4–5 hari**.

---

## P1: wajib sebelum dipakai di toko

### 1. Mode bayar manual (QRIS statis) + konfirmasi lunas oleh staf
**Masalah di web2m-kiosk:** kalau gateway belum siap atau sedang gangguan, `/api/kiosk/pesan` membalas 503 "Pembayaran sedang tidak tersedia. Silakan bayar di kasir." Toko tidak bisa jualan lewat kiosk sama sekali. Mode dummy juga tidak bisa dipakai, karena pesanan dummy bertanda UJI dan tidak masuk laporan.

**Yang dibawa dari kiosk-web:**
- Penyedia baru `manual` di samping `dummy | midtrans | xendit`. Kiosk menampilkan **gambar QRIS statis toko** + total yang harus diketik pelanggan.
- Pesanan `manual` **bukan** pesanan uji (`uji = false`), jadi masuk laporan.
- Konfirmasi lunas oleh staf setelah mencocokkan mutasi di aplikasi merchant. Saran untuk web2m-kiosk:
  - **Utama:** tombol **"Tandai lunas (manual)"** di Admin → Antrean, untuk pesanan `MENUNGGU_BAYAR` cabang itu. Staf sudah login, jadi tidak perlu PIN, dan tercatat di log audit dengan nama staf.
  - **Cadangan di kiosk (opsional):** tap logo 5× / tekan-tahan → PIN → daftar pesanan menunggu bayar. Ini cocok kalau petugas tidak pegang perangkat admin. Kalau dibawa, PIN-nya per cabang di tabel `settings`, bukan env, dan dibatasi 5× salah lalu terkunci.
- "Ternyata sudah bayar" untuk pesanan yang sudah `KEDALUWARSA`. Reservasi stoknya sudah dilepas, jadi perlu cek ulang stok tersedia sebelum dijadikan LUNAS.

**Rujukan kiosk-web:**
- `kiosk-web/src/screens/Payment.tsx` (layar QRIS statis + teks petunjuk)
- `kiosk-web/src/screens/Staff.tsx` (PinPad, StaffPanel, konfirmasi lunas/batal, cetak ulang)
- `kiosk-web/src/app/App.tsx` (pemicu logo 5× / tekan-tahan 1,5 detik)
- Backend: `app/payments/` dan `app/routers/kiosk.py` (endpoint `staff/*`)

**Tempat di web2m-kiosk:**
- `src/lib/pembayaran/konfigurasi.ts`: tambah `manual`, plus env `KIOSK_QRIS_IMAGE_URL` (atau unggah gambar QRIS per cabang dari Admin → Pembayaran QRIS).
- `src/lib/pembayaran/penyedia.ts`: `buatTagihan('manual')` mengembalikan URL gambar, bukan `qr_string`.
- `src/app/kiosk/KioskApp.tsx` (layar bayar): tampilkan gambar statis + nominal besar + "tunjukkan bukti ke petugas".
- `src/app/admin/antrean/`: aksi tandai lunas, memanggil RPC `tandai_lunas` yang sudah ada. Wajib tulis audit.
- Migration baru: izinkan `penyedia = 'manual'` (cek constraint/enum di `orders`). Kalau tidak ada jalur lain yang memaksa, simpan `dikonfirmasi_oleh` (uuid staf).

**Catatan risiko:** pelanggan bisa salah ketik nominal. Teks di admin harus jelas: *cocokkan nominal di aplikasi merchant sebelum tandai lunas*.

### 2. Paket setup PC toko
**Masalah:** web2m-kiosk hanya menyebut `--kiosk-printing`. Belum ada skrip atau panduan untuk PC toko.

**Yang dibawa (hampir bisa disalin langsung, cukup ganti URL):**
- `kiosk-web/setup/install-autostart.ps1`: shortcut Startup + flag Chrome lengkap (`--kiosk --kiosk-printing --no-first-run --disable-pinch --overscroll-history-navigation=0 --user-data-dir=C:\kiosk-chrome` …).
- `kiosk-web/setup/kiosk-watchdog.ps1`: menunggu internet, membuka Chrome, membuka lagi kalau tertutup atau crash. File `STOP` untuk maintenance.
- `kiosk-web/setup/PANDUAN-PC-TOKO.md`: akun Windows khusus + auto-login, printer default, matikan gestur 3/4 jari dan edge swipe, layar tidak tidur, Windows Update di luar jam buka, notifikasi mati.
- Bagian "Setup tablet Windows" di `kiosk-web/README.md`.

**Tempat di web2m-kiosk:** folder baru `setup/`. URL diganti ke `https://<domain>/kiosk`. Profil Chrome `C:\kiosk-chrome` sekaligus menyimpan cookie pemasangan kiosk, jadi kode pasang 6 karakter cukup dimasukkan sekali.

### 3. Kiosk tetap terbuka saat offline
**Masalah:** kalau internet mati lalu kiosk di-reload atau PC reboot, Chrome menampilkan halaman error dinosaurus. Kiosk tidak pulih sendiri.

**Yang dibawa:**
- Service worker yang menyimpan "cangkang" aplikasi. Untuk halaman: jaringan dulu, cache sebagai cadangan. Untuk aset ber-hash: cache dulu. `/api/*` **tidak pernah** di-cache.
- Layar "Kiosk sedang offline" yang mencoba lagi otomatis kalau belum ada data sama sekali.
- Simpan katalog terakhir supaya produk tetap tampil, dengan tombol bayar dikunci. Bagian ini web2m-kiosk sudah punya.

**Rujukan:** `kiosk-web/public/sw.js`, `kiosk-web/src/main.tsx` (registrasi), `kiosk-web/src/components/States.tsx`.

**Catatan khusus Next.js:** `/kiosk` di web2m-kiosk dirender server dan membaca cookie pemasangan. Service worker sebaiknya:
- hanya terdaftar dengan scope `/kiosk`;
- menyimpan HTML `/kiosk` terakhir yang sukses;
- menyimpan aset `/_next/static/*` (aman, karena nama filenya ber-hash).

Uji ini dengan `next build && next start`, jangan `next dev`.

### 4. Kunci perangkat (hanya cabang Jatibening Baru)
**Keputusan (4 Des 2026):** kunci layar hanya untuk kiosk swalayan di **Jatibening Baru** (`kode = 'JTB-BARU'`). Ini sama seperti di kiosk-web sekarang, yang juga hanya dipasang di Jatibening. Cabang lain masih dilayani kasir, jadi layar kiosk/kasir di sana **tidak** dikunci: tetap bisa zoom, klik kanan, keluar fullscreen, dan layar boleh mati seperti biasa.

**Cara mengaturnya di web2m-kiosk (per cabang, bukan di kode):**
- Migration baru: `alter table public.branches add column if not exists kunci_perangkat boolean not null default false;` lalu `update public.branches set kunci_perangkat = true where kode = 'JTB-BARU';`.
- `src/lib/kiosk/perangkat.ts` (`kioskDariCookie`): ikut ambil `branches.kunci_perangkat`.
- `src/app/kiosk/page.tsx`: teruskan ke `<KioskApp kunciPerangkat={k.cabang.kunci_perangkat} … />`.
- `KioskApp.tsx`: `useEffect(() => { if (kunciPerangkat) return kunciKiosk(); }, [kunciPerangkat])`. Fungsi `kunciKiosk` harus mengembalikan fungsi pelepas listener, supaya kunci benar-benar lepas kalau setelannya dimatikan.
- CSS anti-seleksi/anti-overscroll dipasang lewat kelas di `<main>` (mis. `kunci`), bukan global di `globals.css`. Dengan begitu cabang lain tidak ikut terkunci.
- Admin → Cabang (Super Admin): sakelar **"Kiosk swalayan (kunci layar)"**. Kalau nanti ada cabang lain yang jadi swalayan, cukup dinyalakan dari admin tanpa ubah kode. Perubahan tercatat di log audit, dan kiosk di cabang itu ikut berubah setelah dimuat ulang (bisa lewat "muat ulang jarak jauh").
- Paket setup PC toko (#2) juga cukup dipasang di PC kiosk Jatibening Baru saja.

**Yang dibawa dari `kiosk-web/src/lib/kiosk.ts` (`lockDownKiosk`), hanya aktif kalau `kunciPerangkat = true`:**
- Blokir menu tekan-lama, pinch/Ctrl+scroll zoom, Ctrl+P/S/O/+/-, dan drag gambar.
- Fullscreen otomatis saat sentuhan pertama, kalau dibuka di browser biasa.
- **Wake Lock** supaya layar tidak mati, diminta ulang setiap halaman terlihat lagi.
- Reload otomatis sekali sehari jam 04.00 kalau kiosk sedang diam (cegah memori bocor).
- CSS: `user-select: none`, `touch-action: manipulation`, `overscroll-behavior: none` (lihat `kiosk-web/src/index.css`).

**Catatan:** web2m-kiosk sudah punya perintah "muat ulang jarak jauh" lewat sinyal hidup. Reload harian melengkapi itu, bukan menggantikan.

---

## P2: sangat membantu

### 5. Pencarian produk + keyboard di layar
**Masalah:** dengan 60+ produk, pelanggan cuma bisa geser per kategori.

**Yang dibawa:**
- `kiosk-web/src/lib/search.ts`: pencarian per kata dengan urutan bebas ("5 kg beras" ketemu "Beras Premium 5 kg"). Urutan hasil: nama yang diawali kata yang diketik, lalu yang ada stok. Kata yang cocok ditebalkan (`highlightParts`).
- `kiosk-web/src/components/SearchKeyboard.tsx`: keyboard huruf/angka di layar. Chrome kiosk tidak memunculkan keyboard sentuh Windows, jadi kiosk butuh keyboard sendiri.
- Tampilan "tidak ketemu" + tombol hapus pencarian (lihat `kiosk-web/src/screens/Catalog.tsx`).

**Tempat:** `src/lib/kiosk/cari.ts` (logika, plus unit test di `tests/`) + komponen keyboard di `src/app/kiosk/`. Field `name` diganti `nama`, `category` diambil dari `kategori.nama`.

### 6. Keypad jumlah barang
**Masalah:** beli 20 bungkus mi berarti tap + sebanyak 20 kali.

**Yang dibawa:** `kiosk-web/src/components/QtyPad.tsx`.
- Tap angka jumlah di kartu atau keranjang untuk membuka keypad.
- Ketukan pertama mengganti angka lama.
- Angka di atas stok langsung dipotong ke batas, dengan pesan "Stok hanya N".

**Tempat:** komponen baru, dibuka dari angka qty di `KioskApp.tsx`. Batasnya pakai `p.maks` yang sudah ada.

### 7. Ukuran tampilan mengikuti layar
**Yang dibawa:** root `font-size: clamp(16px, calc(1.2vmin + 8px), 24px)` dari `kiosk-web/src/index.css`. Semua ukuran pakai `rem`, jadi UI ikut membesar di layar 21" 1920×1080. Kolom produk menyesuaikan lebar (`grid-template-columns: repeat(auto-fill, minmax(...))`).

**Catatan:** KioskApp sekarang banyak pakai ukuran px tetap (`text-[110px]`, `h-12`, `text-[26px]`). Perlu diganti ke rem/skala Tailwind. Ini kerja rapi-rapi, bukan logika.

### 8. Hitung mundur di "Masih belanja?"
**Yang dibawa:** `kiosk-web/src/lib/idle.ts` (`useIdle`).
- Setelah diam, muncul peringatan **dengan hitung mundur 15 detik**.
- Kalau habis, keranjang dikosongkan dan layar kembali ke awal.
- Sentuhan apa pun membatalkan.

Pastikan web2m-kiosk juga **mengosongkan keranjang otomatis** kalau tidak dijawab, supaya pelanggan berikutnya tidak melihat belanjaan orang lain. Batas diam (90 detik di web2m vs 60 detik di kiosk-web) diputuskan manager.

---

## P3: bagus kalau ada

### 9. Katalog lebih sering diperbarui
web2m-kiosk memperbarui katalog tiap 60 detik, kiosk-web tiap 12 detik. Karena web2m-kiosk sudah **mereservasi stok saat pesanan dibuat**, risikonya kecil. Saran: tetap 60 detik saat kiosk kosong, 15 detik saat ada isi keranjang.

### 10. PWA
`kiosk-web/public/manifest.webmanifest` + ikon di `kiosk-web/public/icons/`. Di Next.js pakai `src/app/manifest.ts`. Ini cuma untuk ikon dan kemungkinan di-install. Kiosk toko **tetap dijalankan lewat Chrome `--kiosk --kiosk-printing`** (lihat #2).

### 11. Lebar kertas 58/80 mm per kiosk
kiosk-web memilih lebar kertas lewat `?paper=58|80` per tablet (`kiosk-web/src/components/Receipt.tsx`). Di web2m-kiosk lebih rapi jadi kolom `kertas_mm` di tabel `kiosks`, diatur dari Admin → Perangkat Kiosk. Periksa dulu apakah Admin → Resi & Printer sudah mengatur lebar kertas secara global. Kalau semua cabang pakai printer yang sama, fitur ini tidak perlu.

---

## Yang TIDAK perlu dibawa
Bagian ini sudah ada di web2m-kiosk, atau versinya di sana lebih baik:
- Token perangkat lewat URL (`?token=`). Kode pasang 6 karakter lebih aman.
- Potong stok saat PAID + stok boleh minus. Reservasi stok di web2m-kiosk lebih tepat.
- Mock payment. Dummy + halaman simulasi di HP sudah setara.
- Panel staf untuk cetak ulang struk. Sudah ada di Admin (cetak ulang = SALINAN + log).

## Keputusan yang perlu dari manager sebelum mulai
1. **Mode manual (#1):** konfirmasi lunas cukup dari Admin → Antrean, atau perlu juga PIN di kiosk?
2. **Data:** web2m-kiosk punya database Supabase sendiri, terpisah dari FastAPI/`admin-pos-web`. Produk dan stok mau dipindah ke Supabase, atau web2m-kiosk disambungkan ke backend yang ada? Ini menentukan apakah stok kiosk dan stok POS kasir menyatu.
3. **Batas diam (#8):** 60 atau 90 detik?

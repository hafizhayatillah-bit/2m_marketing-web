# Asal salinan `pos/`

- Sumber: repo `hadadnurihsan/2m-sembako-pos`, versi **v29.7**, commit **`031b25c`**.
- Diimpor: 4 Desember 2026 (WP-01), hanya file yang dilacak git. Riwayat git manager tidak ikut.
- Tidak ikut: `.git/`, `.env`, `node_modules/`, `dist/`, `.next/`, `*.tsbuildinfo`.

## Aturan
Setiap perubahan kita di `pos/` dicatat singkat di bagian "Perubahan kita" di bawah, supaya update dari manager bisa disamakan manual.

## Perubahan kita
- WP-01: hapus `render.yaml` POS (digabung ke `render.yaml` root di WP-03; isinya di bawah); hapus `*.tsbuildinfo` yang ikut ter-commit di sumber; tambah `.env.example`; README disesuaikan.
- WP-02: skema database lewat migrasi Prisma, bukan `db push`.
  - Baru `apps/api/prisma/migrations/` (baseline `20261204035235_awal`, setara skema v29.7).
  - Baru `apps/api/src/prisma/pg-adapter.ts`: `DATABASE_URL` dibaca untuk `schema=` (opsi `schema` PrismaPg + `SET search_path` di `onConnect` pg-pool), `connection_limit` (pool `max`, bawaan 4), dan `sslmode` (require = SSL tanpa verifikasi). `prisma.service.ts` dan `prisma/seed.ts` memakai helper ini. Tes: `test/pg-adapter.test.ts`.
  - `apps/api/Dockerfile` CMD: `prisma migrate deploy` menggantikan `prisma db push`.
  - Skrip `db:push` diganti `db:migrate` (migrate dev) dan `db:deploy` (migrate deploy), di root dan `apps/api`. `pg` dinaikkan ke `^8.23.0` (butuh `onConnect`).
  - `docker-compose.yml` dan `.env.example`: `DATABASE_URL` memakai `?schema=pos`. README: bagian "Database (Supabase, schema `pos`)".
  - Saat menyamakan dengan versi manager: perubahan `schema.prisma` dari manager harus dibuatkan migrasi baru di sini (`npm run db:migrate -- --name <nama>`). Jangan pakai `db push`.
- WP-03: web POS jadi **ekspor statis** (static site Render), API POS jalan di container website (`Dockerfile` root, bukan `apps/api/Dockerfile`).
  - `apps/web/next.config.ts`: `output: 'export'`, `trailingSlash: true`, `images.unoptimized` saat build. `rewrites()` hanya saat `next dev`; `headers()` dipindah ke `render.yaml` root (static site). `output: 'standalone'` dan `outputFileTracingRoot` dihapus.
  - `apps/web/src/app/page.tsx`: `redirect('/dashboard')` server diganti `router.replace` di browser.
  - `apps/web/src/app/(admin)/[...slug]/page.tsx` dihapus, diganti `apps/web/src/app/not-found.tsx` (pesan "Halaman tidak ditemukan" yang sama). Semua menu sudah punya halaman sendiri, jadi cabang "segera hadir" tidak dipakai.
  - Baru `apps/web/src/lib/pathname.ts`: `usePathname` tanpa garis miring di akhir (karena `trailingSlash`). Tujuh file memakai ini, bukan `next/navigation`: `(admin)/layout.tsx`, `(admin)/master/barang/page.tsx`, `not-found.tsx`, `components/crud.tsx`, `components/navigation-progress.tsx`, `components/sidebar.tsx`, `lib/session.tsx`. **Halaman baru dari manager yang memakai `usePathname` harus diarahkan ke `@/lib/pathname` juga**, kalau tidak menu aktif dan hak akses menu tidak cocok.
  - `apps/web/Dockerfile`: build ekspor lalu disajikan Caddy (`apps/web/Caddyfile`, `/api/*` diteruskan ke API). Hanya untuk docker-compose/uji lokal. `docker-compose.yml`: build args web dihapus.
  - `apps/api/src/main.ts`: host dari env `HOST` (bawaan tetap `0.0.0.0`); di container Render `127.0.0.1`.
  - `next start` tidak bisa dipakai lagi untuk build produksi lokal; pakai `docker compose up --build` atau sajikan `apps/web/out/` dengan proxy `/api`.
- WP-04: sakelar **kiosk swalayan** per cabang + `GET /api/kiosk/config`. Tanpa migrasi (disimpan di Setting `shop_store`).
  - Baru `apps/api/src/commerce/store-rules.ts`: `StoreCfg` dan `DEFAULT_STORE` dipindah ke sini dari `commerce.service.ts` (masih diekspor ulang dari sana), field baru `swalayan` (bawaan `false`, hanya `true` persis yang dianggap nyala), `storeFor()`, `swalayanChanges()`, `canChangeSwalayan()`.
  - `commerce.service.ts`: `settings()` memakai `storeFor()`; `pair()` juga mengembalikan `swalayan`; baru `kioskConfig(token)` → `{ swalayan, branchName, storeName }` (`storeName` dari setting `app_name`).
  - `commerce.module.ts`: `GET /kiosk/config` (header `x-kiosk-token`). `PATCH /commerce/store` menolak perubahan `swalayan` dari selain Superadmin (lapis kedua di atas `@Roles('SUPERADMIN')`) dan mencatat audit log `kiosk.swalayan` per cabang (`branchId`, `{ from, to }`).
  - Web: baru `apps/web/src/lib/kiosk-mode.tsx` (`KioskModeProvider`, `useKioskMode()`, cadangan `localStorage` `kiosk-config`). `kiosk/page.tsx` membungkus layar belanja dengan provider; atribut `data-swalayan` di `.k2`; nama cabang dari config. `admin/toko/page.tsx`: field `swalayan` + sakelar "Kiosk swalayan (tanpa petugas)" (tampil hanya untuk Superadmin); baris sakelar tidak lagi membungkus (`flexWrap: nowrap`).
  - Tes: `apps/api/test/store.test.ts`.
- WP-05: **kunci layar** kiosk swalayan + paket setup PC toko. Tanpa perubahan API/database.
  - Baru `apps/web/src/lib/kiosk-kunci.ts`: `kunciKiosk({ bolehMuatUlang })` (blokir klik kanan/tekan-lama, zoom, Ctrl+P/S/O/+/-/0, drag; fullscreen saat sentuhan pertama; Wake Lock diminta ulang saat terlihat; muat ulang harian jam 04.00 saat sepi) dan fungsi pelepasnya. Port dari web2m-kiosk `kunci.ts` (e6b3872) + kiosk-web `lockDownKiosk`.
  - `kiosk/page.tsx`: `Shop` memanggilnya **hanya kalau `useKioskMode().swalayan`**; `bolehMuatUlang` = keranjang kosong dan tidak ada pesanan.
  - `preview.css`: aturan `html.kiosk-kunci` (tanpa pilih teks, `touch-action: manipulation`, tanpa drag gambar; input tetap bisa dipilih). Tidak ada aturan global.
  - Baru `pos/setup/kiosk/` (`install-autostart.ps1`, `kiosk-watchdog.ps1`, `PANDUAN-PC-TOKO.md`): disalin dari `kiosk-web/setup/` (versi working copy terbaru) lalu URL diganti ke static site POS dan alur token di URL diganti pairing 6 digit.
- WP-06: **kiosk offline** (swalayan) + **sinyal hidup & katalog berkala** (semua cabang). Tanpa migrasi.
  - API: `POST /api/kiosk/ping` (header `x-kiosk-token`, `commerce.module.ts`) → `CommerceService.kioskPing()` → `{ ok: true }`. `lastSeenAt` diperbarui lewat `deviceFromToken()` (paling sering tiap 30 detik, tidak diubah).
  - `apps/web/public/sw.js`: tambah cabang kiosk dengan cache terpisah `kiosk-v1`. Navigasi `/kiosk*`: jaringan dulu, cadangan `/kiosk/` dari cache, tanpa cadangan → halaman HTML "Kiosk sedang offline" (refresh 15 detik). `/logo-2m.png`: jaringan dulu + cache, hanya untuk halaman kiosk. Pesan `kiosk-simpan` dari halaman: simpan `/kiosk/` + file `/_next/static` yang sudah dimuat, buang file statis deploy lama. `/api/*` kiosk tidak pernah di-cache. **Logika kasir tidak berubah**, kecuali: `activate` sekarang tidak menghapus cache `kiosk-v1`, dan `/_next/static` dicari di semua cache lalu disimpan ke cache milik halaman yang memintanya (kiosk → `kiosk-v1`, lainnya → `kasir-v1`). Kalau manager mengubah `sw.js`, gabungkan manual dan pertahankan dua hal itu.
  - Baru `apps/web/src/lib/kiosk-offline-rules.ts` (murni: `jedaKatalog`, `dianggapOffline`, `potongKeranjang`, `PING_MS`) dan `apps/web/src/lib/kiosk-offline.ts` (katalog terakhir di `localStorage` `kiosk-katalog`, `pasangSwKiosk()`).
  - `kiosk/page.tsx`: `kfetch` memberi status 0 saat jaringan putus (pesan "Tidak ada koneksi internet"). Ping tiap 60 detik dan katalog berkala (60 dtk kosong / 15 dtk ada isi; isi keranjang dipotong kalau stok turun) untuk **semua cabang**. Khusus swalayan: SW dipasang, katalog disimpan, pita "Offline" + tombol bayar dikunci, layar "Kiosk sedang offline" kalau belum ada katalog sama sekali, coba ulang tiap 10 detik. Unpair juga menghapus `kiosk-katalog`. Foto produk yang gagal dimuat (mis. offline, karena `/api/img` tidak di-cache) disembunyikan, jadi yang tampil kotak warna, bukan ikon gambar rusak.
  - `preview.css`: `.kofl` (pita offline), `.koffline`.
  - Tes: `apps/api/test/kiosk-offline.test.ts`.
- WP-07: **cetak struk otomatis** di kiosk. Satu migrasi baru.
  - Migrasi `apps/api/prisma/migrations/20261204120000_kiosk_paper_mm`: kolom `KioskDevice.paperMm` (INTEGER, bawaan 58).
  - `store-rules.ts`: `StoreCfg.cetakStrukKiosk`; `storeFor()` memberi nilai `swalayan` kalau belum pernah diatur (bukan boolean). Baru `PAPER_MM`, `paperMmOf()` (selain 80 = 58).
  - `commerce.service.ts`: `kioskConfig()` dan `pair()` ikut mengembalikan `cetakStruk` + `paperMm` (config juga `branchAddress`, `branchPhone`). `listDevices()` menyertakan `paperMm`; `renameDevice()` menerima `paperMm`. `view()` menambahkan `name` produk ke setiap baris `items` dan `paidAt` ke `payment` (untuk struk).
  - `commerce.module.ts`: `POST /commerce/devices/:id/rename` menerima `paperMm`.
  - Web: baru `lib/kiosk-struk-rules.ts` (murni: `perluCetak`, `strukData`, `strukKey`, `lunas`) dan `components/kiosk-struk.tsx` (struk tata letak THERMAL kasir + logo, portal ke `body`, `@page` sesuai lebar). `kiosk-mode.tsx`: `KioskMode` + `cetakStruk`, `paperMm`, `branchAddress`, `branchPhone`, fungsi `toKioskMode()` (cadangan lama tetap terbaca). `kiosk/page.tsx`: setelah lunas → tandai `sessionStorage` `kiosk-struk:<nomor>` → render struk → `window.print()` sekali; teks "Struk sedang dicetak" di layar sukses; tidak cetak saat offline swalayan. `admin/toko/page.tsx`: sakelar "Cetak struk otomatis di kiosk" (field opsional, sengaja tidak ada di `DEF` supaya bawaan tetap ikut swalayan). `admin/kiosk/page.tsx`: pilihan "Lebar kertas struk" 58/80 mm dan keterangan di tabel.
  - `preview.css`: `.kstruk` (tersembunyi di layar) dan `@media print` lewat `body.kstruk-cetak` saja.
  - Tes: `apps/api/test/kiosk-struk.test.ts`, tambahan di `apps/api/test/store.test.ts`.
- WP-08: **panel PIN staf** di kiosk swalayan + **lepas pairing pakai PIN** (semua cabang). Tanpa migrasi (izin baru masuk lewat seed, `upsert` tanpa menimpa).
  - `common/default-permissions.ts`: izin aksi baru `kiosk.confirm_payment` "Konfirmasi bayar kiosk" (kategori `kiosk`, bawaan Kepala Cabang; Superadmin selalu).
  - Baru `commerce/kiosk-staff-rules.ts` (murni: `canOpenStaffPanel`, `canUnpairKiosk`, `canSetPin`, `pinScopeOverlap`, kunci salah PIN 5× → 60 detik, sesi 5 menit) dan `commerce/kiosk-staff.service.ts` (`KioskStaffService`: cocokkan PIN dengan `User.pinHash` karyawan cabang perangkat; kunci per perangkat dan sesi staf di memori).
  - `commerce.module.ts`: `KioskStaffController` `@Public()` di `kiosk/staff`: `POST login` (body `{ pin }`) → `{ token, name, expiresAt }`; `POST logout`; `GET orders` (menunggu bayar + 10 terakhir, kanal KIOSK cabang ini); `POST orders/:id/confirm` → `confirmManual()`; `POST orders/:id/cancel` → `moveOrder(BATAL)`; `POST unpair` (PIN Kepala Cabang/Superadmin, mencabut `tokenHash` perangkat). Header `x-kiosk-token` + `x-kiosk-staff`. Login/orders/confirm/cancel hanya untuk cabang swalayan (403 kalau tidak). Audit: `kiosk.staff_login`, `kiosk.confirm_payment`, `kiosk.cancel_order`, `kiosk.unpair` (user + `deviceId`/`deviceName`); riwayat pesanan "Lunas dikonfirmasi di kiosk" oleh "<nama> · <perangkat>".
  - `commerce.service.ts`: `view()` dipecah jadi `shape()` + `productNames()`; baru `viewMany(rows)` (sama dengan `view()` + `id`, satu kueri per jenis data). Isi respons `view()` tidak berubah.
  - `auth/auth.controller.ts`: `POST /auth/pin` memakai `canSetPin` (Kasir boleh kalau punya izin `kiosk.confirm_payment`) dan menolak PIN yang sama dengan karyawan lain yang cakupan cabangnya beririsan. `GET /auth/pin` juga mengembalikan `canSetPin`. Persetujuan selisih kas (`sales.service.ts` `checkKacabPin`) **tidak diubah**: tetap hanya Kepala Cabang/Superadmin.
  - Web: baru `lib/kiosk-api.ts` (`kfetch` dipindah dari `kiosk/page.tsx`, ditambah header `x-kiosk-staff`), `lib/kiosk-staff-rules.ts` (murni: `ketuk`, `sisaSesi`, `ringkasBarang`), `components/kiosk-staff.tsx` (`useTombolStaf`, `PinPad`, `StaffPanel`), `components/pin-form.tsx` (form PIN dari `pin-saya/page.tsx`), halaman baru `app/pin/page.tsx` (PIN Saya untuk Kasir, di luar layout back office). `kiosk/page.tsx`: logo (layar belanja dan layar bayar) tekan-tahan 1,5 detik / tap 5× → keypad PIN → panel (hanya swalayan); ⚙ 7× → keypad PIN lepas pairing (menggantikan `window.confirm`, semua cabang); cetak ulang struk dari panel; panel/keypad terbuka = kiosk tidak "sepi" (tidak dimuat ulang jam 04.00). `kasir/page.tsx`: tautan PIN Saya (ikon kunci + tombol di dialog Buka shift) untuk Kasir berizin. `admin/user/page.tsx`: status PIN juga tampil untuk Kasir yang punya PIN.
  - `preview.css`: `.kstaf*`, `.kso*`, `.kbatal`, `.kbtn.sec`.
  - Tes: `apps/api/test/kiosk-staff.test.ts`, `apps/api/test/kiosk-staff-web.test.ts`.

## Rujukan: `render.yaml` POS lama (untuk WP-03)
- Database `2m-sembako-db` (free, singapore) -> **tidak dipakai**, kita pakai Supabase.
- Service API `2m-sembako-api` (docker, `./apps/api/Dockerfile`, context `.`, health `/api/health`) env: `DATABASE_URL`, `NODE_ENV=production`, `SESSION_TTL_HOURS=12`, `LOGIN_MAX_ATTEMPTS=5`, `LOGIN_LOCK_MINUTES=15`, `SEED_ADMIN_USERNAME`, `SEED_ADMIN_NAME`, `SEED_ADMIN_PASSWORD` (sync:false), `SEED_DEMO_USERS=false`, `CORS_ORIGINS` (sync:false), `PAYMENT_PROVIDER=manual`.
- Service web `2m-sembako-web` (docker, `./apps/web/Dockerfile`, context `.`) env: `API_INTERNAL_URL` (sync:false, dipakai saat build).
- Nama service `2m-sembako-api` bentrok dengan website kita; di repo ini pakai `2m-pos-api` / `2m-pos-web`.

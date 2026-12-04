# Plan migrasi: kasir pindah ke 2m-sembako-pos

Dibuat: 4 Desember 2026. Dieksekusi per sesi dengan perintah `/wp <nomor>` (contoh: `/wp 1`).

## Keputusan yang sudah diambil

| # | Keputusan |
|---|---|
| 1 | **Kasir semua cabang pakai 2m-sembako-pos** (3 peran: Kasir, Kepala Cabang, Superadmin). |
| 2 | **Jatibening Baru tetap di 2m-sembako-pos**, kiosknya diset **swalayan** lewat sakelar per cabang. Cabang lain tetap mode "kiosk dengan petugas". |
| 3 | **Tidak dipakai lagi:** `kiosk-web/` dan `admin-pos-web/` di project ini, endpoint FastAPI `kiosk` dan `admin_pos`, serta web2m-kiosk punya manager. |
| 4 | **Kode 2m-sembako-pos disalin ke repo ini** (`hafizhayatillah-bit/2m_marketing-web`) di folder `pos/`. Asal salinan: 2m-sembako-pos v29.7, commit `031b25c`. Riwayat git manager tidak ikut. |
| 5 | **Website marketing tetap FastAPI** di repo ini, tapi **data produknya dibaca dari 2m-sembako-pos**. |
| 6 | **Render tetap akun dan service yang sekarang.** Service `2m-sembako-api` (website) tidak dipindah. POS ditambahkan sebagai service baru di akun Render yang sama, dari repo yang sama, lewat `render.yaml` di root repo ini. |
| 7 | **Database: Supabase yang sekarang**, POS memakai schema Postgres terpisah (`pos`). Tidak membuat database Render baru. |
| 8 | **Data lama tidak dipindah** (isinya demo). POS mulai bersih: produk diimpor lewat Excel, stok dari opname. |
| 9 | **Jatibening Baru baru pindah setelah semua WP sebelum WP-13 selesai** dan diuji. Sampai saat itu kiosk lama (`kiosk-web`) tetap jalan. |
| 10 | **Toko online bawaan 2m-sembako-pos tidak dipakai**, karena nanti ada online shopping sendiri. Fiturnya dimatikan dan disembunyikan, kodenya tidak dihapus (WP-10). |

Rujukan fitur swalayan: [docs/tambahan-kiosk-2m-sembako-pos.md](docs/tambahan-kiosk-2m-sembako-pos.md). Nomor `#0`–`#12` di plan ini merujuk ke dokumen itu.

## Status

Diperbarui otomatis oleh `/wp` setelah setiap WP selesai.

| WP | Judul | Butuh | Model | Effort | Status |
|---|---|---|---|---|---|
| 01 | Impor 2m-sembako-pos ke `pos/` + build & tes lokal | – | Sonnet 5.5 | medium | ✅ |
| 02 | Database: schema `pos` di Supabase + migrasi Prisma | 01 | Opus 5.5 | high | ✅ |
| 03 | Render: tambah service POS di `render.yaml` + deploy | 02 | Sonnet 5.5 | high | 🟨 |
| 04 | Sakelar swalayan per cabang + `GET /kiosk/config` (#0) | 01 | Opus 5.5 | medium | ⬜ |
| 05 | Kunci layar (#1) + paket setup PC toko (#5) | 04 | Sonnet 5.5 | high | ⬜ |
| 06 | Kiosk offline (#2) + sinyal hidup & katalog berkala (#9) | 04 | Opus 5.5 | high | ⬜ |
| 07 | Cetak struk otomatis (#3) | 04 | Opus 5.5 | medium | ⬜ |
| 08 | Panel PIN staf di kiosk (#4) + lepas pairing pakai PIN (#11) | 04 | Opus 5.5 | high | ⬜ |
| 09 | UX kiosk semua cabang (#6, #7, #8, #10, #12) | 01 | Sonnet 5.5 | high | ⬜ |
| 10 | Matikan toko online bawaan POS | 04 | Sonnet 5.5 | high | ⬜ |
| 11 | Website membaca produk dari POS | 03, 10 | Opus 5.5 | high | ⬜ |
| 12 | Uji end-to-end di Render + perbaikan | 03, 05–11 | Opus 5.5 | medium | ⬜ |
| 13 | Peralihan Jatibening Baru (runbook + hari H) | 12 | Sonnet 5.5 | medium | ⬜ |
| 14 | Pensiunkan kiosk-web, admin-pos-web, kode FastAPI kasir | 13 | Opus 5.5 | medium | ⬜ |
| 15 | Revisi dokumen blueprint & README | 14 | Sonnet 5.5 | low | ⬜ |

Status: ⬜ belum · 🟨 sedang / sebagian · ✅ selesai · ⛔ terhambat (lihat catatan di WP).

**Urutan yang disarankan:** 01 → 02 → 03 → 04, lalu 05–09 (urutannya bebas, masing-masing butuh 04 kecuali 09) → 10 → 11 → 12 → 13 → 14 → 15.
WP-04 sampai WP-10 mengubah file yang sama (`pos/apps/web/src/app/kiosk/page.tsx`, `admin/toko/page.tsx`, `commerce.service.ts`), jadi **kerjakan satu per satu, jangan paralel**.

### Kenapa model ini
- **Sonnet 5.5:** pekerjaan yang jelas langkahnya: menyalin, konfigurasi, memindahkan kode yang sudah ada rujukannya, runbook, dokumen.
- **Opus 5.5:** pekerjaan yang menyentuh data, keamanan, atau logika yang rawan salah: database dan migrasi, service worker, PIN dan izin, integrasi website ↔ POS, uji end-to-end.
- Fable 5.2 tidak dipakai secara default. Pakai hanya kalau satu WP buntu di bug yang sulit setelah dicoba dengan Opus.
- Ganti model dengan `/model` **sebelum** menjalankan `/wp`. Set effort sesuai kolom Effort.

## Aturan untuk setiap WP (dibaca otomatis oleh `/wp`)

1. Mulai dari `main` yang bersih. Buat branch `wp-NN-<slug>`, misalnya `wp-01-impor-pos`.
2. Kerjakan **hanya** isi WP itu. Temuan di luar lingkup dicatat di bagian "Catatan" WP, tidak dikerjakan.
3. **Jangan pernah commit rahasia:** `.env`, `.env.local`, key Supabase, password. Nilai asli diisi user di Render / Supabase.
4. **Jangan mengubah data produksi** (Supabase, Render) tanpa konfirmasi user di chat. Langkah bertanda **[USER]** dikerjakan user sendiri; Claude memberi instruksi yang jelas lalu menunggu.
5. Jalankan semua verifikasi di "Selesai jika". Kalau ada yang gagal dan tidak bisa diperbaiki dalam lingkup WP, tandai ⛔ dan tulis alasannya.
6. Di akhir: perbarui tabel Status + "Catatan" WP di file ini, commit di branch WP (pesan commit bahasa Indonesia), lalu laporkan. **Merge ke `main` dan push hanya kalau user minta.**
7. Kode di `pos/` mengikuti gaya 2m-sembako-pos: TypeScript, NestJS, Prisma, Next.js App Router, CSS di `preview.css` / `globals.css`, teks UI bahasa Indonesia.
8. Folder `2m-sembako-pos/` dan `web2m-kiosk/` di root adalah **salinan rujukan lokal**, bukan bagian repo. Jangan diubah.

---

## WP-01 · Impor 2m-sembako-pos ke `pos/` + build & tes lokal
**Model:** Sonnet 5.5 · effort medium · **Butuh:** –

**Tujuan:** kode POS ada di repo ini, bisa di-build dan dites di komputer lokal, tanpa rahasia ikut ter-commit.

**Langkah**
1. Salin isi `2m-sembako-pos/2m-sembako-pos/` ke `pos/`, **kecuali** `.git/`, `.env`, `node_modules/`, `dist/`, `.next/`, dan `*.tsbuildinfo`. Cara aman: `git -C 2m-sembako-pos/2m-sembako-pos ls-files` lalu salin hanya file-file itu.
2. Pastikan `.env` tidak ada di `pos/`. Kalau belum ada `pos/.env.example`, buat dari variabel di `docker-compose.yml` dan `render.yaml` POS, dengan nilai contoh (bukan nilai asli).
3. Tambah ke `.gitignore` root: `/2m-sembako-pos/`, `/web2m-kiosk/`, `pos/**/node_modules/`, `pos/**/.next/`, `pos/**/dist/`, `*.tsbuildinfo`.
4. Buat `pos/ASAL.md`: asal salinan (repo `hadadnurihsan/2m-sembako-pos`, versi v29.7, commit `031b25c`, tanggal impor), plus aturan: setiap perubahan kita di `pos/` dicatat singkat di file ini supaya update dari manager bisa disamakan manual.
5. Hapus `pos/render.yaml` (akan digabung ke `render.yaml` root di WP-03). Isinya dicatat di `pos/ASAL.md` sebagai rujukan.
6. Perbarui `pos/README.md` seperlunya: status bukan lagi "Fase 0", cara jalan lokal dari folder `pos/`.
7. Jalankan lokal: `cd pos && npm install && npm test`. Kalau Docker tersedia, jalankan juga `docker compose up --build` dan cek `http://localhost:3000/login`.
8. Tambahkan konfigurasi `pos-web` (port 3000) dan `pos-api` (port 4000) di `.claude/launch.json` supaya bisa di-preview.

**Selesai jika**
- `git status` tidak menunjukkan `.env` atau `node_modules` dari `pos/`.
- `npm test` di `pos/` lolos.
- `npm run build` di `pos/` lolos (API dan web). Kalau gagal karena masalah bawaan dari repo manager, perbaiki seminimal mungkin dan catat di `pos/ASAL.md`.
- Login lokal berhasil (lewat Docker atau Postgres lokal + `npm run dev:api` / `dev:web`).

**Catatan**
- **Selesai 4 Des 2026.** 166 file disalin dari commit `031b25c` (168 file dilacak dikurangi 2 `*.tsbuildinfo`). `pos/render.yaml` dihapus dan isinya dicatat di `pos/ASAL.md`. `pos/.env.example` dibuat karena belum ada. `pos/package-lock.json` ikut di-commit.
- Node lokal v24.16 dan Docker tersedia. `npm test`: 59 tes lolos. `npm run build`: lolos, **tapi** harus didahului `prisma generate` dengan `DATABASE_URL` apa saja (Dockerfile sudah melakukannya; lokal belum): `DATABASE_URL=postgresql://x:x@localhost:5432/x npm run db:generate -w apps/api`. `npm install` tidak menjalankan skrip pasca-pasang prisma/esbuild di npm ini, tapi build tetap jalan.
- `docker compose up --build` jalan. Login Superadmin lewat API lolos dan `/login` web 200. Di PC ini port 5432 sudah dipakai kontainer lain, jadi saya jalankan dengan override port (file sementara di luar repo). Kalau kamu bentrok juga, hapus `ports` untuk `db` dan `redis`.
- Belum dicek visual lewat browser preview. Konfigurasi `pos-api` (4000) dan `pos-web` (3000) sudah ada di `.claude/launch.json` (butuh Postgres lokal + `pos/.env`).
- Saran WP-02: Prisma saat ini `db push`; `schema.prisma` perlu dicek untuk dukungan `schema=pos` di Prisma 7.
- 2m-sembako-pos butuh Node ≥ 24. Kalau Node lokal lebih lama, cukup Docker; laporkan ke user.
- Redis ada di `docker-compose.yml` tapi tidak dipakai kode API (sudah dicek). Jangan tambahkan Redis ke Render.

---

## WP-02 · Database: schema `pos` di Supabase + migrasi Prisma
**Model:** Opus 5.5 · effort high · **Butuh:** 01

**Tujuan:** POS memakai Supabase yang sama dengan website, di schema terpisah `pos`, dan perubahan skema tercatat sebagai migrasi (tidak lagi `db push` setiap start).

**Konteks**
- Website FastAPI memakai Supabase (Session Pooler), tabel di schema `public`. Supabase free tier membatasi jumlah koneksi (lihat `app/database.py`).
- API POS sekarang menjalankan `prisma db push && seed` setiap start (`pos/apps/api/Dockerfile`). Itu berbahaya untuk produksi.
- Prisma 7 (`pos/apps/api/prisma.config.ts`), datasource dari `DATABASE_URL`.

**Langkah**
1. Konfigurasi schema: `DATABASE_URL` POS memakai `?schema=pos` (cek cara yang benar untuk Prisma 7; kalau perlu `schemas = ["pos"]` di `schema.prisma`). Tabel POS **tidak boleh** masuk ke schema `public`.
2. Buat migrasi awal (baseline) dengan `prisma migrate dev --name awal` terhadap Postgres **lokal**. Commit folder `pos/apps/api/prisma/migrations/`.
3. Ubah `CMD` Dockerfile API: `npx prisma migrate deploy && npx tsx prisma/seed.ts && node dist/main.js`. Seed harus aman diulang; cek bahwa seed tidak menimpa data yang sudah diubah user (password, harga, setelan).
4. Batasi pool koneksi Prisma (mis. `connection_limit` kecil di URL) supaya total koneksi website + POS muat di batas Supabase. Tulis angkanya di `pos/README.md`.
5. Pastikan seed membuat 9 cabang termasuk **Jatibening Baru** (`code 8345007`) dan Superadmin dari env (`SEED_ADMIN_*`). `SEED_DEMO_USERS=false` untuk produksi.
6. **[USER]** Di Supabase SQL Editor: `create schema if not exists pos;`. Claude menyiapkan perintahnya; user yang menjalankan.
7. Uji migrasi terhadap Postgres lokal kosong: `migrate deploy` + seed dua kali berturut-turut tanpa error, dan tabel website (`public`) tidak tersentuh.

**Selesai jika**
- `pos/apps/api/prisma/migrations/` berisi migrasi awal, dan `migrate deploy` di database kosong lolos.
- Seed dijalankan dua kali tanpa error dan tanpa duplikat.
- Dokumentasi koneksi (schema `pos`, batas koneksi, perintah SQL) ada di `pos/README.md`.

**Catatan**
- Kalau Supabase pooler mode transaction dipakai, Prisma butuh `pgbouncer=true`; cek mode yang dipakai project ini dan catat.
- **Selesai 4 Des 2026** (lokal). Migrasi baseline `20261204035235_awal` (41 tabel). Dockerfile API: `migrate deploy` → seed → API.
- **Temuan penting:** Prisma 7 di POS memakai driver adapter `pg`, jadi parameter URL `schema=` dan `connection_limit` **diabaikan** oleh pg. Selain itu ada `$executeRaw` dengan nama tabel tanpa schema (`stock.service.ts`, `master.module.ts`). Solusinya `pos/apps/api/src/prisma/pg-adapter.ts`: `schema=pos` → opsi `schema` PrismaPg + `SET search_path` di setiap koneksi baru (`onConnect` pg-pool; kalau gagal, koneksi dibuang). `connection_limit` → pool `max` (bawaan 4). `sslmode=require` → SSL tanpa verifikasi, karena pg 8.23 menganggap `require` = verify-full.
- **Mode pooler:** website memakai Session Pooler (port 5432). POS **wajib** Session Pooler juga, karena `search_path` per koneksi tidak jalan di Transaction mode. `pgbouncer=true` tidak perlu.
- **Koneksi:** website maks 7 (5 + 2), POS maks 4 per instance. Puncak saat deploy ulang POS sekitar 15. Cek Pool Size di Supabase (detail di `pos/README.md`).
- **Verifikasi lokal** (Postgres 17 di Docker, port 55432, plus tabel tiruan `public.products`):
  - `migrate deploy` di schema kosong lolos.
  - Seed dua kali: jumlah data sama (9 cabang termasuk Jatibening Baru `8345007`, 12 izin, 25 setting), tanpa duplikat. Password admin, nilai setting, izin, dan nama cabang yang diubah tidak ditimpa.
  - `$executeRaw` tanpa schema mengenai tabel `pos`. `public` tetap 1 tabel dengan 2 baris.
  - `npm test` 63 lolos (4 tes baru). `npm run build` lolos.
- Perintah `prisma migrate dev`/`deploy` dijalankan user di terminal, karena pengaman Blast Radius di sesi ini menahan perintah `prisma migrate` dari Claude.
- Belum diuji: image Docker API yang menjalankan CMD baru, dan koneksi ke Supabase sungguhan. Keduanya masuk WP-03.
- **[USER] selesai 4 Des 2026:** `create schema if not exists pos;` sudah dijalankan di Supabase SQL Editor ("Success. No rows returned"). Jangan tambahkan `pos` ke Exposed schemas.
- Saran WP-03: `DATABASE_URL` Render = URL Session Pooler + `?schema=pos&connection_limit=4&sslmode=require`. Uji `docker build` API. Kalau volume Docker lokal lama dibuat dengan `db push`, jalankan `docker compose down -v` dulu.

---

## WP-03 · Render: tambah service POS di `render.yaml` + deploy
**Model:** Sonnet 5.5 · effort high · **Butuh:** 02

**Tujuan:** POS jalan di akun Render yang sekarang, dari repo ini, **tanpa mengubah** service website `2m-sembako-api`.

**Langkah**
1. Edit `render.yaml` root. Entry `2m-sembako-api` **tidak diubah**, kecuali menambah `buildFilter` supaya perubahan di `pos/` tidak memicu deploy ulang website:
   ```yaml
   buildFilter:
     ignoredPaths: ["pos/**", "docs/**", "plan.md"]
   ```
2. Tambah dua service baru (nama **harus beda** dari `2m-sembako-api`):
   - `2m-pos-api`: `runtime: docker`, `dockerfilePath: ./pos/apps/api/Dockerfile`, `dockerContext: ./pos`, `healthCheckPath: /api/health`, region singapore, `buildFilter.paths: ["pos/apps/api/**", "pos/package*.json"]`.
   - `2m-pos-web`: `runtime: docker`, `dockerfilePath: ./pos/apps/web/Dockerfile`, `dockerContext: ./pos`, `buildFilter.paths: ["pos/apps/web/**", "pos/package*.json"]`, env `API_INTERNAL_URL` mengarah ke `2m-pos-api`.
   - Env diambil dari `render.yaml` POS lama (`pos/ASAL.md`): `DATABASE_URL` (sync: false, Supabase + `schema=pos`), `SESSION_TTL_HOURS`, `LOGIN_*`, `SEED_ADMIN_*` (password sync: false), `SEED_DEMO_USERS=false`, `CORS_ORIGINS`, `PAYMENT_PROVIDER=manual`, `MANUAL_QRIS_IMAGE_URL`.
   - **Tanpa** blok `databases:`, karena memakai Supabase.
   - Plan: `starter` (berbayar) untuk keduanya, supaya tidak tidur saat toko buka. Tulis perkiraan biaya bulanan di laporan; user yang memutuskan.
3. Cek Dockerfile dengan `dockerContext: ./pos`: path `COPY` di kedua Dockerfile relatif ke root POS, jadi seharusnya tetap jalan. Uji dengan `docker build -f pos/apps/api/Dockerfile pos` dan yang web.
4. Tulis `docs/deploy-pos-render.md`: langkah **[USER]** di dashboard Render, yaitu:
   - kalau service lama dibuat lewat Blueprint: sync Blueprint, lalu isi env yang `sync: false`;
   - kalau service lama dibuat manual: New → Web Service dua kali dengan setelan persis seperti di `render.yaml`;
   - cek `2m-sembako-api` **tidak** ikut dibuat ulang atau berubah setelan.
5. **[USER]** Jalankan deploy. Claude membantu membaca log kalau gagal (user menempelkan lognya).
6. Login Superadmin di URL `2m-pos-web`, lalu langsung ganti password.

**Selesai jika**
- `docker build` kedua Dockerfile lolos lokal.
- Setelah deploy: `https://<2m-pos-api>/api/health` OK, login di `2m-pos-web` berhasil, dan website marketing masih normal.
- Domain/URL kedua service dicatat di bagian Catatan WP ini (tanpa rahasia).

**Catatan**
- Kalau mau domain sendiri (mis. `pos.<domain>`), atur di Render → Custom Domains; tidak wajib untuk WP ini.
- **Sisi repo selesai 4 Des 2026; deploy (langkah 5–6) belum, menunggu [USER]** → status 🟨. Ubah ke ✅ setelah deploy lolos dan URL dicatat di bawah.
- **Yang dikerjakan:**
  - `render.yaml`: `2m-sembako-api` hanya ditambah `buildFilter.ignoredPaths` (`pos/**`, `docs/**`, `plan.md`). Ditambah `2m-pos-api` dan `2m-pos-web` (docker, starter, singapore, `dockerContext: ./pos`, `buildFilter.paths` masing-masing). Tanpa blok `databases:`. Sintaks YAML sudah dicek.
  - `PORT=4000` dikunci di API, dan `API_INTERNAL_URL=http://2m-pos-api:4000` ditulis literal di web. Jadi tidak perlu `fromService`, dan alamat jaringan privat pasti.
  - `docs/deploy-pos-render.md`: langkah **[USER]** cara Blueprint dan cara manual, tabel env, urutan deploy, verifikasi, tabel galat.
- **Perubahan di `pos/`:** default `ARG API_INTERNAL_URL` di `pos/apps/web/Dockerfile` jadi `http://2m-pos-api:4000` (sebelumnya `http://api:4000`; docker-compose tetap menimpanya). Alasannya: rewrite Next.js dipanggang saat build, dan saya tidak bisa memastikan Render meneruskan env service sebagai build arg. Dengan default ini hasilnya benar dalam kedua kasus.
- **Verifikasi lokal:**
  - `docker build` API dan web lolos dengan `dockerContext` `pos/`.
  - Image API dijalankan terhadap Postgres kosong dengan `DATABASE_URL` berisi `?schema=pos&connection_limit=4`. CMD baru berjalan: migrasi awal terpasang, seed membuat 9 cabang, `/api/health` 200, `public` tetap 0 tabel. Ini menutup "belum diuji" dari WP-02 (sisanya hanya Supabase sungguhan).
  - Image web (dibangun **tanpa** build arg) memakai jaringan docker dengan alias `2m-pos-api`: `/login` 200, `/api/health` lewat web 200, login lewat web 200. Jadi rantai web → API sama seperti di Render.
  - `npm test` di `pos/`: 63 lolos.
- **Biaya:** 2 service starter, perkiraan **sekitar US$14/bulan** tambahan (US$7 per service; cek harga Render terbaru). User yang memutuskan plan; ubah `plan:` di `render.yaml` kalau mau lain.
- **Yang belum / perlu user:** langkah 4–6 di `docs/deploy-pos-render.md` (sync Blueprint atau buat service manual, isi env rahasia, deploy, login dan ganti password). Setelah itu catat URL di sini: `2m-pos-api`: _(isi)_, `2m-pos-web`: _(isi)_.
- **Untuk dicatat:** region `2m-sembako-api` tidak ditulis di `render.yaml`, jadi mengikuti yang sudah ada di Render. Tidak masalah; jaringan privat hanya perlu `2m-pos-api` dan `2m-pos-web` sama-sama di Singapore. Cek juga lokasi project Supabase: kalau jauh dari Singapore, latensi database akan terasa.
- **Saran WP-04:** tidak bergantung pada deploy ini (bisa dikerjakan lokal). WP-12 baru butuh POS hidup di Render.

---

## WP-04 · Sakelar swalayan per cabang + `GET /kiosk/config` (#0)
**Model:** Opus 5.5 · effort medium · **Butuh:** 01

**Tujuan:** setiap cabang punya setelan "Kiosk swalayan (tanpa petugas)". Kiosk tahu mode cabangnya tanpa perlu pairing ulang. Semua fitur swalayan berikutnya bergantung pada ini.

**File utama:** `pos/apps/api/src/commerce/commerce.service.ts` (`StoreCfg`, `DEFAULT_STORE`, `settings()`), `pos/apps/api/src/commerce/commerce.module.ts`, `pos/apps/web/src/app/(admin)/admin/toko/page.tsx` (salinan `StoreCfg` dan `DEF`, fungsi `sw()`), `pos/apps/web/src/app/kiosk/page.tsx`.

**Langkah**
1. `StoreCfg.swalayan: boolean`, bawaan `false`, di API dan di salinan tipe pada halaman admin toko.
2. Sakelar **"Kiosk swalayan (tanpa petugas)"** di bawah "Kiosk self-order" pada Admin → Toko & Pembayaran. Hanya Superadmin yang boleh mengubah (cek di server, bukan cuma disembunyikan di UI). Perubahannya tercatat di audit log.
3. Endpoint `GET /api/kiosk/config` (header `x-kiosk-token`): `{ swalayan, branchName, storeName }`. Respons `POST /kiosk/pair` juga menyertakan `swalayan`.
4. Kiosk membaca `/kiosk/config` setiap dibuka, lalu menyimpannya ke state (dan `localStorage` sebagai cadangan offline untuk WP-06). Sediakan hook atau konteks `useKioskMode()` yang dipakai WP-05 sampai WP-08.
5. Tes API (`pos/apps/api/test/`): bawaan `false`; perubahan tersimpan per cabang; Kepala Cabang tidak bisa mengubah.
6. Catat perubahan di `pos/ASAL.md`.

**Selesai jika**
- `npm test` lolos, termasuk tes baru.
- Di lokal: sakelar dinyalakan untuk Jatibening Baru, lalu kiosk yang dipasang ke cabang itu menerima `swalayan: true`, sedangkan kiosk cabang lain `false`.

**Catatan**
- Setelan disimpan di Setting `shop_store` (JSON), jadi tidak perlu migrasi database.
- Menyalakan sakelar untuk Jatibening Baru di produksi dilakukan saat WP-13.

---

## WP-05 · Kunci layar (#1) + paket setup PC toko (#5)
**Model:** Sonnet 5.5 · effort high · **Butuh:** 04

**Tujuan:** kiosk swalayan tidak bisa "dibobol" pelanggan dan PC-nya pulih sendiri. Kiosk cabang lain tidak berubah.

**Rujukan:** `web2m-kiosk/web2m-kiosk/src/lib/kiosk/kunci.ts` (branch `kunci-layar-per-cabang`, commit `e6b3872`, versi yang sudah rapi dengan fungsi pelepas), `kiosk-web/src/lib/kiosk.ts`, `kiosk-web/setup/*`.

**Langkah**
1. `pos/apps/web/src/lib/kiosk-kunci.ts`: port `kunciKiosk({ bolehMuatUlang })`. Isinya: blokir klik kanan/tekan-lama, zoom, Ctrl+P/S/O/+/-/0, dan drag; fullscreen saat sentuhan pertama; Wake Lock yang diminta ulang setiap layar terlihat; reload harian jam 04.00 maksimal sekali per hari saat kiosk sepi. Fungsi mengembalikan pelepas listener.
2. Panggil di `kiosk/page.tsx` **hanya kalau `swalayan`**. `bolehMuatUlang` = keranjang kosong dan tidak ada pesanan aktif.
3. CSS kunci hanya lewat kelas `html.kiosk-kunci`, dipasang/dilepas oleh fungsi itu. Tidak ada aturan global.
4. Salin `kiosk-web/setup/` ke `pos/setup/kiosk/`: `install-autostart.ps1`, `kiosk-watchdog.ps1`, `PANDUAN-PC-TOKO.md`. Ganti URL ke `https://<2m-pos-web>/kiosk` dan sesuaikan teks: pairing pakai kode 6 digit dari Admin → Perangkat Kiosk, bukan token di URL.
5. Bawa juga perubahan `kiosk-web/setup/` yang belum di-commit di working copy (lihat `git diff kiosk-web/setup`). Itu versi terbaru.

**Selesai jika**
- Kiosk swalayan di lokal: klik kanan dan Ctrl+scroll tidak berfungsi, sentuhan pertama masuk fullscreen. Kiosk cabang lain tetap normal. Verifikasi di browser preview.
- `npm run build` web lolos.
- Skrip PowerShell lolos cek sintaks: `[ScriptBlock]::Create((Get-Content <file> -Raw))` tidak error.

---

## WP-06 · Kiosk offline (#2) + sinyal hidup & katalog berkala (#9)
**Model:** Opus 5.5 · effort high · **Butuh:** 04

**Tujuan:** kiosk swalayan tetap terbuka saat internet mati dan pulih sendiri. Status perangkat di back office akurat.

**Rujukan:** `kiosk-web/public/sw.js`, `kiosk-web/src/components/States.tsx`, `pos/apps/web/public/sw.js` (sekarang hanya menangani `/kasir`).

**Langkah**
1. `sw.js`: tambah penanganan `/kiosk`. Untuk navigasi `/kiosk`: jaringan dulu, cache sebagai cadangan. Untuk `/_next/static/*`: cache dulu. `/api/*` **tidak pernah** di-cache. Logika `/kasir` yang sudah ada **tidak boleh berubah perilakunya**; pakai nama cache terpisah untuk kiosk.
2. Katalog terakhir disimpan di `localStorage`. Kalau offline, katalog tetap tampil dengan pita "Offline" dan tombol bayar dikunci.
3. Layar "Kiosk sedang offline" kalau belum ada data sama sekali, dengan coba ulang otomatis.
4. API `POST /api/kiosk/ping` (header token) memperbarui `lastSeenAt`. Kiosk memanggilnya tiap 60 detik.
5. Katalog diperbarui tiap 60 detik saat keranjang kosong, tiap 15 detik saat ada isi. Jumlah di keranjang dipotong kalau stok turun, dengan pesan singkat.
6. Bagian 1–3 hanya aktif saat swalayan. Bagian 4–5 berlaku untuk semua cabang.

**Selesai jika**
- Di build produksi lokal (`next build && next start`, bukan `next dev`): buka kiosk, matikan jaringan lewat DevTools, reload → kiosk tetap terbuka dengan katalog dan pita offline. Nyalakan jaringan → pulih sendiri.
- Halaman `/kasir` offline tetap berperilaku seperti sebelumnya.
- Di Admin → Perangkat Kiosk, kiosk yang diam tetap terlihat Online.

---

## WP-07 · Cetak struk otomatis (#3)
**Model:** Opus 5.5 · effort medium · **Butuh:** 04

**Tujuan:** di kiosk swalayan, struk tercetak sendiri setelah lunas. Di cabang lain bisa dinyalakan per cabang.

**Rujukan:** `kiosk-web/src/components/Receipt.tsx`, `kiosk-web/src/index.css` (`@media print`), format THERMAL kasir di `pos/apps/web/src/components/invoice-dialog.tsx`.

**Langkah**
1. `StoreCfg.cetakStrukKiosk: boolean`. Bawaan: ikut `swalayan`. Sakelarnya di Admin → Toko & Pembayaran.
2. Lebar kertas per perangkat: field `paperMm` (58/80) di `KioskDevice` (migrasi Prisma baru), diatur di Admin → Perangkat Kiosk, dan dikirim lewat `/kiosk/config`.
3. Komponen struk kiosk dengan tata letak sama seperti struk THERMAL kasir: logo, cabang, nomor pesanan, item, total, metode, waktu.
4. Setelah status lunas: render struk lalu `window.print()` **sekali per pesanan** (tandai di `sessionStorage`).
5. Teks layar sukses menyesuaikan: "Struk sedang dicetak" kalau cetak aktif.

**Selesai jika**
- Migrasi baru lolos `migrate deploy` di database kosong.
- Di lokal (mode manual + konfirmasi lunas dari back office): dialog cetak muncul sekali dengan tata letak 58 mm, tidak muncul lagi setelah reload.
- `npm run build` lolos.

**Catatan**
- Cetak tanpa dialog hanya kalau Chrome dijalankan dengan `--kiosk-printing` (sudah ada di skrip WP-05).

---

## WP-08 · Panel PIN staf di kiosk (#4) + lepas pairing pakai PIN (#11)
**Model:** Opus 5.5 · effort high · **Butuh:** 04

**Tujuan:** karyawan Jatibening bisa menandai lunas pembayaran QRIS manual langsung di kiosk, dengan PIN pribadi dan tercatat atas namanya.

**Konteks:** PIN pribadi sudah ada (`User.pinHash`, halaman PIN Saya), tapi sekarang hanya untuk Kepala Cabang dan Superadmin. Konfirmasi lunas back office ada di `confirmManual` (`commerce.service.ts`).

**Langkah**
1. Izin aksi baru **"Konfirmasi bayar kiosk"** (`kiosk.confirm_payment`). Bawaan: Superadmin dan Kepala Cabang punya; Kasir tidak, kecuali diberikan.
2. Halaman PIN Saya bisa dibuka peran Kasir **hanya kalau** punya izin itu. Persetujuan selisih kas saat tutup shift tetap hanya untuk Kepala Cabang dan Superadmin.
3. API kiosk (header `x-kiosk-token` + body PIN):
   - `POST /kiosk/staff/login`: PIN dicocokkan dengan karyawan yang punya akses ke cabang perangkat **dan** izin di atas. Salah 5× langsung terkunci 1 menit per perangkat. Hasilnya token sesi pendek (5 menit) di memori kiosk.
   - `GET /kiosk/staff/orders`: pesanan menunggu bayar + 10 terakhir di cabang ini.
   - `POST /kiosk/staff/orders/:id/confirm`, `/cancel`: memanggil logika yang sudah ada. Audit log mencatat nama karyawan dan perangkat.
4. UI: logo ditekan-tahan 1,5 detik atau di-tap 5× → keypad PIN → panel pesanan (Tandai lunas, Batalkan, Cetak ulang struk jika WP-07 selesai). Peringatan wajib: *cocokkan nominal di aplikasi merchant sebelum tandai lunas.* Rujukan UI: `kiosk-web/src/screens/Staff.tsx`.
5. Lepas pairing (#11): tombol ⚙ 7× sekarang memakai `window.confirm`. Ganti dengan keypad PIN yang sama (izin Kepala Cabang/Superadmin), berlaku di semua cabang.
6. Tes API: PIN salah ditolak dan terkunci; karyawan cabang lain ditolak; tanpa izin ditolak; konfirmasi tercatat di audit.

**Selesai jika**
- `npm test` lolos, termasuk tes baru.
- Alur lengkap di lokal: pesanan kiosk → buka panel dengan PIN → Tandai lunas → kiosk pindah ke layar sukses.
- Panel PIN hanya muncul di kiosk swalayan. Lepas pairing pakai PIN berlaku di semua cabang.

---

## WP-09 · UX kiosk semua cabang (#6, #7, #8, #10, #12)
**Model:** Sonnet 5.5 · effort high · **Butuh:** 01 (sebaiknya setelah 04–08 supaya tidak bentrok di file yang sama)

**Tujuan:** kiosk lebih mudah dipakai di layar sentuh, di semua cabang.

**Rujukan:** `kiosk-web/src/components/SearchKeyboard.tsx`, `kiosk-web/src/lib/search.ts`, `kiosk-web/src/components/QtyPad.tsx`, `kiosk-web/src/lib/idle.ts`, `kiosk-web/src/screens/Payment.tsx`, `kiosk-web/src/index.css`.

**Langkah**
1. **#6 Cari:** keyboard di layar untuk kotak cari (`<input>` dibuat `readOnly`, keyboard muncul saat disentuh), plus pencarian per kata dengan urutan bebas dan kata cocok ditebalkan. Logika pencarian di file terpisah dengan unit test.
2. **#7 Keypad jumlah:** tap angka di keranjang → keypad. Ketukan pertama mengganti angka lama; batas `unit.available`, dengan pesan "Stok hanya N".
3. **#8 Masih belanja?:** ganti reset diam 90 detik dengan peringatan + hitung mundur 15 detik. Batasnya dari `StoreCfg.idleDetik` (bawaan 90).
4. **#10 Bayar manual:** di layar QR mode manual, tampilkan total besar, "ketik nominal persis Rp…", "tunjukkan bukti ke petugas", dan hitung mundur dari `expiresAt`.
5. **#12 Skala layar:** root font kiosk `clamp(16px, calc(1.2vmin + 8px), 24px)` hanya di halaman `/kiosk`. Ganti px tetap di kelas `.k2*` (`preview.css`) ke rem, termasuk lebar keranjang 400px.

**Selesai jika**
- Unit test pencarian lolos.
- Cek di browser preview: ukuran 1280×800 dan 1920×1080 rapi; cari "5 kg beras" ketemu "Beras … 5 kg"; keypad membatasi stok; peringatan diam muncul lalu reset.
- Kasir dan back office tidak berubah tampilannya (kelas `.k2*` hanya dipakai kiosk).

---

## WP-10 · Matikan toko online bawaan POS
**Model:** Sonnet 5.5 · effort high · **Butuh:** 04

**Tujuan:** toko online bawaan 2m-sembako-pos tidak aktif dan tidak terlihat, karena nanti ada online shopping sendiri. Semua bagian yang dipakai bersama kiosk dan kasir tetap jalan.

**Konteks (sudah dicek, jangan dihapus mentah-mentah)**
Toko online tercampur dengan kiosk dan kasir di modul `commerce`:
- Menu "Toko Online" (`pos/apps/web/src/lib/menu.ts`) berisi **Pesanan Masuk** (`/transaksi/pesanan`), yang memuat pesanan kiosk **dan** online, dan **Katalog Online** (`/toko-online/katalog`), yang mengatur produk tampil/sembunyi di kiosk **dan** online.
- **Pengaturan Toko** (`/admin/toko`) menyimpan sakelar kiosk per cabang, gambar QRIS statis, dan payment gateway. Kasir juga memakai QRIS statis ini.
- Bagian yang **hanya untuk online**: halaman publik `/toko`, API publik `/api/shop/*`, ongkir, zona, banner, minimal belanja, ambil/antar, radius dan `ecomEnabled` per cabang (Data Cabang), serta grup "Toko Online" di Global Settings (`shop_enabled` di `pos/apps/api/src/common/default-settings.ts`).

**Langkah**
1. Satu tombol utama: setting `shop_enabled`, bawaan diubah ke `false` di `default-settings.ts`. Seed tidak boleh menimpa nilai yang sudah ada di database.
2. API: semua endpoint `@Controller('shop')` mengembalikan 404 saat `shop_enabled = false`, lewat guard atau pemeriksaan di awal. Webhook pembayaran (`/payments/*`) **tidak** ikut dimatikan karena dipakai kiosk.
3. Web: halaman `/toko` menampilkan "Belum tersedia" (atau redirect ke website marketing) saat toko online mati.
4. Menu: grup "Toko Online" diganti nama menjadi **"Kiosk"**. Isinya: Pesanan Masuk (teks halaman jadi "Pesanan dari kiosk"), Katalog Kiosk (kolom/aksi khusus online disembunyikan), dan Pengaturan Kiosk & Pembayaran (`/admin/toko`, dengan field khusus online disembunyikan).
5. Sembunyikan bagian khusus online saat `shop_enabled = false`:
   - tombol "Buka toko online" di `/admin/toko` dan `/transaksi/pesanan`;
   - kolom radius/online di Data Cabang;
   - grup "Toko Online" di Global Settings, kecuali `shop_enabled` sendiri, supaya bisa dinyalakan lagi;
   - teks petunjuk di kasir yang menyebut "Toko Online › Pengaturan Toko" disesuaikan dengan nama menu baru.
6. **Jangan hapus** kode, tabel, atau enum online (`OrderChannel.ONLINE`, status `DIKIRIM`, dll.). Cukup disembunyikan, supaya mudah disamakan dengan versi manager. Catat di `pos/ASAL.md`.
7. Tes API: `/api/shop/catalog` dan `/api/shop/orders` 404 saat mati; endpoint kiosk dan webhook tetap jalan.

**Selesai jika**
- `npm test` lolos, termasuk tes baru.
- Di lokal: `/toko` tidak bisa dipakai belanja; menu tidak lagi menyebut "Toko Online"; kiosk bisa belanja dan bayar; kasir tetap menampilkan QRIS statis; Pesanan Masuk tetap menampilkan pesanan kiosk.

**Catatan**
- Online shopping sendiri yang akan datang tidak memakai `/toko`. Kalau butuh data produk, pakai endpoint produk publik dari WP-11.

---

## WP-11 · Website membaca produk dari POS
**Model:** Opus 5.5 · effort high · **Butuh:** 03, 10

**Tujuan:** halaman produk dan produk unggulan di website marketing memakai data dari 2m-sembako-pos. Tidak ada lagi input produk dobel.

**Konteks**
- Website: `assets/js/product.js` → `GET /api/v1/public/products` (`app/routers/products.py`, `ProductOut`: id, name, description, image_url, category). Beranda: `assets/js/home.js` → `/api/v1/public/featured-products`. Tabel `featured_products.product_id` adalah FK ke tabel `products` FastAPI.
- Katalog publik POS yang lama (`GET /api/shop/catalog`) ikut mati bersama toko online di WP-10, dan memang per cabang. Website butuh daftar produk umum tanpa stok cabang, jadi dibuat endpoint baru yang terpisah dari toko online.

**Langkah**
1. POS: endpoint publik `GET /api/public/products` (tidak terpengaruh `shop_enabled`) → produk aktif: `{ code, name, description, image_url, category }`. Tanpa harga modal, stok, atau data internal. Rate limit + header cache (mis. 5 menit).
2. FastAPI: `app/routers/products.py` mengambil dari POS (env `POS_API_URL`) dengan cache di memori 5 menit, lalu memetakan ke bentuk respons yang **sama** dengan sekarang supaya `product.js` tidak perlu banyak berubah. Kalau POS tidak bisa dihubungi, pakai cache terakhir; kalau tidak ada cache, kembalikan daftar kosong + log (website tidak boleh error 500).
3. Produk unggulan: ganti `featured_products.product_id` (FK) menjadi `product_code` (string, kode barang POS) lewat migrasi Alembic baru. Data lama demo boleh dihapus. Endpoint publik featured menggabungkan dengan katalog POS berdasarkan kode. Admin website untuk produk unggulan memilih dari daftar produk POS.
4. Admin produk FastAPI (`admin_products`): matikan menu tambah/ubah produk di admin website, ganti dengan tulisan "Produk dikelola di 2m-sembako-pos". Tabel `products` dan router lainnya baru dihapus di WP-14.
5. `render.yaml`: tambah env `POS_API_URL` di `2m-sembako-api`. **[USER]** isi nilainya di Render.
6. Tes: unit test FastAPI untuk pemetaan dan fallback cache (`tests/`), plus tes POS untuk endpoint publik (tidak membocorkan modal/stok).

**Selesai jika**
- Lokal: website menampilkan produk dari POS lokal; produk unggulan muncul berdasarkan kode; mematikan POS tidak membuat website error.
- `pytest` dan `npm test` lolos.
- Setelah deploy: halaman produk di website produksi menampilkan produk POS.

---

## WP-12 · Uji end-to-end di Render + perbaikan
**Model:** Opus 5.5 · effort medium · **Butuh:** 03, 05–11

**Tujuan:** semua alur dicoba di lingkungan Render sebelum Jatibening pindah.

**Langkah**
1. Merge semua branch WP ke `main` (minta izin user), deploy, lalu jalankan migrasi.
2. Siapkan data uji di POS produksi: beberapa produk + stok di cabang uji. Jangan pakai Jatibening Baru dulu; pakai cabang **Pusat** dengan sakelar swalayan dinyalakan sementara.
3. Checklist (tulis hasilnya di Catatan WP ini):
   - [ ] Login 3 peran: Kasir → layar kasir; Kepala Cabang → hanya cabangnya; Superadmin → semua.
   - [ ] Kasir: transaksi tunai dan QRIS manual, tutup shift.
   - [ ] Kiosk mode petugas (cabang lain): pairing, belanja, bayar manual, konfirmasi dari back office.
   - [ ] Kiosk swalayan: kunci layar, fullscreen, offline + pulih, panel PIN, cetak struk, "Masih belanja?", keypad, cari.
   - [ ] Status perangkat Online/Offline akurat.
   - [ ] Website: halaman produk & unggulan dari POS; website tetap jalan saat POS mati.
   - [ ] Toko online POS mati: `/toko` dan `/api/shop/*` tidak bisa dipakai, menu "Toko Online" tidak ada.
   - [ ] Stok berkurang sesuai penjualan; laporan laba menampilkan transaksi kiosk.
4. Perbaiki bug yang ditemukan (bug kecil langsung di WP ini; bug besar dicatat sebagai WP tambahan).
5. Matikan lagi sakelar swalayan di cabang Pusat dan hapus data uji (atau tandai).

**Selesai jika:** semua checklist ✅ atau punya catatan yang disetujui user.

---

## WP-13 · Peralihan Jatibening Baru (runbook + hari H)
**Model:** Sonnet 5.5 · effort medium · **Butuh:** 12

**Tujuan:** Jatibening Baru pindah dari kiosk lama ke 2m-sembako-pos dalam satu hari, tanpa toko berhenti jualan.

**Langkah**
1. Tulis `docs/runbook-peralihan-jatibening-baru.md`:
   - **H-3:** impor produk (template Excel POS), cek harga jual & modal; buat akun karyawan Jatibening + izin "Konfirmasi bayar kiosk" + PIN masing-masing; unggah gambar QRIS statis; nyalakan sakelar **swalayan** dan **cetak struk** untuk Jatibening Baru; daftarkan perangkat kiosk.
   - **H-1:** uji di PC toko dengan profil Chrome terpisah: pairing, transaksi Rp1 atau barang murah, struk tercetak.
   - **Hari H (sebelum buka):** opname semua barang → stok awal POS lewat impor stok; jalankan `pos/setup/kiosk/install-autostart.ps1` dengan URL baru; pairing; restart PC; transaksi uji.
   - **Rencana mundur:** kalau gagal sebelum jam buka, jalankan ulang autostart lama (`kiosk-web`) karena service lama masih aktif.
   - **H+1 s/d H+7:** cek laporan harian, selisih stok, status perangkat.
2. **[USER]** Jalankan runbook. Claude membantu di sesi ini kalau ada masalah.

**Selesai jika:** Jatibening Baru jualan seharian penuh di 2m-sembako-pos tanpa kembali ke kiosk lama.

---

## WP-14 · Pensiunkan kiosk-web, admin-pos-web, kode FastAPI kasir
**Model:** Opus 5.5 · effort medium · **Butuh:** 13 (minimal 1 minggu stabil setelah peralihan)

**Tujuan:** repo bersih dari sistem kasir lama, dan website FastAPI hanya mengurus website.

**Langkah**
1. Hapus folder `kiosk-web/` dan `admin-pos-web/`.
2. FastAPI: hapus `app/routers/kiosk.py`, `app/routers/admin_pos.py`, `app/services/kiosk_orders.py`, `app/services/stock.py`, `app/payments/`, model `kiosk.py` dan `expense.py`, `app/admin_session.py` (kalau hanya dipakai admin POS), `scripts/seed_kiosk.py`, serta penyajian `/kiosk` dan `/admin-pos` di `app/main.py`. Sebelum menghapus, cari setiap pemakaian (`grep`) supaya tidak ada yang tertinggal atau rusak.
3. Migrasi Alembic baru: hapus tabel `orders`, `order_items`, `payments`, `stock_movements`, `branch_stock`, `expenses`, serta tabel/kolom produk yang tidak dipakai website lagi setelah WP-11. **[USER]** setujui daftar tabel sebelum migrasi dijalankan di produksi.
4. `render.yaml`: hapus env kasir lama dari `2m-sembako-api` (`KIOSK_*`, `PAYMENT_PROVIDER`, `ADMIN_SESSION_SECRET` kalau tidak dipakai). **[USER]** hapus juga di dashboard Render.
5. `.claude/launch.json`: hapus konfigurasi `kiosk-local` dan yang terkait.

**Selesai jika**
- `pytest` lolos dan website lokal berjalan normal (beranda, produk, berita, promo, cabang, admin website).
- `grep -ri "kiosk\|admin_pos\|admin-pos" app/` hanya menyisakan yang memang disengaja.
- Setelah deploy, website produksi normal.

---

## WP-15 · Revisi dokumen blueprint & README
**Model:** Sonnet 5.5 · effort low · **Butuh:** 14

**Langkah**
1. `docs/blueprint-ekspansi-sistem-manajemen.md` dan `docs/catatan-pertanyaan-terbuka.md`: ganti asumsi kasir FastAPI (`kasir-api`, skema kasir di `public`) dengan 2m-sembako-pos (`pos/`, schema `pos`). Tandai bagian yang sudah tidak berlaku, jangan dihapus diam-diam.
2. Tandai `docs/port-kiosk-web-ke-web2m-kiosk.md` sebagai **usang**. Di `docs/tambahan-kiosk-2m-sembako-pos.md`, tandai poin yang selesai beserta nomor WP-nya.
3. README root: struktur repo baru (website FastAPI + `pos/`), cara jalan lokal keduanya, dan tautan ke `docs/deploy-pos-render.md`.
4. Tandai `plan.md` selesai.

**Selesai jika:** tidak ada dokumen yang masih menyuruh memakai `kiosk-web`, `admin-pos-web`, atau web2m-kiosk tanpa tanda usang.

---

## Risiko yang perlu diingat

| Risiko | Penanganan |
|---|---|
| Manager terus mengembangkan 2m-sembako-pos di repo dia, sehingga dua versi menjauh | Semua perubahan kita dicatat di `pos/ASAL.md`. Sepakati dengan manager di mana pengembangan utama ke depan. |
| Batas koneksi Supabase free tier terlampaui (website + POS) | `connection_limit` kecil di Prisma (WP-02); pantau di Supabase → Database → Connections. |
| Biaya Render bertambah (2 service starter baru) | Dicatat di WP-03; user memutuskan plan. |
| Deploy POS memicu deploy ulang website, atau sebaliknya | `buildFilter` per service (WP-03). |
| `db push` di produksi menghapus data | Diganti `migrate deploy` (WP-02) sebelum go-live. |
| Hari H Jatibening gagal | Rencana mundur ke kiosk lama di runbook (WP-13); kode lama baru dihapus di WP-14. |

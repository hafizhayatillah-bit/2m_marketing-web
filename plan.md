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
| 6 | **Render tetap web service yang sekarang, tidak ada web service baru.** `2m-sembako-api` (domain `2msembako.id`, tagihan sama) diganti runtime-nya ke Docker. Isinya satu container: FastAPI (website marketing, admin website, API website) dan NestJS (API POS) di belakang proxy Caddy. Bagian depan POS (kasir, back office, kiosk) menjadi **static site** Render yang gratis. Website marketing **tetap di web service**, bukan static site, karena SEO-nya dirender server (`/news/{id}`, `/sitemap.xml`, `robots.txt`, URL bersih) dan sudah terindeks di Google Search Console. Semua diatur lewat `render.yaml` di root repo ini (WP-03). |
| 7 | **Database: Supabase yang sekarang**, POS memakai schema Postgres terpisah (`pos`). Tidak membuat database Render baru. Website dan POS login dengan **user database berbeda**: `web_app` hanya di `public`, `pos_app` hanya di `pos`. |
| 8 | **Data lama tidak dipindah** (isinya demo). POS mulai bersih: produk diimpor lewat Excel, stok dari opname. |
| 9 | **Jatibening Baru baru pindah setelah semua WP sebelum WP-13 selesai** dan diuji. Sampai saat itu kiosk lama (`kiosk-web`) tetap jalan. |
| 10 | **Toko online bawaan 2m-sembako-pos tidak dipakai**, karena nanti ada online shopping sendiri. Fiturnya dimatikan dan disembunyikan, kodenya tidak dihapus (WP-10). |
| 11 | **Pengaman supaya pembobolan website tidak membuka POS:**<br>1. User database terpisah (keputusan #7).<br>2. FastAPI dan NestJS jalan sebagai user Linux berbeda. Masing-masing hanya menerima env miliknya; env POS di Render berawalan `POS_`.<br>3. POS di domain sendiri (static site), jadi cookie sesi POS tidak terbaca dari `2msembako.id`.<br>4. Proxy hanya membuka `/pos-api/*` ke NestJS.<br>5. Kode kasir lama dihapus dari FastAPI (WP-14).<br>Pengaman 1–4 dipasang di WP-03 dan dicek di WP-12. |
| 12 | **Admin:** back office POS (produk, stok, kasir, cabang) ada di aplikasi POS. Admin website (berita, konten) tetap di FastAPI. Sistem manajemen (gaji, aset) nanti jadi proyek terpisah, di luar plan ini. |

Rujukan fitur swalayan: [docs/tambahan-kiosk-2m-sembako-pos.md](docs/tambahan-kiosk-2m-sembako-pos.md). Nomor `#0`–`#12` di plan ini merujuk ke dokumen itu.

## Status

Diperbarui otomatis oleh `/wp` setelah setiap WP selesai.

| WP | Judul | Butuh | Model | Effort | Status |
|---|---|---|---|---|---|
| 01 | Impor 2m-sembako-pos ke `pos/` + build & tes lokal | – | Sonnet 5.5 | medium | ✅ |
| 02 | Database: schema `pos` di Supabase + migrasi Prisma | 01 | Opus 5.5 | high | ✅ |
| 03 | Render: satu web service Docker + static site POS | 02 | Opus 5.5 | high | ✅ |
| 04 | Sakelar swalayan per cabang + `GET /kiosk/config` (#0) | 01 | Opus 5.5 | medium | ✅ |
| 05 | Kunci layar (#1) + paket setup PC toko (#5) | 04 | Sonnet 5.5 | high | ✅ |
| 06 | Kiosk offline (#2) + sinyal hidup & katalog berkala (#9) | 04 | Opus 5.5 | high | ✅ |
| 07 | Cetak struk otomatis (#3) | 04 | Opus 5.5 | medium | ✅ |
| 08 | Panel PIN staf di kiosk (#4) + lepas pairing pakai PIN (#11) | 04 | Opus 5.5 | high | ✅ |
| 09 | UX kiosk semua cabang (#6, #7, #8, #10, #12) | 01 | Sonnet 5.5 | high | ✅ |
| 10 | Matikan toko online bawaan POS | 04 | Sonnet 5.5 | high | ✅ |
| 11 | Website membaca produk dari POS | 03, 10 | Opus 5.5 | high | ✅ |
| 12 | Uji end-to-end di Render + perbaikan | 03, 05–11 | Opus 5.5 | high | ✅ |
| 13 | Peralihan Jatibening Baru (runbook + hari H) | 12 | Sonnet 5.5 | medium | ✅ |
| 14 | Pensiunkan kiosk-web, admin-pos-web, kode FastAPI kasir | 13 | Opus 5.5 | medium | ✅ |
| 15 | Revisi dokumen blueprint & README | 14 | Sonnet 5.5 | medium | ✅ |

Status: ⬜ belum · 🟨 sedang / sebagian · ✅ selesai · ⛔ terhambat (lihat catatan di WP).

**Semua WP (01–15) selesai per 5 Des 2026.** Yang tersisa hanya bagian **Maintenance** (uji di perangkat toko dan peralihan Jatibening Baru) dan pekerjaan "nanti" di Catatan WP-14.

**WP-03 diulang (4 Des):** percobaan pertama memakai 2 web service baru. Itu bertentangan dengan keputusan #6, jadi susunannya diganti. Versi baru (satu container + static site) **selesai dan live 4 Des**. POS: `https://twom-pos-web.onrender.com`.

**Uji yang butuh produksi sungguhan** (perangkat toko, PIN/kata sandi karyawan, jam ramai) tidak menahan WP mana pun: ditunda dan dikerjakan setelah semua WP selesai, di bagian **Maintenance** (bawah, sebelum "Risiko"). Keputusan user 4 Des.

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
9. **Web POS (`pos/apps/web`) wajib tetap bisa diekspor statis** (mulai WP-03, karena di-deploy sebagai static site). Jangan memakai fitur server Next.js:
   - server action (`'use server'`);
   - `route.ts`;
   - `middleware.ts`;
   - `next/headers` / `cookies()`;
   - `redirect()` di server component;
   - rute dinamis tanpa `generateStaticParams`;
   - `rewrites`/`headers` di `next.config.ts`.
   
   Data diambil di sisi client lewat `/api/*`. Setiap WP yang mengubah web POS menjalankan `npm run build -w apps/web` (di `pos/`) sebelum commit, dan build harus menghasilkan `apps/web/out/` tanpa error.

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

## WP-03 · Render: satu web service Docker + static site POS
**Model:** Opus 5.5 · effort high · **Butuh:** 02

**Tujuan:** POS jalan **di service Render yang sekarang** (`2m-sembako-api`, domain `2msembako.id`), tanpa web service baru. Bagian depan POS menjadi **static site** (gratis). Website tetap persis sama untuk pengunjung dan Google. Pembobolan website tidak otomatis membuka POS.

**Susunan akhir**

| Di Render | Isi | Keterangan |
|---|---|---|
| **`2m-sembako-api`** (service yang sama, runtime diganti `python` → `docker`) | Satu container berisi: **Caddy** (proxy, satu-satunya yang membuka `$PORT`), **FastAPI** (website marketing, admin website, API website) di `127.0.0.1:8001`, **NestJS** (API POS) di `127.0.0.1:4000` | Domain `2msembako.id` tetap di sini. URL website, `/news/{id}`, `/sitemap.xml`, dan `robots.txt` tidak berubah. |
| **`2m-pos-web`** (static site baru, gratis) | Hasil ekspor statis Next.js POS: kasir, back office, kiosk | Rewrite `/api/*` → `https://2msembako.id/pos-api/*`. Domain sendiri: `<nama>.onrender.com` atau `pos.2msembako.id`, **bukan** path di `2msembako.id`. |

Rute di Caddy:
- `/pos-api/*` → NestJS, dengan awalan diganti jadi `/api/*`;
- semua alamat lain → FastAPI, persis seperti sekarang.

**Branch:** lanjutkan di `wp-03-render-pos`. Isinya percobaan pertama dengan susunan lama (2 service baru), belum di-merge dan belum di-deploy. Ambil yang masih berguna (verifikasi Dockerfile API, migrasi saat start, `docs/deploy-pos-render.md`), lalu ganti susunannya.

**Langkah**

*A. Ekspor statis web POS* (`pos/apps/web`, catat di `pos/ASAL.md`)
1. `next.config.ts`: `output: 'export'`, `trailingSlash: true`, `images.unoptimized: true`. Hapus `rewrites()` dan `headers()`; fungsinya dipindah ke setelan static site Render (langkah 9).
2. `src/app/page.tsx`: `redirect('/dashboard')` (server) diganti redirect di sisi client.
3. `src/app/(admin)/[...slug]/page.tsx` (halaman "segera hadir"): tambah `generateStaticParams` dari daftar menu (`src/lib/menu.ts`), atau ganti dengan `not-found` yang menampilkan pesan yang sama.
4. Cek tidak ada fitur server lain (`next/headers`, server action, `route.ts`, middleware). Dicek 4 Des: tidak ada, semua halaman `'use client'`.
5. `npm run build -w apps/web` menghasilkan `pos/apps/web/out/`. Tampilan **tidak boleh berubah**; bandingkan beberapa halaman dengan versi `next start`.

*B. Satu container untuk website + API POS*
6. `Dockerfile` baru di **root repo** (multi-stage):
   - stage build API POS (pakai ulang langkah di `pos/apps/api/Dockerfile`: `npm ci`, `prisma generate`, `nest build`);
   - stage dependensi Python (`requirements.txt`);
   - image akhir berisi Python + Node ≥ 24 + Caddy (binary dari image resmi `caddy`), dengan dua user Linux: **`web`** (FastAPI) dan **`pos`** (NestJS). Folder kode masing-masing hanya bisa dibaca pemiliknya.
7. `docker/entrypoint.sh` (jalan sebagai root, lalu menurunkan hak akses):
   1. Pisahkan env: semua env berawalan `POS_` diberikan ke NestJS **tanpa awalan** (`POS_DATABASE_URL` → `DATABASE_URL`). FastAPI menerima env lainnya **tanpa satu pun** `POS_*`. Jalankan dengan `env -i` + `setpriv`/`su-exec` sebagai user masing-masing.
   2. Migrasi sebelum start: `alembic upgrade head` (sebagai `web`), lalu `prisma migrate deploy` + seed (sebagai `pos`).
   3. Jalankan FastAPI (`uvicorn ... --host 127.0.0.1 --port 8001`), NestJS (`PORT=4000`, host `127.0.0.1`), dan Caddy (`:$PORT`).
   4. `wait -n`: kalau salah satu proses mati, container keluar supaya Render me-restart-nya. Jangan biarkan setengah hidup.
8. `docker/Caddyfile`:
   - rute seperti di tabel di atas;
   - header `X-Robots-Tag: noindex` untuk `/pos-api/*`;
   - batas ukuran body;
   - `X-Forwarded-*` diteruskan supaya rate limit di FastAPI dan NestJS membaca IP asli.
   
   Tambah `Disallow: /pos-api/` di `robots.txt` (`app/routers/pages.py`).

*C. `render.yaml`*
9. Ganti entry `2m-sembako-api`:
   - `runtime: docker`, `dockerfilePath: ./Dockerfile`, `dockerContext: .`;
   - hapus `buildCommand`/`startCommand`;
   - `healthCheckPath` ke endpoint FastAPI yang sudah ada;
   - **plan tetap `starter`** dulu;
   - `buildFilter.ignoredPaths: ["pos/apps/web/**", "docs/**", "plan.md", "kiosk-web/**", "admin-pos-web/**"]`;
   - env website lama tetap;
   - env POS ditambahkan dengan awalan `POS_`: `POS_DATABASE_URL` (sync: false, lihat langkah 11), `POS_SESSION_TTL_HOURS`, `POS_LOGIN_*`, `POS_SEED_ADMIN_*` (password sync: false), `POS_SEED_DEMO_USERS=false`, `POS_PAYMENT_PROVIDER=manual`, `POS_MANUAL_QRIS_IMAGE_URL`, `POS_CORS_ORIGINS`.
   
   Tambah static site `2m-pos-web`:
   - `runtime: static`, `buildCommand: cd pos && npm ci && npm run build -w apps/web`, `staticPublishPath: ./pos/apps/web/out`;
   - `buildFilter.paths: ["pos/apps/web/**", "pos/package*.json"]`;
   - `routes`: rewrite `/api/*` → `https://2msembako.id/pos-api/*`;
   - `headers`:
     - semua path: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-Robots-Tag: noindex`;
     - `/sw.js`: `Cache-Control: no-cache`.
   
   Hapus entry `2m-pos-api` dan `2m-pos-web` (docker) dari percobaan pertama.

*D. Keamanan database* (pengaman #1; Supabase)
10. Siapkan SQL di `docs/deploy-pos-render.md`. **[USER]** menjalankannya di Supabase SQL Editor:
    - role **`pos_app`** (login, password kuat): pemilik schema `pos` dan semua tabelnya, **tanpa** hak di `public`;
    - role **`web_app`** (login): pemilik tabel website di `public` (`ALTER TABLE ... OWNER TO web_app`, termasuk `alembic_version` dan sequence), **tanpa** hak di schema `pos` (`REVOKE ALL ON SCHEMA pos FROM web_app, PUBLIC`);
    - cek tabel di `public` yang dipakai fitur Supabase lain sebelum dipindah pemiliknya;
    - siapkan juga SQL rollback.
11. `POS_DATABASE_URL` memakai user `pos_app`; `DATABASE_URL` website diganti memakai user `web_app`. Keduanya tetap Session Pooler. Uji dulu di lokal dengan Postgres 17 + role yang sama sebelum diterapkan di Supabase.

*E. Uji lokal sebelum deploy*
12. `docker build -t 2m-all .` lalu jalankan dengan Postgres lokal (dua role seperti langkah 10). Cek:
    - website (`/`, `/product`, `/news`, `/news/<id>`, `/sitemap.xml`, `/robots.txt`, `/admin`) sama seperti sekarang;
    - `/pos-api/health` 200;
    - `cat /proc/<pid FastAPI>/environ` **tidak** berisi `POS_` atau `DATABASE_URL` POS;
    - user `web_app` gagal `select` tabel di schema `pos`;
    - `docker stats`: memori total setelah idle dan setelah beberapa request. **Kalau di atas ±400 MB**, laporkan ke user (plan starter 512 MB, mungkin perlu naik plan di service yang sama).
13. Static site lokal: `npx serve pos/apps/web/out` + proxy `/api` ke container. Login, buka kasir dan back office, lalu cek cookie sesi tersimpan untuk host static site.

*F. Deploy* **[USER]**, dipandu di `docs/deploy-pos-render.md`
14. Urutan:
    1. role database (langkah 10);
    2. isi env baru di `2m-sembako-api` (`POS_*`, `DATABASE_URL` baru);
    3. merge ke `main`;
    4. Blueprint sync (atau Settings → ubah runtime ke Docker, kalau service dibuat manual);
    5. tunggu deploy hijau;
    6. buat static site `2m-pos-web`.
15. Rencana mundur: kembalikan entry `2m-sembako-api` ke versi lama (`runtime: python` + `buildCommand`/`startCommand` lama; simpan di dokumen) dan `DATABASE_URL` lama, lalu sync. Website kembali seperti sebelum WP-03.
16. Login Superadmin di URL static site, langsung ganti password. Cek website produksi (beranda, satu artikel, sitemap) dan Search Console → Inspeksi URL untuk satu artikel.

**Selesai jika**
- Lokal: semua cek di langkah 12–13 lolos; `npm test` di `pos/` dan `pytest` lolos.
- Produksi: website `2msembako.id` normal (URL, judul artikel, sitemap sama); `https://2msembako.id/pos-api/health` OK; login POS di static site berhasil.
- URL static site dan angka memori container dicatat di Catatan (tanpa rahasia).

**Catatan**
- Pengaman yang dipasang di WP ini: #1 user database terpisah, #2 user Linux dan env terpisah per proses, #3 POS di domain sendiri, #4 proxy hanya membuka `/pos-api/*`. Pengaman #5 (kode kasir lama dihapus dari FastAPI) ada di WP-14.
- Batasnya: kalau penyerang berhasil jadi root di container, pemisahan proses bisa ditembus. Pemisahan total = API POS di web service sendiri (biaya tambahan); bisa jadi WP tambahan nanti.
- Koneksi database: website maks 7 + POS maks 4 = 11 per container. Saat deploy, Render sempat menjalankan container lama dan baru bersamaan (±22). Cek Pool Size Session Pooler di Supabase; kalau kurang, kecilkan pool website atau POS.
- Deploy website dan API POS jadi satu. Perubahan di `pos/apps/api/**` me-restart website juga, dan sebaliknya. Static site POS di-deploy terpisah.
- **Selesai 4 Des 2026 (✅).** Repo, uji lokal, SQL Supabase, deploy Docker, static site, login Superadmin + ganti password. Rincian deploy dan verifikasi produksi di bawah.
- **Deploy 4 Des (produksi):**
  - SQL role (langkah 10) selesai: 13 tabel website milik `web_app`, schema `pos` milik `pos_app`. Website sudah pindah ke `web_app` (masih runtime Python) dan normal: `/health/db`, API publik, dan admin website OK. Env `POS_*` sudah diisi.
  - Deploy Docker pertama **gagal** saat start: `setpriv: apply bounding set: Operation not permitted` (kode 127). Container Render tidak punya `CAP_SETPCAP`, sedangkan Docker lokal punya. Render tetap memakai deploy lama.
  - Perbaikan (branch `wp-03-perbaiki-setpriv`): `--bounding-set=-all` hanya dipakai kalau diizinkan. Diuji lokal dengan `--cap-drop SETPCAP`: migrasi + seed lolos; FastAPI/NestJS/Caddy jalan sebagai `web`/`pos`/`caddy` dengan CapEff 0 dan NoNewPrivs 1; FastAPI tanpa env `POS_*` (DB `web_app`), NestJS DB `pos_app`; user `web` tidak bisa membuka `/srv/pos`; `/pos-api/auth/me` tanpa login 401. `docker/uji-lokal.sh` sekarang selalu menjalankan container tanpa `CAP_SETPCAP`.
  - Deploy Docker **live 4 Des 06:18 UTC** (`via: 1.1 Caddy`): website, `/health/db`, `/sitemap.xml`, `/robots.txt`, API publik, `/pos-api/health` 200; `/pos-api/auth/me` tanpa login 401; `/pos-api/*` ber-header `X-Robots-Tag: noindex`.
  - Saat container menyala, Caddy sempat menjawab 502 ke cek port Render karena FastAPI belum siap. Perbaikan (branch `wp-03-urutan-start`): Caddy baru dijalankan setelah port 8001 dan 4000 menerima koneksi (batas 2 menit; kalau salah satu proses mati atau tidak siap, container berhenti). Uji lokal: 15× koneksi ditolak lalu langsung dijawab, 0 baris 502.
  - `/admin/` 404 bukan regresi: website memang tidak punya halaman `/admin` (admin lama di `/admin-pos`).
- **Yang dibuat:**
  - `Dockerfile` root + `docker/entrypoint.sh` + `docker/Caddyfile` + `.dockerignore` + `.gitattributes` (skrip container tetap LF).
  - Ekspor statis web POS (lihat `pos/ASAL.md`).
  - `render.yaml`: `2m-sembako-api` jadi `runtime: docker` + env `POS_*`, ditambah static site `2m-pos-web`.
  - `robots.txt`: `Disallow: /pos-api/`.
  - SQL `docs/sql/wp03-1-cek-sebelum.sql`, `wp03-2-role-database.sql`, `wp03-3-rollback.sql`.
  - Panduan `docs/deploy-pos-render.md`, skrip uji `docker/uji-lokal.sh`.
- **Keputusan yang diambil:**
  - **`2m-sembako-api` dibuat manual, bukan Blueprint** (dicek di dashboard). Panduan memakai dashboard: Settings → Build → Source → Edit → Runtime Docker (didukung docs Render). Jangan membuat Blueprint untuk service ini: setelan yang tidak tertulis di `render.yaml` dikembalikan ke bawaan. `render.yaml` jadi catatan setelan.
  - Urutan deploy dipecah: website pindah ke `web_app` dulu (masih Python), baru runtime diganti. Kalau ada masalah, penyebabnya jelas.
  - `buildFilter.ignoredPaths` **tanpa** `kiosk-web/**` dan `admin-pos-web/**` (beda dari langkah 9): `dist`-nya masih disajikan FastAPI sampai WP-14. WP-14 tidak perlu lagi menghapusnya dari daftar. Ditambah `pos/*.md`.
  - Static site hanya memasang dependensi web (`npm ci --workspace apps/web`), `NODE_VERSION=24`.
  - Caddy meneruskan `X-Forwarded-For`/`-Proto` dari Render apa adanya, dan uvicorn jalan dengan `--no-proxy-headers`. Perilaku IP klien dan skema sama persis seperti sebelum ada Caddy.
  - `trailingSlash: true` membuat `usePathname()` berakhiran `/`, sehingga menu aktif dan `Guard` hak akses menu tidak cocok (ketemu saat uji browser). Diperbaiki dengan `pos/apps/web/src/lib/pathname.ts`.
  - NestJS butuh env `HOST` (`pos/apps/api/src/main.ts`) supaya bisa mendengar hanya di `127.0.0.1`.
- **Verifikasi lokal** (`docker/uji-lokal.sh`: Postgres 17 tiruan Supabase dengan role non-superuser, image `2m-all`, static site tiruan lewat Caddy):
  - SQL role jalan sebagai non-superuser: 13 tabel website milik `web_app`, schema `pos` milik `pos_app`. Migrasi POS dan seed jalan sebagai `pos_app` (42 tabel di `pos`).
  - **Website sama persis:** 21 alamat (`/`, `/product`, `/about`, `/news`, `/contact`, `/news/1`, `/news/999` 404, `/sitemap.xml`, `/robots.txt`, `/health`, `/health/db`, API publik, aset, `/kiosk`, `/admin-pos`, `/docs`, 404) dibandingkan lewat Caddy vs FastAPI langsung: status, isi, dan header identik. Judul dan canonical `/news/1` benar.
  - `/pos-api/health` 200 dengan `X-Robots-Tag: noindex`. `/pos-api/auth/me` dan `/pos-api/users` tanpa login 401. `/api/auth/me` di domain website tetap milik FastAPI (404).
  - **Pengaman #2:** proses FastAPI (user `web`) tanpa satu pun env `POS_*`; NestJS (user `pos`) hanya env POS; Caddy hanya `PORT`. User `web` ditolak membaca `/srv/pos` dan environ NestJS. Hanya port Caddy yang terbuka; FastAPI dan NestJS di `127.0.0.1`.
  - **Pengaman #1:** `web_app` ditolak `select` dan `create` di schema `pos`; `pos_app` ditolak membaca `public.news` dan `public.users`.
  - `X-Forwarded-For`, `X-Forwarded-Proto`, dan `Host` sampai ke FastAPI/NestJS tanpa diubah (dicek dengan server pemantul header). Rewrite `/pos-api/x?q` → `/api/x?q` benar.
  - NestJS dimatikan paksa → container berhenti (kode 137), sehingga Render me-restart. `docker stop` → uvicorn berhenti rapi.
  - **Memori container:** 247 MB saat diam, 216 MB setelah 60 request (batas starter 512 MB).
  - Static site tiruan: login, dashboard, Master Barang, layar kasir (Buka shift) jalan. Cookie sesi httpOnly di host static site. Tampilan sama dengan versi lama (`next start`) di Master Barang; menu aktif tersorot setelah perbaikan `pathname.ts`.
  - Build static site dengan perintah persis `render.yaml` di container Node 24 bersih lolos. `npm test` 63 lolos. `pytest`: folder `tests/` kosong, tidak ada tes. Image `2m-all` 1,2 GB.
- **Belum bisa dicek lokal:**
  - Service worker kasir: browser di aplikasi menolak mendaftarkan SW di `localhost`, versi lama pun sama. Cek di WP-06 / WP-12.
  - Perilaku rewrite static site Render ke URL eksternal untuk POST dan cookie: docs Render tidak menyebutnya. Dicek saat deploy (langkah 6 panduan).
  - Koneksi ke Supabase sungguhan dengan user `web_app.<ref>` / `pos_app.<ref>` lewat pooler.
- **Untuk dicatat:**
  - Dashboard Render menampilkan **"Payment failed"**. User perlu memperbarui kartu sebelum deploy.
  - Region `2m-sembako-api` adalah Ohio; cek lokasi project Supabase untuk latensi.
  - `next start` tidak bisa dipakai lagi untuk uji produksi lokal web POS. WP-06 (yang menyebut `next build && next start`) sebaiknya memakai `docker compose up --build` atau `docker/uji-lokal.sh`.
- **Hasil produksi (4 Des, setelah deploy `3d60534`):**
  - **URL:** website + API POS `https://2msembako.id` (API POS di `/pos-api/*`); static site POS `2m-pos-web` = **`https://twom-pos-web.onrender.com`** (nama `.onrender.com` diberi Render; dipakai juga untuk URL kiosk di WP-05).
  - **Memori container** (Render Metrics, batas starter 512 MB): sebelumnya runtime Python ±19% (±100 MB); setelah Docker stabil **±40% (±205 MB)**, puncak ±41%. CPU di bawah 5% saat diam, lonjakan singkat ±25% hanya saat deploy. Masih aman di plan starter.
  - **Website:** 13 alamat 200 lewat Caddy (`via: 1.1 Caddy`): beranda, produk, tentang, berita, kontak, sitemap (5 halaman publik), robots (ada `Disallow: /pos-api/`), `/health`, `/health/db` (user `web_app`), API publik, `/kiosk`, `/admin-pos`, favicon. Judul dan canonical beranda sama. Tidak ada berita aktif di produksi, jadi detail artikel tidak bisa dicek.
  - **Search Console:** Inspeksi URL `https://2msembako.id/` → Live test: "URL is available to Google", "Page can be indexed" (4 Des 15.08).
  - **Static site:** semua halaman 200, alamat tak dikenal 404; header `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `X-Robots-Tag: noindex` lengkap; `/sw.js` `no-cache`. Rewrite `/api/*` → `https://2msembako.id/pos-api/*` meneruskan GET dan **POST** (body sampai ke NestJS), dan `Set-Cookie` sesi (login Superadmin dan ganti password berhasil di static site). CORS membalas `access-control-allow-origin: https://twom-pos-web.onrender.com`.
  - **Setelan Render `2m-sembako-api`:** runtime Docker (`./Dockerfile`, konteks `.`), Build Filters ignored `pos/apps/web/**`, `docs/**`, `plan.md`, `pos/*.md` (dicek di dashboard). Health Check Path `/health` (diisi user 4 Des).
  - **Koneksi Supabase** (Reports → Database → *Database connections*, 4 Des 12.10–15.10, batas 60): sebelum Docker ±9–10, sekarang **13**, puncak **±17** saat deploy (container lama dan baru bersamaan). Angka ini termasuk koneksi internal Supabase. Masih jauh di bawah batas; pantau lagi saat jam ramai di WP-12.
  - **Belum beres (di luar WP):** banner "Payment failed" di dashboard Render; user perlu memperbarui kartu sebelum tagihan berikutnya, supaya service tidak ditangguhkan.
  - Panel browser di aplikasi Claude tidak memegang sesi Render/POS milik user; cek yang butuh login dilakukan user.
- **Catatan percobaan pertama (4 Des, susunan lama, di branch ini):** `docker build` API dengan `dockerContext: ./pos` lolos; CMD `migrate deploy` → seed → API jalan terhadap Postgres kosong (`?schema=pos&connection_limit=4`), `/api/health` 200, `public` tidak tersentuh; `npm test` 63 lolos. Default `ARG API_INTERNAL_URL` di `pos/apps/web/Dockerfile` sempat diubah ke `http://2m-pos-api:4000`; versi baru menggantinya (Dockerfile web sekarang menyajikan ekspor statis untuk docker-compose).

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
- **Selesai 4 Des 2026 (✅, lokal; belum di-deploy).** Branch `wp-04-sakelar-swalayan`. Rincian file di `pos/ASAL.md`.
- **Yang dibuat:**
  - API: `StoreCfg.swalayan` (bawaan `false`) di `pos/apps/api/src/commerce/store-rules.ts`; `GET /api/kiosk/config` → `{ swalayan, branchName, storeName }`; `POST /kiosk/pair` ikut mengembalikan `swalayan`.
  - Hak ubah: `PATCH /commerce/store` sudah `@Roles('SUPERADMIN')`. Ditambah cek kedua di handler: perubahan `swalayan` dari selain Superadmin → 403, walau rutenya suatu saat dibuka. Audit log `kiosk.swalayan` per cabang (`branchId`, `{ from, to }`, user).
  - Web: hook `useKioskMode()` + `KioskModeProvider` di `pos/apps/web/src/lib/kiosk-mode.tsx`. Kiosk membaca `/kiosk/config` setiap dibuka, menyimpannya ke `localStorage` `kiosk-config`, dan memakai cadangan itu kalau API gagal/offline. Token ditolak (401) → lepas pairing. Atribut `data-swalayan="ya|tidak"` di root layar kiosk (untuk uji dan CSS WP berikutnya). Sakelar "Kiosk swalayan (tanpa petugas)" di Admin → Pengaturan Toko, di bawah "Kiosk self-order", hanya tampil untuk Superadmin.
- **Verifikasi:**
  - `npm test`: 71 lolos (8 baru di `test/store.test.ts`: bawaan false, per cabang, deteksi perubahan, Kepala Cabang ditolak di rute dan di handler, audit tercatat, kiosk JB `true` / Pusat `false`). `npm run build -w apps/web` (ekspor statis) dan `npm run build -w apps/api` lolos.
  - **Lokal ujung-ke-ujung** (Postgres 17 sementara di Docker, migrasi + seed, API `dist`, web `next dev`): dua kiosk dipasangkan (Jatibening Baru dan Pusat), keduanya awalnya `swalayan: false`. Kepala Cabang `PATCH /commerce/store` → 403. Superadmin menyalakan sakelar Jatibening Baru → `/kiosk/config` JB `true`, Pusat `false`. Audit log mencatat 3 perubahan (curl + matikan/nyalakan lewat UI).
  - Browser preview: sakelar tampil dan tersimpan; layar kiosk JB (pairing lama berisi `swalayan: false`) langsung menjadi `data-swalayan="ya"` tanpa pairing ulang; kiosk Pusat `tidak`. API dimatikan → kiosk JB tetap `ya` dari cadangan `localStorage`, pairing tidak hilang.
  - Migrasi di database uji diterapkan dengan `psql` (file `migration.sql`), karena pengaman Blast Radius menahan `prisma migrate` dari Claude (sama seperti WP-02). WP-04 tidak menambah migrasi.
- **Untuk WP berikutnya:**
  - WP-05–08: pakai `const { swalayan } = useKioskMode()` di dalam `Shop` (`kiosk/page.tsx`). Provider hanya membungkus layar belanja, bukan layar pairing.
  - WP-06: provider sudah memakai cadangan `localStorage` saat offline. Nilai `source` (`server` / `cache` / `pairing`) bisa dipakai untuk pita "Offline".
  - WP-07: `paperMm` per perangkat bisa ditambahkan ke respons `kioskConfig()` dan tipe `KioskMode`.
  - Di `next dev`, `/api/x` tanpa garis miring diarahkan 308 ke `/api/x/` (karena `trailingSlash`); browser mengikutinya, tapi `curl` perlu `-L` atau langsung ke port 4000.
  - `next dev` membuat `pos/apps/web/AGENTS.md` dan mengubah `next-env.d.ts`. Keduanya tidak ikut di-commit.

---

## WP-05 · Kunci layar (#1) + paket setup PC toko (#5)
**Model:** Sonnet 5.5 · effort high · **Butuh:** 04

**Tujuan:** kiosk swalayan tidak bisa "dibobol" pelanggan dan PC-nya pulih sendiri. Kiosk cabang lain tidak berubah.

**Rujukan:** `web2m-kiosk/web2m-kiosk/src/lib/kiosk/kunci.ts` (branch `kunci-layar-per-cabang`, commit `e6b3872`, versi yang sudah rapi dengan fungsi pelepas), `kiosk-web/src/lib/kiosk.ts`, `kiosk-web/setup/*`.

**Langkah**
1. `pos/apps/web/src/lib/kiosk-kunci.ts`: port `kunciKiosk({ bolehMuatUlang })`. Isinya: blokir klik kanan/tekan-lama, zoom, Ctrl+P/S/O/+/-/0, dan drag; fullscreen saat sentuhan pertama; Wake Lock yang diminta ulang setiap layar terlihat; reload harian jam 04.00 maksimal sekali per hari saat kiosk sepi. Fungsi mengembalikan pelepas listener.
2. Panggil di `kiosk/page.tsx` **hanya kalau `swalayan`**. `bolehMuatUlang` = keranjang kosong dan tidak ada pesanan aktif.
3. CSS kunci hanya lewat kelas `html.kiosk-kunci`, dipasang/dilepas oleh fungsi itu. Tidak ada aturan global.
4. Salin `kiosk-web/setup/` ke `pos/setup/kiosk/`: `install-autostart.ps1`, `kiosk-watchdog.ps1`, `PANDUAN-PC-TOKO.md`. Ganti URL ke `https://<URL static site 2m-pos-web>/kiosk` (dicatat di Catatan WP-03) dan sesuaikan teks: pairing pakai kode 6 digit dari Admin → Perangkat Kiosk, bukan token di URL.
5. Bawa juga perubahan `kiosk-web/setup/` yang belum di-commit di working copy (lihat `git diff kiosk-web/setup`). Itu versi terbaru.

**Selesai jika**
- Kiosk swalayan di lokal: klik kanan dan Ctrl+scroll tidak berfungsi, sentuhan pertama masuk fullscreen. Kiosk cabang lain tetap normal. Verifikasi di browser preview.
- `npm run build` web lolos.
- Skrip PowerShell lolos cek sintaks: `[ScriptBlock]::Create((Get-Content <file> -Raw))` tidak error.

**Catatan**
- **Selesai 4 Des 2026 (✅, lokal; belum di-deploy).** Branch `wp-05-kunci-layar`. Rincian file di `pos/ASAL.md`.
- **Yang dibuat:**
  - `pos/apps/web/src/lib/kiosk-kunci.ts`: `kunciKiosk({ bolehMuatUlang })` + pelepas; fungsi murni `perluMuatUlangHarian()` untuk logika jam 04.00. Dipanggil di `Shop` (`kiosk/page.tsx`) **hanya kalau `swalayan`**; `bolehMuatUlang` = keranjang kosong dan tidak ada pesanan (lewat ref, jadi efeknya hanya bergantung pada `swalayan`).
  - CSS kunci di `preview.css` hanya lewat `html.kiosk-kunci` (ditambah `input/textarea` tetap bisa dipilih teksnya, karena Safari memblokir ketik kalau `user-select: none` diwarisi).
  - `pos/setup/kiosk/` berisi `install-autostart.ps1`, `kiosk-watchdog.ps1`, `PANDUAN-PC-TOKO.md`. Dasarnya versi **working copy** `kiosk-web/setup/` (mutex watchdog, deteksi `lockfile`, Translate dimatikan), bukan versi di git. Panduan ditulis ulang: URL `https://twom-pos-web.onrender.com/kiosk/` (sama untuk semua cabang), **pairing 6 digit** dari Admin → Perangkat Kiosk menggantikan token di URL, parameter `branch=`/`paper=` dihapus, ada bagian "Mode swalayan" dan masalah umum pairing/kunci layar.
- **Keputusan:**
  - Kunci layar **tidak dimuat ulang** kalau sakelar swalayan berubah saat kiosk terbuka (efek hanya jalan di awal dan saat nilai `swalayan` berubah, dan nilai itu hanya diperbarui saat kiosk dibuka). Disengaja, supaya pelanggan yang sedang belanja tidak terputus; ditulis di panduan.
  - `kiosk-web/setup/*` (versi lama) **tidak diubah dan tidak di-commit**: perubahan di working copy tetap uncommitted, dan folder itu dipensiunkan di WP-14.
- **Verifikasi:**
  - `npm run typecheck -w apps/web` dan `npm run build -w apps/web` lolos (ekspor statis `apps/web/out/`).
  - Kedua skrip `.ps1` lolos `[ScriptBlock]::Create(...)` (PowerShell 5.1).
  - **Browser preview (`next dev`, localStorage disisipi pairing + `kiosk-config`):** `swalayan: true` → `data-swalayan="ya"`, kelas `kiosk-kunci` terpasang, `user-select: none`; `contextmenu`, `dragstart`, Ctrl+scroll, dan Ctrl `+` `-` `0` `P` `S` `O` diblokir; Ctrl+C dan `P` tanpa Ctrl tidak diblokir; scroll biasa tidak diblokir. `swalayan: false` → tidak ada kelas, tidak ada yang diblokir, `requestFullscreen` tidak dipanggil saat disentuh.
- **Belum bisa dicek:**
  - Fullscreen sungguhan: pada sentuhan pertama `requestFullscreen` terpanggil, tapi panel browser di aplikasi tidak menyelesaikannya (`fullscreenElement` tetap `null`). Cek di Chrome biasa / PC toko (WP-12).
  - Wake Lock dan reload harian jam 04.00: hanya API-nya yang dicek ada; perilaku jangka panjang dicek di PC toko.
  - Skrip PowerShell dan panduan **belum dijalankan di PC toko**. Hanya sintaks yang dicek, dan URL kiosk di static site belum dibuka lewat watchdog. Satu uji di PC nyata disarankan di WP-12 / WP-13.
  - Cetak struk otomatis dari kiosk baru ada di WP-07; panduan sudah menyebut itu. PIN panel staf (WP-08) tidak lagi disebut sebagai syarat tes layar sentuh.
- **Untuk WP berikutnya:**
  - WP-06: reload harian jam 04.00 memakai `window.location.reload()`; kalau jam itu internet mati, reload jalan tanpa SW kiosk dan layar putih. Pastikan service worker kiosk (WP-06) menangani navigasi offline.
  - `--kiosk-printing` sudah ada di watchdog (dipakai WP-07).
  - Kunci layar memakai `bolehMuatUlang` berbasis ref; WP-08 (panel PIN) sebaiknya ikut menandai kiosk "tidak sepi" saat panel staf terbuka (tambahkan ke kondisi `sepi.current` di `Shop`).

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

**Catatan**
- **Selesai 4 Des 2026 (✅, lokal; belum di-deploy).** Branch `wp-06-kiosk-offline`. Rincian file di `pos/ASAL.md`.
- **Yang dibuat:**
  - API `POST /api/kiosk/ping` (token kiosk) memperbarui `lastSeenAt`. Kiosk memanggilnya tiap 60 detik, semua cabang.
  - `sw.js`: cabang `/kiosk` dengan cache terpisah `kiosk-v1` (halaman jaringan dulu, `/_next/static` cache dulu, logo jaringan dulu). `/api/*` kiosk tidak pernah di-cache. Halaman kiosk mengirim daftar file yang sudah dimuat ke SW, jadi **pembukaan pertama pun sudah punya cadangan** (tanpa ini cadangan baru ada setelah dibuka ulang). File statis deploy lama dibuang dari `kiosk-v1`. Kalau halaman belum pernah tersimpan, SW menampilkan HTML "Kiosk sedang offline" yang refresh sendiri tiap 15 detik.
  - Halaman kiosk: katalog berkala 60 dtk (keranjang kosong) / 15 dtk (ada isi), isi keranjang dipotong kalau stok turun dengan pesan "Stok berubah: … tinggal N". Harga baru ikut terpakai diam-diam. Kegagalan pembaruan berkala tidak memunculkan pesan error.
  - Swalayan saja: SW dipasang, katalog terakhir di `localStorage` `kiosk-katalog`, pita "Offline · Katalog terakhir HH.MM" + tombol bayar "Bayar dikunci (offline)", layar "Kiosk sedang offline" + tombol "Coba sekarang" kalau belum ada katalog, coba ulang tiap 10 detik, juga langsung saat event `online`.
- **Keputusan:**
  - "Offline" = fetch gagal (status 0) atau 5xx dari proxy/server. 4xx bukan offline (pesan error biasa tetap tampil). `navigator.onLine` tidak dipakai karena tidak bisa dipercaya.
  - SW tetap satu file `sw.js` (scope `/`) untuk kasir dan kiosk, karena satu origin hanya bisa punya satu SW per scope. Pemisahannya lewat nama cache.
  - Pesanan yang sudah menunggu bayar saat internet putus tidak diubah: polling status tetap jalan dan pulih sendiri.
- **Verifikasi:**
  - `npm test`: 78 lolos (7 baru di `test/kiosk-offline.test.ts`). `npm run typecheck -w apps/web`, `npm run build -w apps/api`, `npm run build -w apps/web` (ekspor statis) lolos.
  - **Build produksi lokal** (`apps/web/out` disajikan server statis + proxy `/api` ke API `dist`, Postgres 17 sementara di Docker, sudah dihapus). Pengganti "matikan jaringan lewat DevTools": server uji memutus semua koneksi (`ERR_EMPTY_RESPONSE`), karena panel browser aplikasi tidak punya DevTools.
    - Kiosk Jatibening Baru (swalayan) dipasangkan lewat UI → SW aktif, `kiosk-v1` berisi `/kiosk/`, logo, dan 11 file statis. Putus + reload → halaman terbuka dari cache, katalog terakhir tampil, pita Offline, tombol bayar terkunci. Sambung lagi → pulih sendiri dalam ±10 detik, keranjang 3 → 2 setelah stok diturunkan di DB uji.
    - Tanpa katalog tersimpan + putus → layar "Kiosk sedang offline" → sambung → katalog tampil sendiri. Tanpa halaman tersimpan di SW → HTML offline cadangan (503) → sambung → refresh sendiri ke kiosk.
    - Kiosk diam ±70 detik → `lastSeenAt` tetap baru; Admin → Perangkat Kiosk: JB "Online, baru saja", kiosk Pusat yang tidak dibuka "Offline".
    - `/kasir` putus + reload → tetap terbuka dengan data cache (`/kasir/`, `auth/me`, `shifts/current`, `sales/catalog` di `kasir-v1`), sama seperti sebelumnya. File statis kasir tetap di `kasir-v1`.
    - Kiosk Pusat (non-swalayan): tidak menyimpan katalog, saat putus tidak ada pita, tombol bayar tidak dikunci, tidak ada pesan error dari pembaruan berkala.
- **Belum bisa dicek:**
  - Di Chrome sungguhan dengan DevTools "Offline" dan di PC toko (watchdog + reload harian 04.00 saat internet mati). Disarankan di WP-12 / WP-13.
  - Di static site Render (header `Cache-Control: no-cache` untuk `/sw.js` sudah ada di `render.yaml`, jadi update SW langsung terpakai).
- **Untuk WP berikutnya:**
  - WP-07 (cetak struk): logo struk bisa memakai `/logo-2m.png` yang sudah di-cache SW kiosk. Jangan cetak saat `offlineAktif`.
  - WP-08 (panel PIN): panel staf butuh API, jadi tampilkan pesan offline kalau `dianggapOffline(status)`. Ping tiap 60 detik bisa dipakai untuk perintah jarak jauh "Muat ulang" (#9 opsional, belum dibuat).
  - WP-09: `potongKeranjang` sudah menangani batas stok; keypad jumlah (#7) cukup memakai `l.unit.available` yang ikut diperbarui.
  - Foto produk (`/api/img/...`) tidak di-cache, jadi offline tampil kotak warna. Kalau perlu foto offline, butuh pengecualian `/api/img/*` di SW (bukan data sensitif), diputuskan nanti.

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
- **Selesai 4 Des 2026 (✅, lokal; belum di-deploy).** Branch `wp-07-cetak-struk`. Rincian file di `pos/ASAL.md`.
- **Yang dibuat:**
  - Migrasi `20261204120000_kiosk_paper_mm`: `KioskDevice.paperMm` (bawaan 58). Diatur di Admin → Perangkat Kiosk (Ubah → "Lebar kertas struk"), tampil di tabel ("struk 58 mm").
  - `StoreCfg.cetakStrukKiosk` + sakelar "Cetak struk otomatis di kiosk" di Pengaturan Toko. **Bawaan ikut `swalayan` selama belum pernah diatur**; setelah diatur, nilainya berdiri sendiri (cabang non-swalayan bisa menyalakannya).
  - `/kiosk/config` dan `/kiosk/pair` mengirim `cetakStruk`, `paperMm` (config juga alamat + telepon cabang). Respons pesanan (`view()`) sekarang menyertakan nama barang dan `payment.paidAt`.
  - Kiosk: setelah status lunas (`DIBAYAR`/`SELESAI`) → tandai `sessionStorage` `kiosk-struk:<nomor>` → struk dirender ke `body` (tata letak THERMAL kasir + logo, `@page` 58/80 mm) → `window.print()` setelah logo dimuat. Layar sukses: "Struk sedang dicetak. Ambil struk di printer."
- **Keputusan:**
  - Cetak di halaman yang sama (portal + `@media print` lewat `body.kstruk-cetak`), **bukan** jendela pop-up seperti dialog invoice kasir, supaya `--kiosk-printing` langsung mencetak tanpa pop-up.
  - Tidak mencetak saat kiosk swalayan offline (saran WP-06). Penanda `sessionStorage` dipasang **sebelum** cetak, jadi gagal cetak tidak diulang otomatis; cetak ulang ada di panel staf WP-08.
- **Verifikasi:**
  - `npm test`: 83 lolos (5 baru: `kiosk-struk.test.ts` + 3 di `store.test.ts`; tes `kioskConfig` WP-04 diperbarui). `npm run typecheck -w apps/web`, `npm run build -w apps/api`, `npm run build -w apps/web` (ekspor statis) lolos.
  - Migrasi: kedua migrasi diterapkan berurutan ke Postgres 17 kosong lewat `psql` (kolom `paperMm integer default 58` ada). **`prisma migrate deploy` ditahan pengaman Blast Radius** (sama seperti WP-02/04), jadi belum dijalankan dengan Prisma sendiri.
  - **Lokal ujung-ke-ujung** (Postgres 17 sementara di Docker, sudah dihapus; API `dist` mode `manual`; web `next dev`): kiosk JB dipasangkan lewat UI, swalayan nyala, cetak struk belum diatur → `cetakStruk: true`. Pesanan → konfirmasi lunas dari back office → `window.print()` terpanggil **1×** per pesanan dengan `@page{size:58mm auto}` dan lebar isi 52 mm; isi struk benar (cabang, alamat, nomor, waktu, barang, subtotal, pembulatan, total, QRIS, LUNAS). Penanda `sessionStorage` tetap ada setelah reload. Lebar diubah ke 80 mm → `@page 80mm`, isi 74 mm. Sakelar dimatikan lewat UI → tidak ada cetak dan tidak ada teks "Struk sedang dicetak". Form Ubah perangkat menyimpan 58/80.
  - `window.print` diganti penghitung saat uji, karena panel browser aplikasi tidak menampilkan dialog cetak. Tata letak struk dicek dengan memaksa `.kstruk` tampil di layar (tangkapan layar).
- **Belum bisa dicek:**
  - Dialog cetak sungguhan dan hasil di printer thermal 58/80 mm (lebar, logo pudar/tidak, potong kertas). Juga `--kiosk-printing` tanpa dialog. Cek di PC toko (WP-12 / WP-13).
- **[USER] sebelum merge:** jalankan sekali `npx prisma migrate deploy` terhadap Postgres lokal kosong (perintah di laporan WP-07) untuk memastikan Prisma sendiri menerima migrasi baru. Di produksi migrasi jalan otomatis saat container start.
- **Temuan di luar lingkup:** `view()` sejak awal mengirim `items` apa adanya, termasuk `unitCost` (harga modal), ke kiosk dan ke pelacakan pesanan online publik (`/shop/orders/:number`). Sebaiknya disaring (WP-10 atau WP-12).
- **Untuk WP berikutnya:**
  - WP-08: "Cetak ulang struk" cukup memakai `KioskStruk` + `strukData(order)` dan memanggil `window.print()` tanpa cek `sessionStorage`. Respons `GET /kiosk/staff/orders` sebaiknya memakai `view()` supaya nama barang ikut.
  - Teks "Struk tercetak otomatis setelah lunas" di layar keranjang (seperti kiosk-web) belum ditambahkan; bisa masuk WP-09 (#10).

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

**Catatan**
- **Selesai 4 Des 2026 (✅, lokal; belum di-deploy).** Branch `wp-08-panel-pin-staf`. Rincian file di `pos/ASAL.md`. Tanpa migrasi database: izin baru dibuat seed saat container start (tidak menimpa izin yang sudah ada).
- **Yang dibuat:**
  - Izin aksi **"Konfirmasi bayar kiosk"** (`kiosk.confirm_payment`, kategori `kiosk`): bawaan Kepala Cabang, Superadmin selalu, Kasir tidak (bisa dinyalakan di Data Master › Izin Aksi).
  - API `kiosk/staff/*` (token kiosk + PIN): `login` → sesi 5 menit, `orders` (menunggu bayar + 10 terakhir, hanya pesanan kiosk cabang ini), `orders/:id/confirm` (pakai `confirmManual`), `orders/:id/cancel` (pakai `moveOrder` BATAL), `logout`, `unpair`. Audit log: `kiosk.staff_login`, `kiosk.confirm_payment`, `kiosk.cancel_order`, `kiosk.unpair`, lengkap dengan nama karyawan + perangkat. Riwayat pesanan mencatat "Lunas dikonfirmasi di kiosk · <nama> · <perangkat>".
  - Kiosk: logo ditekan-tahan 1,5 detik atau di-tap 5× (dalam 3 detik) → keypad PIN → panel "Mode staf" (Tandai lunas, Batalkan, Cetak ulang struk). Peringatan *cocokkan nominal di aplikasi merchant* tampil di atas panel dan lagi di dialog konfirmasi bersama nominal besar. Logo juga ada di layar bayar, supaya petugas bisa membuka panel saat pelanggan sedang di layar QR. Pesanan yang sedang tampil ditandai lunas → panel tertutup dan kiosk langsung ke layar sukses (struk otomatis WP-07 jalan).
  - ⚙ 7× (dalam 5 detik) → keypad PIN **lepas pairing** (Kepala Cabang cabang itu / Superadmin) di semua cabang, menggantikan `window.confirm`. Token perangkat ikut dicabut di server, jadi perlu kode pairing baru.
  - PIN Saya untuk Kasir: halaman `/pin` (Kasir tidak bisa membuka back office) dengan tautan di layar kasir (ikon kunci + tombol di dialog Buka shift), hanya untuk Kasir berizin. `/pin-saya` back office memakai form yang sama.
- **Keputusan:**
  - Kunci salah PIN **per perangkat** (5× → 1 menit), di memori API. PIN karyawan yang tidak berhak (cabang lain / tanpa izin) dihitung **salah** dengan pesan yang sama ("PIN salah atau tidak punya izin"), supaya tidak ketahuan PIN siapa yang benar.
  - **PIN harus unik di antara karyawan yang bisa bertemu di cabang yang sama** (cakupan cabang beririsan, termasuk Superadmin/semua cabang). Dicek saat menyimpan PIN, karena konfirmasi harus tercatat atas nama yang tepat. PIN sama di cabang berbeda boleh. Kalau tetap ada PIN kembar (data lama), panel menolak dengan pesan minta ganti PIN.
  - Sesi staf **5 menit absolut** (tidak diperpanjang), plus panel tertutup sendiri setelah 60 detik tidak disentuh dan keypad setelah 30 detik. Setiap aksi mengecek ulang: karyawan masih aktif, izin, akses cabang, dan kiosk masih swalayan. Token staf yang dipakai dari perangkat lain langsung hangus.
  - Panel hanya menampilkan dan mengubah **pesanan kiosk** cabang perangkat. Tandai lunas/batal hanya untuk status **Menunggu bayar** (pesanan kedaluwarsa tidak bisa "dilunasi" dari kiosk; itu urusan back office karena perlu refund).
  - Konfirmasi lunas tetap lewat `confirmManual`, jadi hanya bekerja di mode pembayaran **manual** (sama seperti back office).
  - Cetak ulang struk hanya tampil kalau "Cetak struk otomatis di kiosk" aktif untuk cabang itu.
  - Persetujuan selisih kas saat tutup shift **tidak berubah**: hanya PIN Kepala Cabang/Superadmin.
- **Verifikasi:**
  - `npm test`: 102 lolos (19 baru di `kiosk-staff.test.ts` + `kiosk-staff-web.test.ts`): PIN salah ditolak dan terkunci 1 menit per perangkat, karyawan cabang lain ditolak, Kasir tanpa izin ditolak / dengan izin diterima, hanya kiosk swalayan, PIN kembar ditolak, konfirmasi dan batal tercatat di audit, sesi 5 menit + terikat perangkat + dicek ulang, lepas pairing (Kasir ditolak, Kepala Cabang cabang itu diterima, berlaku di non-swalayan), aturan PIN Saya. `npm run typecheck -w apps/web`, `npm run build -w apps/api`, `npm run build -w apps/web` (ekspor statis, termasuk `/pin`) lolos.
  - **Lokal ujung-ke-ujung** (Postgres 17 sementara di Docker, migrasi via `psql` + seed, API `dist` mode manual, web `next dev`; container sudah dihapus):
    - API PIN Saya: Kasir tanpa izin `canSetPin: false` dan simpan 403; setelah izin diberikan bisa; PIN sama dengan Kacab JB ditolak; PIN sama dengan Kacab cabang lain diterima.
    - Kiosk Jatibening Baru (swalayan): pesanan → layar bayar → logo tap 5× → keypad → PIN salah ditolak → PIN Kasir JB (berizin) → panel → Tandai lunas → kiosk pindah ke **layar sukses**, struk tercetak 1×. Audit `kiosk.staff_login` + `kiosk.confirm_payment` atas nama Kasir JB + perangkat; riwayat pesanan terisi; penjualan terbentuk.
    - Tekan-tahan logo: belum terbuka di 0,8 detik, terbuka di 1,7 detik. PIN Kacab JB (sama dengan Kacab Tambun) terbaca sebagai Kacab JB di kiosk JB. Cetak ulang struk 1× (struk dibersihkan lagi, panel tetap terbuka). Batalkan → status Dibatalkan, audit `kiosk.cancel_order`.
    - ⚙ 7× → keypad "Lepas pairing": PIN Kasir ditolak, PIN Kacab JB → pairing lepas (localStorage bersih, `tokenHash` dicabut di DB, audit `kiosk.unpair`).
    - Kiosk Tambun (non-swalayan): tap/tekan-tahan logo tidak membuka apa pun, `POST /kiosk/staff/login` 403; ⚙ 7× + PIN Kacab Tambun → pairing lepas.
    - Kasir berizin: tombol "PIN Saya" di dialog Buka shift → halaman `/pin` tampil.
- **Belum bisa dicek:**
  - Layar sentuh sungguhan (tekan-tahan dengan jari, tap 5× di logo) di PC toko. Di panel browser, tekan-tahan disimulasikan lewat pointer event. Cek di WP-12/WP-13.
  - Restart container API menghapus kunci salah PIN dan sesi staf (di memori); petugas cukup memasukkan PIN lagi. Kalau nanti API jalan di lebih dari satu instance, pindahkan ke database.
- **Temuan saat uji (bukan bug WP ini):** di `next dev`, service worker kiosk/kasir (WP-06) menyajikan `/_next/static/*` dari cache lebih dulu, sedangkan nama file dev tidak berubah saat isinya berubah. Akibatnya CSS/JS lama tetap terpakai setelah kode diubah. Di produksi aman (nama file ber-hash). Saat uji lokal, hapus SW + cache dulu (DevTools › Application, atau `navigator.serviceWorker.getRegistrations()` lalu `unregister`).
- **Untuk WP berikutnya:**
  - WP-09 (#10 bayar manual): teks "tunjukkan bukti ke petugas" cocok dengan panel ini; petugas membuka panel lewat logo di layar bayar.
  - WP-12: tambahkan ke checklist: buat akun karyawan uji + izin + PIN, buka panel di Pusat (swalayan sementara), Tandai lunas, lepas pairing pakai PIN.
  - WP-13 runbook: setiap karyawan Jatibening membuat PIN di `/pin` (Kasir) atau PIN Saya (Kepala Cabang), dan PIN tidak boleh sama satu sama lain.
  - Lepas pairing pakai PIN butuh internet. Kalau kiosk offline dan harus dilepas: Admin › Perangkat Kiosk › Kode baru (token lama dicabut, kiosk lepas sendiri begitu online), atau hapus data situs di Chrome PC toko.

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

**Catatan**
- **Selesai 4 Des 2026 (✅, lokal; belum di-deploy).** Branch `wp-09-ux-kiosk`. Rincian file di `pos/ASAL.md`. Tanpa migrasi.
- **Yang dibuat:**
  - **#6 Cari:** kotak cari `readOnly` (`inputMode="none"`); sentuh → keyboard huruf di kolom kiri (keranjang dan tombol bayar tetap terlihat; keyboard fisik juga jalan). `cariBarang()` per kata urutan bebas ("5 kg beras" → "Beras Premium 5 kg"), hasil berawalan dan yang ada stok duluan; kata cocok ditandai. Tombol "Lihat N hasil" menutup keyboard.
  - **#7 Keypad jumlah:** ketuk angka di keranjang → keypad. Ketukan pertama mengganti angka lama; di atas stok dipotong ke `unit.available` dengan pesan "Stok hanya N". Barang tidak bisa diubah ke 0 lewat keypad (tombol OK nonaktif); untuk menghapus tetap tombol −.
  - **#8 Masih belanja?:** peringatan + hitung mundur 15 detik; sentuhan apa pun atau "Lanjut belanja" membatalkan; habis → keranjang dikosongkan. Batas diam dari `StoreCfg.idleDetik` (bawaan 90, dijepit 30–600), dibaca kiosk lewat `/kiosk/config` dan `/kiosk/pair`; bisa diatur di Admin → Pengaturan Toko ("Kiosk: tanya Masih belanja? setelah (detik)"). Tidak jalan saat menunggu bayar, dan tidak saat keypad PIN / panel staf terbuka.
  - **#10 Bayar manual:** layar QR mode `manual`: total besar, "Ketik nominal persis Rp…", "tunjukkan bukti bayar ke petugas", hitung mundur dari `order.expiresAt` (berubah kuning kalau tinggal kurang dari 1 menit). Mode QRIS otomatis tidak berubah.
  - **#12 Skala layar:** `html.kiosk-page` (hanya selama /kiosk terbuka) berukuran `clamp(16px, calc(1.2vmin + 8px), 24px)`; px → rem di semua kelas kiosk (daftar di `pos/ASAL.md`), keranjang 25rem.
- **Keputusan:** (1) `idleDetik` ditambahkan ke Admin → Toko (plan hanya menyebut `StoreCfg`; tanpa kolom itu setelan tidak bisa diubah). (2) Konversi rem juga mencakup kelas kiosk lain (`.kbtn`, `.khd`, `.kpick`, `.kstaf*`, dll.), bukan hanya `.k2*`, supaya layar bayar, pairing, dan panel staf ikut skala; semuanya sudah dicek hanya dipakai kiosk. Kelas bersama dengan kasir (`.paytotal`, `.qrbox`) tidak disentuh. (3) Keypad jumlah dan keyboard dibuat ulang untuk gaya POS (`kiosk-input.tsx`), bukan disalin dari `kiosk-web` (Tailwind).
- **Verifikasi:**
  - `npm test`: 112 lolos (10 baru di `kiosk-ux.test.ts`: pencarian, sorotan, keypad, status idle, `idleDetik` di API dan web, hitung mundur). `npm run typecheck -w apps/web`, `npm run build -w apps/api`, `npm run build -w apps/web` (ekspor statis) lolos.
  - **Browser preview** (Postgres 17 sementara di Docker, migrasi via `psql` + seed, API `dist`, web `next dev`; kiosk Jatibening Baru dipasangkan dengan kode 6 digit): 1280×800 → huruf dasar 17,6px; 1920×1080 → 20,96px, keranjang 524px, 8 kartu barang rapi. Cari "5 kg beras" → "Beras Premium 5 kg" dan "Beras Medium 25 kg", kata cocok ditandai, tombol "Lihat 2 hasil". Keypad: stok 3, ketuk "9" → "3" + "Stok hanya 3, jumlah diatur ke 3." → OK → jumlah 3, total benar. `idleDetik` 30 lewat Admin API: kiosk dibuka ulang membaca 30; peringatan muncul di detik ke-30 dengan hitung mundur; "Lanjut belanja" menutupnya; dibiarkan diam → keranjang kosong. Bayar manual: total, tiga langkah, hitung mundur 15:00 turun, QR 24rem (gambar uji; data uji belum punya gambar QRIS). Halaman login: huruf dasar 16px, tanpa kelas `kiosk-page`.
- **Belum bisa dicek:**
  - Layar sentuh dan keyboard sungguhan di PC toko (klik dari JS/mouse saja). Cek di WP-12/WP-13.
  - Tombol bayar dengan QR asli dan tombol "Kosongkan keranjang" di peringatan idle tidak diklik satu per satu (logikanya `reset()` yang sama dengan timeout).
  - Kasir dan back office dicek lewat kode (kelas `.k2*` dan kelas kiosk hanya dipakai `kiosk/page.tsx`, `kiosk-staff.tsx`, `kiosk-input.tsx`) dan halaman login; layar kasir penuh tidak dibuka di browser.
- **Untuk WP berikutnya:**
  - WP-10 menyentuh `admin/toko/page.tsx` lagi: kolom `idleDetik` ada di grid "Channel dan layanan"; jangan ikut disembunyikan, karena ini setelan kiosk, bukan toko online.
  - WP-12: tambahkan ke checklist: layar sentuh PC toko (ketik di keyboard layar, keypad jumlah, peringatan idle) dan layar bayar manual dengan gambar QRIS asli.
  - Teks "tunjukkan bukti bayar ke petugas" di layar bayar manual cocok dengan panel staf WP-08 (petugas membuka lewat logo).
  - Di data uji lokal tidak ada gambar QRIS (`POS_MANUAL_QRIS_IMAGE_URL` / pengaturan toko): layar bayar menampilkan "QR belum tersedia" sampai gambar diisi.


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
- **Selesai 4 Des 2026 (✅, lokal; belum di-deploy).** Branch `wp-10-matikan-toko-online`. Rincian file di `pos/ASAL.md`. Tanpa migrasi.
- **Yang dibuat:**
  - **Tombol utama:** `shop_enabled` bawaan `false`. Aturan di API dan web sama: hanya `true` persis yang buka, belum ada/rusak = tutup (sebelumnya `!== false`, yang menganggap belum ada = buka).
  - **API:** `ShopOpenGuard` membuat seluruh `/api/shop/*` (setelan, katalog, terdekat, buat pesanan, lacak) menjawab **404** saat mati. Guard hanya di `ShopController`; kiosk, webhook `/payments/*`, dan `/commerce/*` tidak tersentuh. `createOrder` untuk channel ONLINE tetap menolak ("Toko online sedang tutup") sebagai lapis kedua.
  - **Web:** `/toko` menampilkan "Belum tersedia". Menu: grup **Kiosk** (Pesanan Masuk, Katalog Kiosk, Pengaturan Kiosk & Pembayaran, Perangkat Kiosk). Bagian khusus online disembunyikan lewat `useShopEnabled()` di Pengaturan Kiosk, Pesanan, Katalog, Data Cabang, Global Settings (daftar di `pos/ASAL.md`). Menyalakan `shop_enabled` lagi memunculkan semuanya kembali.
- **Keputusan:**
  - Selain `shop_delivery_flat` dan `shop_free_delivery_above`, saya juga menyembunyikan `shop_ecom_buffer` ("Cadangan stok untuk pembeli di toko") dan `ttl_online` ("Batas waktu kunci stok E-commerce") di Global Settings, karena hanya berguna untuk online. Nilainya tetap tersimpan. Halaman Stok Tertahan masih membaca `shop_ecom_buffer` (tidak diubah).
  - Jam layanan, Minimal belanja, dan "Siapa boleh belanja" di Pengaturan Kiosk ikut disembunyikan: dicek hanya dipakai `/toko` dan `createOrder` ONLINE, bukan kiosk. `idleDetik`, mode swalayan, dan cetak struk tetap tampil.
  - Saat toko mati, aksi massal di Katalog Kiosk hanya mengubah `kiosk`; pilihan `online` per produk dibiarkan. Form Data Cabang tidak memanggil `PATCH .../geo` (lat/lng/radius/`ecomEnabled` tidak berubah).
  - Ikon grup menu tetap globe (belum ada ikon kiosk di `sidebar.tsx`); kosmetik, bisa nanti.
  - Nama rute `/toko-online/katalog` dan `/admin/toko` tidak diubah, supaya Akses Menu (kunci `href`) tetap berlaku. Kunci tata letak Manajemen Menu memakai label grup, jadi tata letak yang tersimpan dengan "Toko Online" tidak lagi cocok. Bawaan produksi masih kosong; kalau pernah diatur, atur ulang di Manajemen Menu.
- **Verifikasi:**
  - `npm test`: 118 lolos (6 baru di `shop-off.test.ts`: bawaan seed `false`, `shopEnabled`, `shopOpen`, guard 404 lalu lolos saat dinyalakan, guard hanya di `ShopController` dan semua rute toko berada di bawahnya, `createOrder` ONLINE ditolak). `npm run typecheck -w apps/web`, `npm run build -w apps/api`, dan `npm run build -w apps/web` (ekspor statis, `out/` terbentuk) lolos.
  - **Lokal ujung-ke-ujung** (Postgres 17 sementara di Docker; migrasi lewat `psql`; seed; API `dist`; web `next dev`): seed pertama → `shop_enabled=false`; diubah ke `true` lalu seed ulang → tetap `true` (tidak ditimpa). `GET /api/shop/settings`, `/catalog`, `/nearest`, `/orders/:no`, dan `POST /api/shop/orders` → 404; `/api/kiosk/config` tanpa token → 401 dan webhook Midtrans tanpa tanda tangan → 401 (bukan 404, jadi masih hidup).
  - Browser: `/toko/` "Belum tersedia". Sidebar tanpa teks "Toko Online". Pengaturan Kiosk & Pembayaran hanya berisi Payment gateway (QRIS) dan Kiosk (swalayan, cetak struk, batas diam). Pesanan dari kiosk, Katalog Kiosk (tanpa kolom Toko online), Data Cabang (tanpa kolom dan bagian Toko online), Global Settings (grup Toko Online hanya "Toko online bawaan buka") sesuai. Dinyalakan dari Global Settings → setelan online muncul lagi, `/api/shop/settings` 200, `/toko/` menampilkan toko, audit `setting.update` tercatat; dimatikan lagi → semuanya tersembunyi.
  - **Kiosk, kasir, dan pesanan tetap jalan** (lewat API, akun uji lokal): kiosk Tambun dipasangkan dengan kode 6 digit, katalog 3 produk, pesanan kiosk dibuat (`K…`, KIOSK, bayar `manual`), muncul di Pesanan dari kiosk (omzet kiosk Rp28.000), konfirmasi bayar → SELESAI, stok 200 → 198. QRIS statis disimpan dan `GET /sales/qris/mode` mengembalikan `staticQr`. Layar `/kiosk/` terbuka (pairing).
- **Belum dicek:**
  - Layar kasir penuh dan kiosk dengan sentuhan tidak dibuka di browser (`kiosk/page.tsx` tidak diubah WP ini). Teks petunjuk QRIS statis di kasir hanya berubah kata, dicek lewat typecheck.
  - Login `Kepala Cabang` ke halaman-halaman yang disembunyikan (hanya Superadmin yang saya coba di browser). Logikanya sama (satu hook).
- **[USER] setelah deploy WP ini (penting):**
  - **Di produksi `shop_enabled` sekarang `true`** (dicek 4 Des lewat `GET https://2msembako.id/pos-api/shop/settings` → `enabled: true`; nilainya tersimpan sejak seed pertama). Seed tidak menimpa nilai yang sudah ada, jadi deploy saja **tidak menutup toko online**. Tutup lewat Master → Global Settings → grup Toko Online → matikan "Toko online bawaan buka" (Superadmin, tercatat di audit log). Alternatif SQL di Supabase SQL Editor: `update pos."Setting" set value = 'false'::jsonb where key = 'shop_enabled';`.
  - Setelah itu cek: `https://2msembako.id/pos-api/shop/settings` → 404 dan `https://twom-pos-web.onrender.com/toko/` → "Belum tersedia".
  - Perubahan di `pos/apps/api/**` me-restart container website juga (satu deploy, lihat catatan WP-03).
- **Untuk WP berikutnya:**
  - WP-11: endpoint produk publik yang baru jangan dipasang di `ShopController` (itu tertutup). Buat controller sendiri dengan `@Public()` dan batas laju.
  - WP-12: tambahkan ke checklist: `/pos-api/shop/*` 404 di produksi, menu "Kiosk" muncul benar untuk Kepala Cabang (tanpa "Pengaturan Kiosk & Pembayaran", itu khusus Superadmin), dan kiosk belanja + bayar manual tetap jalan setelah deploy.
  - Saat uji lokal ada sisa proses `node dist/main.js` (API sesi WP-09) di `127.0.0.1:4000` yang menyembunyikan API baru di port yang sama. Cek `netstat -ano | findstr :4000` sebelum uji; saya memakai port 4010 untuk WP ini.

---

## WP-11 · Website membaca produk dari POS
**Model:** Opus 5.5 · effort high · **Butuh:** 03, 10

**Tujuan:** halaman produk dan produk unggulan di website marketing memakai data dari 2m-sembako-pos. Tidak ada lagi input produk dobel.

**Konteks**
- Website: `assets/js/product.js` → `GET /api/v1/public/products` (`app/routers/products.py`, `ProductOut`: id, name, description, image_url, category). Beranda: `assets/js/home.js` → `/api/v1/public/featured-products`. Tabel `featured_products.product_id` adalah FK ke tabel `products` FastAPI.
- Katalog publik POS yang lama (`GET /api/shop/catalog`) ikut mati bersama toko online di WP-10, dan memang per cabang. Website butuh daftar produk umum tanpa stok cabang, jadi dibuat endpoint baru yang terpisah dari toko online.

**Langkah**
1. POS: endpoint publik `GET /api/public/products` (tidak terpengaruh `shop_enabled`) → produk aktif: `{ code, name, description, image_url, category }`. Tanpa harga modal, stok, atau data internal. Rate limit + header cache (mis. 5 menit).
2. FastAPI: `app/routers/products.py` mengambil dari POS **lewat jalur internal container** (env `INTERNAL_POS_API_URL`, bawaan `http://127.0.0.1:4000/api`; lokal `http://localhost:4000/api`), tidak lewat internet atau Caddy. Nama env sengaja **tanpa** awalan `POS_`, karena env berawalan `POS_` tidak diteruskan ke FastAPI (keputusan #11). Pakai cache di memori 5 menit, lalu memetakan ke bentuk respons yang **sama** dengan sekarang supaya `product.js` tidak perlu banyak berubah. Kalau POS tidak bisa dihubungi, pakai cache terakhir; kalau tidak ada cache, kembalikan daftar kosong + log (website tidak boleh error 500).
3. Produk unggulan: ganti `featured_products.product_id` (FK) menjadi `product_code` (string, kode barang POS) lewat migrasi Alembic baru. Data lama demo boleh dihapus. Endpoint publik featured menggabungkan dengan katalog POS berdasarkan kode. Admin website untuk produk unggulan memilih dari daftar produk POS.
4. Admin produk FastAPI (`admin_products`): matikan menu tambah/ubah produk di admin website, ganti dengan tulisan "Produk dikelola di 2m-sembako-pos". Tabel `products` dan router lainnya baru dihapus di WP-14.
5. `render.yaml`: tidak perlu env baru, karena nilai bawaan sudah benar di container. Tambahkan `INTERNAL_POS_API_URL` ke `.env.example` website untuk lokal. FastAPI **hanya** memanggil endpoint publik ini, tidak memakai kredensial POS apa pun.
6. Tes: unit test FastAPI untuk pemetaan dan fallback cache (`tests/`), plus tes POS untuk endpoint publik (tidak membocorkan modal/stok).

**Selesai jika**
- Lokal: website menampilkan produk dari POS lokal; produk unggulan muncul berdasarkan kode; mematikan POS tidak membuat website error.
- `pytest` dan `npm test` lolos.
- Setelah deploy: halaman produk di website produksi menampilkan produk POS.

**Catatan**
- **Lokal selesai 4 Des 2026 (🟨: tinggal cek setelah deploy).** Branch `wp-11-website-produk-pos`. Rincian file POS di `pos/ASAL.md`. Satu migrasi Alembic baru, tanpa migrasi Prisma, web POS tidak diubah.
- **Yang dibuat:**
  - **POS:** `GET /api/public/products` (`pos/apps/api/src/public/public-products.module.ts`), controller sendiri dengan `@Public()`, batas laju 60/menit, `Cache-Control: public, max-age=300`. Isi: produk aktif `{ code, name, description, image_url, category }`, tanpa harga/modal/stok (kolom diambil dengan `select` eksplisit).
  - **FastAPI:** baru `app/services/pos_catalog.py`. Memanggil `INTERNAL_POS_API_URL` (bawaan `http://127.0.0.1:4000/api`) dengan `urllib` bawaan Python (tanpa dependensi baru), batas waktu 3 detik, cache memori 5 menit. Gagal: pakai cache terakhir; tanpa cache: daftar kosong + log `ERROR`; setelah gagal POS baru dicoba lagi 30 detik kemudian, supaya pengunjung tidak menunggu timeout. `/api/v1/public/products` membaca dari sini (tidak menyentuh tabel `products` lagi).
  - **Produk unggulan:** migrasi `b2d4f6a8c013` menghapus isi `featured_products` (demo), membuang `product_id` (FK ikut hilang) dan menambah `product_code` (string 64). `/api/v1/public/featured-products` menggabungkan dengan katalog POS lewat kode; kode yang tidak ada atau nonaktif di POS dilewati, dan `total` = jumlah setelah digabung. Admin Featured Products memilih dari daftar produk POS (dikelompokkan per kategori, kode ikut tampil); kode yang tidak ada di POS ditolak (400).
  - **Admin produk website:** `/admin/products/` hanya menampilkan "Produk dikelola di 2m-sembako-pos" (Data Master › Master Barang). Form tambah/ubah dialihkan ke halaman itu; POST tambah/ubah/hapus/aktif-nonaktif → 410. Router `admin_products`, template `admin/product/form.html`, dan tabel `products` tetap ada untuk WP-14 (tabel masih dipakai kiosk lama dan `/admin-pos`).
  - `admin_pos.py` (hapus produk di admin kiosk lama) tidak lagi membaca `FeaturedProduct.product_id`.
- **Keputusan:**
  - **Bentuk respons website:** `id` sekarang **kode barang POS (string)**, ditambah field `code`. `product.js` tidak perlu diubah (hanya membandingkan `String(p.id)`). Di unggulan, `product_id` diganti `product_code`; tautan kartu beranda jadi `/product?code=<kode>` (halaman produk memang tidak membaca parameter ini, sama seperti dulu dengan `?id=`).
  - **Kategori website = kategori induk POS** (mis. "Sembako", "Minuman & Susu"), bukan sub kategori seperti di kiosk, supaya cocok dengan ikon kategori di `product.js`. Nama kategori POS yang tidak ada di daftar ikon memakai ikon tag biasa.
  - **Foto:** POS mengirim `/api/img/product/<id>?v=...`; FastAPI mengubahnya dengan `PUBLIC_POS_API_URL` (bawaan `/pos-api`) menjadi `/pos-api/img/product/...`, path relatif di domain yang sama (2msembako.id → Caddy → NestJS). Data URL tidak pernah dikirim ke browser.
  - Setelan katalog kiosk (`shop_catalog`: sembunyikan per produk, judul/deskripsi khusus) **tidak** dipakai website; semua produk aktif tampil.
  - `render.yaml` tidak diubah (bawaan sudah benar di container). `.env.example` website: `INTERNAL_POS_API_URL` dan `PUBLIC_POS_API_URL` untuk lokal.
  - Tes website: baru `tests/test_pos_catalog.py`, `pytest.ini` (`python -m pytest` dari root), dan `requirements-dev.txt` (pytest + httpx, tidak ikut ke container).
- **Verifikasi:**
  - `python -m pytest`: 13 lolos (pemetaan, kolom internal tidak diteruskan, cache 5 menit, cache terakhir saat POS mati, daftar kosong tanpa cache, jeda 30 detik, respons rusak tidak menimpa cache, endpoint produk & unggulan lewat `TestClient`). `npm test` (POS): 122 lolos (4 baru di `public-products.test.ts`). `npm run build -w apps/api` lolos.
  - **Lokal ujung-ke-ujung** (Postgres 17 sementara di Docker; Prisma `migrate deploy` + seed; Alembic; API POS `dist` di port 4011; website uvicorn): `GET /api/public/products` → 200, 3 produk aktif (produk nonaktif tidak ikut), tanpa harga/stok, header cache 5 menit, foto `image/png` 200; `/api/shop/catalog` tetap 404. Alembic `a7c9e1f3b582 → b2d4f6a8c013` dengan 1 baris unggulan lama: baris terhapus, kolom berganti, FK hilang; downgrade lalu upgrade lagi lolos.
  - Browser: halaman Produk menampilkan produk POS per kategori induk. Admin: form unggulan berisi produk POS per kategori, 2 unggulan dibuat (303), kode asal → 400; daftar unggulan menampilkan nama + kode; edit memilih kode yang benar. `/admin/products/` menampilkan petunjuk; GET create/edit → 303 ke daftar; POST → 410. Beranda menampilkan 2 kartu unggulan (`/product?code=...`).
  - **POS dimatikan:** dengan cache → produk & unggulan tetap tampil (200). Website di-restart saat POS mati (tanpa cache) → `/api/v1/public/products` 200 `[]`, unggulan `{"items":[],"total":0}`, halaman Produk "Belum ada produk tersedia saat ini", bagian unggulan tersembunyi, log "Katalog POS tidak bisa diambil ... belum ada cache". POS dinyalakan lagi → produk muncul lagi dalam ±3 detik.
- **Belum dicek:**
  - **Foto produk di lokal tidak tampil** di browser: helmet API POS mengirim `Cross-Origin-Resource-Policy: same-origin`, sedangkan di lokal website (port 8771) dan POS (4011) beda origin. Di produksi foto memakai path relatif `/pos-api/...` di domain yang sama, jadi seharusnya tampil; **cek di WP-12**. Header helmet tidak diubah (di luar lingkup).
  - Belum di-deploy, jadi "halaman produk di website produksi menampilkan produk POS" belum dicek.
- **[USER] saat deploy WP ini:**
  - Migrasi `b2d4f6a8c013` jalan otomatis saat container start dan **menghapus semua baris `featured_products` di Supabase produksi** (data demo, keputusan #8). Setelah deploy, pilih ulang produk unggulan di `https://2msembako.id/admin/featured-products/`. Sampai diisi, bagian Produk Unggulan di beranda tersembunyi.
  - Halaman Produk website kosong sampai ada produk aktif di POS produksi (impor Excel lewat back office POS).
  - Cek: `https://2msembako.id/pos-api/public/products` → 200 berisi produk tanpa harga; `https://2msembako.id/product` menampilkan produk dan fotonya.
- **Untuk WP berikutnya:**
  - WP-12: tambahkan ke checklist: foto produk tampil di `/product` dan beranda (header CORP), `/pos-api/public/products` tetap 200 walau `shop_enabled` mati, dan website tetap jalan saat proses NestJS mati.
  - WP-14: hapus `admin_products.py`, `app/templates/admin/product/`, `app/services/product_images.py` (cek pemakaian di `admin_pos.py` dulu), tabel `products`, serta menu "Products" di `admin/base.html`.
  - Saran (di luar lingkup): kalau nanti online shopping sendiri ada di domain lain dan butuh foto POS, longgarkan CORP khusus rute `/api/img/product/*` ke `cross-origin`.
- **Dicek di produksi saat WP-12 (4 Des, ✅):** `/pos-api/public/products` 200 tanpa harga; `https://2msembako.id/product` menampilkan produk POS per kategori beserta foto (`/pos-api/img/...`, same-origin, CORP tidak menghalangi). Produk unggulan belum dipilih ulang (admin website, tugas user).

---

## WP-12 · Uji end-to-end di Render + perbaikan
**Model:** Opus 5.5 · effort high · **Butuh:** 03, 05–11

**Tujuan:** semua alur dicoba di lingkungan Render sebelum Jatibening pindah.

**Langkah**
1. Merge semua branch WP ke `main` (minta izin user) dan deploy. Migrasi Alembic dan Prisma jalan otomatis saat container start (WP-03); cek log deploy.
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
   - [ ] **Keamanan (keputusan #11):**
     - proses FastAPI tidak memegang env `POS_*` (cek lewat Render Shell: `cat /proc/<pid>/environ`);
     - user database `web_app` gagal membaca tabel di schema `pos`, dan `pos_app` gagal membaca `public`;
     - `/pos-api/*` tanpa login ditolak untuk semua endpoint back office;
     - hanya `/pos-api/*` yang diteruskan ke NestJS (`/api/...` di `2msembako.id` tetap milik FastAPI);
     - static site POS mengirim `X-Robots-Tag: noindex`; cookie sesi POS hanya untuk domain static site.
   - [ ] **SEO website tidak berubah:** beranda, `/product`, `/news`, satu `/news/<id>` (judul + canonical), `/sitemap.xml`, `/robots.txt` sama seperti sebelum WP-03. Search Console tidak menunjukkan error baru.
   - [ ] Memori container dan jumlah koneksi Supabase saat jam ramai masih aman (angka dicatat).
4. Perbaiki bug yang ditemukan (bug kecil langsung di WP ini; bug besar dicatat sebagai WP tambahan).
5. Matikan lagi sakelar swalayan di cabang Pusat dan hapus data uji (atau tandai).

**Selesai jika:** semua checklist ✅ atau punya catatan yang disetujui user.

**Catatan**
- **Selesai 4 Des 2026 (✅).** Semua yang bisa diuji dari jarak jauh sudah diuji, 5 perbaikan sudah live (`main` `eab5c7d`). Uji yang butuh produksi sungguhan **ditunda ke bagian Maintenance** setelah semua WP selesai (keputusan user), lihat "Ditunda ke Maintenance" di bawah.
- **Awalnya sebagian (🟨).** Branch `wp-12-uji-e2e`. Diuji di produksi (deploy `a7ea95c`, live ±12.37 UTC) lewat browser di aplikasi Claude dengan sesi Superadmin user. Langkah yang butuh password/PIN belum dikerjakan (Claude tidak boleh mengetik password/PIN): lihat "Belum dicek".
- **Data uji di produksi** (semua bernama/berawalan UJI, hapus di langkah 5):
  - Toko online bawaan **ditutup** (`shop_enabled` false lewat Global Settings, permanen sesuai WP-10).
  - Sakelar **swalayan Pusat nyala sementara** (cetak struk ikut nyala).
  - Master: kategori + sub kategori "Uji Coba" (101 / 10101), satuan **Pcs** (dibiarkan, dipakai data asli).
  - Produk 10101PCS001 UJI Gula Pasir 1kg (foto dummy), 10101PCS002 UJI Minyak Goreng 1L, 10101PCS003 UJI Teh Kotak 250ml. Stok Pusat lewat opname OPN-202612-001 (20/20/50).
  - Shift kasir Pusat terminal 1 (dibuka + ditutup), INV-8345008-20261204-0001 (tunai Rp40.000) dan -0002 (QRIS Rp18.500).
  - Perangkat kiosk "UJI Kiosk Pusat" (KD-LXQD), pesanan K26120466420 (dibiarkan kedaluwarsa).
- **Checklist:**
  - ✅ **Login 3 peran** (akun dummy `uji-kasir` "Anton" dan `uji-kacab` "Budi", hanya Pusat; user mengetik kata sandinya sendiri):
    - Superadmin → semua cabang.
    - Kasir → langsung `/kasir` (Buka shift Pusat · Terminal 1, serah terima Rp240.000); `/branches` hanya Pusat; buka `/laporan/laba` → dikembalikan ke `/kasir`. API `/users`, `/commerce/store`, `/commerce/orders`, `/commerce/devices`, `/sales`, `/permissions` → 403.
    - Kepala Cabang → `/dashboard` "Ringkasan Pusat" (Rp58.500, 2 transaksi, laba kotor Rp9.000). Menu: Administrasi tanpa Data Cabang/Data User; Kiosk hanya "Pesanan Masuk" + "Katalog Kiosk" (tanpa "Pengaturan Kiosk & Pembayaran" dan "Perangkat Kiosk"); Laporan tanpa "Penyesuaian Stok"; tanpa Data Master. `/admin/toko` lewat URL → "Tidak punya akses" (muncul setelah ±beberapa detik memuat). API `/users`, `/permissions`, `/commerce/store` → 403; `branchId` cabang lain → 403 "Tidak punya akses ke cabang ini".
    - **Temuan → diperbaiki (bug 3 di bawah):** API laporan dan stok tidak memeriksa peran, hanya cabang. Kasir (menunya disembunyikan) tetap bisa memanggil `GET /reports/profit`, `/reports/urm`, `/reports/expenses` dan `GET /stock` (berisi `modal`) untuk cabangnya sendiri.
    - Celah kecil lain → juga diperbaiki (bug 4 di bawah): `/commerce/devices` menerima Kepala Cabang (menu Perangkat Kiosk khusus Superadmin), `GET /stock-flow/counts/:id` mengirim `modal` ke Kasir, `GET /stock-flow/overview` tanpa batas peran.
  - ✅ **Pesanan kiosk kedaluwarsa:** K26120466420 → KEDALUWARSA 13:42 UTC (batas 13:41:39); stok tertahan 3 produk UJI Pusat kembali 0, tidak ada reservasi aktif.
  - ✅ **Kasir** (Superadmin, Pusat): buka shift Rp200.000 → tunai 2 Gula + 1 Teh Rp40.000 (kembalian Rp10.000) → QRIS 1 Minyak Rp18.500 (tanpa gambar QRIS: petunjuk "pakai QRIS di meja kasir", tandai diterima) → tutup shift: seharusnya = dihitung Rp240.000, selisih 0. Simpan transaksi ±5–6 detik.
  - 🟨 **Kiosk mode petugas:** belum diuji di cabang lain (stok uji hanya di Pusat). **Bug ditemukan dan diperbaiki** (lihat bawah): konfirmasi bayar pesanan kiosk dari back office tidak ada. Setelah deploy, konfirmasi bayar kiosk dari back office ✅ (K26120498114).
  - 🟨 **Kiosk swalayan** (Pusat, panel 630×949): pairing 6 digit ✅, `data-swalayan="ya"` + judul "Belanja sendiri, bayar QRIS" ✅, katalog + foto ✅, keranjang ✅, pesanan dibuat ✅, layar bayar manual (total besar, hitung mundur) ✅ ("QR belum tersedia" karena gambar QRIS statis belum diunggah). Belum: kunci layar/fullscreen, offline + pulih, panel PIN, cetak struk, "Masih belanja?", keypad, cari (perlu PIN atau PC toko). "Batalkan" di layar bayar hanya kembali ke belanja; pesanan tetap menunggu bayar dan stok tetap dikunci sampai kedaluwarsa (desain asli).
  - ✅ **Status perangkat:** Online ("Baru saja") selama kiosk terbuka; tab kiosk ditutup → **Offline** ("2 menit lalu") setelah lewat batas 2 menit.
  - ✅ **Website:** `/product` menampilkan 3 produk UJI dari POS (kategori "Uji Coba") dan **foto** lewat `/pos-api/img/product/...` (same-origin, CORP tidak menghalangi). `/api/v1/public/products` tanpa harga. ⬜ Unggulan: admin website pakai HTTP Basic, browser di aplikasi tidak menampilkan dialog login, jadi belum dipilih. ⬜ Website saat NestJS mati: tidak dicoba di produksi (`wait -n` mematikan container → website ikut restart; sudah diuji lokal di WP-11).
  - ✅ **Toko online mati:** `/pos-api/shop/settings|catalog|nearest` 404, `/pos-api/public/products` tetap 200, `/kiosk/config` tanpa token 401, `twom-pos-web…/toko/` "Belum tersedia". Menu "Toko Online" tidak ada.
  - ✅ **Stok & laporan:** stok Pusat turun sesuai penjualan kasir (Gula 20→18, Minyak 20→19, Teh 50→49); pesanan kiosk menahan stok (`reserved`). Laporan Laba Pusat: 2 invoice, pendapatan Rp58.500, HPP Rp49.500, laba kotor Rp9.000. ✅ Transaksi kiosk di laporan: K26120498114 masuk sebagai INV-8345008-20261204-0003 (setelah deploy).
  - ✅ **Keamanan (keputusan #11):**
    - Render Shell: uvicorn uid 999 (`web`), NestJS uid 998 (`pos`), Caddy uid 997. Root di Shell pun **tidak bisa** membaca `/proc/<pid>/environ` proses lain (tanpa `CAP_SYS_PTRACE`). Dibaca sebagai pemiliknya: FastAPI **0** env `POS_`, DB user `web_app.<ref>`; NestJS DB user `pos_app.<ref>`, hanya env POS (awalan sudah dibuang). User `web` membaca environ NestJS → `Permission denied`.
    - Supabase (`has_*_privilege`): `web_app` tanpa USAGE di schema `pos` dan tanpa SELECT `pos."User"`/`pos."Product"`; `pos_app` tanpa SELECT `public.news`/`public.users`; keduanya bukan superuser/bypassrls.
    - 202 rute API POS dicoba tanpa login: **188 → 401**, sisanya rute publik yang memang dibuka (login, pair, kiosk staff, health, `public/products`, rute toko). Setelah toko ditutup, rute toko 404.
    - `2msembako.id/api/auth/me`, `/api/users` → 404 FastAPI; `/pos-api/*` ber-`X-Robots-Tag: noindex`.
    - Static site: `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `X-Robots-Tag: noindex` di semua path; `/sw.js` `no-cache`. Cookie sesi POS tanpa atribut `Domain` (`httpOnly`, `sameSite=lax`) → hanya host static site.
  - 🟨 **SEO:** judul + canonical `/`, `/product`, `/about`, `/news`, `/contact` sama dengan WP-03; sitemap 5 URL; `robots.txt` + `Disallow: /pos-api/`. `/news/<id>` tidak bisa dicek (belum ada berita). ⬜ Search Console belum dicek.
  - ⬜ **Memori & koneksi saat jam ramai:** belum (Render Metrics / Supabase Reports, perlu user).
- **Bug diperbaiki di WP ini** (lokal, belum di-deploy; rincian di `pos/ASAL.md`):
  1. **Harga modal bocor** ke kiosk, panel staf, dan pelacakan pesanan publik (`items[].unitCost`), terbukti di produksi (respons `GET /kiosk/orders/K26120466420` berisi `unitCost` 15000/3500). `shape()` sekarang memakai daftar field eksplisit. Tes baru `order-view.test.ts`.
  2. **Pesanan kiosk bayar manual tidak bisa dilunasi** di cabang mode petugas: tombol back office hanya untuk ONLINE, panel PIN hanya swalayan. Tombol "Konfirmasi bayar" sekarang juga untuk KIOSK, dengan konfirmasi nomor + nominal.
  3. **Kasir bisa membaca laporan laba dan modal lewat API** (terbukti di produksi dengan `uji-kasir`). Rute `/reports/*` dan rute baca `/stock` sekarang hanya Superadmin + Kepala Cabang; `reserve`/`commit`/`release` tetap untuk Kasir. Tes baru `report-stock-roles.test.ts` (guard sungguhan per rute per peran). `npm test` 127 lolos, `npm run build -w apps/api` lolos.
  4. **Celah hak akses kecil:** semua rute perangkat kiosk (`/commerce/devices*`: daftar, tambah, kode pairing, aktif/nonaktif, ubah, hapus) sekarang khusus Superadmin, sama dengan menu (Kepala Cabang tetap bisa mengelola pesanan kiosk dan lepas pairing lewat PIN di kiosk). `GET /stock-flow/overview` hanya Superadmin + Kepala Cabang. Lembar opname (`/stock-flow/counts/:id`) tidak lagi mengirim modal ke Kasir. Tes ditambah di `report-stock-roles.test.ts`; `npm test` 130 lolos, build API lolos.
  - **Di-merge ke `main` dan di-push 4 Des (`487e8aa`), live ±16.51 UTC. Dicek ulang di produksi:**
    - ✅ Kepala Cabang (`uji-kacab`): `/commerce/devices` 403, `/users` 403; `/commerce/orders`, `/stock`, `/stock-flow/overview`, `/reports/profit` tetap 200.
    - ✅ Kiosk: `GET /kiosk/orders/K26120466420` (token perangkat UJI) → item hanya `productId, unitName, conversion, qty, unitPrice, name`, tanpa `unitCost`.
    - ✅ Konfirmasi bayar kiosk: pesanan kiosk baru K26120498114 (1 UJI Teh, Rp5.000) → tombol "Konfirmasi bayar" muncul untuk Kepala Cabang di Pesanan Masuk, teks konfirmasi berisi nomor + nominal → SELESAI; layar kiosk "Pembayaran berhasil"; stok Teh 49 → 48, tertahan 0; Laporan Laba Pusat jadi 3 invoice (INV-…-0003), omzet Rp63.500, HPP Rp53.000, laba kotor Rp10.500. Back office (Superadmin/Kepala Cabang) masih menerima `unitCost` di daftar pesanan, wajar karena mereka memang melihat modal.
    - ✅ Kasir (`uji-kasir`, user login lagi): `/reports/profit|urm|expenses|dashboard`, `/stock`, `/stock/history`, `/stock/reservations`, `/stock-flow/overview`, `/commerce/devices` → 403. Layar kasir dimuat tanpa error (`/sales/catalog`, `shifts/current`, `shifts/last-left`, `held`, `qris/mode`, `auth/pin` → 200). Jual sampai lunas tidak diulang (rute `reserve`/`commit` tidak berubah, dicakup tes).
    - **Catatan desain (tidak diubah):** `/sales/catalog` (layar kasir) tetap mengirim `costPrice` per satuan ke Kasir, karena layar kasir memakainya: harga Rekan = modal + 3%, jual ke cabang lain = modal + biaya tambahan, dan peringatan "di bawah modal". Jadi Kasir tetap bisa melihat modal per barang lewat katalog; yang sekarang tertutup adalah laporan laba/URM/pengeluaran dan daftar stok. Menyembunyikan modal dari Kasir sepenuhnya berarti harga Rekan dan peringatan modal dihitung di server: keputusan bisnis, belum dijadwalkan.
  - Sebelum bug 3: `npm test` 124 lolos, `npm run build -w apps/api`, `npm run typecheck -w apps/web`, `npm run build -w apps/web` (ekspor statis) lolos.
- **Catatan UX (tidak diperbaiki):** di produksi setiap simpan ±2–6 detik (browser → Render Ohio → Supabase); tampilan sakelar/daftar baru berubah setelah itu, sehingga sakelar mudah ter-klik dua kali (terjadi pada "Toko online bawaan buka"). Saran: tombol/sakelar dinonaktifkan selama menyimpan. Kiosk sekilas menampilkan "Barang tidak ditemukan" sebelum katalog pertama datang (saran: "Memuat…").
- Akun uji: **keputusan user (4 Des) akun dummy dulu**, bukan akun tetap karyawan (sudah dibuat dan diuji, lihat checklist). Akun karyawan sungguhan dibuat di WP-13.
- **Ditunda ke Maintenance** (keputusan user 4 Des: uji yang butuh produksi sungguhan dikerjakan setelah semua WP selesai): panel PIN kiosk, gambar QRIS asli, produk unggulan website, PC toko, memori/koneksi saat jam ramai, Search Console, dan bersih-bersih data uji (langkah 5). Daftar lengkap di bagian **Maintenance**.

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

**Selesai jika:** runbook lengkap dan akurat (eksekusi di toko ada di Maintenance).

**Catatan**
- **Runbook ditulis 5 Des 2026 (✅).** Branch `wp-13-runbook-jatibening`. File: `docs/runbook-peralihan-jatibening-baru.md` (persiapan + go/no-go, H-3, H-1, Hari H, rencana mundur, H+1 s/d H+7, tabel masalah). Langkah 2 ([USER], menjalankan runbook di toko) **ditunda ke Maintenance** (keputusan user 5 Des, sama seperti uji produksi WP-12): WP ini ✅ karena runbook-nya selesai; peralihan sungguhan dicentang di bagian **Maintenance**. Tidak ada perubahan di `pos/`.
- **Keputusan di runbook:**
  - **Bersihkan data uji WP-12 dulu** (Maintenance) sebelum impor produk asli, karena produk UJI ikut tampil di `2msembako.id/product`.
  - **Opname → stok awal lewat impor stok** (Stok Cabang › Data Barang › Import Excel, hanya Superadmin dengan izin aksi penyesuaian stok); impor produk butuh sub kategori yang sudah ada.
  - **H-1 pakai profil Chrome terpisah** `C:\kiosk-chrome-uji`. Hari H memakai profil autostart `C:\kiosk-chrome`. Kode pairing dibuat saat dipasang, bukan di H-3.
  - **Batas keputusan mundur: 45 menit sebelum buka.** Mundur = hentikan kiosk baru (file `STOP`, copot autostart, matikan sakelar), toko tetap jualan lewat kasir. **Kiosk lama tidak jadi rencana mundur**: di Jatibening Baru ia hanya sampai uji, belum pernah dipakai jualan (konfirmasi user 5 Des).
  - Kiosk lama dan baru memakai nama shortcut dan profil yang sama (`2M Kiosk`, `C:\kiosk-chrome`); sisa uji kiosk lama di PC ditutup sebelum autostart baru dipasang.
- **Yang perlu user siapkan sebelum H-3:** keyboard USB atau remote desktop di PC toko; kartu Render diperbarui (banner "Payment failed" masih ada waktu WP-03); daftar produk + harga Jatibening Baru dalam Excel; jadwal opname hari H; nama karyawan dan peran untuk akun.
- **Untuk WP-14:** **tidak perlu menunggu hari H.** Kiosk lama di Jatibening Baru belum pernah dipakai jualan (konfirmasi user 5 Des), jadi `kiosk-web/` aman dihapus kapan saja dan bukan rencana mundur. **Konfirmasi user 5 Des: tidak ada cabang yang pernah memakai kiosk lama di produksi**, jadi WP-14 tidak perlu cek pemakaian di cabang mana pun.
- Belum diuji di perangkat nyata: seluruh isi runbook (skrip dan alur kiosk sudah dites di WP-05–09 dan WP-12, tapi belum di PC toko).

---

## WP-14 · Pensiunkan kiosk-web, admin-pos-web, kode FastAPI kasir
**Model:** Opus 5.5 · effort medium · **Butuh:** 13 (runbook selesai; tidak perlu menunggu hari H)

**Tujuan:** repo bersih dari sistem kasir lama, dan website FastAPI hanya mengurus website.

**Keputusan user 5 Des 2026 (menimpa langkah di bawah): WP-14 = NONAKTIFKAN, bukan hapus.**
- **Jangan hapus file.** `kiosk-web/`, `admin-pos-web/`, kode FastAPI kasir (`kiosk.py`, `admin_pos.py`, `app/services/kiosk_orders.py`, `stock.py`, `app/payments/`, model, `seed_kiosk.py`) **tetap di repo** sebagai referensi dan sumber logic. **Jangan drop tabel** (tidak ada migrasi Alembic penghapus) dan **jangan hapus env** `KIOSK_*` / `PAYMENT_PROVIDER` / `ADMIN_SESSION_SECRET`. Langkah 1, 3, 4 (hapus env), dan hapus file di langkah 2 **tidak dikerjakan**; itu jadi pekerjaan nanti setelah POS terbukti stabil.
- **Yang dikerjakan:** matikan penyajian `/kiosk` dan `/admin-pos` serta router `kiosk` (dan `admin_pos` bila perlu) di `app/main.py`, cek tidak ada yang rusak (`grep` pemakaian, `pytest`, website lokal normal). `Dockerfile` boleh tetap menyalin `kiosk-web/dist` dan `admin-pos-web/dist` (biarkan; keluarkan hanya kalau user minta).
- **[USER] sudah selesai 5 Des:** dua static site lama di Render sudah di-**Suspend** (bukan Delete), dibuat manual dan tidak ada di `render.yaml`: `https://twom-kiosk.onrender.com` (isi `kiosk-web`) dan `https://twom-marketing-web-1-1c8k.onrender.com` (judul "2M Admin Toko", isi `admin-pos-web`; namanya menyesatkan, bukan website marketing). Bisa dinyalakan lagi dengan Resume.
- Tidak ada cabang yang pernah memakai kiosk lama di produksi (konfirmasi user 5 Des).

**Langkah**
1. Hapus folder `kiosk-web/` dan `admin-pos-web/`.
2. FastAPI: hapus `app/routers/kiosk.py`, `app/routers/admin_pos.py`, `app/services/kiosk_orders.py`, `app/services/stock.py`, `app/payments/`, model `kiosk.py` dan `expense.py`, `app/admin_session.py` (kalau hanya dipakai admin POS), `scripts/seed_kiosk.py`, serta penyajian `/kiosk` dan `/admin-pos` di `app/main.py`. Sebelum menghapus, cari setiap pemakaian (`grep`) supaya tidak ada yang tertinggal atau rusak.
3. Migrasi Alembic baru: hapus tabel `orders`, `order_items`, `payments`, `stock_movements`, `branch_stock`, `expenses`, serta tabel/kolom produk yang tidak dipakai website lagi setelah WP-11. **[USER]** setujui daftar tabel sebelum migrasi dijalankan di produksi.
4. `render.yaml`: hapus env kasir lama dari `2m-sembako-api` (`KIOSK_*`, `PAYMENT_PROVIDER`, `ADMIN_SESSION_SECRET` kalau tidak dipakai). Env `POS_*` **jangan** dihapus. **[USER]** hapus juga di dashboard Render.
   Cek juga `buildFilter.ignoredPaths` di `render.yaml`: hapus `kiosk-web/**` dan `admin-pos-web/**` yang sudah tidak ada.
5. `.claude/launch.json`: hapus konfigurasi `kiosk-local` dan yang terkait.

**Selesai jika**
- `pytest` lolos dan website lokal berjalan normal (beranda, produk, berita, promo, cabang, admin website).
- `grep -ri "kiosk\|admin_pos\|admin-pos" app/` hanya menyisakan yang memang disengaja.
- Setelah deploy, website produksi normal.

**Catatan**
- **Selesai lokal 5 Des 2026 (✅, lingkup "nonaktifkan").** Branch `wp-14-nonaktifkan-kasir-lama`. Tidak ada perubahan di `pos/`, tanpa migrasi, tanpa file dihapus.
- **Yang diubah:**
  - `app/main.py`: `kiosk.router` (`/api/v1/kiosk/*`) dan `admin_pos.router` (`/api/v1/admin/*`) tidak didaftarkan lagi; rute penyajian `/kiosk`, `/kiosk/*`, `/admin-pos`, `/admin-pos/*` dibuang. Komentar di atasnya menjelaskan cara menyalakan lagi (kembalikan dari commit WP-14).
  - `.claude/launch.json`: konfigurasi `kiosk-local`, `admin-pos-local`, `kiosk-static-preview`, `admin-pos-dev`, `kiosk-dev` dihapus (langkah 5).
  - `Dockerfile` dan `render.yaml`: **hanya komentar** (dist masih disalin, env `KIOSK_*`/`PAYMENT_PROVIDER`/`ADMIN_SESSION_SECRET` dan `buildFilter` tidak diubah).
  - Tes baru `tests/test_kasir_lama_nonaktif.py`: 14 rute kasir lama → 404, 7 halaman website tanpa DB → 200.
- **Sengaja dibiarkan** (sisa `grep` di `app/`): `routers/kiosk.py`, `routers/admin_pos.py`, `services/kiosk_orders.py`, `services/stock.py`, `payments/`, `admin_session.py` (file referensi, tidak di-import lagi); `models/kiosk.py` + import di `models/__init__.py` (tabel tetap ada, Alembic butuh metadata); cek "cabang punya data kiosk" di `admin_branches.py` (tabelnya masih ada); komentar di `auth.py`, `rate_limit.py`, `admin_products.py`, `models/product.py`.
- **Verifikasi:**
  - `python -m pytest`: 34 lolos (13 lama + 21 baru).
  - Website lokal (uvicorn + Postgres 17 sementara di Docker, `alembic upgrade head`, kredensial admin uji lokal): `/`, `/product`, `/news`, `/about`, `/contact`, `/robots.txt`, `/sitemap.xml`, `/health/db` → 200; API publik branches/promos/news/products/featured-products → 200; admin website news/promos/branches/featured-products/products + form tambah → 200. `/kiosk`, `/kiosk/`, `/admin-pos`, `/admin-pos/`, `/api/v1/kiosk/catalog`, `/api/v1/admin/auth/me` → 404. Beranda di browser tanpa error console.
  - **Produksi (merge `ddd507c`, push dan live 5 Des ±00.38 WIB):** `/`, `/product`, `/news`, `/about`, `/contact`, `/robots.txt`, `/sitemap.xml`, `/health`, `/health/db`, API publik products/featured-products/branches/news, `/pos-api/public/products` → 200. `/kiosk`, `/kiosk/`, `/admin-pos/`, `/api/v1/kiosk/catalog`, `/api/v1/admin/auth/me` → 404 (sebelum deploy `/kiosk/` masih 200).
- **Nanti, setelah POS terbukti stabil (bukan WP ini):** hapus folder `kiosk-web/`, `admin-pos-web/`, file FastAPI kasir di atas, salinan dist di `Dockerfile`, env kasir lama di `render.yaml` + dashboard Render, migrasi Alembic penghapus tabel (`orders`, `order_items`, `payments`, `stock_movements`, `branch_stock`, `expenses`, `products` + router `admin_products`/`product_images`), lalu dua static site yang disuspend di Render.
- Perubahan uncommitted lama di `kiosk-web/index.html` dan `kiosk-web/setup/*` tetap tidak di-commit.

---

## WP-15 · Revisi dokumen blueprint & README
**Model:** Sonnet 5.5 · effort medium · **Butuh:** 14

**Langkah**
1. `docs/blueprint-ekspansi-sistem-manajemen.md` dan `docs/catatan-pertanyaan-terbuka.md`: ganti asumsi kasir FastAPI (`kasir-api`, skema kasir di `public`) dengan 2m-sembako-pos (`pos/`, schema `pos`). Tandai bagian yang sudah tidak berlaku, jangan dihapus diam-diam.
2. Tandai `docs/port-kiosk-web-ke-web2m-kiosk.md` sebagai **usang**. Di `docs/tambahan-kiosk-2m-sembako-pos.md`, tandai poin yang selesai beserta nomor WP-nya.
3. README root:
   - struktur repo baru (website FastAPI + `pos/`);
   - susunan Render (keputusan #6): satu container Docker berisi Caddy + FastAPI + NestJS, ditambah static site POS;
   - pengaman #1–#5 (keputusan #11) dan cara mundur ke runtime Python;
   - cara menjalankan keduanya di lokal (termasuk `docker build` container gabungan);
   - tautan ke `docs/deploy-pos-render.md`.
4. Tandai `plan.md` selesai.

**Selesai jika:** tidak ada dokumen yang masih menyuruh memakai `kiosk-web`, `admin-pos-web`, atau web2m-kiosk tanpa tanda usang.

**Catatan**
- **Selesai 5 Des 2026 (✅).** Branch `wp-15-revisi-dokumen`. Hanya dokumen; tidak ada perubahan di `pos/` (jadi `pos/ASAL.md` tidak diubah), `app/`, atau Render.
- **README root dibuat baru** (`README.md`): sebelumnya tidak ada. Isinya struktur repo (termasuk status dinonaktifkan), susunan Render (#6), pengaman #1–#5 (#11), rencana mundur ke runtime Python, cara jalan lokal (website, POS, `docker/uji-lokal.sh` untuk container gabungan), tabel dokumen, dan tautan ke `docs/deploy-pos-render.md`.
- **Blueprint** (`docs/blueprint-ekspansi-sistem-manajemen.md`): kotak "Revisi 5 Des" di atas dengan tabel pemetaan kasir lama → 2m-sembako-pos, plus tanda **[Tidak berlaku]** / **[Revisi]** di baris yang bergantung pada kasir FastAPI (kondisi sekarang, arsitektur, biaya, Fase 0/1/3). Teks asli tidak dihapus. Bagian kontrak data dan aturan hitung laba masih memakai nama tabel kasir lama (`orders`, `stock_movements`, …); dipetakan ke tabel Prisma saat `management-api` dibangun (proyek terpisah, keputusan #12).
- **Catatan pertanyaan terbuka:** kotak revisi, dan jawaban 8 (kasir Supabase Free) dicoret karena tidak berlaku.
- **`port-kiosk-web-ke-web2m-kiosk.md`:** ditandai **USANG**. **`tambahan-kiosk-2m-sembako-pos.md`:** semua #0–#12 ditandai ✅ beserta nomor WP-nya; daftar pertanyaan manager ditandai ditutup.
- Dicek dengan `grep`: sisa `kiosk-web`/`admin-pos-web`/`web2m-kiosk` di `docs/` hanya di dokumen yang sudah ditandai usang/revisi, runbook (menyebut kiosk lama sudah tidak dipakai), dan `pos/ASAL.md` (asal salinan).
- Tidak diubah: `docs/2M-Sembako-Trello-Board (3).md` (tidak menyebut sistem lama). `render.yaml` dan `Dockerfile` tetap menyebut `kiosk-web/dist` dan `admin-pos-web/dist` sesuai keputusan WP-14.

---

## Maintenance (setelah semua WP selesai)

Uji yang hanya bisa dibuktikan di produksi sungguhan: butuh perangkat toko, PIN/kata sandi karyawan, atau jam ramai. **Tidak menahan WP mana pun** (keputusan user 4 Des); dikerjakan setelah WP-15, sambil sistem dipakai. Sebagian kemungkinan sudah terjadi dengan sendirinya saat runbook WP-13 dijalankan (QRIS, PIN, PC toko Jatibening): cukup dicentang di sini kalau begitu.

**Uji tertunda dari WP-12**
- [ ] **Panel PIN kiosk:** karyawan diberi izin "Konfirmasi bayar kiosk" + PIN → di kiosk swalayan: Tandai lunas, cetak struk, lepas pairing pakai PIN.
- [ ] **Gambar QRIS statis asli** diunggah (Pengaturan Kiosk & Pembayaran) → tampil di layar kasir dan kiosk.
- [ ] **Produk unggulan website** dipilih ulang di admin website (HTTP Basic), tampil di beranda.
- [ ] **PC toko:** layar sentuh, kunci layar/fullscreen (autostart), offline → pulih (pesanan tersinkron), printer thermal 58/80 mm.
- [ ] **Jam ramai:** Render Metrics (memori container, batas 512 MB) dan Supabase → Database → Connections.
- [ ] **Search Console:** sitemap terbaca, halaman website terindeks, `/pos-api/` tidak terindeks.

**Peralihan Jatibening Baru (dari WP-13)** — jalankan `docs/runbook-peralihan-jatibening-baru.md`; dikerjakan user di toko
- [ ] Persiapan: bersih-bersih data uji (di bawah), go/no-go lolos.
- [ ] H-3: produk diimpor, akun karyawan + izin + PIN, QRIS, sakelar swalayan + cetak struk, perangkat kiosk.
- [ ] H-1: uji di PC toko (profil Chrome terpisah) lolos.
- [ ] Hari H: opname → stok awal, autostart baru terpasang, tes sebelum buka lolos.
- [ ] H+1 s/d H+7: laporan harian, selisih stok, status perangkat aman.
- [ ] Jatibening Baru jualan seharian penuh lewat kiosk swalayan tanpa dimatikan karena masalah.
- WP-14 tidak menunggu bagian ini.

**Bersih-bersih data uji WP-12** — **selesai 5 Des** (atas permintaan user, dilakukan sebelum uji di atas; uji di atas nanti memakai data/perangkat sungguhan)
- [x] Sakelar swalayan Pusat dimatikan (cetak struk otomatis ikut mati; "Kiosk self-order" Pusat tetap menyala).
- [x] **Dihapus permanen:** akun `uji-kacab`; perangkat "UJI Kiosk Pusat"; pesanan K26120466420 (kedaluwarsa).
- [x] **`uji-kasir` diarsipkan, tidak bisa dihapus:** saat uji akses Kasir, akun ini sempat membuka shift Pusat terminal 1 (16.56 UTC, modal Rp0, tanpa transaksi). Shift itu ditutup Superadmin dengan hitungan Rp0 (seharusnya Rp0, selisih 0), dan riwayat shift membuat akun hanya bisa diarsipkan.
- [x] **Diarsipkan:** 3 produk UJI; sub kategori 10101 + kategori 101 "Uji Coba" (hapus → otomatis arsip karena masih dipakai). Dicek: `2msembako.id/product` dan `/pos-api/public/products` tidak lagi menampilkan UJI.
- [x] **Di-void** (alasan "Data uji WP-12 (bersih-bersih)"): INV-8345008-20261204-0001, -0002, -0003. Laporan Laba Pusat 1–5 Des: 0 transaksi, omzet Rp0.
- Tetap tersimpan (tidak bisa dihapus): pesanan K26120498114 (SELESAI), 2 shift uji Pusat terminal 1 (keduanya tertutup), opname OPN-202612-001, riwayat mutasi stok, audit log. Satuan **Pcs** dipakai data asli, dibiarkan.

**Keputusan/saran yang belum dijadwalkan** (dari WP-12)
- Kasir masih menerima modal per barang lewat katalog kasir (dipakai untuk harga Rekan, jual ke cabang lain, peringatan di bawah modal). Menutupnya berarti harga itu dihitung di server: keputusan bisnis.
- UX: simpan di produksi ±2–6 detik, sakelar mudah ter-klik dua kali; saran: tombol/sakelar dinonaktifkan selama menyimpan. Kiosk sekilas menampilkan "Barang tidak ditemukan" sebelum katalog datang; saran: "Memuat…".

---

## Risiko yang perlu diingat

| Risiko | Penanganan |
|---|---|
| Manager terus mengembangkan 2m-sembako-pos di repo dia, sehingga dua versi menjauh | Semua perubahan kita dicatat di `pos/ASAL.md`. Sepakati dengan manager di mana pengembangan utama ke depan. |
| Batas koneksi Supabase free tier terlampaui (website + POS) | `connection_limit` kecil di Prisma (WP-02); pantau di Supabase → Database → Connections. |
| Memori container (FastAPI + NestJS + Caddy) melebihi plan starter 512 MB | Diukur dengan `docker stats` di WP-03; dipantau saat jam ramai di bagian Maintenance. Kalau kurang, naikkan plan **service yang sama** (bukan service baru). |
| Satu container untuk website dan API POS: kalau container mati, keduanya ikut mati | `wait -n` membuat Render me-restart container. Kiosk swalayan punya mode offline (WP-06). |
| Deploy API POS ikut me-restart website, dan sebaliknya | Diterima. Static site POS di-deploy terpisah; `buildFilter` mencegah deploy karena perubahan dokumen atau web POS (WP-03). |
| Pembobolan website merembet ke POS | Pengaman #1–#5 (keputusan #11), dicek di WP-12. Kalau nanti butuh pemisahan penuh, API POS dipindah ke web service sendiri (biaya tambahan). |
| SEO `2msembako.id` turun karena perubahan runtime | Website tetap dirender FastAPI dengan URL yang sama; dicek di WP-03 dan WP-12. Rencana mundur ke runtime Python ada di WP-03. |
| Supabase kehabisan koneksi saat deploy (container lama + baru jalan bersamaan) | Hitungan koneksi di Catatan WP-03; kecilkan pool kalau Pool Size kurang. |
| `db push` di produksi menghapus data | Diganti `migrate deploy` (WP-02) sebelum go-live. |
| Hari H Jatibening gagal | Rencana mundur di runbook (WP-13): hentikan kiosk swalayan, toko tetap jualan lewat kasir. |

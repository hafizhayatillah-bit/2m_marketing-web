# 2M Sembako

Repo ini berisi dua hal yang berjalan bersama di Render:

1. **Website marketing** `2msembako.id` (FastAPI, dirender server supaya SEO tetap baik), termasuk admin website (berita, promo, cabang, produk unggulan).
2. **Sistem kasir dan back office** (`pos/`, salinan 2m-sembako-pos: NestJS + Prisma + Next.js). Kasir semua cabang, kiosk, dan back office memakai ini.

Rencana dan riwayat migrasi: [plan.md](plan.md). Catatan perubahan kita atas kode POS: [pos/ASAL.md](pos/ASAL.md).

## Struktur repo

| Folder / file | Isi | Status |
|---|---|---|
| `app/`, `migrations/`, `tests/`, `alembic.ini` | Website FastAPI + Alembic + tes (`pytest`) | Dipakai |
| `index.html`, `about.html`, `product.html`, `news*.html`, `contact.html`, `partials/`, `assets/`, `src/`, `tailwind.config.js`, `build_css.py` | Template dan CSS website | Dipakai |
| `pos/` | Kode POS: `apps/api` (NestJS + Prisma), `apps/web` (Next.js, diekspor statis), `setup/` (paket PC toko kiosk) | Dipakai |
| `Dockerfile`, `docker/` | Image gabungan (Caddy + FastAPI + NestJS) dan skrip uji lokal | Dipakai |
| `render.yaml` | Catatan setelan Render (lihat peringatan di bawah) | Dipakai sebagai catatan |
| `docs/` | Panduan deploy, runbook, SQL, blueprint | Lihat tabel dokumen |
| `kiosk-web/`, `admin-pos-web/` | Kiosk dan admin kasir **lama** (Vite + React) | **Dinonaktifkan** (WP-14); file disimpan sebagai rujukan, tidak disajikan lagi |
| `app/routers/kiosk.py`, `admin_pos.py`, `services/kiosk_orders.py`, `services/stock.py`, `payments/` | Kode FastAPI kasir lama | **Dinonaktifkan**, tidak di-import lagi; disimpan sebagai rujukan |
| `2m-sembako-pos/`, `web2m-kiosk/` | Salinan rujukan lokal (di `.gitignore`, bukan bagian repo) | Rujukan |

Kasir lama dihapus nanti, setelah POS terbukti stabil (daftar di Catatan WP-14, `plan.md`).

## Susunan di Render

| Di Render | Isi |
|---|---|
| **`2m-sembako-api`** (web service, domain `2msembako.id`, runtime **Docker**) | Satu container: **Caddy** di `$PORT` meneruskan `/pos-api/*` ke **NestJS** (API POS, awalan diganti jadi `/api/*`) dan semua alamat lain ke **FastAPI** (website). NestJS di `127.0.0.1:4000`, FastAPI di `127.0.0.1:8001`. |
| **`2m-pos-web`** (static site, gratis; alamat `https://twom-pos-web.onrender.com`) | Ekspor statis web POS: kasir, back office, kiosk. `/api/*` di-rewrite ke `https://2msembako.id/pos-api/*`. |
| **Supabase** (satu project) | Website di schema `public` (user `web_app`), POS di schema `pos` (user `pos_app`). Session Pooler. |

Website tetap web service (bukan static site) karena SEO-nya dirender server: `/news/{id}`, `/sitemap.xml`, `robots.txt`, dan URL bersih.

> `2m-sembako-api` dibuat **manual** di dashboard, bukan lewat Blueprint. Jangan membuat Blueprint dari `render.yaml` untuk service ini: setelan yang tidak tertulis di file dikembalikan ke bawaan Render. Semua perubahan setelan lewat dashboard; `render.yaml` dijaga sama sebagai catatan.

Deploy POS dan website jadi satu: perubahan di `pos/apps/api/**` me-restart website juga. Static site POS di-deploy terpisah.

## Pengaman supaya pembobolan website tidak membuka POS

1. **User database terpisah.** `web_app` hanya menyentuh tabel website di `public`; `pos_app` hanya schema `pos`.
2. **User Linux dan env terpisah.** FastAPI jalan sebagai `web` tanpa satu pun env `POS_*`; NestJS sebagai `pos` dan hanya menerima env `POS_*` (awalan dibuang). Folder kode masing-masing hanya terbaca pemiliknya.
3. **POS di domain sendiri** (static site), jadi cookie sesi POS tidak terbaca dari `2msembako.id`.
4. **Proxy hanya membuka `/pos-api/*`** ke NestJS. FastAPI dan NestJS hanya mendengar di `127.0.0.1`.
5. **Kode kasir lama tidak aktif di FastAPI** (WP-14): router `kiosk` dan `admin_pos` tidak didaftarkan, `/kiosk` dan `/admin-pos` menjawab 404. Filenya masih ada dan akan dihapus nanti.

Batas: kalau penyerang menjadi root di container, pemisahan proses bisa ditembus. Pemisahan total = API POS di web service sendiri (biaya tambahan).

## Rencana mundur ke runtime Python

Kalau container Docker bermasalah, website bisa dikembalikan seperti sebelum WP-03 (POS tidak ikut jalan):

1. Render → `2m-sembako-api` → Settings → Build → Source → Edit → Runtime **Python 3**.
2. Build Command `pip install -r requirements.txt && alembic upgrade head`; Start Command `uvicorn app.main:app --host 0.0.0.0 --port $PORT` → Deploy.
3. Kalau masalahnya di user database, kembalikan `DATABASE_URL` lama (user `postgres`) dan, bila perlu, jalankan `docs/sql/wp03-3-rollback.sql`.

Langkah lengkap dan tabel gejala: [docs/deploy-pos-render.md](docs/deploy-pos-render.md), bagian 8.

## Menjalankan di lokal

### Website (FastAPI)

Butuh Python 3 dan Postgres. Salin `.env.example` ke `.env`, isi `DATABASE_URL` (dan `DB_SSLMODE=disable` untuk Postgres lokal). Produk di website dibaca dari API POS (WP-11): jalankan `npm run dev:api` di `pos/` dan isi `INTERNAL_POS_API_URL` / `PUBLIC_POS_API_URL`, atau halaman produk kosong. Lalu dari root repo:

```powershell
pip install -r requirements.txt -r requirements-dev.txt
alembic upgrade head
uvicorn app.main:app --reload
python -m pytest
```

Website di `http://localhost:8000`.

### POS (`pos/`)

Butuh Node 24 dan Docker. Dari folder `pos/` (cara lengkap: [pos/README.md](pos/README.md)):

```powershell
copy .env.example .env
docker compose up --build
```

Login di `http://localhost:3000`. Tes: `npm test` di `pos/`. Build web (harus tetap bisa diekspor statis): `npm run build -w apps/web`.

### Container gabungan (website + POS seperti di Render)

Dari root repo, dengan Docker:

```powershell
bash docker/uji-lokal.sh
```

Skrip membangun image `2m-all` dari `Dockerfile`, menjalankannya dengan Postgres tiruan Supabase (dua role `web_app` dan `pos_app`) tanpa `CAP_SETPCAP` seperti di Render, plus static site POS tiruan. Port dan pembersihan: komentar di kepala `docker/uji-lokal.sh` (`bash docker/uji-lokal.sh hapus`). Build manual saja: `docker build -t 2m-all .`.

## Dokumen

| Dokumen | Isi |
|---|---|
| [docs/deploy-pos-render.md](docs/deploy-pos-render.md) | Panduan deploy dan rencana mundur di Render + Supabase |
| [docs/runbook-peralihan-jatibening-baru.md](docs/runbook-peralihan-jatibening-baru.md) | Peralihan Jatibening Baru ke kiosk swalayan POS |
| [docs/tambahan-kiosk-2m-sembako-pos.md](docs/tambahan-kiosk-2m-sembako-pos.md) | Daftar fitur kiosk swalayan dan nomor WP yang mengerjakannya |
| [docs/blueprint-ekspansi-sistem-manajemen.md](docs/blueprint-ekspansi-sistem-manajemen.md) | Rencana sistem manajemen (gaji, aset, laporan laba); sebagian sudah direvisi |
| [docs/catatan-pertanyaan-terbuka.md](docs/catatan-pertanyaan-terbuka.md) | Jawaban atas pertanyaan terbuka blueprint |
| [docs/port-kiosk-web-ke-web2m-kiosk.md](docs/port-kiosk-web-ke-web2m-kiosk.md) | **Usang**, diganti dokumen tambahan kiosk |
| `docs/sql/` | SQL role database dan rollback (WP-03) |

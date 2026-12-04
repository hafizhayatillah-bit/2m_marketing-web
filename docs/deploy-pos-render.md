# Deploy POS (2m-sembako-pos) di Render

Panduan untuk WP-03 (plan.md, keputusan #6, #7, #11). **Tidak ada web service berbayar baru.**

| Di Render | Isi | Biaya |
|---|---|---|
| `2m-sembako-api` (service yang **sama**, domain `2msembako.id`) | Runtime diganti Python → **Docker**. Satu container: Caddy di `$PORT` → FastAPI (website, semua alamat seperti sekarang) dan NestJS (API POS, hanya `/pos-api/*`). | Tetap (plan starter yang sekarang) |
| `2m-pos-web` (**static site** baru) | Kasir, back office, kiosk (ekspor statis Next.js). `/api/*` diteruskan ke `https://2msembako.id/pos-api/*`. | Gratis |

File terkait: `Dockerfile`, `docker/entrypoint.sh`, `docker/Caddyfile` (root repo), `render.yaml`, `docs/sql/wp03-*.sql`, uji lokal `docker/uji-lokal.sh`.

**Pengaman (keputusan #11):**
1. User database terpisah: `web_app` (website, hanya tabel website di `public`) dan `pos_app` (POS, hanya schema `pos`).
2. FastAPI jalan sebagai user Linux `web` tanpa satu pun env `POS_*`. NestJS jalan sebagai user `pos` dan hanya menerima env `POS_*` (awalan dibuang).
3. POS di domain sendiri (static site), jadi cookie sesi POS tidak terbaca dari `2msembako.id`.
4. Caddy hanya meneruskan `/pos-api/*` ke NestJS. FastAPI dan NestJS hanya mendengar di `127.0.0.1`.

> `2m-sembako-api` dibuat **manual** (bukan Blueprint). Jangan membuat Blueprint dari `render.yaml` untuk service ini: setelan yang tidak tertulis di file akan dikembalikan ke bawaan Render. `render.yaml` dipakai sebagai catatan setelan; semua langkah di bawah lewat dashboard.

## 0. Sebelum mulai

- **Tagihan Render:** dashboard menampilkan "Payment failed". Perbarui kartu dulu di Render → Billing, supaya service tidak ditangguhkan di tengah peralihan.
- **Catat setelan lama** `2m-sembako-api` (untuk rencana mundur, langkah 8). Simpan di catatan pribadi, bukan di repo:
  - Settings → Build: *Build Command* `pip install -r requirements.txt && alembic upgrade head`, *Start Command* `uvicorn app.main:app --host 0.0.0.0 --port $PORT` (cek nilainya sama).
  - Settings → Health Checks: *Health Check Path* yang sekarang (mungkin kosong).
  - Environment: nilai `DATABASE_URL` yang sekarang, simpan di password manager.
- Uji lokal sudah lolos (Catatan WP-03 di `plan.md`).

## 1. Supabase: user database terpisah [USER]

Supabase → SQL Editor:

1. Jalankan **`docs/sql/wp03-1-cek-sebelum.sql`** (hanya membaca). Kirim hasilnya ke Claude. Yang dicek: tabel website lengkap dan pemiliknya `postgres`, `web_app`/`pos_app` belum ada, schema `pos` kosong.
2. Buka **`docs/sql/wp03-2-role-database.sql`**, ganti `GANTI_PASSWORD_WEB_APP` dan `GANTI_PASSWORD_POS_APP` dengan dua password acak yang berbeda (min. 20 karakter, **huruf dan angka saja** supaya tidak perlu URL-encode), lalu jalankan seluruhnya. Simpan kedua password di password manager. **Jangan** simpan file yang sudah berisi password ke repo.
3. Hasil akhir query harus: 13 tabel website milik `web_app`, schema `pos` milik `pos_app`.

Website masih jalan seperti biasa (masih memakai user `postgres`) sampai langkah 2.

## 2. Website pindah ke user `web_app` (masih runtime Python) [USER]

Langkah ini menguji user database baru **sebelum** runtime diganti, jadi kalau ada masalah penyebabnya jelas.

1. Susun `DATABASE_URL` baru: salin `DATABASE_URL` lama, ganti bagian user dan password saja.
   - Lama: `postgresql://postgres.<ref-project>:<password-lama>@<host-pooler>:5432/postgres`
   - Baru: `postgresql://web_app.<ref-project>:<password-web_app>@<host-pooler>:5432/postgres`
   (Session Pooler port 5432 tetap. Format user di pooler Supabase: `<role>.<ref-project>`.)
2. Render → `2m-sembako-api` → **Environment** → ubah `DATABASE_URL` → **Save, rebuild, and deploy**.
3. Setelah *Live*: buka `https://2msembako.id/health/db` (harus `{"status":"ok","db":"connected"}`), beranda, satu berita, dan login admin website. Kalau gagal: kembalikan `DATABASE_URL` lama, lalu kirim log ke Claude.

## 3. Isi env POS di `2m-sembako-api` [USER]

Environment → **Add Environment Variable**, lalu pilih **Save only** (belum perlu deploy). Proses Python sekarang tidak memakai env ini.

| Key | Nilai |
|---|---|
| `POS_DATABASE_URL` | `postgresql://pos_app.<ref-project>:<password-pos_app>@<host-pooler>:5432/postgres?schema=pos&connection_limit=4&sslmode=require` |
| `POS_SESSION_TTL_HOURS` | `12` |
| `POS_LOGIN_MAX_ATTEMPTS` | `5` |
| `POS_LOGIN_LOCK_MINUTES` | `15` |
| `POS_SEED_ADMIN_USERNAME` | username Superadmin POS pertama |
| `POS_SEED_ADMIN_NAME` | nama tampilan |
| `POS_SEED_ADMIN_PASSWORD` | min. 10 karakter, huruf dan angka. Hanya membuat akun pertama; tidak menimpa password yang sudah diganti. |
| `POS_SEED_DEMO_USERS` | `false` |
| `POS_PAYMENT_PROVIDER` | `manual` |
| `POS_MANUAL_QRIS_IMAGE_URL` | boleh kosong (QRIS bisa diunggah dari back office) |
| `POS_CORS_ORIGINS` | sementara `https://2msembako.id`; diganti di langkah 6 |

`POS_DATABASE_URL` wajib Session Pooler (5432), **bukan** Transaction pooler (6543): POS memakai `search_path` per koneksi.

## 4. Ganti runtime ke Docker [USER]

1. Merge branch WP-03 ke `main` dan push (Claude bisa melakukannya kalau diminta). Auto-deploy akan membangun versi Python sekali lagi. Tidak apa-apa, hasilnya sama seperti sekarang plus `robots.txt` baru.
2. `2m-sembako-api` → **Settings → Build → Source → Edit** → pada dialog *Update Source* pilih Runtime **Docker**:
   - Dockerfile Path: `./Dockerfile`
   - Docker Build Context Directory: `.`
   - Docker Command: kosong (pakai `ENTRYPOINT` di Dockerfile)
   Lalu **Deploy**.
3. Settings → **Health Checks** → Health Check Path: `/health`.
4. Settings → **Build Filters** → *Ignored Paths*: `pos/apps/web/**`, `docs/**`, `plan.md`, `pos/*.md`.
5. Pantau **Logs**. Urutan normal:
   ```
   [entrypoint] Migrasi website (alembic upgrade head)...
   [entrypoint] Migrasi POS (prisma migrate deploy) + seed...
   Applying migration `20261204035235_awal`
   Seed selesai: 9 cabang, izin aksi & pengaturan bawaan siap.
   [entrypoint] Berjalan: FastAPI pid ..., NestJS pid ..., Caddy pid ... (port 10000).
   ```
   Kalau migrasi atau start gagal, container berhenti dan Render **tetap memakai deploy lama** (website tidak mati). Kirim log ke Claude, tanpa password.
6. Cek: `https://2msembako.id/` (beranda), satu `/news/<id>`, `/sitemap.xml`, `/robots.txt` (ada `Disallow: /pos-api/`), dan `https://2msembako.id/pos-api/health` → `{"status":"ok",...}`.

Nama domain `2msembako.id`, URL `.onrender.com`, dan setelan lain service ini tidak berubah karena service-nya tetap sama.

## 5. Static site `2m-pos-web` [USER]

Render → **New → Static Site** → repo `hafizhayatillah-bit/2m_marketing-web`:

| Setelan | Nilai |
|---|---|
| Name | `2m-pos-web` |
| Branch | `main` |
| Root Directory | kosong |
| Build Command | `cd pos && npm ci --workspace apps/web --include-workspace-root=false --no-audit --no-fund && npm run build -w apps/web` |
| Publish Directory | `pos/apps/web/out` |
| Environment | `NODE_VERSION` = `24`, `NEXT_TELEMETRY_DISABLED` = `1` |
| Build Filters → Included Paths | `pos/apps/web/**`, `pos/package*.json` |

Setelah dibuat:
- **Redirects/Rewrites** → Add Rule: Source `/api/*`, Destination `https://2msembako.id/pos-api/*`, Action **Rewrite**.
- **Headers** → tambahkan:

  | Path | Name | Value |
  |---|---|---|
  | `/*` | `X-Frame-Options` | `DENY` |
  | `/*` | `X-Content-Type-Options` | `nosniff` |
  | `/*` | `Referrer-Policy` | `strict-origin-when-cross-origin` |
  | `/*` | `X-Robots-Tag` | `noindex, nofollow` |
  | `/sw.js` | `Cache-Control` | `no-cache, no-store, must-revalidate` |

Catat URL-nya (mis. `https://2m-pos-web.onrender.com`). Domain sendiri (`pos.2msembako.id`) opsional: Settings → Custom Domains, lalu CNAME di DNS. **Jangan** pakai path di `2msembako.id`.

## 6. Sambungkan dan login [USER]

1. `2m-sembako-api` → Environment → `POS_CORS_ORIGINS` = URL static site (tanpa `/` di akhir) → **Save, rebuild, and deploy**.
2. Buka `https://<static-site>/login` → login `POS_SEED_ADMIN_USERNAME` / `POS_SEED_ADMIN_PASSWORD` → **langsung ganti password** di `https://<static-site>/ganti-password`.
3. Admin → Data Cabang: 9 cabang, termasuk Jatibening Baru (`8345007`).

## 7. Verifikasi akhir

- Website `2msembako.id`: beranda, `/product`, `/news`, satu `/news/<id>` (judul tab dan canonical sama seperti sebelumnya), `/sitemap.xml`, `/robots.txt`, admin website.
- Google Search Console → **Inspeksi URL** untuk satu artikel → *Test live URL*: halaman bisa diambil.
- `https://2msembako.id/pos-api/health` OK; login POS di static site berhasil.
- Render → `2m-sembako-api` → **Metrics**: memori di bawah ±400 MB (batas starter 512 MB). Kalau mendekati batas, naikkan plan **service yang sama**.
- Supabase → Database → **Connections**: website maks 7 + POS maks 4 per container. Saat deploy, container lama dan baru sempat jalan bersamaan (±22).

## 8. Rencana mundur

Kalau website bermasalah setelah langkah 4:

1. `2m-sembako-api` → Settings → Build → Source → Edit → Runtime **Python 3**, Build Command `pip install -r requirements.txt && alembic upgrade head`, Start Command `uvicorn app.main:app --host 0.0.0.0 --port $PORT` → Deploy. Website kembali seperti sebelum WP-03 (env `POS_*` diabaikan proses Python).
2. Kalau masalahnya di user database: kembalikan `DATABASE_URL` lama (user `postgres`), deploy, lalu (opsional) jalankan `docs/sql/wp03-3-rollback.sql` di Supabase.

Static site `2m-pos-web` bisa dihapus kapan saja tanpa memengaruhi website.

## Kalau gagal

Tempel log Render (service → **Logs**) ke chat, **tanpa** password atau URL database lengkap.

| Gejala di log | Penyebab umum |
|---|---|
| `password authentication failed for user "web_app"` / `"pos_app"` | Password salah, atau user pooler bukan `<role>.<ref-project>`. |
| `permission denied for table ...` (website) | Tabel belum dipindah ke `web_app`; cek hasil `wp03-1-cek-sebelum.sql`. |
| `permission denied for schema pos` (POS) | `POS_DATABASE_URL` memakai user lain, atau SQL bagian 2 belum jalan. |
| `P1001` / `Can't reach database server` | Host/port salah; pakai Session Pooler (5432). |
| `prepared statement ... does not exist` | Memakai Transaction pooler (6543). |
| `SEED_ADMIN_PASSWORD wajib diisi` | `POS_SEED_ADMIN_PASSWORD` kosong atau kurang dari 10 karakter. |
| `PERINGATAN: tidak ada env POS_*` | Env POS belum diisi (langkah 3). |
| Static site: login gagal / 404 di `/api/...` | Rule rewrite belum ada atau salah ketik; harus `https://2msembako.id/pos-api/*`. |
| Deploy gagal karena memori (OOM) | Naikkan plan `2m-sembako-api` satu tingkat; kabari Claude. |

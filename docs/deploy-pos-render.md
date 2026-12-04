# Deploy POS (2m-sembako-pos) di Render

Panduan untuk WP-03. POS jalan sebagai dua service baru di akun Render yang sama dengan website, dari repo yang sama (`hafizhayatillah-bit/2m_marketing-web`), memakai Supabase yang sama dengan schema terpisah `pos`.

| Service | Fungsi | Sumber |
|---|---|---|
| `2m-sembako-api` | Website marketing (FastAPI). **Tidak berubah**, kecuali filter build (lihat bawah). | `render.yaml`, root repo |
| `2m-pos-api` | API kasir (NestJS + Prisma) | `pos/apps/api/Dockerfile`, konteks `pos/` |
| `2m-pos-web` | Aplikasi kasir, kiosk, dan back office (Next.js) | `pos/apps/web/Dockerfile`, konteks `pos/` |

`2m-pos-web` meneruskan semua `/api/*` ke `2m-pos-api` lewat jaringan privat Render (`http://2m-pos-api:4000`). Jadi browser hanya bicara ke satu alamat (`2m-pos-web`) dan cookie sesi tetap satu domain.

## Biaya (perkiraan)

Dua service baru memakai plan `starter` supaya tidak tidur saat toko buka. Harga starter Render saat ini sekitar **US$7 per service per bulan**, jadi tambahan sekitar **US$14 per bulan** (cek harga terbaru di halaman Pricing Render). Tidak ada biaya database baru karena memakai Supabase yang sudah ada. Kalau mau lebih murah, plan bisa diubah ke `free` di `render.yaml`, tapi service akan tidur setelah 15 menit tanpa lalu lintas dan kiosk lambat dibuka. Tidak disarankan untuk toko.

## Sebelum mulai

1. Schema `pos` sudah dibuat di Supabase (`create schema if not exists pos;`, selesai di WP-02). Jangan tambahkan `pos` ke *Exposed schemas*.
2. Siapkan **`DATABASE_URL` Session Pooler** Supabase: Supabase → Project → **Connect** → *Session pooler* (port **5432**). Bukan *Transaction pooler* (port 6543): POS membutuhkan `search_path` per koneksi yang tidak jalan di mode transaction.
   Bentuknya:
   ```
   postgresql://postgres.<ref-project>:<password-db>@<host-pooler>:5432/postgres?schema=pos&connection_limit=4&sslmode=require
   ```
   - Awalan harus `postgresql://` (bukan `postgresql+psycopg2://` seperti yang mungkin dipakai website). Cara cepat: salin `DATABASE_URL` dari `2m-sembako-api`, ubah awalannya, lalu tambahkan tiga parameter di ujung.
   - Kalau password berisi karakter khusus (`@ : / ? # %`), ubah ke bentuk URL-encoded.
   - `schema=pos`: tabel POS masuk schema `pos`. `connection_limit=4`: maksimal 4 koneksi dari API ini (hemat batas Supabase). `sslmode=require`: SSL wajib.
3. Siapkan nilai: username, nama, dan password awal Superadmin POS (password minimal 10 karakter, huruf dan angka). Password ini hanya dipakai saat seed pertama; setelah login, **ganti**.
4. Pastikan perubahan WP-03 ada di `main` dan sudah di-push (Render membaca dari GitHub).

## Cara A: service lama dibuat lewat Blueprint

Cek dulu: dashboard Render → `2m-sembako-api` → Settings. Kalau ada bagian **Blueprint** yang menautkan ke `render.yaml`, pakai cara ini.

1. Dashboard → **Blueprints** → pilih Blueprint repo ini → **Manual Sync** (atau tunggu sinkronisasi otomatis setelah push).
2. Render menampilkan rencana perubahan. Pastikan isinya:
   - `2m-sembako-api`: hanya perubahan **Build Filter** (abaikan `pos/**`, `docs/**`, `plan.md`). Tidak ada perubahan lain.
   - `2m-pos-api` dan `2m-pos-web`: **dibuat baru**.
   Kalau Render berniat membuat ulang atau menghapus `2m-sembako-api`, **batalkan** dan kabari saya.
3. Isi env yang `sync: false` untuk `2m-pos-api` (daftar di bawah). Untuk `CORS_ORIGINS` belum bisa diisi (URL web belum ada); isi sementara `http://localhost:3000`, ubah di langkah "Setelah deploy".
4. Klik **Apply**. Render membangun kedua service.

## Cara B: service lama dibuat manual

Buat dua Web Service lewat **New → Web Service → repo ini**, satu per satu, dengan setelan persis seperti `render.yaml`:

**`2m-pos-api`**
- Language/Runtime: **Docker**. Region: **Singapore**. Instance type: **Starter**.
- Branch: `main`. Root Directory: kosong.
- Dockerfile Path: `./pos/apps/api/Dockerfile`. Docker Build Context Directory: `./pos`.
- Health Check Path: `/api/health`.
- Build Filter → Included Paths: `pos/apps/api/**` dan `pos/package*.json`.
- Env: lihat tabel di bawah.

**`2m-pos-web`**
- Runtime: **Docker**. Region: **Singapore** (harus sama dengan API, supaya jaringan privat jalan). Instance type: **Starter**.
- Dockerfile Path: `./pos/apps/web/Dockerfile`. Docker Build Context Directory: `./pos`.
- Build Filter → Included Paths: `pos/apps/web/**` dan `pos/package*.json`.
- Env: `API_INTERNAL_URL` = `http://2m-pos-api:4000`.

Lalu, supaya perubahan di `pos/` tidak ikut memicu deploy website: `2m-sembako-api` → Settings → Build & Deploy → **Build Filters** → *Ignored Paths*: `pos/**`, `docs/**`, `plan.md`. Hanya itu yang diubah di service website.

## Env `2m-pos-api`

| Key | Nilai | Catatan |
|---|---|---|
| `NODE_ENV` | `production` | Cookie sesi jadi `Secure`. |
| `PORT` | `4000` | Harus 4000 supaya alamat privat tetap `http://2m-pos-api:4000`. |
| `DATABASE_URL` | URL Session Pooler + `?schema=pos&connection_limit=4&sslmode=require` | **Rahasia.** Lihat "Sebelum mulai". |
| `SESSION_TTL_HOURS` | `12` | |
| `LOGIN_MAX_ATTEMPTS` | `5` | |
| `LOGIN_LOCK_MINUTES` | `15` | |
| `SEED_ADMIN_USERNAME` | pilihan Anda | Username Superadmin pertama. |
| `SEED_ADMIN_NAME` | pilihan Anda | Nama tampilan. |
| `SEED_ADMIN_PASSWORD` | pilihan Anda, min. 10 karakter | **Rahasia.** Hanya membuat akun pertama; tidak menimpa password yang sudah diganti. |
| `SEED_DEMO_USERS` | `false` | Jangan `true` di produksi. |
| `CORS_ORIGINS` | URL publik `2m-pos-web` | Contoh `https://2m-pos-web.onrender.com`. Tanpa garis miring di akhir. |
| `PAYMENT_PROVIDER` | `manual` | |
| `MANUAL_QRIS_IMAGE_URL` | boleh kosong | Gambar QRIS statis juga bisa diunggah dari Admin → Toko & Pembayaran. |

## Urutan deploy

1. Deploy **`2m-pos-api`** dulu. Di log harus terlihat: `Applying migration ... awal`, `All migrations have been successfully applied`, `Seed selesai: 9 cabang ...`, lalu `Nest application successfully started`. Status service jadi *Live* setelah `/api/health` OK.
2. Deploy **`2m-pos-web`**. Setelah *Live*, salin URL publiknya (di bagian atas halaman service).
3. **Setelah deploy:** buka `2m-pos-api` → Environment → ubah `CORS_ORIGINS` ke URL `2m-pos-web` tadi → Save (Render memulai ulang API otomatis).

## Verifikasi

1. `https://<2m-pos-api>/api/health` mengembalikan `{"status":"ok",...}`. (API tidak harus dibuka publik; kalau mau cek lewat web: `https://<2m-pos-web>/api/health`, hasilnya sama.)
2. Buka `https://<2m-pos-web>/login` → login dengan `SEED_ADMIN_USERNAME` / `SEED_ADMIN_PASSWORD` → **langsung ganti password** di `https://<2m-pos-web>/ganti-password`.
3. Di Admin → Data Cabang terlihat 9 cabang, termasuk **Jatibening Baru** (kode `8345007`).
4. Website marketing (`2m-sembako-api`) masih normal: beranda, produk, berita, promo. Di dashboard, pastikan `2m-sembako-api` **tidak** ikut dibuat ulang dan setelannya tidak berubah (tab Events: tidak ada deploy yang tidak diminta).
5. Supabase → Database → **Connections**: jumlah koneksi wajar (website maks 7, POS maks 4 per instance).

## Kalau gagal

Tempel log dari Render (service → **Logs**) ke chat, tanpa password atau URL database lengkap.

| Gejala di log | Penyebab umum |
|---|---|
| `P1001` / `Can't reach database server` | Host atau port `DATABASE_URL` salah; pastikan Session Pooler (5432). |
| `password authentication failed` | Password salah atau belum di-URL-encode. Username pooler berbentuk `postgres.<ref-project>`. |
| `SELF_SIGNED_CERT` / SSL | `sslmode=require` belum ada di URL. |
| `schema "pos" does not exist` | `create schema if not exists pos;` belum dijalankan di Supabase. |
| `prepared statement ... does not exist` / error `search_path` | Memakai Transaction pooler (6543). Ganti ke Session pooler (5432). |
| `SEED_ADMIN_PASSWORD wajib diisi` | Env belum diisi atau kurang dari 10 karakter. |
| Web 502 / "Failed to proxy" | `2m-pos-api` belum Live, atau beda region dengan `2m-pos-web`. |
| Login gagal / CORS error di browser | `CORS_ORIGINS` belum sama persis dengan URL `2m-pos-web`. |
| Build web gagal di `npm run build` | Tempel log build; jangan ubah `API_INTERNAL_URL` ke URL publik. |

## Domain sendiri (opsional)

Kalau ingin `pos.<domain>`: Render → `2m-pos-web` → Settings → Custom Domains, lalu ubah `CORS_ORIGINS` di API ke domain itu. Tidak wajib untuk WP-03.

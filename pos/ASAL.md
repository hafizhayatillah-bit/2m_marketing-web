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
- WP-03: `apps/web/Dockerfile`: default `ARG API_INTERNAL_URL` dari `http://api:4000` menjadi `http://2m-pos-api:4000` (nama service di Render; docker-compose tetap menimpanya lewat build args). Deploy lewat `render.yaml` root dengan `dockerContext: ./pos`.

## Rujukan: `render.yaml` POS lama (untuk WP-03)
- Database `2m-sembako-db` (free, singapore) -> **tidak dipakai**, kita pakai Supabase.
- Service API `2m-sembako-api` (docker, `./apps/api/Dockerfile`, context `.`, health `/api/health`) env: `DATABASE_URL`, `NODE_ENV=production`, `SESSION_TTL_HOURS=12`, `LOGIN_MAX_ATTEMPTS=5`, `LOGIN_LOCK_MINUTES=15`, `SEED_ADMIN_USERNAME`, `SEED_ADMIN_NAME`, `SEED_ADMIN_PASSWORD` (sync:false), `SEED_DEMO_USERS=false`, `CORS_ORIGINS` (sync:false), `PAYMENT_PROVIDER=manual`.
- Service web `2m-sembako-web` (docker, `./apps/web/Dockerfile`, context `.`) env: `API_INTERNAL_URL` (sync:false, dipakai saat build).
- Nama service `2m-sembako-api` bentrok dengan website kita; di repo ini pakai `2m-pos-api` / `2m-pos-web`.

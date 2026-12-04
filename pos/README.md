# 2M Sembako POS

Sistem kasir dan back office 2M Sembako. Acuan lengkap ada di dokumen **Spesifikasi Final** (Claude Docs).

Folder ini adalah salinan 2m-sembako-pos di repo `2m_marketing-web` (asal dan perubahan kita: lihat `ASAL.md`). Semua perintah di bawah dijalankan dari folder `pos/`.

## Isi Fase 0

| Bagian | Yang sudah jadi |
| --- | --- |
| Login | Animasi logo + form, kunci akun setelah 5x gagal selama 15 menit, wajib ganti password saat login pertama |
| Keamanan | Password Argon2id, sesi di server (cookie httpOnly, bisa dipaksa logout), rate limit, audit log, header keamanan |
| Peran | Superadmin, Kepala Cabang, Kasir + akses per cabang + Izin Aksi (dicek di server) |
| Data awal | 9 cabang 2M, akun Superadmin, contoh Kepala Cabang & Kasir, izin aksi & Global Settings bawaan (termasuk saklar Program Poin, default mati) |
| Tampilan | Kerangka admin (sidebar, topbar, cari menu Ctrl+K, mode gelap), garis progres + skeleton saat pindah menu, loader 4 kotak merah, kerangka layar kasir, layar pelanggan |

Menu yang belum dibangun menampilkan keterangan fase pengerjaannya.

## Cara menjalankan (Windows, pakai Docker)

1. Pasang **Docker Desktop** dari https://www.docker.com/products/docker-desktop/ lalu buka aplikasinya sampai statusnya "Running".
2. Buka folder proyek ini di **PowerShell** atau terminal VS Code.
3. Salin file pengaturan:
   ```powershell
   copy .env.example .env
   ```
   Buka `.env`, ganti `SEED_ADMIN_PASSWORD` dan `POSTGRES_PASSWORD` dengan kata sandi milikmu.
4. Jalankan semua layanan (pertama kali butuh 5-10 menit untuk unduh dan build):
   ```powershell
   docker compose up --build
   ```
5. Buka **http://localhost:3000** dan login:
   - Username: `hadad` (atau nilai `SEED_ADMIN_USERNAME`)
   - Kata sandi: nilai `SEED_ADMIN_PASSWORD` di `.env`
   - Kamu langsung diminta membuat kata sandi baru.

Akun contoh (kalau `SEED_DEMO_USERS=true`), kata sandi awal sama dengan admin:

| Username | Peran | Hasil yang diharapkan |
| --- | --- | --- |
| `kacab.tambun` | Kepala Cabang | Masuk ke dashboard, hanya melihat cabang Tambun, tidak melihat Izin Aksi / Global Settings |
| `kasir.tambun` | Kasir | Langsung ke layar kasir, tidak bisa membuka back office |

Menghentikan: tekan `Ctrl+C`, lalu `docker compose down`. Data tersimpan di volume `pgdata`; hapus total dengan `docker compose down -v`.

## Cek cepat setelah jalan

- [ ] Login salah 5 kali → muncul pesan akun terkunci 15 menit.
- [ ] Login pertama → diminta ganti kata sandi.
- [ ] Pindah menu → garis biru di atas + skeleton.
- [ ] Ctrl+K → cari menu.
- [ ] Mode gelap di topbar.
- [ ] Login sebagai `kasir.tambun` → langsung ke layar kasir.

## Struktur

```
apps/
  api/   NestJS + Prisma (port 4000, prefix /api)
    prisma/schema.prisma   skema database
    prisma/seed.ts         data awal
    src/auth               login, sesi, kunci akun, guard
    src/common             aturan akses, izin aksi & pengaturan bawaan
    test/                  tes logika (npm test)
  web/   Next.js 16.3 + Tailwind CSS 4 (port 3000)
    src/app/login          halaman login
    src/app/(admin)        kerangka admin + dashboard
    src/app/kasir          layar kasir
    src/app/layar-pelanggan
docker-compose.yml         Postgres, Redis, API, Web
```

## Pengembangan tanpa Docker (opsional)

Butuh Node.js 24+ (disarankan 26 LTS), PostgreSQL 17, Redis 7.

```powershell
npm install
copy .env.example .env
npm run db:deploy   # terapkan migrasi (apps/api/prisma/migrations)
npm run db:seed
npm run dev:api     # terminal 1
npm run dev:web     # terminal 2
npm test            # tes logika backend
```

Mengubah skema: edit `apps/api/prisma/schema.prisma`, lalu `npm run db:migrate -- --name <nama>` ke Postgres **lokal**. Commit folder migrasi baru di `apps/api/prisma/migrations/`. Jangan pakai `prisma db push` lagi.

Kalau volume Docker lama dibuat dengan `db push` (sebelum WP-02), `migrate deploy` menolak karena database tidak kosong. Hapus dulu dengan `docker compose down -v`.

## Database (Supabase, schema `pos`)

POS memakai Supabase yang sama dengan website marketing, tapi semua tabelnya ada di schema Postgres **`pos`**. Tabel website tetap di `public` dan tidak disentuh.

**Format `DATABASE_URL` produksi** (Supabase → Connect → **Session pooler**, port 5432):

```
postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?schema=pos&connection_limit=4&sslmode=require
```

| Parameter | Arti |
| --- | --- |
| `schema=pos` | Wajib. `prisma migrate` membuat tabel di schema ini. API memakai schema ini dan mengatur `search_path` setiap koneksi (`apps/api/src/prisma/pg-adapter.ts`). |
| `connection_limit=4` | Ukuran pool koneksi API (bawaan 4 kalau tidak diisi). |
| `sslmode=require` | Koneksi terenkripsi tanpa verifikasi sertifikat, sama seperti website. |

- **Pakai Session pooler (port 5432), bukan Transaction pooler (port 6543).** `search_path` diatur per koneksi, jadi butuh mode sesi. Karena itu juga tidak perlu `pgbouncer=true`. Website (`app/database.py`) juga memakai Session pooler.
- Prisma 7 memakai driver adapter `pg`. Parameter `schema` dan `connection_limit` tidak dibaca oleh `pg`, jadi diterjemahkan di `pg-adapter.ts`.

**Batas koneksi.** Website: `pool_size=5` + `max_overflow=2`, jadi maksimal **7**. POS: maksimal **4** per instance. Website dan API POS ada di satu container (WP-03), jadi satu container maksimal 11. Saat start, `migrate deploy` dan seed masing-masing memakai 1 koneksi sebentar. Saat Render deploy ulang, container lama dan baru bisa hidup bersamaan sebentar, jadi puncak terburuk sekitar 22 koneksi. Biasanya jauh di bawah itu, karena pool hanya membuka koneksi saat dibutuhkan. Bandingkan dengan **Pool Size** di Supabase → Database → Settings → Connection pooling, dan pantau di Database → Connections. Kalau mepet, turunkan ke `connection_limit=3`.

**Sekali saja, sebelum deploy pertama:** jalankan di Supabase → SQL Editor:

```sql
create schema if not exists pos;
```

Jangan tambahkan `pos` ke **Exposed schemas** (Settings → API), supaya tabel POS tidak bisa dibaca lewat API publik Supabase.

**Saat API start** (`apps/api/Dockerfile`; di Render: `docker/entrypoint.sh` di root repo): `prisma migrate deploy` (hanya migrasi yang belum jalan) → seed → API. Seed aman diulang. Cabang, izin aksi, dan pengaturan hanya dibuat kalau belum ada. Password user, izin yang sudah diubah, dan nilai pengaturan tidak ditimpa. Produksi: `SEED_DEMO_USERS=false`.

## Produksi di Render (sejak WP-03)

- **API POS** jalan di dalam container service website `2m-sembako-api` (`Dockerfile` root), di belakang Caddy pada `https://2msembako.id/pos-api/*`. Env POS di Render diberi awalan `POS_` (mis. `POS_DATABASE_URL`) dan hanya diterima proses POS. User database produksi: `pos_app` (hanya schema `pos`), bukan `postgres`.
- **Web POS** (kasir, back office, kiosk) adalah **static site** `2m-pos-web`: ekspor statis Next.js (`apps/web/out/`), `/api/*` diteruskan ke `https://2msembako.id/pos-api/*`.
- Langkah deploy dan rencana mundur: `docs/deploy-pos-render.md` di root repo. Uji lokal susunan produksi: `bash docker/uji-lokal.sh` dari root repo.
- Halaman yang memakai `usePathname` harus mengimpor dari `@/lib/pathname` (bukan `next/navigation`), karena ekspor statis memakai `trailingSlash`.

## Catatan

- Sejak WP-02 skema dikelola dengan migrasi Prisma (`apps/api/prisma/migrations/`), bukan `db push`.

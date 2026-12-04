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
npm run db:push
npm run db:seed
npm run dev:api     # terminal 1
npm run dev:web     # terminal 2
npm test            # tes logika backend
```

## Catatan Fase 0

- Skema database disinkronkan dengan `prisma db push`. Mulai Fase 1 diganti migrasi (`prisma migrate`) supaya perubahan skema tercatat.
- Belum ada `package-lock.json`; dibuat otomatis saat `npm install` pertama. Simpan file itu di repository.

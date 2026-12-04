# Blueprint Ekspansi Sistem Manajemen 2M Sembako

Dec 1, 2026 · @Hafizh · Revisi 4: dua web service, `absensi_2m` dijadikan `management-api` · **Catatan revisi 5 Des 2026 (WP-15): kasir sekarang 2m-sembako-pos, lihat kotak di bawah**

> **Revisi 5 Des 2026: asumsi kasir berubah.** Dokumen ini ditulis saat kasir masih FastAPI buatan project ini (`kasir-api`, tabel kasir di schema `public`, `app/services/stock.py`, kiosk dan admin POS di `kiosk-web/` dan `admin-pos-web/`). Sejak migrasi di `plan.md` (keputusan #1–#12), **kasir semua cabang adalah 2m-sembako-pos** yang disalin ke `pos/` di repo ini. Bagian yang bergantung pada kasir lama ditandai **\[Tidak berlaku]** atau **\[Revisi]** di bawah; teks aslinya tetap dibiarkan supaya jejak keputusan tidak hilang.
>
> | Di dokumen ini | Sekarang |
> | --- | --- |
> | `kasir-api` / service `2m-sembako-api` sebagai API kasir | `2m-sembako-api` kini satu container Docker: FastAPI (website saja) + NestJS (API POS di `/pos-api/*`) di belakang Caddy. API kasir = **NestJS di `pos/apps/api`** |
> | Skema `public` = kasir | `public` = **website** (user `web_app`). Kasir ada di schema **`pos`** (user `pos_app`) |
> | Tabel kasir `orders`, `order_items`, `stock_movements`, `branch_stock`, `expenses`, `products` | Tabel POS (Prisma) di schema `pos`: `Sale`, `StockMovement`, stok per cabang, dan seterusnya. Nama dan kolomnya **berbeda**; kontrak data di bawah perlu dipetakan ulang saat `management-api` dibangun |
> | `app/services/stock.py`, `/admin-pos/reports/summary` | Logika stok dan laporan ada di NestJS (`pos/apps/api/src/stock`, dst.) |
> | Admin POS dengan satu akun bersama | Back office POS dengan 3 peran (Kasir, Kepala Cabang, Superadmin) dan akses per cabang |
> | Frontend kiosk dan admin POS disajikan FastAPI, lalu dipindah ke static site | Frontend POS sudah **static site** `2m-pos-web`; kiosk lama dan admin POS lama dinonaktifkan (WP-14) |
> | Supabase Free, belum jalan | Tetap satu project Supabase; paket mengikuti keputusan owner (cek status terkini) |
>
> **Yang tetap berlaku:** rencana `management-api` dari `absensi_2m` (Gaji, Aset, Laporan), skema `absensi` dan `mgmt`, aturan hitung laba, kategori BPJS/THR, cabang "Umum", gaji per periode Hijriah. Keputusan #12 di `plan.md`: sistem manajemen (gaji, aset) jadi proyek terpisah di luar plan migrasi. Saat dikerjakan, `management-api` membaca schema `pos` (bukan `public`) dengan role read-only baru, dan perubahan data kasir dikirim ke API POS.

## Ringkasan

Masalahnya bukan kekurangan fitur, tapi data yang tersebar. Kasir sudah menghitung laba per cabang, tapi gaji dan aset ada di aplikasi lain (`absensi_2m`), susut stok belum masuk hitungan, dan belum ada laporan gabungan semua cabang. Laba per divisi di modul Aset bahkan masih diketik manual.

Keputusan arah:

- Cukup **dua web service**. Aplikasi Gaji + Aset (`absensi_2m`) dijadikan `management-api`: modul laporan laba ditambahkan ke sana, bukan dibangun sebagai service baru. Kasir tetap service terpisah supaya toko tidak ikut mati bila modul manajemen bermasalah.
- Semua data di **satu project Supabase Pro**, dipisah per skema: `public` (kasir), `absensi` (Gaji + Aset), `mgmt` (jurnal dan laporan).
- Kasir tetap pemilik data stok, penjualan, dan barang masuk. Stok berdiri sendiri dan tidak lagi bergantung pada API stok pusat.
- Gaji masuk sebagai biaya per cabang lewat jurnal bulanan. Aset dihitung penyusutannya dari data keuangan aset yang sudah ada, terpisah dari fitur Alokasi Aset.
- Biaya yang tidak melekat ke satu toko (divisi Pusat/OPERASIONAL) dicatat ke cabang semu **"Umum"**, yang ikut dijumlah di laba total. Tidak ada alokasi biaya tersembunyi.
- ERPNext dicatat sebagai opsi cadangan bila nanti butuh pembukuan resmi, bukan jalur utama.

Hasil MVP: satu laporan laba per cabang dan keseluruhan, termasuk susut stok, bisa difilter per cabang dan periode. Sebagian besar datanya sudah ada di kasir, jadi MVP bisa dimulai tanpa menunggu integrasi Gaji dan Aset.

## Kondisi sekarang

| Komponen | Fungsi saat ini | Catatan |
| --- | --- | --- |
| **\[Tidak berlaku]** Kasir (kiosk self-service) + admin POS | Order, pembayaran QRIS, stok per cabang, barang masuk, opname, biaya operasional, laporan laba per cabang | Repo `2m_project`. Satu service FastAPI + SQLAlchemy + Alembic (`2m-sembako-api`) di Render Starter; juga menyajikan frontend kiosk dan admin POS. Login admin POS satu akun bersama |
| Marketing web | Info toko, gambar bisa diubah lewat admin CMS | Halaman statis; gambar di Cloudinary |
| Gaji | Estimasi gaji per periode **Hijriah** dari data absensi, jabatan dan nominal, slip PDF | Repo `absensi_2m`. FastAPI + psycopg raw SQL, migrasi `.sql` manual, di Render. Absensi ditarik harian dari API pusat lewat GitHub Actions |
| Aset (Alokasi Aset) | Data aset per divisi, dan pembagian sebagian laba bulanan (**Masehi**) untuk menutup biaya aset | Repo yang sama dengan Gaji. **Bukan penyusutan akuntansi.** Laba per divisi diinput manual |
| Stok dan sistem lama | Sebelumnya dipegang IT pusat grup | Sedang dipindah ke sistem sendiri |

Yang **sudah ada** di kasir **\[Revisi: ini daftar kasir FastAPI lama. 2m-sembako-pos sudah punya ledger stok, modal rata-rata, biaya, dan laporan sendiri; periksa kecocokannya saat Fase 0/1 dikerjakan]**:

- Ledger stok `stock_movements` (tipe `in`, `out`, `adjust`, `sale`). Semua perubahan stok lewat satu jalur (`app/services/stock.py`) dengan row lock dan `qty_after`.
- Modal per cabang dihitung rata-rata tertimbang dari harga barang masuk, lalu di-snapshot ke `order_items.cost_price` saat order dibuat.
- Tabel `expenses` untuk biaya operasional per cabang, dengan kategori bawaan (listrik, sewa, gaji staf, biaya QRIS, dan lain-lain).
- Laporan per cabang (`/admin-pos/reports/summary`): omzet, HPP, laba kotor, biaya, laba bersih, pembelian barang, arus kas, plus ekspor CSV.

Yang **sudah ada** di `absensi_2m`:

- Estimasi gaji per orang per periode Hijriah: `nominal × jumlah hadir` (harian) atau `nominal` (bulanan). Periode bisa draft atau final; selisih setelah final dicatat di `final_drift` dan dibayar sebagai koreksi periode berikutnya.
- Ringkasan gaji per divisi (`/api/wage-summary/{period}`, JSON).
- Divisi diambil dari nama departemen di data absensi pusat. Divisi bernama "OPERASIONAL" = **Pusat**; sisanya divisi toko.
- Data keuangan per aset: `tanggal_mulai`, `umur_bulan`, `harga_total`, `nilai_sisa`, divisi (`asset_divisi`). Ini cukup untuk menghitung penyusutan garis lurus.
- Akun per orang dengan permission (`gaji`, `aset`, `aset.keuangan`), guard default-deny, dan test yang gagal bila ada route tanpa guard.

Yang **belum ada**:

- Laporan gabungan semua cabang.
- Susut stok (barang hilang, rusak, selisih opname) sebagai pengurang laba.
- Gaji dan penyusutan sebagai biaya di laporan laba.
- BPJS bagian perusahaan dan THR. Sistem Gaji hanya menghitung nominal × hadir atau nominal bulanan.
- Void/retur untuk order yang sudah lunas. Order `PAID` sekarang tidak bisa dibatalkan.
- PO formal (harga pesan vs harga terima, penerimaan parsial). Yang ada baru "barang masuk".
- Laba otomatis ke modul Aset (masih input manual; tercatat di luar cakupan `absensi_2m` saat ini).

## Arsitektur target

> **\[Revisi 5 Des 2026]** Baca `kasir-api` sebagai NestJS API POS, `public` sebagai schema `pos`, dan "Kiosk / Admin POS" sebagai static site `2m-pos-web`. Marketing web kini FastAPI yang tetap dirender server (bukan static site) dan membaca produk dari POS. Susunan Render yang berlaku ada di [README](../README.md).

```mermaid
flowchart LR
  subgraph Frontend["Render Static Site"]
    K[Kiosk]
    A[Admin POS]
    M[Marketing web]
  end
  K --> KA[kasir-api<br/>2m-sembako-api]
  A --> KA
  M --> KA
  U[Owner, Super Admin, Admin] --> MA[management-api<br/>dari absensi_2m:<br/>Gaji, Aset, Laporan]
  PUSAT[API absensi pusat] -->|tarik harian<br/>GitHub Actions| ABS
  subgraph DB["Supabase Pro, 1 project"]
    PUB[(public<br/>kasir)]
    ABS[(absensi<br/>Gaji + Aset)]
    MG[(mgmt<br/>jurnal dan laporan)]
  end
  KA -->|tulis| PUB
  MA -->|baca, role read-only| PUB
  MA -->|tulis| ABS
  MA -->|tulis| MG
```

Dua web service:

- **`kasir-api`** **\[Tidak berlaku: sekarang NestJS API POS di container `2m-sembako-api`, lihat kotak revisi]** adalah service `2m-sembako-api` yang dulu. Isinya kiosk, admin POS, stok, penjualan, biaya operasional, dan API untuk marketing web. Hanya menulis ke skema `public` dan tidak membaca data gaji.
- **`management-api`** adalah aplikasi `absensi_2m` yang sekarang, ditambah modul **Laporan** (laba per cabang dan gabungan, tutup buku, jurnal). Gaji dan Aset tetap seperti sekarang. Login per orang dan permission yang sudah ada dipakai ulang; laporan mendapat permission baru, misalnya `laporan`.

Kenapa tidak dijadikan satu service saja: deploy atau job laporan yang bermasalah akan ikut mematikan kiosk di toko. Kenapa tidak tiga service: `absensi_2m` sudah punya stack yang sama (FastAPI + Supabase), auth, dan data Gaji + Aset, jadi service ketiga hanya menambah biaya dan integrasi lintas service.

Satu project Supabase, tiga skema:

- **\[Tidak berlaku: `public` kini skema website, kasir di schema `pos`]** `public` tetap jadi skema kasir. Tabelnya tidak dipindah, supaya migrasi Alembic yang ada tidak perlu diubah.
- `absensi` berisi tabel Gaji + Aset yang sekarang, dipindah dari database `absensi_2m` yang lama. Skema sendiri supaya nama tabelnya tidak bisa bentrok dengan tabel kasir. Kode `absensi_2m` memakai nama tabel tanpa skema, jadi `search_path` diatur ke `absensi, mgmt, public` saat koneksi dibuka di `get_db`.
- `mgmt` berisi jurnal, tabel pemetaan ID, dan agregat harian milik modul Laporan.
- `management-api` memakai role database yang hanya bisa `SELECT` di `public`, dan menulis di `absensi` serta `mgmt`. `kasir-api` tidak diberi akses ke `absensi` dan `mgmt`.

Karena Gaji, Aset, dan Laporan ada di aplikasi dan database yang sama, integrasinya cukup lewat query SQL.

Management **melihat** data kasir dengan membaca database langsung (stok, receipt, laba semua cabang). Sebaliknya, pekerjaan management yang **mengubah** data kasir (persetujuan PO, persetujuan pindah stok, penyesuaian stok, katalog produk, harga per cabang, daftar supplier) dikirim ke endpoint `kasir-api` dengan token service. Dengan begitu aturan stok dan harga tetap dijaga di satu tempat, yaitu kasir. Panggilan API antar service hanya untuk pekerjaan seperti ini, jumlahnya sedikit.

Modul Laporan ditulis mengikuti aturan kerja `absensi_2m`: raw SQL dengan psycopg, migrasi `.sql` aditif yang dijalankan owner, tanpa dependency runtime baru, satu tahap satu branch, dan setiap route wajib lolos `test_route_guard.py`.

Ini target, bukan kondisi sekarang. **\[Revisi: frontend POS sudah static site; yang belum adalah database absensi.]** Dulu frontend kiosk dan admin POS disajikan oleh `2m-sembako-api`, dan database absensi masih terpisah. Keduanya langkah migrasi tersendiri (lihat roadmap).

## Lapisan manajemen: kontrak data

Setiap sumber mengirim data dalam bentuk yang sama. Semua entri membawa `cabang_id`, `kategori`, `sumber`, `ref_id`, dan `periode`, supaya impor ulang tidak membuat data dobel.

| Sumber | Data yang diambil | Frekuensi | Disimpan sebagai |
| --- | --- | --- | --- |
| Kasir: penjualan | `orders` + `order_items` status `PAID` (cabang, SKU, qty, harga, `cost_price` snapshot, `paid_at`) | Harian | Agregat harian per cabang dan SKU |
| Kasir: stok | `stock_movements`: barang masuk (`in` + `unit_cost`), susut (`out`, `adjust` negatif), temuan (`adjust` positif) | Harian | Agregat harian per cabang dan SKU |
| Kasir: biaya | `expenses` per cabang, kecuali kategori gaji (lihat aturan) | Bulanan, saat tutup buku | Jurnal biaya operasional |
| Gaji (`absensi_2m`) | Estimasi gaji per divisi per periode Hijriah, status draft/final, dan `final_drift` | Per periode Hijriah; koreksi saat periode final | Jurnal biaya gaji per periode Hijriah, utuh (tidak dibagi ke bulan Masehi) |
| Aset (`absensi_2m`) | Aset beli: `harga_total`, `nilai_sisa`, `umur_bulan`, `tanggal_mulai`. Aset sewa (Tahap 9): nilai dan siklus sewa. Riwayat divisi per aset | Bulanan | Jurnal biaya penyusutan dan biaya sewa, dihitung di `management-api` |
| Input manual di management | BPJS bagian perusahaan, THR, dan biaya lain yang tidak melekat ke toko (cabang "Umum") | Bulanan | Jurnal biaya, kategori sendiri |

Prinsip skema `mgmt.journal_entries`:

- Satu tabel jurnal untuk semua biaya: `periode`, `cabang_id`, `kategori`, `jumlah`, `sumber`, `ref_id`, `dibuat_pada`.
- `ref_id` dipakai sebagai kunci idempotensi (`expense:123`, `gaji:1448-06:TOKO-A:2026-12`, `aset:2026-12:17`). Impor yang sama dua kali tidak menambah baris.
- Koreksi, retur, dan void masuk sebagai entri baru, bukan mengedit data lama.
- `periode` = bulan Masehi dalam WIB, sama dengan laporan kasir dan modul Aset.
- Cabang memakai satu tabel pemetaan (`mgmt.id_map`) untuk semua sistem: `branches.id` dan slug di kasir, nama divisi di `absensi_2m` (dari nama departemen absensi pusat). Divisi Pusat/OPERASIONAL dipetakan ke cabang semu "Umum". Tanpa pemetaan ini laporan tidak akan pernah cocok.
- SKU juga dipetakan lewat tabel yang sama bila nanti ada sistem lain yang memakai kode barang berbeda.
- Lapisan manajemen hanya menyimpan agregat, bukan baris penjualan mentah, supaya database tetap kecil dan laporan cepat.

`expenses` di kasir bisa diedit dan dihapus lewat admin POS, padahal jurnal tidak boleh diedit. Aturannya:

- Sebelum periode ditutup, biaya boleh diedit bebas di kasir. Jurnal untuk periode itu belum dibuat.
- Saat tutup buku, `management-api` mengambil snapshot `expenses` periode itu dan menulis jurnalnya.
- Bila biaya diubah setelah periode ditutup, impor berikutnya menghitung selisih terhadap jurnal yang sudah ada per `ref_id`, lalu menulis entri koreksi sebesar selisih itu.
- Bila nanti terasa membingungkan, admin POS bisa mengunci edit untuk periode yang sudah ditutup.

## Aturan hitung laba per cabang

Laba cabang dihitung dari omzet dikurangi HPP, susut stok, dan seluruh biaya yang melekat pada cabang itu. Laba keseluruhan adalah jumlah semua cabang, termasuk cabang semu "Umum".

```latex
laba_{cabang} = omzet - HPP - susut_{stok} - biaya_{gaji} - penyusutan - biaya_{operasional}

laba_{total} = \sum_{cabang} laba_{cabang}
```

Aturan pencatatan:

- **PO dan barang masuk bukan biaya.** Stok bertambah saat barang diterima. HPP baru muncul saat barang terjual, dihitung dengan rata-rata tertimbang dari harga terima (sudah berjalan di kasir).
- **HPP tidak boleh kosong.** Item dengan `cost_price` kosong sekarang dihitung sebagai HPP 0, sehingga laba terlihat lebih tinggi. Laporan menampilkan jumlahnya sebagai `missing_cost_lines`. Laporan sebuah periode baru dianggap sah bila angka ini 0.
- **Susut stok = biaya.** Barang keluar tanpa penjualan (`out`) dan selisih opname/koreksi (`adjust`) dinilai dengan modal saat kejadian: `−qty × cost_price`. Temuan stok (`adjust` positif) mengurangi susut. Supaya nilainya tidak berubah saat modal berubah, `apply_movement` perlu menyimpan `unit_cost` = `cost_price` cabang saat itu untuk tipe `out` dan `adjust`, tidak hanya untuk `in`.
- **Biaya gaji = estimasi gaji dari `absensi_2m`.** Isinya nominal × hadir (harian) atau nominal bulanan.
- **BPJS dan THR (diputuskan): disediakan tempatnya, diisi manual.** Web management menyediakan kategori biaya "BPJS" dan "THR" per cabang (termasuk "Umum"). Diinput di management, bukan di web admin kasir, karena ini data gaji. Kategori dibuat sebagai data, bukan kode, jadi bila tidak terpakai cukup dinonaktifkan tanpa mengubah program. THR dicatat di bulan dibayarkan.
- **Gaji tetap per periode Hijriah (diputuskan).** Gaji satu periode Hijriah dicatat utuh, tidak dipecah. Periode itu masuk ke laporan **bulan Masehi saat gajian terjadi** (`end_date + 1 hari`). Penjualan, stok, biaya operasional, dan modul Aset tetap memakai bulan Masehi. Karena bulan Hijriah 29–30 hari, sesekali ada bulan Masehi yang kebagian dua kali gajian atau tidak sama sekali; laporan menandai bulan seperti itu.
- **Gaji draft dulu, koreksi saat final.** Periode Hijriah bisa belum final saat bulan laporan ditutup. Saat tutup buku, jurnal memakai estimasi draft. Saat periode final, selisihnya ditulis sebagai entri koreksi. `final_drift` (selisih setelah final) juga masuk sebagai entri koreksi di bulan tempat koreksi itu dibayar.
- **Gaji hanya dari satu sumber.** Setelah Gaji terhubung, kategori "Gaji staf" di `expenses` tidak ikut diimpor dan dihapus dari daftar kategori bawaan admin POS. Sebelum itu, kategori tersebut tetap dipakai sebagai input sementara. Orang yang ada di `excluded_actor` (tidak digaji lewat `absensi_2m`) harus dicatat manual bila memang dibayar.
- **Penyusutan dihitung di `management-api`, bukan diambil dari Alokasi Aset.** Alokasi Aset adalah keputusan membagi laba untuk menabung/menutup biaya aset, bukan biaya. Penyusutan garis lurus per aset beli: `(harga_total − nilai_sisa) / umur_bulan` per bulan, mulai bulan `tanggal_mulai`, selama `umur_bulan`, dibebankan ke cabang sesuai divisi aset. Aset yang data keuangannya belum lengkap tidak disusutkan dan muncul sebagai peringatan.
- **Sewa dari modul Aset (diputuskan).** Sewa (kontrakan, ruko) dicatat sebagai aset sewa di modul Aset (Tahap 9 `absensi_2m`). Fitur sewa di sana adalah *tabungan* untuk pembayaran berikutnya, jadi biayanya untuk laporan laba dihitung terpisah di `management-api`: nilai sewa dibagi rata per bulan sepanjang siklusnya (sewa tahunan Rp12 juta = Rp1 juta per bulan), dibebankan ke cabang sesuai divisi aset. Kategori "Sewa" di web admin kasir dihapus dari daftar bawaan supaya sewa tidak tercatat dua kali.
- **Riwayat divisi aset (diputuskan).** Divisi aset disimpan dengan bulan efektif ("mulai bulan X, aset ini di divisi Y"), append-only seperti nominal gaji di `employee_wage`. Penyusutan dan sewa tiap bulan dibebankan ke divisi yang berlaku di bulan itu. Ini perubahan di modul Aset (`asset_divisi`).
- **Pembayaran ke supplier** (termasuk beli tempo) adalah arus kas, bukan laba. Laporan kasir sudah memisahkan `pembelian` dan `kas_bersih` dari laba.
- **Retur dan void** dicatat sebagai entri koreksi. Fiturnya belum ada di kasir dan perlu dibangun (Fase 3).
- **Biaya Pusat ke "Umum" (diputuskan).** Gaji divisi Pusat/OPERASIONAL, admin operasional, penyusutan dan sewa aset Pusat, dan biaya lain yang tidak terikat ke cabang mana pun (manajer, gudang, driver bersama) dicatat ke cabang semu "Umum". Tidak dibagi ke toko. "Umum" diperlakukan seperti cabang: punya `cabang_id` sendiri, tampil sebagai baris di laporan (lazimnya laba negatif karena tanpa omzet), dan ikut dijumlah di laba total. Rumus `laba_total = Σ laba_cabang` tetap berlaku.

Hubungan dengan modul Alokasi Aset:

- Modul Aset butuh "laba sebelum alokasi aset" per divisi toko, yang sekarang diketik manual. Karena modul Laporan dan modul Aset ada di aplikasi yang sama, angka ini nanti bisa diisi otomatis dari laporan laba.
- Angka yang dikirim harus `laba_cabang + penyusutan + biaya_sewa`, bukan `laba_cabang`. Kalau laba yang sudah dikurangi penyusutan dan sewa dipakai lagi untuk mengalokasikan dana penutup aset dan tabungan sewa, biayanya terpotong dua kali.
- Laba cabang semu "Umum" tidak dikirim, karena modul Aset tidak memberi laba ke Pusat. Konsekuensinya, laba per divisi toko di modul Aset lebih besar dari laba total perusahaan sebesar beban "Umum". Ini perlu disadari owner saat mengatur besar pool.

## Infrastruktur dan biaya

Total sekitar **$39/bulan**: dua web service $14 dan satu project Supabase Pro $25 (harga per 1 Desember 2026, cek ulang di halaman resmi). Ini sudah termasuk Gaji + Aset, jadi biaya service dan database `absensi_2m` yang lama hilang setelah digabung.

| Komponen | Pilihan | Biaya | Catatan |
| --- | --- | --- | --- |
| `kasir-api` **\[Revisi: kini container gabungan website + API POS]** | Render web service Starter, 512 MB RAM, 0,5 CPU | $7/bulan | Service `2m-sembako-api`; terukur ±205 MB (WP-03), jadi masih muat |
| `management-api` | Render web service Starter | $7/bulan | Service `absensi_2m`. Naik ke Standard (2 GB, $25/bulan) hanya bila kena OOM, misalnya saat ZIP slip gaji dan tutup buku berjalan bersamaan |
| Frontend POS (kasir, back office, kiosk) | Render Static Site `2m-pos-web` | $0 | **\[Sudah dikerjakan WP-03.]** Marketing web tidak jadi static site: tetap di `2m-sembako-api` supaya SEO dirender server |
| Database | Supabase Pro, **satu project** | $25/bulan | 8 GB, backup harian 7 hari, tanpa pause. Harga sudah termasuk project pertama; project tambahan mulai $10/bulan, karena itu semua skema ditaruh di satu project |
| Penarikan absensi | GitHub Actions | $0 | Sudah berjalan; tidak membebani web service |
| Gambar | Cloudinary | Paket gratis dulu | Pantau kuota kredit di dashboard |

Supabase Free tidak dianjurkan untuk data keuangan dan gaji: tanpa backup otomatis, project dijeda setelah 1 minggu tidak aktif, dan batas 500 MB. Bila tetap memakai Free, wajib `pg_dump` terjadwal tiap malam ke storage terpisah, dan restore diuji sebulan sekali.

Render dan Supabase ditaruh di region Singapore yang sama. Kedua service memakai Supabase Session Pooler (port 5432), seperti yang sudah dipakai kasir sekarang, karena koneksi langsung ke Supabase hanya lewat IPv6 dan tidak bisa diakses dari Render. `absensi_2m` memakai `pg_advisory_xact_lock` untuk finalisasi alokasi; perilakunya di pooler perlu diuji saat pindah (di session mode semestinya aman).

Sumber: [Render compute plans](https://render.com/docs/compute-plans), [Render pricing](https://render.com/pricing), [Supabase pricing](https://supabase.com/pricing).

## Roadmap bertahap

```mermaid
flowchart LR
  P[Pindah DB absensi<br/>minggu ini] --> F0
  F0[Fase 0<br/>Rapikan data kasir] --> F1[Fase 1<br/>Laporan laba lengkap<br/>dari data kasir]
  F1 --> G1{Gate 1}
  G1 --> F2[Fase 2<br/>absensi_2m jadi<br/>management-api]
  F2 --> F3[Fase 3<br/>Void/retur, PO,<br/>mode offline]
  F3 --> G2{Gate 2}
  G2 --> F4[Fase 4<br/>Rollout semua cabang]
```

**Langkah minggu ini: pindah database Gaji + Aset** (target selesai Jumat 4 Des 2026, sebelum gajian Kamis 10 Des)

Kasir belum jalan (masih menunggu QRIS), jadi sekarang waktu paling aman untuk menyatukan database. Dikerjakan sebagai satu tahap/branch di repo `absensi_2m`.

1. Naikkan project Supabase kasir dari Free ke Pro **sebelum** data gaji masuk, supaya ada backup harian. Region sudah Singapore. Bila database absensi lama ada di region lain, perpindahan ini sekaligus memindahkannya ke Singapore.
2. `pg_dump` database absensi lama dan simpan file dump-nya di luar Supabase.
3. Restore ke skema `absensi` di project kasir.
4. Atur `search_path` ke `absensi, mgmt, public` di `get_db` dan di `pull_job.py`.
5. Ganti `DATABASE_URL` di service Render `absensi_2m` **dan** di secret GitHub Actions yang dipakai penarikan absensi harian. Kalau secret ini terlewat, job harian tetap menulis ke database lama.
6. Uji: login, daftar periode dan estimasi gaji, slip PDF dan ZIP, satu kali penarikan absensi, ringkasan Aset, dan pratinjau alokasi (dry-run, termasuk `pg_advisory_xact_lock` lewat pooler).
7. Database lama tidak dihapus sampai gajian 10 Des selesai dan periodenya final. Bila ada masalah sebelum itu, kembalikan `DATABASE_URL` ke database lama. Perubahan yang terjadi di database baru sejak pindah harus diulang manual, jadi selama masa uji jangan ada input nominal atau finalisasi kecuali perlu.

**Fase 0: Rapikan data kasir** (di repo kasir, tanpa service baru) **\[Revisi: butir di bawah merujuk kasir FastAPI lama; sebagian sudah ada di 2m-sembako-pos. Cek ulang terhadap `pos/` sebelum dikerjakan, jangan diterapkan ke `app/` lama.]**

- Isi `cost_price` untuk semua produk aktif di semua cabang.
- Wajibkan SKU untuk produk yang dijual (`products.sku` sekarang boleh kosong).
- Simpan `unit_cost` pada movement `out` dan `adjust`.
- Tegakkan `stock_movements` sebagai append-only di level database (cabut hak `UPDATE`/`DELETE` dari role aplikasi, atau pakai trigger). Sekarang aturan ini baru dijaga lewat kode.
- Hapus "Gaji staf" dan "Sewa" dari kategori biaya bawaan admin POS, karena gaji dan sewa datang dari modul Gaji dan Aset.

**Fase 1: Laporan laba lengkap dari data kasir** (masih di admin POS) **\[Revisi: "admin POS" = back office 2m-sembako-pos]**

- Tambahkan susut stok ke laporan per cabang.
- Tambahkan laporan gabungan semua cabang, dengan filter cabang dan periode.

Gate 1: untuk satu cabang selama satu bulan penuh, laba dari laporan cocok dengan hitungan manual, dan `missing_cost_lines` = 0.

**Fase 2: `absensi_2m` jadi `management-api`** (di repo `absensi_2m`, beberapa tahap/branch)

- Buat skema `mgmt`, role database `management-api` (baca `public`, tulis `absensi` + `mgmt`), dan tabel pemetaan cabang ↔ divisi (termasuk Pusat dan admin operasional → "Umum").
- Tambah modul Laporan dengan permission baru `laporan`: laporan laba per cabang dan gabungan, tutup buku bulanan, jurnal.
- Riwayat divisi aset dengan bulan efektif di modul Aset.
- Pindahkan pekerjaan super admin dari admin POS ke management: lihat semua cabang (stok, receipt, laba) dan kelola katalog produk lewat endpoint `kasir-api`.
- Input biaya manual di management: kategori "BPJS", "THR", dan biaya cabang "Umum". Kategori disimpan sebagai data dan bisa dinonaktifkan.
- Isi jurnal bulanan: `expenses` kasir (dengan aturan tutup buku), gaji per periode Hijriah di bulan gajian (draft lalu koreksi), penyusutan, biaya sewa dari aset sewa (setelah Tahap 9 `absensi_2m`), dan input manual.
- Laporan yang memuat gaji hanya tampil di `management-api` dengan permission `gaji` atau `laporan`, bukan di admin POS yang masih satu akun bersama.
- Pindahkan frontend kasir ke Render Static Site.
- Opsional: isi otomatis "laba sebelum alokasi aset" per divisi toko di modul Aset dari laporan laba.

**Fase 3: Void/retur, PO, dan mode offline di kasir** **\[Revisi: 2m-sembako-pos sudah punya akun per peran dan cabang, PO, pindah stok, harga per cabang, dan kiosk offline (WP-06). Butir yang belum ada di `pos/` tetap berlaku sebagai pekerjaan nanti; yang sudah ada tidak dibangun ulang di FastAPI.]**

- **Akun per cabang di web admin:** satu akun per kepala cabang, hanya bisa membuka cabangnya sendiri, menggantikan akun bersama sekarang. Memakai ulang pola login `absensi_2m`. Ini harus ada sebelum PO, supaya tercatat cabang mana yang mengajukan dan menerima barang.
- Void/retur untuk order `PAID`: entri koreksi penjualan dan movement stok balik.
- **PO dengan persetujuan pusat (diputuskan):**
  1. **Ajuan.** Kepala cabang membuat PO di web admin: barang apa saja, jumlah yang diajukan, supplier usulan, dan **perkiraan harga beli** per barang. Dari perkiraan ini pusat melihat berapa uang yang akan disetujui. PO bisa ditandai **mendesak**; PO mendesak langsung mengirim notifikasi ke pusat (Telegram, seperti notifikasi penarikan absensi yang sudah ada).
  2. **Persetujuan.** Pusat menyetujui di web management dan menentukan jumlah yang disetujui per barang (boleh lebih kecil dari ajuan), atau menolak dengan alasan. Pusat juga boleh **mengganti supplier** usulan cabang. Kalau supplier diganti, perkiraan harga beli ikut diperbarui oleh pusat, supaya total yang disetujui sesuai supplier baru. Supplier dan harga usulan cabang tetap tersimpan di riwayat.
  3. **Menunggu barang.** PO yang disetujui muncul di daftar tunggu cabang.
  4. **Penerimaan, boleh bertahap.** Setiap kali barang datang, kepala cabang mencatat satu penerimaan: jumlah datang, jumlah baik, jumlah rusak, dan **harga beli sebenarnya** dari nota supplier per barang. Harga dari nota inilah yang menjadi modal (bukan perkiraan), dan selisihnya terhadap perkiraan disetujui terlihat di laporan management. Satu PO bisa punya beberapa penerimaan (hari ini 7, minggu depan 3). PO selesai bila semua barang yang disetujui sudah diterima, atau ditutup lebih awal dengan alasan (misalnya supplier kehabisan barang).
  5. **Barang rusak, dua pilihan per penerimaan:**
     - **Dikembalikan ke supplier.** Dicatat sebagai retur ke supplier lengkap dengan jumlah, alasan, dan tanggal. Tidak masuk stok dan tidak dibayar. Bila supplier mengirim pengganti, pengganti itu dicatat sebagai penerimaan berikutnya di PO yang sama.
     - **Diterima rusak.** Tetap dibayar ke supplier, tidak masuk stok yang bisa dijual, dan nilainya dicatat sebagai susut cabang itu.
  6. **Stok.** Hanya jumlah baik yang masuk stok, lewat jalur stok yang sama (`stock_in`), jadi modal rata-rata dan ledger tidak berubah caranya.

  Jumlah ajuan, jumlah disetujui, setiap penerimaan, barang rusak dan nasibnya (dikembalikan atau diterima rusak), supplier, siapa, dan kapan disimpan semua, tidak ditimpa, supaya riwayatnya jelas. Dari data ini nanti bisa dilihat, misalnya, supplier mana yang paling sering mengirim barang rusak.

  Daftar supplier disimpan sebagai data tersendiri, dikelola pusat dari management.

  **Barang masuk: lewat PO, penyesuaian stok hanya oleh pusat (diputuskan 4 Des, mengikuti 2m-sembako-pos).** Barang dari supplier masuk lewat PO. Kepala cabang tidak bisa menambah stok sendiri di luar PO. Perubahan stok di luar PO (penyesuaian manual, penyesuaian massal, import stok dari Excel, dan finalisasi opname) hanya boleh dilakukan pusat (Superadmin), dengan alasan, dan tercatat di audit log. Kepala cabang dan kasir hanya mengisi hitungan opname. Di kasir FastAPI sekarang, form "barang masuk" (`POST /stock/in`) dan stok awal saat produk ditambahkan (`initial_qty`) dipindah menjadi hak pusat saja. Data PO milik kasir (skema `public`). Persetujuan dari management dikirim lewat endpoint `kasir-api` dengan token service, bukan dengan menulis langsung ke database, karena role `management-api` hanya bisa membaca skema kasir.
- **Pindah stok antar cabang (diputuskan 4 Des):**
  1. **Ajuan.** Cabang yang butuh barang mengajukan pindah stok dan memilih sendiri cabang asalnya, seperti di 2m-sembako-pos. Langkah "pusat menunjuk cabang pengirim" dihapus.
  2. **Persetujuan.** Pusat menyetujui atau menolak dengan alasan. Persetujuan **tidak** langsung mengurangi stok cabang pengirim.
  3. **Konfirmasi pengirim.** Cabang pengirim mengonfirmasi, lalu mencatat barang yang dikirim; stoknya baru berkurang saat itu. Bila stok fisiknya kurang, cabang pengirim boleh mengonfirmasi **jumlah lebih kecil** dengan alasan (misalnya "hanya bisa kirim 6, stok fisik kurang"), atau menolak dengan alasan.
  4. **Penerimaan.** Cabang penerima mencatat jumlah aktual yang diterima; stoknya bertambah. Selisih (misalnya rusak di jalan) dicatat dengan alasan dan menjadi susut.

  Pindah stok **hanya lewat alur ini**. "PO antar cabang" (jalur kedua di 2m-sembako-pos yang memindah stok tanpa konfirmasi pengirim) tidak dipakai. Setiap langkah tercatat siapa dan kapan, jadi selalu jelas posisi barang: diajukan, disetujui, dikirim, atau diterima. Barang dinilai dengan modal cabang pengirim, lalu digabung ke modal rata-rata cabang penerima. Pindah stok bukan penjualan dan bukan susut, jadi tidak mengubah laba gabungan; laba per cabang tetap benar karena modalnya ikut pindah. Perlu tipe movement baru (`transfer_out`, `transfer_in`).
- **Harga jual per cabang (diputuskan 4 Des, mengikuti 2m-sembako-pos):** ada harga standar pusat, dan harga khusus per cabang bila perlu (kosong berarti ikut harga standar). Harga khusus cabang diatur pusat (Superadmin) dari management, bukan oleh kepala cabang.
- **Mode offline sebagai cadangan (diputuskan perlu):** saat internet mati, staf tetap bisa mencatat penjualan tunai di perangkat. Transaksi disimpan di perangkat dan dikirim otomatis saat internet kembali, memakai kunci unik per transaksi supaya tidak tercatat dua kali. QRIS tidak bisa offline. Stok dipotong saat transaksi terkirim ke server, sehingga stok bisa minus sementara; ini sudah diizinkan (`branch_stock.qty` boleh negatif).

Gate 2: selama dua minggu di cabang percontohan, stok akhir sistem cocok dengan opname, rekonsiliasi kas harian (QRIS masuk + tunai vs omzet) cocok, dan satu uji putus internet berhasil tanpa transaksi dobel atau hilang.

**Fase 4: Rollout ke semua cabang.**

Tanggal belum ditetapkan; urutannya yang mengikat.

## Risiko dan keputusan terbuka

Risiko terbesar adalah laba yang terlihat lebih tinggi dari kenyataan (HPP kosong, susut tidak tercatat, BPJS/THR belum ada) atau biaya terhitung dua kali (gaji, sewa, aset), kasir ikut terganggu oleh beban modul manajemen, dan kehilangan data keuangan tanpa backup.

| Risiko | Mitigasi |
| --- | --- |
| Laba terlalu tinggi karena HPP kosong dihitung 0 | Fase 0 isi `cost_price`; laporan tidak sah bila `missing_cost_lines` > 0 |
| Susut stok tidak masuk laba | Susut jadi komponen rumus; `unit_cost` disimpan pada `out`/`adjust` |
| Laba terlalu tinggi karena BPJS dan THR tidak tercatat | Kategori BPJS dan THR disediakan di management, diisi manual |
| Gaji terhitung dua kali (`expenses` "Gaji staf" + `absensi_2m`) | Kategori "Gaji staf" dihapus dari admin POS dan tidak ikut diimpor |
| Biaya aset terpotong dua kali (penyusutan + Alokasi Aset) | Alokasi Aset diperlakukan sebagai pembagian laba, bukan biaya; laba yang dikirim ke modul Aset = laba + penyusutan + sewa |
| Sewa terhitung dua kali (`expenses` "Sewa" + aset sewa) | Sewa hanya dari modul Aset; kategori "Sewa" dihapus dari admin POS |
| Biaya sewa belum masuk laba sampai Tahap 9 `absensi_2m` jadi | Selama itu laporan diberi keterangan "belum termasuk sewa" |
| Divisi di absensi tidak cocok dengan cabang kasir | Tabel pemetaan `mgmt.id_map`; divisi tanpa pemetaan menggagalkan tutup buku, bukan diabaikan diam-diam |
| Gaji bergantung pada API absensi pusat milik grup | Cek konsistensi dan notifikasi Telegram sudah ada di `pull_job.py`; laporan manajemen menandai bulan yang periode gajinya masih draft |
| Biaya berubah setelah periode ditutup | Snapshot saat tutup buku; perubahan setelahnya jadi entri koreksi |
| Job laporan atau deploy modul manajemen menjatuhkan kasir | Dua web service terpisah; `management-api` hanya baca di skema kasir |
| Gaji, Aset, dan Laporan ikut mati bersama bila `management-api` bermasalah | Diterima: ketiganya alat internal back-office, bukan operasional toko. Penarikan absensi tetap jalan di GitHub Actions |
| `management-api` kehabisan RAM (512 MB) saat ZIP slip gaji dan tutup buku berjalan bersamaan | Pantau metrik memori Render; naik ke Standard hanya bila perlu |
| Data Gaji + Aset rusak atau hilang saat pindah database | File dump disimpan di luar Supabase; DB lama tidak dihapus sampai gajian 10 Des selesai; target pindah 4 Des supaya ada waktu kembali |
| Penarikan absensi harian tetap menulis ke database lama | Ganti `DATABASE_URL` di secret GitHub Actions bersamaan dengan Render |
| Data hilang di Supabase Free | Project kasir masih Free; naik ke Pro sebelum data gaji dipindah |
| Ledger stok diubah langsung | Append-only ditegakkan di level database |
| Internet toko putus saat transaksi | Mode offline untuk penjualan tunai (Fase 3) |
| Transaksi offline terkirim dua kali atau hilang | Kunci unik per transaksi; uji putus internet jadi syarat Gate 2 |
| Data gaji terlihat oleh role yang salah | Pakai pola permission `absensi_2m`; laporan yang memuat gaji hanya untuk permission `gaji`. Web admin kasir tidak menampilkan data gaji sama sekali; akun per cabang hanya melihat cabangnya sendiri |
| Kepemilikan data SKU, harga, dan kontrak supplier dari sistem lama | Cek status kepemilikan dan kewajiban konsolidasi ke grup; persetujuan owner 2M |

Keputusan yang sudah diambil:

- [x] Dua web service: kasir dan `management-api` (dari `absensi_2m`), satu project Supabase Pro.
- [x] Gaji tetap per periode Hijriah, masuk ke laporan bulan Masehi saat gajian.
- [x] BPJS dan THR: kategori disediakan di management, diisi manual, bisa dinonaktifkan.
- [x] Biaya Pusat dan admin operasional masuk ke cabang "Umum", tidak dibagi ke toko.
- [x] Sewa dicatat di modul Aset.
- [x] Divisi aset disimpan dengan riwayat.
- [x] Kasir masih Supabase Free dan belum jalan (menunggu QRIS); naik ke Pro sebelum data gaji pindah.
- [x] Database Gaji + Aset dipindah minggu ini, sebelum gajian 10 Des 2026.
- [x] PO formal diperlukan.
- [x] Laporan untuk internal dulu, bukan pembukuan pajak.
- [x] Mode offline diperlukan sebagai cadangan.
- [x] Project Supabase kasir di region Singapore.
- [x] PO diajukan kepala cabang, disetujui di management, jumlah aktual dicatat di cabang saat barang datang.
- [x] Harga jual diatur per cabang oleh cabangnya masing-masing; management hanya melihat.
- [x] Web admin dipakai kepala cabang, satu akun per cabang, dan hanya bisa membuka cabangnya sendiri.
- [x] Kasir hanya memakai tampilan order dan cetak struk di kiosk, tanpa akun web admin.
- [x] Super admin pindah ke web management. Pekerjaan yang berlaku untuk semua cabang (katalog produk, persetujuan PO, laporan semua cabang) ada di management.
- [x] Barang masuk lewat PO; perubahan stok di luar PO (penyesuaian, import Excel, finalisasi opname) hanya oleh pusat, dengan alasan dan audit log (mengikuti 2m-sembako-pos, 4 Des).
- [x] Pindah stok antar cabang: cabang penerima mengajukan dan memilih cabang asal, pusat menyetujui, cabang pengirim mengonfirmasi lalu mengirim (4 Des; langkah pusat menunjuk pengirim dihapus).
- [x] "PO antar cabang" tidak dipakai; pindah stok hanya lewat satu alur.
- [x] Harga jual per cabang diatur pusat: harga standar plus harga khusus cabang (mengikuti 2m-sembako-pos, 4 Des).
- [x] PO: pusat menentukan jumlah yang disetujui, barang boleh datang bertahap, supplier dicatat, ada tanda mendesak dengan notifikasi.
- [x] Barang rusak di PO: bisa dikembalikan ke supplier (retur, tidak dibayar) atau diterima rusak (dibayar, jadi susut), dua-duanya tercatat lengkap.
- [x] Harga beli di PO: perkiraan diisi saat mengajukan, dikoreksi dengan harga nota saat barang datang; harga nota yang menjadi modal.
- [x] Supplier di PO: cabang mengusulkan, pusat boleh mengganti saat menyetujui, dan perkiraan harga ikut diperbarui.
- [x] Pindah stok: cabang pengirim boleh mengonfirmasi jumlah lebih kecil, atau menolak, dengan alasan.
- [x] Koreksi stok dan opname, retur, dan biaya operasional cabang tetap di web admin.

Semua pertanyaan terbuka sudah dijawab. Penjelasan bahasa sehari-hari dan jawabannya ada di [catatan pertanyaan terbuka](catatan-pertanyaan-terbuka.md).

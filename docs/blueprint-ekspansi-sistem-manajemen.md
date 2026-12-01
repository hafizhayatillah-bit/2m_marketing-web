# Blueprint Ekspansi Sistem Manajemen 2M Sembako

Dec 1, 2026 · @Hafizh · Revisi 4: dua web service, `absensi_2m` dijadikan `management-api`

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
| Kasir (kiosk self-service) + admin POS | Order, pembayaran QRIS, stok per cabang, barang masuk, opname, biaya operasional, laporan laba per cabang | Repo `2m_project`. Satu service FastAPI + SQLAlchemy + Alembic (`2m-sembako-api`) di Render Starter; juga menyajikan frontend kiosk dan admin POS. Login admin POS satu akun bersama |
| Marketing web | Info toko, gambar bisa diubah lewat admin CMS | Halaman statis; gambar di Cloudinary |
| Gaji | Estimasi gaji per periode **Hijriah** dari data absensi, jabatan dan nominal, slip PDF | Repo `absensi_2m`. FastAPI + psycopg raw SQL, migrasi `.sql` manual, di Render. Absensi ditarik harian dari API pusat lewat GitHub Actions |
| Aset (Alokasi Aset) | Data aset per divisi, dan pembagian sebagian laba bulanan (**Masehi**) untuk menutup biaya aset | Repo yang sama dengan Gaji. **Bukan penyusutan akuntansi.** Laba per divisi diinput manual |
| Stok dan sistem lama | Sebelumnya dipegang IT pusat grup | Sedang dipindah ke sistem sendiri |

Yang **sudah ada** di kasir:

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

- **`kasir-api`** adalah service `2m-sembako-api` yang sekarang. Isinya kiosk, admin POS, stok, penjualan, biaya operasional, dan API untuk marketing web. Hanya menulis ke skema `public` dan tidak membaca data gaji.
- **`management-api`** adalah aplikasi `absensi_2m` yang sekarang, ditambah modul **Laporan** (laba per cabang dan gabungan, tutup buku, jurnal). Gaji dan Aset tetap seperti sekarang. Login per orang dan permission yang sudah ada dipakai ulang; laporan mendapat permission baru, misalnya `laporan`.

Kenapa tidak dijadikan satu service saja: deploy atau job laporan yang bermasalah akan ikut mematikan kiosk di toko. Kenapa tidak tiga service: `absensi_2m` sudah punya stack yang sama (FastAPI + Supabase), auth, dan data Gaji + Aset, jadi service ketiga hanya menambah biaya dan integrasi lintas service.

Satu project Supabase, tiga skema:

- `public` tetap jadi skema kasir. Tabelnya tidak dipindah, supaya migrasi Alembic yang ada tidak perlu diubah.
- `absensi` berisi tabel Gaji + Aset yang sekarang, dipindah dari database `absensi_2m` yang lama. Skema sendiri supaya nama tabelnya tidak bisa bentrok dengan tabel kasir. Kode `absensi_2m` memakai nama tabel tanpa skema, jadi `search_path` diatur ke `absensi, mgmt, public` saat koneksi dibuka di `get_db`.
- `mgmt` berisi jurnal, tabel pemetaan ID, dan agregat harian milik modul Laporan.
- `management-api` memakai role database yang hanya bisa `SELECT` di `public`, dan menulis di `absensi` serta `mgmt`. `kasir-api` tidak diberi akses ke `absensi` dan `mgmt`.

Karena Gaji, Aset, dan Laporan ada di aplikasi dan database yang sama, integrasinya cukup lewat query SQL. Tidak perlu akun service, view lintas project, atau API antar service.

Modul Laporan ditulis mengikuti aturan kerja `absensi_2m`: raw SQL dengan psycopg, migrasi `.sql` aditif yang dijalankan owner, tanpa dependency runtime baru, satu tahap satu branch, dan setiap route wajib lolos `test_route_guard.py`.

Ini target, bukan kondisi sekarang. Sekarang frontend kiosk dan admin POS masih disajikan oleh `2m-sembako-api`, dan database absensi masih terpisah. Keduanya langkah migrasi tersendiri (lihat roadmap).

## Lapisan manajemen: kontrak data

Setiap sumber mengirim data dalam bentuk yang sama. Semua entri membawa `cabang_id`, `kategori`, `sumber`, `ref_id`, dan `periode`, supaya impor ulang tidak membuat data dobel.

| Sumber | Data yang diambil | Frekuensi | Disimpan sebagai |
| --- | --- | --- | --- |
| Kasir: penjualan | `orders` + `order_items` status `PAID` (cabang, SKU, qty, harga, `cost_price` snapshot, `paid_at`) | Harian | Agregat harian per cabang dan SKU |
| Kasir: stok | `stock_movements`: barang masuk (`in` + `unit_cost`), susut (`out`, `adjust` negatif), temuan (`adjust` positif) | Harian | Agregat harian per cabang dan SKU |
| Kasir: biaya | `expenses` per cabang, kecuali kategori gaji (lihat aturan) | Bulanan, saat tutup buku | Jurnal biaya operasional |
| Gaji (`absensi_2m`) | Estimasi gaji per divisi per periode Hijriah, status draft/final, dan `final_drift` | Bulanan, saat tutup buku; koreksi saat periode final | Jurnal biaya gaji, dibagi ke bulan Masehi |
| Aset (`absensi_2m`) | `harga_total`, `nilai_sisa`, `umur_bulan`, `tanggal_mulai`, divisi per aset | Bulanan | Jurnal biaya penyusutan, dihitung di `management-api` |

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
- **Biaya gaji = estimasi gaji dari `absensi_2m`.** Sekarang isinya hanya nominal × hadir (harian) atau nominal bulanan. BPJS bagian perusahaan dan THR belum ada di sistem mana pun; sampai diputuskan, keduanya dicatat manual sebagai biaya di kasir dengan kategori sendiri (lihat keputusan terbuka).
- **Gaji Hijriah dibagi ke bulan Masehi.** Periode gaji mengikuti bulan Hijriah, sedangkan laporan laba dan modul Aset memakai bulan Masehi. Gaji satu periode dibagi ke bulan Masehi secara pro-rata jumlah hari periode yang jatuh di bulan itu. Untuk gaji harian, pembagian bisa lebih tepat memakai tanggal hadir, tapi itu butuh akses ke data absensi per hari; pro-rata hari cukup untuk MVP.
- **Gaji draft dulu, koreksi saat final.** Periode Hijriah bisa belum final saat bulan Masehi ditutup. Saat tutup buku, jurnal memakai estimasi draft. Saat periode final, selisihnya ditulis sebagai entri koreksi. `final_drift` (selisih setelah final) juga masuk sebagai entri koreksi di bulan tempat koreksi itu dibayar.
- **Gaji hanya dari satu sumber.** Setelah Gaji terhubung, kategori "Gaji staf" di `expenses` tidak ikut diimpor dan dihapus dari daftar kategori bawaan admin POS. Sebelum itu, kategori tersebut tetap dipakai sebagai input sementara. Orang yang ada di `excluded_actor` (tidak digaji lewat `absensi_2m`) harus dicatat manual bila memang dibayar.
- **Penyusutan dihitung di `management-api`, bukan diambil dari Alokasi Aset.** Alokasi Aset adalah keputusan membagi laba untuk menabung/menutup biaya aset, bukan biaya. Penyusutan garis lurus per aset beli: `(harga_total − nilai_sisa) / umur_bulan` per bulan, mulai bulan `tanggal_mulai`, selama `umur_bulan`, dibebankan ke cabang sesuai divisi aset. Aset yang data keuangannya belum lengkap tidak disusutkan dan muncul sebagai peringatan.
- **Aset sewa bukan penyusutan.** Biaya sewa (misalnya kontrakan) masuk ke biaya operasional, satu kali saja: lewat `expenses` kategori "Sewa" di kasir, atau dari data sewa di modul Aset (Tahap 9 `absensi_2m`), bukan keduanya.
- **Aset pindah cabang.** Modul Aset menyimpan satu divisi per aset tanpa riwayat. Untuk sementara penyusutan bulan berjalan mengikuti divisi aset saat tutup buku. Kalau perlu lebih tepat, divisi aset harus disimpan dengan bulan efektif (pola append-only yang sudah dipakai di `absensi_2m`).
- **Pembayaran ke supplier** (termasuk beli tempo) adalah arus kas, bukan laba. Laporan kasir sudah memisahkan `pembelian` dan `kas_bersih` dari laba.
- **Retur dan void** dicatat sebagai entri koreksi. Fiturnya belum ada di kasir dan perlu dibangun (Fase 3).
- **Biaya Pusat ke "Umum".** Gaji divisi Pusat/OPERASIONAL, penyusutan aset Pusat, dan biaya lintas cabang lain (manajer, gudang, driver bersama) dicatat ke cabang semu "Umum". "Umum" diperlakukan seperti cabang: punya `cabang_id` sendiri, tampil sebagai baris di laporan (lazimnya laba negatif karena tanpa omzet), dan ikut dijumlah di laba total. Rumus `laba_total = Σ laba_cabang` tetap berlaku.

Hubungan dengan modul Alokasi Aset:

- Modul Aset butuh "laba sebelum alokasi aset" per divisi toko, yang sekarang diketik manual. Karena modul Laporan dan modul Aset ada di aplikasi yang sama, angka ini nanti bisa diisi otomatis dari laporan laba.
- Angka yang dikirim harus `laba_cabang + penyusutan`, bukan `laba_cabang`. Kalau laba yang sudah dikurangi penyusutan dipakai untuk mengalokasikan dana penutup aset, biaya aset terpotong dua kali.
- Laba cabang semu "Umum" tidak dikirim, karena modul Aset tidak memberi laba ke Pusat. Konsekuensinya, laba per divisi toko di modul Aset lebih besar dari laba total perusahaan sebesar beban "Umum". Ini perlu disadari owner saat mengatur besar pool.

## Infrastruktur dan biaya

Total sekitar **$39/bulan**: dua web service $14 dan satu project Supabase Pro $25 (harga per 1 Desember 2026, cek ulang di halaman resmi). Ini sudah termasuk Gaji + Aset, jadi biaya service dan database `absensi_2m` yang lama hilang setelah digabung.

| Komponen | Pilihan | Biaya | Catatan |
| --- | --- | --- | --- |
| `kasir-api` | Render web service Starter, 512 MB RAM, 0,5 CPU | $7/bulan | Service `2m-sembako-api` yang sekarang; jarang di-deploy |
| `management-api` | Render web service Starter | $7/bulan | Service `absensi_2m`. Naik ke Standard (2 GB, $25/bulan) hanya bila kena OOM, misalnya saat ZIP slip gaji dan tutup buku berjalan bersamaan |
| Frontend kiosk, admin POS, marketing | Render Static Site | $0 | Gratis dengan CDN; perlu dipindah dari `2m-sembako-api` |
| Database | Supabase Pro, **satu project** | $25/bulan | 8 GB, backup harian 7 hari, tanpa pause. Harga sudah termasuk project pertama; project tambahan mulai $10/bulan, karena itu semua skema ditaruh di satu project |
| Penarikan absensi | GitHub Actions | $0 | Sudah berjalan; tidak membebani web service |
| Gambar | Cloudinary | Paket gratis dulu | Pantau kuota kredit di dashboard |

Supabase Free tidak dianjurkan untuk data keuangan dan gaji: tanpa backup otomatis, project dijeda setelah 1 minggu tidak aktif, dan batas 500 MB. Bila tetap memakai Free, wajib `pg_dump` terjadwal tiap malam ke storage terpisah, dan restore diuji sebulan sekali.

Render dan Supabase ditaruh di region Singapore yang sama. Kedua service memakai Supabase Session Pooler (port 5432), seperti yang sudah dipakai kasir sekarang, karena koneksi langsung ke Supabase hanya lewat IPv6 dan tidak bisa diakses dari Render. `absensi_2m` memakai `pg_advisory_xact_lock` untuk finalisasi alokasi; perilakunya di pooler perlu diuji saat pindah (di session mode semestinya aman).

Sumber: [Render compute plans](https://render.com/docs/compute-plans), [Render pricing](https://render.com/pricing), [Supabase pricing](https://supabase.com/pricing).

## Roadmap bertahap

```mermaid
flowchart LR
  F0[Fase 0<br/>Rapikan data kasir] --> F1[Fase 1<br/>Laporan laba lengkap<br/>dari data kasir]
  F1 --> G1{Gate 1}
  G1 --> F2[Fase 2<br/>absensi_2m jadi<br/>management-api]
  F2 --> F3[Fase 3<br/>Void/retur dan PO<br/>di kasir]
  F3 --> G2{Gate 2}
  G2 --> F4[Fase 4<br/>Rollout semua cabang]
```

**Fase 0: Rapikan data kasir** (di repo kasir, tanpa service baru)

- Isi `cost_price` untuk semua produk aktif di semua cabang.
- Wajibkan SKU untuk produk yang dijual (`products.sku` sekarang boleh kosong).
- Simpan `unit_cost` pada movement `out` dan `adjust`.
- Tegakkan `stock_movements` sebagai append-only di level database (cabut hak `UPDATE`/`DELETE` dari role aplikasi, atau pakai trigger). Sekarang aturan ini baru dijaga lewat kode.
- Pastikan project Supabase kasir di Pro, atau `pg_dump` malam sudah berjalan untuk database kasir dan database absensi.

**Fase 1: Laporan laba lengkap dari data kasir** (masih di admin POS)

- Tambahkan susut stok ke laporan per cabang.
- Tambahkan laporan gabungan semua cabang, dengan filter cabang dan periode.

Gate 1: untuk satu cabang selama satu bulan penuh, laba dari laporan cocok dengan hitungan manual, dan `missing_cost_lines` = 0.

**Fase 2: `absensi_2m` jadi `management-api`** (di repo `absensi_2m`, beberapa tahap/branch)

- Pindah database: pindahkan tabel Gaji + Aset ke skema `absensi` di project Supabase kasir (`pg_dump` dari DB lama, restore ke skema baru), atur `search_path` di `get_db`, uji semua halaman Gaji + Aset, baru matikan DB lama. Lakukan di luar jam gajian dan jangan saat bulan alokasi sedang difinalisasi.
- Buat skema `mgmt`, role database `management-api` (baca `public`, tulis `absensi` + `mgmt`), dan tabel pemetaan cabang ↔ divisi (termasuk Pusat → "Umum").
- Tambah modul Laporan dengan permission baru `laporan`: laporan laba per cabang dan gabungan, tutup buku bulanan, jurnal.
- Isi jurnal bulanan: `expenses` kasir (dengan aturan tutup buku), gaji per divisi (pro-rata Hijriah → Masehi, draft lalu koreksi), dan penyusutan.
- Laporan yang memuat gaji hanya tampil di `management-api` dengan permission `gaji` atau `laporan`, bukan di admin POS yang masih satu akun bersama.
- Pindahkan frontend kasir ke Render Static Site.
- Opsional: isi otomatis "laba sebelum alokasi aset" per divisi toko di modul Aset dari laporan laba.

**Fase 3: Void/retur dan PO di kasir**

- Void/retur untuk order `PAID`: entri koreksi penjualan dan movement stok balik.
- PO formal bila dibutuhkan (lihat keputusan terbuka).

Gate 2: selama dua minggu di cabang percontohan, stok akhir sistem cocok dengan opname dan rekonsiliasi kas harian (QRIS masuk vs omzet) cocok.

**Fase 4: Rollout ke semua cabang.**

Tanggal belum ditetapkan; urutannya yang mengikat.

## Risiko dan keputusan terbuka

Risiko terbesar adalah laba yang terlihat lebih tinggi dari kenyataan (HPP kosong, susut tidak tercatat, BPJS/THR belum ada) atau biaya terhitung dua kali (gaji, sewa, aset), kasir ikut terganggu oleh beban modul manajemen, dan kehilangan data keuangan tanpa backup.

| Risiko | Mitigasi |
| --- | --- |
| Laba terlalu tinggi karena HPP kosong dihitung 0 | Fase 0 isi `cost_price`; laporan tidak sah bila `missing_cost_lines` > 0 |
| Susut stok tidak masuk laba | Susut jadi komponen rumus; `unit_cost` disimpan pada `out`/`adjust` |
| Laba terlalu tinggi karena BPJS dan THR tidak tercatat | Catat manual sebagai biaya terpisah sampai ada sumber resmi |
| Gaji terhitung dua kali (`expenses` "Gaji staf" + `absensi_2m`) | Kategori gaji dikeluarkan dari impor setelah Gaji terhubung |
| Biaya aset terpotong dua kali (penyusutan + Alokasi Aset) | Alokasi Aset diperlakukan sebagai pembagian laba, bukan biaya; laba yang dikirim ke modul Aset = laba + penyusutan |
| Sewa terhitung dua kali (`expenses` "Sewa" + aset sewa) | Tentukan satu sumber untuk sewa |
| Divisi di absensi tidak cocok dengan cabang kasir | Tabel pemetaan `mgmt.id_map`; divisi tanpa pemetaan menggagalkan tutup buku, bukan diabaikan diam-diam |
| Gaji bergantung pada API absensi pusat milik grup | Cek konsistensi dan notifikasi Telegram sudah ada di `pull_job.py`; laporan manajemen menandai bulan yang periode gajinya masih draft |
| Biaya berubah setelah periode ditutup | Snapshot saat tutup buku; perubahan setelahnya jadi entri koreksi |
| Job laporan atau deploy modul manajemen menjatuhkan kasir | Dua web service terpisah; `management-api` hanya baca di skema kasir |
| Gaji, Aset, dan Laporan ikut mati bersama bila `management-api` bermasalah | Diterima: ketiganya alat internal back-office, bukan operasional toko. Penarikan absensi tetap jalan di GitHub Actions |
| `management-api` kehabisan RAM (512 MB) saat ZIP slip gaji dan tutup buku berjalan bersamaan | Pantau metrik memori Render; naik ke Standard hanya bila perlu |
| Data Gaji + Aset rusak atau hilang saat pindah database | `pg_dump` lama disimpan, DB lama tidak dihapus sampai semua halaman lolos uji, pindah di luar jam gajian dan finalisasi |
| Data hilang di Supabase Free | Supabase Pro, atau `pg_dump` malam dan uji restore bulanan |
| Ledger stok diubah langsung | Append-only ditegakkan di level database |
| Internet toko putus saat transaksi | Kiosk sekarang butuh internet untuk QRIS; tentukan dulu apakah mode offline diperlukan (lihat keputusan terbuka) |
| Data gaji terlihat oleh role yang salah | Pakai pola permission `absensi_2m`; laporan yang memuat gaji hanya untuk permission `gaji`. Admin POS jangan menampilkan rincian gaji selama masih satu akun bersama |
| Kepemilikan data SKU, harga, dan kontrak supplier dari sistem lama | Cek status kepemilikan dan kewajiban konsolidasi ke grup; persetujuan owner 2M |

Keputusan yang masih terbuka:

- [ ] BPJS bagian perusahaan dan THR: dicatat manual di kasir, ditambahkan ke `absensi_2m`, atau diabaikan dulu di laporan manajemen?
- [ ] Pembagian gaji Hijriah ke bulan Masehi: pro-rata hari (usulan untuk MVP), atau per tanggal hadir?
- [ ] Biaya divisi Pusat/OPERASIONAL: tetap di cabang semu "Umum" (usulan), atau dibagi ke toko dengan kunci tertentu?
- [ ] Sumber biaya sewa: `expenses` kasir atau modul Aset (Tahap 9)?
- [ ] Apakah divisi aset perlu riwayat bulan efektif supaya penyusutan aset yang pindah cabang tepat?
- [ ] Project Supabase kasir sekarang Free atau Pro? Di region mana?
- [ ] Kapan jendela waktu yang aman untuk memindah database absensi (di luar jam gajian dan finalisasi alokasi)?
- [ ] Admin POS perlu login per orang juga (pola `absensi_2m`), atau cukup akun bersama selama tidak menampilkan gaji?
- [ ] Apakah perlu PO formal (harga pesan vs harga terima, penerimaan parsial), atau cukup "barang masuk" yang sudah ada?
- [ ] Laporan manajemen saja, atau juga pembukuan resmi (PPN, PPh)?
- [ ] Apakah kasir perlu tetap bisa jualan saat internet putus (misalnya bayar tunai dicatat di perangkat lalu dikirim ulang dengan idempotency key)?

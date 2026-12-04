# Runbook peralihan: Jatibening Baru pindah ke 2m-sembako-pos

Cabang: **2M Sembako - Jatibening Baru** (kode `8345007`). Dari kiosk lama (`kiosk-web`, dilayani FastAPI) ke kiosk swalayan 2m-sembako-pos.

**Tujuan:** Jatibening Baru jualan seharian penuh di 2m-sembako-pos tanpa kembali ke kiosk lama, dan toko tidak berhenti jualan selama peralihan.

**Alamat yang dipakai**

| Apa | Alamat |
|---|---|
| Back office, kasir, kiosk POS | `https://twom-pos-web.onrender.com` |
| Kiosk | `https://twom-pos-web.onrender.com/kiosk/` (sama untuk semua cabang; cabang ditentukan **kode pairing**) |
| API POS (lewat static site) | `/api/*` → `https://2msembako.id/pos-api/*` |
| Kiosk lama (untuk rencana mundur) | sebagaimana terpasang di PC toko sekarang (lihat Persiapan, langkah 3) |

**Prinsip:** kiosk lama **tidak dimatikan dan tidak dihapus** sampai WP-14. Selama itu, mundur = pasang lagi autostart lama di PC toko.

---

## Peran dan syarat

| Peran | Tugas |
|---|---|
| **Superadmin** (pemilik/pengelola) | Semua langkah di back office: impor, akun, izin, sakelar, QRIS, perangkat kiosk, impor stok. Sebagian aksi **hanya Superadmin** (impor produk, impor stok, sakelar swalayan, perangkat kiosk). |
| **Kepala Cabang / karyawan Jatibening Baru** | Membuat PIN sendiri, ikut opname, menjaga toko saat uji. |
| **Orang di toko** | Memegang PC toko, keyboard USB, printer, HP untuk QRIS uji. |

**Jangan mulai kalau salah satu ini belum beres (go / no-go):**

- [ ] `https://2msembako.id/pos-api/health` menjawab OK dan login Superadmin di `https://twom-pos-web.onrender.com` berhasil.
- [ ] Dashboard Render tidak menampilkan **"Payment failed"** (kartu sudah diperbarui). Kalau tagihan gagal, service bisa ditangguhkan di tengah peralihan.
- [ ] Ada **keyboard USB** (dan mouse) cadangan di toko, atau remote desktop sudah terpasang di PC toko.
- [ ] Printer thermal terpasang di PC toko dan bisa mencetak (lihat `pos/setup/kiosk/PANDUAN-PC-TOKO.md`, langkah 3).
- [ ] Opname hari H sudah dijadwalkan: siapa yang menghitung, jam berapa, dan **toko tutup atau sepi** pada jam itu.

---

## Persiapan (sekali, sebelum H-3)

1. **Bersihkan data uji WP-12 dulu.** Produk "UJI …" (kategori "Uji Coba") ikut tampil di `2msembako.id/product` karena website membaca produk dari POS. Arsipkan/hapus produk uji sebelum impor produk asli. Daftar lengkap pembersihan ada di plan.md bagian **Maintenance → Bersih-bersih data uji WP-12**:
   - [ ] sakelar swalayan **Pusat** dimatikan;
   - [ ] 3 produk UJI + kategori "Uji Coba" diarsipkan/dihapus;
   - [ ] perangkat "UJI Kiosk Pusat" dihapus;
   - [ ] akun `uji-kasir` dan `uji-kacab` diarsipkan;
   - [ ] transaksi uji INV-8345008-20261204-0001 s/d -0003 di-void.
2. Siapkan **daftar produk Jatibening Baru** dalam Excel (lihat H-3, langkah 1). Kumpulkan dulu: kode, nama, satuan, barcode, modal, harga retail/warung/rekan/grosir.
3. **Catat cara kiosk lama dijalankan di PC toko** (untuk rencana mundur). Di PowerShell akun `kiosk` di PC toko:

   ```powershell
   $s = (New-Object -ComObject WScript.Shell).CreateShortcut("$([Environment]::GetFolderPath('Startup'))\2M Kiosk.lnk"); $s.Arguments
   ```

   Salin hasilnya (berisi `-Url "..."` kiosk lama, termasuk `?branch=...&paper=...`) ke tempat aman. **Jangan** simpan password atau token. Simpan juga folder `kiosk-web\setup\` lama di flashdisk; versi di repo ini sudah bisa dipakai.

---

## H-3: siapkan data di back office

Semua dikerjakan **Superadmin** di `https://twom-pos-web.onrender.com`. Kiosk lama tetap jalan seperti biasa.

### 1. Impor produk (Excel)

1. **Data Master → Master Barang → Unduh template** (`template-barang.xlsx`). Kolom: `Kode`, `Nama`, `Kode Sub Kategori`, `Satuan Dasar`, `Barcode`, `Satuan`, `Isi (satuan dasar)`, `Modal`, `Harga Retail`, `Harga Warung/Agen`, `Harga Rekan`, `Grosir Min. Beli`, `Harga Grosir`.
2. Satu produk bisa punya beberapa baris (satu per satuan, mis. Kg dan Karung). Lihat dua baris contoh di template.
3. **Kode Sub Kategori harus sudah ada.** Buat kategori dan sub kategori dulu di **Data Master** (Kategori / Sub Kategori). Kalau belum, impor ditolak dengan pesan *"Sub Kategori … belum ada"*.
4. Pilih **Import Excel**. Sistem **mengecek dulu** (belum menyimpan); kalau ada masalah, daftar baris bermasalah muncul dan tidak ada yang tersimpan. Perbaiki lalu impor ulang. Kalau valid → **Simpan import**.
5. Kode yang sudah ada **diperbarui**, kode baru **dibuat**. Satuan lama produk itu diganti persis dengan isi file.

**Cek hasilnya (wajib):**

- [ ] Jumlah produk di Master Barang sama dengan jumlah di Excel.
- [ ] Ambil 10 barang acak: **harga jual dan modal** sama dengan yang dipegang toko. Perhatikan barang yang dijual per karung dan per eceran.
- [ ] Barcode terbaca (scan satu barang di kasir nanti, H-1).
- [ ] **Kiosk → Katalog Kiosk**: produk yang mau tampil di kiosk muncul dan diberi judul tampilan yang enak dibaca pelanggan. Foto produk diunggah kalau ada.
- [ ] Produk sudah tampil di `https://2msembako.id/product` (produk website kini dari POS).

> Stok **belum** diisi di tahap ini. Stok awal dimasukkan pada hari H lewat opname (supaya angkanya segar).

### 2. Akun karyawan Jatibening Baru + izin + PIN

1. **Administrasi → Data User → tambah user** untuk tiap karyawan. Peran:
   - **Kasir** untuk yang menjaga toko;
   - **Kepala Cabang** untuk penanggung jawab cabang.
   - Cabang yang boleh diakses: **hanya Jatibening Baru** (kecuali memang perlu lebih).
   - Username unik, kata sandi awal acak. Serahkan kata sandi langsung ke orangnya, jangan lewat grup.
2. **Izin "Konfirmasi bayar kiosk"** (`kiosk.confirm_payment`). Bawaan: Superadmin dan Kepala Cabang punya, **Kasir tidak**. Untuk Kasir yang akan menandai lunas di kiosk: **Data Master → Izin Aksi** → nyalakan untuk peran Kasir.
3. **Setiap karyawan membuat PIN sendiri** (jangan Superadmin yang membuatkan):
   - **Kasir** berizin: layar kasir → ikon kunci / tombol di dialog Buka shift → halaman `/pin`.
   - **Kepala Cabang**: menu **PIN Saya** di back office.
4. **Aturan PIN:**
   - **PIN tidak boleh sama** antar karyawan yang bisa bertemu di cabang yang sama (termasuk Superadmin yang berakses semua cabang). Kalau sama, sistem menolak dan minta ganti. PIN sama di cabang berbeda boleh.
   - Panel kiosk mencatat konfirmasi **atas nama pemilik PIN**, jadi PIN tidak dipinjamkan.
   - Salah PIN 5× → terkunci 1 menit per perangkat.
5. Cek: tiap karyawan login sekali, lalu keluar. Kasir langsung masuk `/kasir`, Kepala Cabang ke dashboard cabangnya.

### 3. Gambar QRIS statis

1. **Kiosk → Pengaturan Kiosk & Pembayaran** → bagian **QRIS statis toko** → unggah foto/screenshot QRIS toko dari bank/e-wallet → **Simpan** (upload belum tersimpan sebelum klik Simpan).
2. Mode pembayaran **manual**: pelanggan scan, **mengetik nominal persis**, lalu petugas mencocokkan di aplikasi merchant dan menandai lunas.
3. Cek gambar tampil di layar bayar kasir (Gateway bermasalah? → QRIS statis) dan nanti di layar bayar kiosk.

### 4. Sakelar cabang (hanya Superadmin)

Di **Kiosk → Pengaturan Kiosk & Pembayaran**, pilih cabang **Jatibening Baru** di pojok kanan atas, lalu:

- [ ] **Kiosk swalayan (tanpa petugas)** → nyala. Ini mengaktifkan kunci layar, mode offline, panel PIN staf, dan cetak struk.
- [ ] **Cetak struk otomatis di kiosk** → nyala (ikut swalayan selama belum pernah diatur; nyalakan eksplisit supaya pasti).
- [ ] **Kiosk: tanya "Masih belanja?" setelah (detik)** → 90 (bawaan; boleh diubah 30–600).

> Sakelar tidak mengubah kiosk lama. Kiosk baru membaca sakelar setiap dibuka; PC toko belum memakainya sampai hari H.

### 5. Daftarkan perangkat kiosk

1. **Kiosk → Perangkat Kiosk** (hanya Superadmin) → **Tambah perangkat** untuk cabang **Jatibening Baru**, beri nama mis. "Kiosk Jatibening Baru".
2. **Ubah → Lebar kertas struk**: 58 atau 80 mm sesuai printer toko.
3. **Jangan buat kode pairing sekarang.** Kode hanya berlaku sekali dan sebaiknya dibuat saat dipasang (H-1 pakai kode sendiri, hari H kode baru).

**Selesai H-3 kalau:** produk benar, karyawan punya akun + PIN, QRIS terunggah, sakelar nyala, perangkat terdaftar.

---

## H-1: uji di PC toko (profil Chrome terpisah)

Dikerjakan **setelah toko tutup**, dengan kiosk lama sudah ditutup. Profil terpisah supaya pairing uji tidak ikut ke hari H.

**Yang dibawa:** keyboard USB, flashdisk berisi folder `pos\setup\kiosk\`, HP untuk uji QRIS, satu barang murah (target Rp1.000–Rp2.000).

1. **Stok uji.** Isi stok sementara untuk 2–3 barang murah di Jatibening Baru (impor stok kecil, lihat Hari H langkah 2 untuk caranya). Catat stok awal.
2. **Kode pairing uji.** Kiosk → Perangkat Kiosk → perangkat Jatibening Baru → **Kode baru**.
3. **Chrome profil uji** di PC toko (login akun `kiosk`):

   ```powershell
   & "C:\Program Files\Google\Chrome\Application\chrome.exe" --user-data-dir=C:\kiosk-chrome-uji --kiosk-printing "https://twom-pos-web.onrender.com/kiosk/"
   ```

   (Kalau Chrome ada di `Program Files (x86)`, ganti path-nya.) Ketik kode 6 digit → **Pasangkan**.
4. **Ceklis uji:**
   - [ ] Katalog dan foto produk muncul; nama cabang benar.
   - [ ] Tanda swalayan aktif: layar terkunci (klik kanan, zoom, cubit tidak jalan), sentuhan pertama masuk fullscreen.
   - [ ] Cari barang pakai keyboard layar ("5 kg beras" menemukan "Beras … 5 kg"), keypad jumlah membatasi stok.
   - [ ] **Transaksi Rp1 / barang murah:** pesan → layar bayar manual (total besar, QRIS toko, hitung mundur) → bayar QRIS sungguhan atau pura-pura.
   - [ ] **Panel staf:** tekan-tahan logo 1,5 detik (atau tap 5×) → PIN **salah** ditolak → PIN **benar** → panel pesanan → **Tandai lunas** → kiosk pindah ke "Pembayaran berhasil". Peringatan "cocokkan nominal di aplikasi merchant" muncul.
   - [ ] **Struk keluar sendiri** tanpa dialog (`--kiosk-printing`), lebar sesuai (58/80 mm), tidak terpotong, tanpa header/URL. Cetak ulang dari panel staf berhasil.
   - [ ] "Masih belanja?" muncul setelah diam, hitung mundur 15 detik, lalu keranjang kosong.
   - [ ] **Offline → pulih:** cabut internet (atau matikan Wi-Fi) → kiosk tetap terbuka, pita "Offline", tombol bayar terkunci; nyalakan lagi → pulih sendiri.
   - [ ] Back office: stok barang berkurang; transaksi tampil di laporan Jatibening Baru; status perangkat **Online**, lalu **Offline** (±2 menit) saat Chrome ditutup.
   - [ ] **Kasir** (layar `/kasir`) jalan: buka shift, jual 1 barang tunai, tutup shift.
5. **Lepas pairing uji dengan PIN** (ikon ⚙ 7× → PIN Kepala Cabang): pairing lepas. Pastikan PIN Kasir **ditolak** di langkah ini.
6. **Bersihkan:** void transaksi uji, kembalikan stok uji, tutup Chrome, hapus profil uji:

   ```powershell
   Remove-Item -Recurse -Force C:\kiosk-chrome-uji
   ```

7. Nyalakan lagi kiosk lama (restart PC cukup, karena autostart lama belum diganti).

**Kalau ada yang gagal di H-1:** perbaiki dulu. Kiosk lama tetap jalan, jadi tidak ada tekanan. Jangan lanjut ke hari H sebelum cetak struk, panel PIN, dan pulih offline lolos.

---

## Hari H

**Jadwalkan:** mulai **minimal 2 jam sebelum jam buka**. Tetapkan **batas keputusan mundur: 45 menit sebelum buka**. Kalau pada jam itu langkah 6 (transaksi uji) belum lolos → mundur (lihat Rencana mundur).

### 1. Siapkan PC toko

- [ ] Keyboard USB terpasang. Printer thermal menyala dan jadi default.
- [ ] Kiosk lama masih berjalan (jangan ditutup dulu; nanti diganti di langkah 4).

### 2. Opname → stok awal

Stok di POS dimulai bersih (data lama tidak dipindah). Hitung fisik semua barang, lalu masukkan ke POS.

1. **Hitung fisik.** Toko tutup atau sepi. Hasilnya ditulis di Excel dengan kolom `Kode`, `Nama (info)`, `Stok Fisik` (bentuk yang sama dengan hasil **Export Excel** di Stok).
2. **Stok Cabang → Data Barang** → pilih cabang **Jatibening Baru** → **Export Excel** (membuat file berisi semua kode dengan stok 0) → isi kolom **Stok Fisik** dengan hasil hitung (satuan dasar) → **Import Excel**. Sistem mengecek dulu; kalau valid → **Simpan import**.
   - Hanya Superadmin (dengan izin aksi penyesuaian stok) yang bisa impor stok. Selisih tercatat sebagai penyesuaian stok.
   - Kode yang tidak ada di Master Barang ditolak: perbaiki Excel atau tambahkan produknya.
3. **Cek:** ambil 10 barang acak; stok di POS sama dengan hitungan fisik. Laporan **Penyesuaian Stok** berisi hasil impor.
4. Opname lewat menu **Stok Cabang → Stok Opname** (hitung per kategori, hasil difinalkan Superadmin) juga boleh dipakai untuk pengecekan berikutnya (H+1 s/d H+7), tapi untuk stok awal gunakan impor stok.

### 3. Perbarui harga kalau berubah sejak H-3

- [ ] Bandingkan harga di rak dengan Master Barang untuk barang cepat laku. Perbaiki lewat impor produk ulang (kode yang sama diperbarui).

### 4. Pasang kiosk baru di PC toko

Login akun `kiosk` di PC toko, buka folder `pos\setup\kiosk\` (salinan flashdisk).

1. **Tutup kiosk lama** (kiosk lama memakai profil `C:\kiosk-chrome` dan shortcut yang sama). Buat file `STOP` supaya watchdog tidak membukanya lagi:

   ```powershell
   New-Item C:\kiosk-chrome\STOP
   ```

   Tekan `Alt + F4` pada kiosk. Setelah desktop muncul:

2. **Buat kode pairing baru.** Kiosk → Perangkat Kiosk → perangkat Jatibening Baru → **Kode baru**. Catat 6 digit.
3. **Pairing di profil kiosk** (profil `C:\kiosk-chrome`, sama dengan yang dipakai autostart):

   ```powershell
   & "C:\Program Files\Google\Chrome\Application\chrome.exe" --user-data-dir=C:\kiosk-chrome "https://twom-pos-web.onrender.com/kiosk/"
   ```

   Ketik kode → **Pasangkan** → pastikan katalog muncul → tutup Chrome. (Kiosk lama memakai alamat lain, jadi pairing lama tidak bentrok; kalau mau profil benar-benar bersih, hapus `C:\kiosk-chrome` dulu **setelah** mencatat alamat lama di Persiapan langkah 3.)
4. **Pasang autostart baru.** Ini menimpa shortcut dan watchdog lama:

   ```powershell
   Remove-Item C:\kiosk-chrome\STOP -ErrorAction SilentlyContinue
   powershell -ExecutionPolicy Bypass -File C:\kiosk-setup\install-autostart.ps1 -Url "https://twom-pos-web.onrender.com/kiosk/" -StartNow
   ```

   Output yang benar diawali `Terpasang.`. Kiosk baru terbuka layar penuh dan langsung menampilkan katalog.
5. **Restart PC.** Tanpa menyentuh apa pun: Windows login sendiri → kiosk terbuka layar penuh → katalog tampil tanpa minta pairing lagi.

### 5. Tes akhir sebelum buka

Ulangi inti H-1 dengan kiosk sungguhan:

- [ ] Restart PC → kiosk terbuka sendiri (langkah 4.5).
- [ ] Transaksi uji (Rp1 atau barang murah) sampai **struk keluar sendiri**. Void/kembalikan stok setelahnya.
- [ ] Tandai lunas lewat panel PIN atas nama karyawan yang bertugas hari ini.
- [ ] Tes watchdog: `Alt + F4` → kiosk terbuka lagi dalam ±10–25 detik.
- [ ] Cabut keyboard dan mouse: semua alur bisa dengan sentuhan.
- [ ] Status perangkat di Kiosk → Perangkat Kiosk: **Online**.
- [ ] Karyawan yang bertugas sudah tahu: cara buka panel staf (tekan-tahan logo), cocokkan nominal di aplikasi merchant sebelum Tandai lunas, dan PIN-nya.
- [ ] Kertas printer dan satu roll cadangan tersedia.

### 6. Buka toko

- [ ] Kasir dan kiosk dua-duanya siap. Kalau kasir masih di sistem lama pada hari H, jangan campur data: **satu cabang, satu sistem**. Putuskan di H-3 sistem kasir mana yang dipakai di meja, dan konsisten.

---

## Rencana mundur

**Kapan mundur:** gagal sebelum jam buka dan tidak bisa diperbaiki sebelum **batas keputusan 45 menit sebelum buka**; atau pada hari H ada masalah yang membuat toko tidak bisa menjual di kiosk baru. Kiosk lama masih aktif (service FastAPI-nya tidak diubah).

1. Tutup kiosk baru: `New-Item C:\kiosk-chrome\STOP`, lalu `Alt + F4`.
2. Pasang lagi autostart lama dengan **alamat yang dicatat di Persiapan langkah 3** (dari folder `kiosk-web\setup\` di flashdisk atau repo):

   ```powershell
   Remove-Item C:\kiosk-chrome\STOP -ErrorAction SilentlyContinue
   powershell -ExecutionPolicy Bypass -File C:\kiosk-setup-lama\install-autostart.ps1 -Url "<alamat kiosk lama yang dicatat>" -StartNow
   ```

3. Restart PC → kiosk lama terbuka. Jualan lanjut seperti sebelumnya.
4. Di back office POS: nonaktifkan sakelar swalayan Jatibening Baru dan hapus perangkat kiosk, lalu tulis penyebab kegagalan di plan.md (WP-13 ditandai 🟨/⛔).
5. Data yang sudah masuk ke POS (produk, akun, stok awal) **tidak dibuang**; coba lagi setelah masalah diperbaiki.

> Rencana mundur hanya berlaku sampai WP-14. Setelah WP-14, kiosk lama dihapus.

---

## H+1 sampai H+7: pantau

Cek setiap hari (±15 menit), dan catat hasilnya.

- [ ] **Laporan harian** Jatibening Baru: omzet, jumlah transaksi, metode bayar. Bandingkan dengan catatan toko/rekening QRIS hari itu. Selisih harus bisa dijelaskan.
- [ ] **Selisih stok:** hitung 10 barang cepat laku, bandingkan dengan stok POS. Pakai **Stok Opname** per kategori (hasil difinalkan Superadmin) untuk koreksi.
- [ ] **Status perangkat** di Kiosk → Perangkat Kiosk: Online saat toko buka. Kalau sering Offline: cek internet toko, `C:\kiosk-chrome\watchdog.log`.
- [ ] **Pesanan kiosk:** tidak ada yang menggantung "Menunggu bayar" melewati jam tutup; yang kedaluwarsa dan sempat dibayar diselesaikan dengan refund oleh back office (kiosk tidak bisa).
- [ ] **Konfirmasi bayar** tercatat atas nama karyawan yang benar (audit log).
- [ ] **Struk:** tidak ada keluhan terpotong, kertas habis, atau tidak keluar.
- [ ] **Render dan Supabase:** memori container dan jumlah koneksi saat jam ramai (Render → Metrics; Supabase → Database → Connections). Catat angkanya di plan.md.
- [ ] Hari ke-7: cek `2msembako.id/product` dan beranda masih normal.

**Kalau ada masalah:**

| Gejala | Tindakan |
|---|---|
| Kiosk minta pairing lagi | Perangkat dihapus/dinonaktifkan atau kode dibuat ulang. Kiosk → Perangkat Kiosk → **Kode baru**, pasangkan ulang (H-3 / Hari H langkah 4). |
| Tidak bisa lepas pairing karena offline | Kiosk → Perangkat Kiosk → Kode baru (token lama dicabut; kiosk lepas sendiri begitu online), atau hapus data situs Chrome di PC toko. |
| Panel PIN: "PIN salah atau tidak punya izin" | PIN salah, karyawan bukan cabang itu, atau belum diberi izin "Konfirmasi bayar kiosk". Sengaja pesannya sama. |
| Panel PIN terkunci | Tunggu 1 menit. Setelah restart API, kunci/sesi staf hilang sendiri (masukkan PIN lagi). |
| Struk tidak keluar sendiri | Chrome tidak dibuka lewat watchdog (`--kiosk-printing` tidak ada), atau printer thermal bukan default. Lihat **Masalah umum** di `pos/setup/kiosk/PANDUAN-PC-TOKO.md`. |
| Layar putih setelah jam 04.00 | Reload harian tanpa internet. Nyalakan internet lalu `F5`/restart PC; kalau perlu `Alt + F4` supaya watchdog membuka ulang. |
| Kiosk macet, tanpa keyboard | Tahan tombol power sampai mati, nyalakan lagi. |

---

## Selesai jika

- [ ] Jatibening Baru jualan **seharian penuh** di 2m-sembako-pos tanpa kembali ke kiosk lama.
- [ ] Laporan H+1 s/d H+7 sesuai catatan toko; tidak ada selisih stok yang tidak bisa dijelaskan.
- [ ] Sebagian uji tertunda WP-12 di plan.md (**Maintenance**) bisa dicentang karena terjadi sendiri: gambar QRIS asli, panel PIN kiosk, PC toko (layar sentuh, kunci layar, offline-pulih, printer), jam ramai.
- [ ] WP-14 baru dijalankan **minimal satu minggu stabil** setelah hari H.

## Dokumen terkait

- `pos/setup/kiosk/PANDUAN-PC-TOKO.md`: setup PC toko lengkap (akun Windows, auto-login, printer, autostart, kunci layar, masalah umum).
- `docs/deploy-pos-render.md`: susunan Render, rencana mundur server.
- `docs/tambahan-kiosk-2m-sembako-pos.md`: rujukan fitur swalayan.
- `plan.md`: status WP dan daftar Maintenance.

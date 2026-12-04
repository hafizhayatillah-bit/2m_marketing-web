# Panduan Setup PC Kiosk di Toko

Panduan ini untuk PC/tablet Windows di toko yang menjalankan **kiosk 2m-sembako-pos**. Setelah semua langkah selesai:

- PC dinyalakan → Windows login sendiri → kiosk langsung terbuka layar penuh.
- Kalau Chrome tertutup atau crash, kiosk terbuka lagi sendiri dalam ±10 detik.
- Kiosk terkunci dari sentuhan pelanggan (tanpa zoom, tanpa klik kanan, layar tidak mati), **kalau cabangnya diset swalayan** (lihat langkah 4).
- Struk keluar dari printer thermal tanpa dialog print. *(Cetak struk otomatis dari kiosk baru tersedia setelah WP-07; printer dan Chrome sudah disiapkan di panduan ini.)*

Waktu yang dibutuhkan: ±30–45 menit. Siapkan:

- [ ] PC kiosk sudah terhubung internet
- [ ] Printer thermal (58 mm atau 80 mm) beserta drivernya
- [ ] Akses **Superadmin** ke back office POS, untuk membuat kode pairing
- [ ] Folder `pos\setup\kiosk\` dari repo ini (salin lewat flashdisk atau download dari GitHub)
- [ ] **Keyboard (dan mouse) USB/Bluetooth sementara**. Lihat catatan layar sentuh di bawah.

> **Perangkat layar sentuh (mini PC / standing tablet).** Pelanggan cukup pakai sentuhan. Tapi selama kiosk berjalan, keyboard sentuh Windows **tidak bisa dibuka** (taskbar tersembunyi dan swipe dari tepi layar dimatikan), dan tidak ada cara keluar dari kiosk hanya dengan sentuhan. Itu disengaja supaya pelanggan tidak bisa keluar. Karena itu:
>
> - **Saat setup** (langkah 1–6): pakai keyboard USB/Bluetooth. Kalau tidak ada, bisa pakai keyboard sentuh Windows (ikon keyboard di taskbar, atau Settings → Personalization → Taskbar → Touch keyboard → Always). Langkah ini dikerjakan sebelum kiosk aktif.
> - **Saat maintenance**: simpan satu keyboard USB murah di toko (laci kasir/gudang), atau pasang remote desktop (lihat bagian Maintenance).

URL kiosk: **`https://twom-pos-web.onrender.com/kiosk/`**

> Alamat ini sama untuk semua cabang. Cabang perangkat ditentukan oleh **kode pairing** (langkah 4), bukan oleh URL. Kalau nanti static site POS pindah ke domain sendiri (mis. `pos.2msembako.id`), ganti alamatnya di semua perintah di bawah, lalu jalankan lagi langkah 5.

---

## 1. Buat akun Windows khusus kiosk

Supaya pelanggan tidak bisa mengakses akun admin/pemilik.

1. **Settings → Accounts → Other users → Add account**.
2. Pilih *I don't have this person's sign-in information* → *Add a user without a Microsoft account*.
3. Nama user: `kiosk`. Beri password (catat, jangan ditempel di PC).
4. Biarkan tipe akun **Standard user** (bukan Administrator).
5. Sign out, lalu login sebagai `kiosk` sekali supaya profilnya dibuat.

## 2. Auto-login ke akun kiosk

Masih di akun admin:

1. Kalau ada, matikan dulu **Settings → Accounts → Sign-in options → "For improved security, only allow Windows Hello sign-in"**.
2. Tekan `Win + R`, ketik `netplwiz`, Enter.
3. Pilih user `kiosk`, **hapus centang** "Users must enter a user name and password to use this computer", lalu OK.
4. Masukkan password akun `kiosk` dua kali.

Kalau centang itu tidak muncul, pakai **Sysinternals Autologon** (gratis dari Microsoft): isi username `kiosk` + password → *Enable*.

✅ Tes: restart PC. Windows harus langsung masuk ke akun `kiosk` tanpa minta password.

## 3. Printer thermal jadi default

Login sebagai `kiosk`:

1. Install driver printer thermal (ikuti CD/driver dari penjual).
2. **Settings → Bluetooth & devices → Printers & scanners**.
3. Matikan **"Let Windows manage my default printer"**.
4. Klik printer thermal → **Set as default**.
5. Klik **Printing preferences** → ukuran kertas 58 mm atau 80 mm (pilih roll/continuous kalau ada).
6. Tes cetak sekali dari Chrome biasa (buka halaman apa saja → `Ctrl + P`):
   - Destination: printer thermal
   - **Margins: None**
   - **Headers and footers: tidak dicentang**
   - Cetak. Kalau hasilnya rapi, lanjut.

## 4. Pasangkan kiosk ke cabang (sekali saja)

Kiosk tidak memakai token di URL. Perangkat dipasangkan dengan **kode 6 digit** dari back office. Caranya:

1. **Di back office** (khusus Superadmin): **Admin → Perangkat Kiosk** → **Tambah perangkat** untuk cabang ini → **Buat kode pairing** → catat kode 6 digit. Kode hanya berlaku sekali. Perangkat yang sudah ada bisa dipasang ulang dengan tombol **Kode baru**.
2. **Di PC kiosk**, login sebagai `kiosk`, buka **PowerShell** (Start → ketik PowerShell), lalu jalankan:

   ```powershell
   & "C:\Program Files\Google\Chrome\Application\chrome.exe" --user-data-dir=C:\kiosk-chrome "https://twom-pos-web.onrender.com/kiosk/"
   ```

   - Kalau muncul *"is not recognized"*, Chrome terpasang di `C:\Program Files (x86)\Google\Chrome\Application\chrome.exe`: ganti path-nya. Lokasi pastinya tertulis di baris `Chrome :` pada output langkah 5.
   - Chrome terbuka memakai profil khusus kiosk (`C:\kiosk-chrome`). Pairing tersimpan di profil ini.
3. Ketik kode 6 digit di layar "Pasangkan perangkat kiosk", lalu ketuk **Pasangkan**. Salah 5 kali terkunci 30 detik.
4. Pastikan katalog produk muncul, lalu tutup Chrome.

**Mode swalayan.** Kunci layar (tanpa zoom, tanpa klik kanan, fullscreen, layar tidak mati) **hanya aktif kalau cabangnya diset swalayan**: Superadmin menyalakan **Admin → Pengaturan Toko → Kiosk swalayan (tanpa petugas)** untuk cabang itu. Kiosk membaca setelan ini setiap dibuka, jadi tidak perlu pairing ulang. Cabang yang tidak swalayan tetap berperilaku seperti halaman web biasa.

> Keamanan: pairing tersimpan di profil Chrome `C:\kiosk-chrome`. Kalau PC kiosk dicuri atau diganti, **hapus perangkatnya** di Admin → Perangkat Kiosk (tombol **Hapus**) supaya pairing lamanya tidak berlaku, lalu tambahkan perangkat baru dan pasangkan dengan kode baru.

## 5. Pasang auto-start + watchdog

1. Salin folder `pos\setup\kiosk\` ke PC kiosk, misalnya ke `C:\kiosk-setup\`.
2. Masih sebagai `kiosk`, buka PowerShell dan jalankan:

   ```powershell
   powershell -ExecutionPolicy Bypass -File C:\kiosk-setup\install-autostart.ps1 -Url "https://twom-pos-web.onrender.com/kiosk/" -StartNow
   ```

3. Output yang benar diawali `Terpasang.` dan menyebut lokasi shortcut, watchdog, dan Chrome.
4. Kiosk langsung terbuka layar penuh (karena `-StartNow`) dan langsung masuk ke katalog, karena pairing sudah tersimpan di langkah 4.

Yang dipasang script ini:

| Apa | Lokasi |
|---|---|
| Shortcut Startup "2M Kiosk" | `shell:startup` milik user `kiosk` |
| Script watchdog | `%LOCALAPPDATA%\2m-kiosk\kiosk-watchdog.ps1` |
| Profil Chrome kiosk (berisi pairing) | `C:\kiosk-chrome\` |
| Log watchdog | `C:\kiosk-chrome\watchdog.log` |

Saat login, watchdog menunggu internet siap (maksimal ±90 detik), lalu membuka Chrome dengan `--kiosk` (layar penuh) dan `--kiosk-printing` (print tanpa dialog). Setiap 10 detik watchdog mengecek: kalau Chrome kiosk tertutup, Chrome dibuka lagi. Chrome biasa yang dibuka untuk keperluan lain tidak terpengaruh.

## 6. Kunci layar sentuh dan pengaturan Windows

Gunakan akun admin untuk langkah yang perlu admin.

1. **Gestur sentuh**: Settings → Bluetooth & devices → Touch → matikan **Three- and four-finger touch gestures**.
2. **Swipe dari tepi layar** (perlu admin):
   - Windows Pro: `Win + R` → `gpedit.msc` → Computer Configuration → Administrative Templates → Windows Components → Edge UI → **Allow edge swipe = Disabled**.
   - Windows Home: jalankan di PowerShell **Run as administrator**:

     ```powershell
     New-Item -Path "HKLM:\SOFTWARE\Policies\Microsoft\Windows\EdgeUI" -Force | Out-Null; Set-ItemProperty -Path "HKLM:\SOFTWARE\Policies\Microsoft\Windows\EdgeUI" -Name AllowEdgeSwipe -Type DWord -Value 0
     ```

3. **Jangan tidur**: Settings → System → Power → Screen & sleep → semua **Never**. Matikan screen saver.
4. **Windows Update**: Settings → Windows Update → **Active hours** (mis. 06:00–22:00). Matikan "Get the latest updates as soon as they're available".
5. **Notifikasi**: Settings → System → Notifications → **Off**, nyalakan Do not disturb.
6. **Keyboard sentuh**: biarkan aktif. Keyboard ini tidak muncul di kiosk karena kiosk tidak punya kolom ketik selain pencarian barang, dan tetap berguna kalau maintenance tanpa keyboard fisik.
7. **(Disarankan) Remote desktop**: install **Chrome Remote Desktop** (remotedesktop.google.com/access) atau AnyDesk di akun `kiosk`, lalu atur supaya aktif tanpa harus diterima di layar (unattended access). Dengan ini, maintenance bisa dilakukan dari HP/laptop tanpa keyboard di toko. Catat PIN/password remote-nya di tempat aman, jangan ditempel di PC.

## 7. Tes akhir (wajib sebelum toko buka)

- [ ] **Restart PC.** Tanpa menyentuh apa pun: Windows login sendiri → kiosk terbuka layar penuh dan langsung menampilkan katalog (tidak minta pairing lagi).
- [ ] **Tes kunci layar** (cabang swalayan): klik kanan / tekan lama tidak memunculkan menu, `Ctrl` + scroll dan cubit dua jari tidak memperbesar, sentuhan pertama membuat layar penuh.
- [ ] **Tes watchdog.** Colok keyboard, tekan `Alt + F4`. Dalam ±10–25 detik kiosk terbuka lagi. (Atau lewat remote desktop: kirim `Alt + F4` dari menu remote.)
- [ ] **Tes layar sentuh.** Cabut keyboard/mouse. Pastikan semua alur bisa dilakukan dengan sentuhan: pilih produk, keranjang, dan bayar.
- [ ] **Tes transaksi.** Beli 1 barang murah → bayar QRIS (atau konfirmasi lunas dari back office) → layar "Pembayaran berhasil". Setelah WP-07 ter-deploy: **struk keluar sendiri tanpa dialog**.
- [ ] Stok barang di back office berkurang.
- [ ] Coba swipe dari tepi layar dan gestur 3 jari: tidak ada yang terbuka.

Kalau ada yang gagal, lihat bagian **Masalah umum** di bawah.

---

## Maintenance (staf/pemilik)

Layar sentuh saja tidak cukup untuk keluar dari kiosk. Pakai salah satu:

- **Keyboard USB/Bluetooth** yang disimpan di toko, atau
- **Remote desktop** (langkah 6.7) dari HP/laptop. Kirim tombol `Ctrl + Alt + Del` / `Alt + F4` lewat menu aplikasi remote.

**Keluar dari kiosk sementara** (misalnya untuk update atau ganti setting):

1. Tekan `Ctrl + Alt + Del` → Task Manager → File → Run new task → ketik `powershell -Command New-Item C:\kiosk-chrome\STOP` → OK.

   (Cara lain: `notepad C:\kiosk-chrome\STOP` → Yes → Save. Notepad bisa menyimpannya sebagai `STOP.txt`, dan itu juga dikenali.)
2. Tekan `Alt + F4` untuk menutup kiosk. Kiosk tidak akan terbuka lagi selama file `STOP` ada. Sekarang desktop Windows bisa dipakai, termasuk dengan sentuhan dan keyboard sentuh di taskbar.
3. Kalau sudah selesai, hapus file `C:\kiosk-chrome\STOP` (atau `STOP.txt`) lewat File Explorer. Dalam ±10 detik kiosk terbuka lagi.

**Tanpa keyboard dan tanpa remote, kiosk macet/hang:** tekan tahan tombol power sampai mati, lalu nyalakan lagi. Windows login sendiri dan kiosk terbuka lagi.

**Ganti alamat** (ganti domain): jalankan lagi langkah 5 dengan URL baru, lalu restart PC. Pairing di profil Chrome tidak ikut hilang selama alamat barunya satu domain dengan yang lama; kalau domain berbeda, pairing harus diulang (langkah 4).

**Pindah cabang atau pasang ulang pairing:** di Admin → Perangkat Kiosk pilih **Kode baru** (atau hapus lalu tambah perangkat), lalu ulangi langkah 4. Atau hapus folder `C:\kiosk-chrome` untuk memulai profil dari nol.

**Copot auto-start:**

```powershell
powershell -ExecutionPolicy Bypass -File C:\kiosk-setup\install-autostart.ps1 -Uninstall
```

Profil `C:\kiosk-chrome` (berisi pairing) tidak ikut terhapus. Hapus manual kalau PC tidak dipakai kiosk lagi.

## Masalah umum

| Gejala | Penyebab & solusi |
|---|---|
| Setelah restart, kiosk tidak terbuka | Cek Windows login ke akun `kiosk` (langkah 2) dan shortcut ada di `shell:startup` (`Win + R` → `shell:startup`). Cek isi `C:\kiosk-chrome\watchdog.log`. Pastikan tidak ada file `C:\kiosk-chrome\STOP`. |
| Muncul dialog print, struk tidak keluar sendiri | Chrome tidak dibuka lewat watchdog (flag `--kiosk-printing` tidak ada). Tutup semua Chrome, hapus file STOP kalau ada, tunggu watchdog membuka ulang. |
| Struk keluar di printer lain atau jadi PDF | Printer thermal bukan default (langkah 3). |
| Struk terpotong atau ada header/URL di kertas | Ulangi tes print di langkah 3: Margins None, Headers and footers mati. Pastikan lebar kertas perangkat di Admin → Perangkat Kiosk sesuai kertas (58 atau 80 mm; tersedia setelah WP-07). |
| Kiosk minta kode pairing lagi setelah restart | Profil Chrome tidak sama dengan yang dipakai saat pairing, atau penyimpanan profil terhapus. Pastikan Chrome dibuka lewat watchdog (`--user-data-dir=C:\kiosk-chrome`), lalu pasangkan ulang (langkah 4). |
| Kiosk kembali ke layar pairing dengan sendirinya | Perangkat dihapus atau dinonaktifkan di Admin → Perangkat Kiosk, atau kodenya dibuat ulang, jadi pairing lama ditolak. Buat **Kode baru** dan pasangkan ulang. |
| Kunci layar tidak aktif (klik kanan masih muncul menu) | Cabang ini belum diset swalayan: Superadmin menyalakan **Admin → Pengaturan Toko → Kiosk swalayan**, lalu muat ulang kiosk (restart PC atau `F5`). Kunci layar sengaja tidak dimuat ulang otomatis, supaya pelanggan yang sedang belanja tidak terputus. |
| Halaman error "tidak ada internet" setelah PC nyala | Internet lebih lambat dari 90 detik. Chrome biasanya memuat ulang sendiri saat internet nyambung. Kalau tidak: `Alt + F4` (keyboard/remote) supaya watchdog membuka ulang kiosk, atau restart PC dengan tombol power. |
| Kiosk seperti refresh terus tiap ±15–20 detik | Watchdog versi lama gagal mendeteksi Chrome yang sudah jalan lalu membukanya lagi. Pasang versi terbaru `setup\` (langkah 5), lalu restart PC. Cek `C:\kiosk-chrome\watchdog.log`: baris "Membuka Chrome kiosk." seharusnya hanya muncul sekali per login. |
| Muncul pop-up Google Translate "Indonesian / English" | Pasang versi terbaru `setup\` dan restart PC (Chrome dibuka dengan Translate dimatikan). |
| Kiosk tidak bisa ditutup untuk maintenance | Itu tugas watchdog. Buat file `STOP` dulu (lihat Maintenance). Tidak bisa dilakukan dengan sentuhan saja: pakai keyboard atau remote desktop. |
| Keyboard sentuh tidak muncul di desktop | Settings → Personalization → Taskbar → Touch keyboard → **Always**, lalu ketuk ikon keyboard di taskbar. |

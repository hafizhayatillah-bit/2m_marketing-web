# Catatan pertanyaan terbuka: Sistem Manajemen 2M Sembako

Pendamping [blueprint](blueprint-ekspansi-sistem-manajemen.md).

> **Revisi 5 Des 2026 (WP-15):** kasir sekarang 2m-sembako-pos (`pos/`, schema `pos`), bukan kasir FastAPI (`kasir-api`, schema `public`). Jawaban di bawah soal alur bisnis (PO, pindah stok, peran, gaji, aset) tetap berlaku; yang menyebut "web admin kasir" atau "kiosk" kini berarti back office dan kiosk 2m-sembako-pos. Jawaban 8 (paket database kasir Free) sudah **tidak berlaku**: POS memakai schema `pos` di project Supabase yang sama dengan website. Lihat kotak revisi di blueprint.
 Setiap pertanyaan dijelaskan dengan bahasa sehari-hari. Setelah dijawab, keputusannya dipindah ke blueprint.

## Sudah dijawab (1 Des 2026)

| No | Pertanyaan | Jawaban |
| --- | --- | --- |
| 1 | Gaji Hijriah masuk ke laporan bulan apa? | Bulan saat gajian terjadi |
| 2 | BPJS dan THR | Disediakan tempatnya (kategori biaya di management, diisi manual), gampang dinonaktifkan bila tidak terpakai |
| 3 | Biaya kantor pusat | Masuk ke "Umum", termasuk admin operasional yang tidak terikat ke cabang mana pun |
| 4 | Sumber biaya sewa | Modul Aset |
| 5 | Aset pindah cabang | Perlu riwayat |
| 6 (PO) | Alur PO | Kepala cabang mengajukan barang dan jumlahnya, pusat menyetujui di management, PO masuk daftar tunggu cabang, jumlah aktual dicatat cabang saat barang datang (misalnya ajuan 10, aktual 7, 3 rusak), riwayat tersimpan |
| 6 (harga) | Siapa mengatur harga jual | ~~Tiap cabang mengatur harganya sendiri~~ Diubah 4 Des: harga per cabang diatur pusat (mengikuti 2m-sembako-pos) |
| 7 | Siapa memakai web admin | Kepala cabang, satu akun per cabang |
| 8 | Paket database kasir | ~~Masih Free, kasir belum jalan karena menunggu QRIS~~ **Tidak berlaku (WP-15):** POS memakai schema `pos` di Supabase yang sama dengan website |
| 8b | Region database kasir | Singapore |
| 9 | Waktu pindah database gaji dan aset | Pekan ini, sebelum gajian 10 Des |
| 10 | PO lengkap | Perlu |
| 11 | Internal atau pajak | Internal dulu |
| 12 | Mode offline | Perlu, sebagai cadangan |
| 6 (lanjutan) | Pembagian pekerjaan | Katalog produk di management. Opname, retur, dan biaya di web admin. ~~Barang masuk tanpa PO tidak boleh.~~ Diubah 4 Des: perubahan stok di luar PO hanya oleh pusat (mengikuti 2m-sembako-pos). Pindah stok antar cabang diadakan |
| 7 (lanjutan) | Peran | Kasir hanya tampilan order dan cetak struk, tanpa akun web admin. Super admin pindah ke management |
| 13a | Barang rusak di PO | Dua-duanya: bisa dikembalikan ke supplier (retur tercatat lengkap) atau diterima rusak (dibayar, jadi susut) |
| 13b | Pusat boleh mengubah jumlah? | Boleh, pusat menentukan jumlah yang disetujui |
| 13c | Barang datang bertahap | Boleh |
| 13e | Supplier dicatat | Ya |
| 13f | PO mendesak | Perlu |
| 14a | Siapa memulai pindah stok | ~~Pusat memerintahkan cabang pengirim~~ Diubah 4 Des: cabang penerima mengajukan dan memilih cabang asal, pusat menyetujui, cabang pengirim mengonfirmasi |
| 14b | Persetujuan pusat untuk pindah stok | Perlu |
| 13d | Harga beli dicatat kapan | Perkiraan diisi saat mengajukan PO, dikoreksi dengan harga nota saat barang datang |
| 13g | Siapa memilih supplier | Cabang mengusulkan, pusat boleh mengganti; kalau supplier diganti, perkiraan harga ikut berubah |
| 14c | Cabang pengirim boleh mengubah jumlah? | Boleh mengirim jumlah lebih kecil dengan alasan |

### Perubahan 4 Des 2026 (setelah membandingkan dengan 2m-sembako-pos)

| Topik | Keputusan |
| --- | --- |
| Alur pindah stok | Langkah "pusat menunjuk cabang pengirim" dihapus; cabang penerima memilih cabang asal |
| PO mendesak | Tetap seperti blueprint |
| Konfirmasi pengirim (14c) | Tetap seperti blueprint |
| PO antar cabang | Tidak dipakai |
| Barang masuk tanpa PO | Mengikuti 2m-sembako-pos: hanya pusat |
| Harga jual per cabang | Mengikuti 2m-sembako-pos: diatur pusat |

Semua pertanyaan sudah dijawab. Rincian di bawah disimpan sebagai penjelasan.

---

## Penjelasan pertanyaan terakhir

### 13d. Harga beli dicatat kapan, dan oleh siapa?

**Maksudnya.** Harga beli (modal) dibutuhkan untuk menghitung laba. Tanpa harga beli, barang yang masuk lewat PO tidak punya modal, dan laporan laba jadi tidak sah.

- **A. Diisi kepala cabang saat barang datang**, dari nota supplier. Paling sesuai kenyataan, karena harga di nota yang benar-benar dibayar.
- **B. Diisi saat mengajukan PO** sebagai perkiraan, lalu dikoreksi kepala cabang saat barang datang. Pusat bisa melihat perkiraan biaya sebelum menyetujui, tapi kerjanya dua kali.

**Jawaban:** B

### 13g. Supplier dipilih oleh siapa?

**Maksudnya.** Supplier sudah pasti dicatat. Yang belum jelas: siapa yang menentukan barang dipesan dari supplier mana.

- **A. Cabang memilih saat mengajukan**, pusat tinggal menyetujui.
- **B. Pusat yang menentukan saat menyetujui**, misalnya karena pusat tahu supplier mana yang lebih murah.
- **C. Cabang mengusulkan, pusat boleh mengganti.**

**Jawaban:** C. Kalau supplier diganti, perkiraan harga beli ikut berubah.

### 14c. Cabang pengirim boleh menolak atau mengubah jumlah?

**Maksudnya.** Pusat memerintahkan "cabang A kirim 10 dus ke cabang B", lalu cabang A mengonfirmasi. Bagaimana kalau ternyata stok fisik cabang A tinggal 6?

- **A. Hanya bisa konfirmasi atau tolak** (dengan alasan). Kalau ditolak, pusat membuat perintah baru.
- **B. Boleh mengonfirmasi jumlah yang lebih kecil** dengan alasan, misalnya "hanya bisa kirim 6, stok fisik kurang".

**Jawaban:** B

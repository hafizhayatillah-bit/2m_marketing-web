---
description: Jalankan satu work package (WP) dari plan.md migrasi kasir ke 2m-sembako-pos
argument-hint: <nomor WP, mis. 1 atau 01>
---

Jalankan **WP-$ARGUMENTS** dari `plan.md` di root repo ini.

Langkah wajib, berurutan:

1. **Baca `plan.md` seluruhnya**: bagian "Keputusan", "Status", "Aturan untuk setiap WP", dan bagian WP yang diminta. Nomor boleh ditulis `1` atau `01`; keduanya berarti WP-01. Kalau `$ARGUMENTS` kosong atau WP itu tidak ada, tampilkan tabel Status lalu tanya WP mana yang mau dijalankan. Jangan mengerjakan apa pun sebelum dijawab.

2. **Cek kesiapan, lalu laporkan dalam 3–5 baris sebelum mulai:**
   - WP di kolom "Butuh" sudah ✅? Kalau belum, sebutkan yang kurang dan tanya apakah tetap lanjut.
   - Model yang direkomendasikan untuk WP ini (kolom Model + Effort). Kalau model kamu sekarang berbeda, sebutkan dalam satu kalimat, lalu lanjut. User yang memutuskan ganti atau tidak.
   - `git status` dan branch sekarang. Harus mulai dari `main` tanpa perubahan yang belum di-commit di file yang akan disentuh WP ini. Perubahan lain yang sudah ada (mis. `kiosk-web/setup/*`) jangan disentuh dan jangan ikut di-commit, kecuali WP-nya memang meminta.
   - Langkah bertanda **[USER]** di WP ini, supaya user tahu kapan dia perlu turun tangan.

3. **Buat branch** `wp-NN-<slug>` dari `main` (NN dua digit), lalu kerjakan langkah WP berurutan. Tetap di lingkup WP itu; temuan lain cukup dicatat.
   - Langkah **[USER]**: beri instruksi yang jelas (perintah siap salin, menu yang diklik), lalu berhenti dan tunggu user bilang sudah.
   - Jangan pernah membaca, menampilkan, atau meng-commit rahasia (`.env`, key, password).
   - Jangan mengubah data produksi (Supabase, Render) tanpa persetujuan user di chat.

4. **Verifikasi** semua poin di "Selesai jika". Jalankan tes/build yang disebut dan cek di browser preview kalau perubahannya terlihat di UI. Laporkan hasil apa adanya, termasuk yang gagal atau tidak bisa dicek.

5. **Perbarui `plan.md`**: status WP di tabel (✅ / 🟨 / ⛔), plus Catatan di bagian WP itu (keputusan yang diambil, URL tanpa rahasia, hal yang belum selesai, saran untuk WP berikutnya). Kalau WP mengubah `pos/`, catat juga di `pos/ASAL.md`.

6. **Commit** di branch WP. Pesan bahasa Indonesia, diawali `WP-NN:`. Jangan merge ke `main` dan jangan push kecuali user minta. Di akhir, tawarkan merge ke `main`.

7. **Laporan akhir singkat:**
   - apa yang selesai;
   - apa yang belum atau perlu user lakukan;
   - WP berikutnya yang disarankan beserta model dan effort-nya.

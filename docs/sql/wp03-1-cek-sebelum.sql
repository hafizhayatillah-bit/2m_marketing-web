-- WP-03 langkah 10, BAGIAN 1 (hanya membaca, tidak mengubah apa pun).
-- Jalankan di Supabase -> SQL Editor. Kirim hasilnya ke Claude sebelum menjalankan bagian 2.

-- a. Semua tabel di schema public beserta pemiliknya.
--    Bagian 2 hanya memindahkan 13 tabel website (daftar di bawah). Tabel lain di sini
--    (mis. buatan fitur Supabase atau proyek lain) TIDAK disentuh; pastikan tidak ada tabel website yang terlewat.
select schemaname, tablename, tableowner
from pg_tables
where schemaname in ('public', 'pos')
order by schemaname, tablename;

-- b. Role yang sudah ada (web_app / pos_app tidak boleh sudah ada).
select rolname, rolcanlogin from pg_roles where rolname in ('web_app', 'pos_app', current_user);

-- c. Isi schema pos (seharusnya kosong: migrasi POS belum pernah jalan di Supabase).
select count(*) as tabel_di_pos from pg_tables where schemaname = 'pos';

-- d. Versi Postgres.
select version();

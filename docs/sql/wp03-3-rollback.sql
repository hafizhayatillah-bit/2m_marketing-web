-- WP-03: MEMBATALKAN wp03-2-role-database.sql. Jalankan di Supabase -> SQL Editor (sebagai postgres).
-- Sebelum menjalankan: kembalikan DATABASE_URL website di Render ke URL lama (user postgres), karena web_app akan dihapus.
-- Data tidak hilang: semua tabel (website dan POS) dikembalikan ke pemilik postgres, lalu role dihapus.

begin;

-- Pastikan boleh mengambil alih objek milik kedua role.
grant web_app to current_user;
grant pos_app to current_user;

-- Semua objek milik web_app / pos_app (tabel, sequence, schema pos, tipe) kembali ke current_user (postgres).
reassign owned by web_app to current_user;
reassign owned by pos_app to current_user;

-- Hapus hak yang pernah diberikan ke kedua role, lalu role-nya.
drop owned by web_app;
drop owned by pos_app;
drop role web_app;
drop role pos_app;

commit;

select tablename, tableowner from pg_tables where schemaname in ('public', 'pos') order by 1;

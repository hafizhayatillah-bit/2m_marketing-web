-- WP-03 langkah 10, BAGIAN 2: user database terpisah (plan.md keputusan #7 dan #11, pengaman #1).
--   web_app : website FastAPI. Pemilik 13 tabel website di public. TIDAK punya akses ke schema pos.
--   pos_app : API POS (NestJS). Pemilik schema pos. TIDAK punya akses ke tabel website di public.
--
-- Cara pakai (Supabase -> SQL Editor, sebagai postgres):
--   1. Jalankan dulu wp03-1-cek-sebelum.sql dan cocokkan hasilnya.
--   2. Ganti DUA password di bawah (GANTI_...) dengan password kuat dan berbeda (min. 20 karakter acak,
--      huruf+angka saja supaya tidak perlu URL-encode). Simpan di password manager. JANGAN commit.
--   3. Jalankan seluruh isi file ini sekaligus. Semuanya dalam satu transaksi: kalau ada yang gagal, tidak ada yang berubah.
-- Website TETAP jalan dengan DATABASE_URL lama (postgres) setelah ini; baru pindah ke web_app saat deploy WP-03.
-- Membatalkan: wp03-3-rollback.sql.

begin;

-- 1. Role login baru.
create role web_app login password 'GANTI_PASSWORD_WEB_APP';
create role pos_app login password 'GANTI_PASSWORD_POS_APP';

-- Supaya pemilik tabel boleh dipindahkan (Postgres 16+ mewajibkan keanggotaan pada role tujuan).
grant web_app to current_user;
grant pos_app to current_user;

-- 2. Schema pos: milik pos_app. Role lain (termasuk web_app) tidak punya hak apa pun di sana.
create schema if not exists pos;
alter schema pos owner to pos_app;
revoke all on schema pos from public;

-- Objek yang mungkin sudah ada di pos (normalnya kosong) ikut dipindah ke pos_app.
do $$
declare r record;
begin
  for r in select tablename from pg_tables where schemaname = 'pos' loop
    execute format('alter table pos.%I owner to pos_app', r.tablename);
  end loop;
  for r in select t.typname from pg_type t join pg_namespace n on n.oid = t.typnamespace
           where n.nspname = 'pos' and t.typtype = 'e' loop
    execute format('alter type pos.%I owner to pos_app', r.typname);
  end loop;
end $$;

-- 3. Tabel website di public: milik web_app (sequence id ikut pindah otomatis).
--    Hanya daftar ini yang dipindah; tabel lain di public tidak disentuh.
grant usage, create on schema public to web_app;
do $$
declare t text;
begin
  foreach t in array array[
    'alembic_version', 'branches', 'news', 'products', 'promos', 'users', 'featured_products',
    'branch_stock', 'stock_movements', 'orders', 'order_items', 'payments', 'expenses'
  ] loop
    if to_regclass(format('public.%I', t)) is not null then
      execute format('alter table public.%I owner to web_app', t);
    else
      raise notice 'Tabel public.% tidak ada, dilewati', t;
    end if;
  end loop;
end $$;

-- 4. pos_app tidak boleh membaca tabel website. Tabel website kini milik web_app, dan hak dari bawaan Supabase
--    hanya untuk role anon/authenticated/service_role, jadi pos_app tidak punya hak. Ditegaskan sekali lagi:
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tableowner = 'web_app' loop
    execute format('revoke all on public.%I from pos_app', t.tablename);
  end loop;
end $$;

commit;

-- 5. Cek hasil (harus: 13 tabel milik web_app, schema pos milik pos_app).
select tablename, tableowner from pg_tables where schemaname = 'public' order by tablename;
select nspname, pg_get_userbyid(nspowner) as pemilik from pg_namespace where nspname in ('public', 'pos');

-- Migrasi auth email+password + perbaikan hak akses service_role (9 Des 2026).
-- Jalankan di Supabase Dashboard > SQL Editor (project sistem-aset-ptr),
-- SEKALI saja, sebelum deploy kode baru. Tabel users saat ini 0 baris.
--
-- Isi migrasi ini:
--   1. Users: tambah kolom email (UNIQUE + NOT NULL), hapus kolom username.
--      Kode baru mencari/menyimpan user berdasarkan email, bukan username.
--   2. Sessions & login_attempts: kolom username diganti nama jadi email
--      (isinya memang pengenal akun yang dipakai login).
--   3. GRANT untuk service_role atas kelima tabel + sequences.
--      INI PERBAIKAN ERROR REGISTER: migrasi awal hanya mengaktifkan RLS
--      tanpa satu pun GRANT, sehingga service_role tidak punya hak akses
--      tabel sama sekali — semua query Netlify Function ke Supabase gagal
--      dengan 403 "permission denied for table ..." (terlihat di log
--      Netlify Functions pada query pertama register ke login_attempts).
--      service_role memang melewati RLS, tapi tetap butuh hak akses
--      tingkat tabel (GRANT) dari pemilik tabel.

-- ---------- 1. Tabel users: email gantikan username ----------
alter table public.users add column if not exists email text;

alter table public.users alter column email set not null;

create unique index if not exists users_email_unique
  on public.users (email);

alter table public.users drop column if exists username;

-- ---------- 2. Sessions & login_attempts: username -> email ----------
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'sessions'
      and column_name = 'username'
  ) then
    alter table public.sessions rename column username to email;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'login_attempts'
      and column_name = 'username'
  ) then
    alter table public.login_attempts rename column username to email;
  end if;
end $$;

alter index if exists login_attempts_username_idx
  rename to login_attempts_email_idx;

-- ---------- 3. Hak akses service_role (perbaikan error 403) ----------
-- Tanpa GRANT ini, Netlify Function (yang memakai service_role key)
-- tidak bisa membaca/menulis tabel sama sekali, walau RLS dilewati
-- service_role. GRANT SELECT/INSERT/UPDATE/DELETE per tabel + USAGE,
-- SELECT pada sequences (dibutuhkan kolom id identity saat INSERT).
grant select, insert, update, delete on table public.users to service_role;
grant select, insert, update, delete on table public.sessions to service_role;
grant select, insert, update, delete on table public.login_attempts to service_role;
grant select, insert, update, delete on table public.master_items to service_role;
grant select, insert, update, delete on table public.assets to service_role;

grant usage, select on all sequences in schema public to service_role;

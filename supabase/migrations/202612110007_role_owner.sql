-- Role OWNER + registrasi aman (Zan, 11 Des 2026 20:08 WIB).
-- Jalankan di Supabase Dashboard > SQL Editor (project sistem-aset-ptr),
-- SEKALI saja, SEBELUM membuka registrasi (ALLOW_REGISTRATION=true):
-- tanpa migrasi ini akun daftar sendiri (WAKIL_DIVISI divisi kosong)
-- ditolak constraint lama dan role OWNER belum bisa disimpan.
-- Idempoten: aman dijalankan ulang.
--
-- Isi migrasi ini:
--   1. users.role diperluas jadi
--      ('SUPER_ADMIN', 'OWNER', 'ADMIN', 'WAKIL_DIVISI') — OWNER adalah
--      Pak Yudha (owner perusahaan), hak operasionalnya seperti HRGA;
--      Zan (Super Admin) yang mengubah role akun beliau di Kelola
--      Pengguna setelah beliau daftar sendiri.
--   2. Constraint users_divisi_wakil_check (wakil wajib divisi) DIHAPUS:
--      akun hasil daftar sendiri adalah WAKIL_DIVISI dengan divisi
--      kosong dan tidak melihat data apa pun sampai Super Admin
--      mengaktifkannya (mengubah role/divisi di Kelola Pengguna).
--      Kelola Pengguna tetap mewajibkan divisi untuk wakil yang dibuat
--      manual (ditegakkan di API).
--   3. Default users.role diganti 'ADMIN' -> 'WAKIL_DIVISI' (pertahanan
--      berlapis: insert akun tanpa role eksplisit tidak pernah jadi
--      Admin). Akun lama tidak berubah.
--   4. GRANT tidak perlu ditambah (tidak ada tabel/kolom baru).

-- ---------- 1. Peran OWNER ----------
-- Hapus dulu semua check constraint peran yang masih menyebut
-- WAKIL_DIVISI (kecuali yang mengatur divisi), pola sama seperti
-- 202612110002, supaya idempoten dan tidak gagal bila nama constraint
-- berbeda.
do $$
declare
  c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.users'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%role%'
      and pg_get_constraintdef(oid) like '%WAKIL_DIVISI%'
      and pg_get_constraintdef(oid) not like '%divisi%'
  loop
    execute 'alter table public.users drop constraint ' || quote_ident(c.conname);
  end loop;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'users_role_check'
  ) then
    alter table public.users
      add constraint users_role_check
      check (role in ('SUPER_ADMIN', 'OWNER', 'ADMIN', 'WAKIL_DIVISI'));
  end if;
end $$;

-- ---------- 2. Wakil boleh divisi kosong (akun belum diaktifkan) ----
alter table public.users
  drop constraint if exists users_divisi_wakil_check;

-- ---------- 3. Default role paling kecil ---------------------------
alter table public.users
  alter column role set default 'WAKIL_DIVISI';

-- ---------- Verifikasi (satu query; angka harapan di komentar) ------
-- pengguna_owner = 0 (belum ada sebelum Pak Yudha dipromosikan),
-- peran_tidak_dikenal = 0, constraint_divisi_wakil = 0,
-- default_role_wakil = 1.
select 'pengguna_super_admin' as cek, count(*) as jumlah from public.users where role = 'SUPER_ADMIN'
union all
select 'pengguna_owner', count(*) from public.users where role = 'OWNER'
union all
select 'pengguna_admin', count(*) from public.users where role = 'ADMIN'
union all
select 'pengguna_wakil', count(*) from public.users where role = 'WAKIL_DIVISI'
union all
select 'pengguna_total', count(*) from public.users
union all
select 'peran_tidak_dikenal', count(*) from public.users
  where role not in ('SUPER_ADMIN', 'OWNER', 'ADMIN', 'WAKIL_DIVISI')
union all
select 'constraint_divisi_wakil', count(*) from pg_constraint
  where conrelid = 'public.users'::regclass and conname = 'users_divisi_wakil_check'
union all
select 'default_role_wakil', count(*) from information_schema.columns
  where table_schema = 'public' and table_name = 'users' and column_name = 'role'
    and column_default like '%WAKIL_DIVISI%';

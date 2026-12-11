-- Permintaan Digital + Kelola Pengguna (Zan, 11 Des 2026 10:09 WIB).
-- Jalankan di Supabase Dashboard > SQL Editor (project sistem-aset-ptr),
-- SEKALI saja, sebelum/sesudah deploy kode baru (kode baru tetap jalan
-- bila migrasi belum dijalankan: kolom baru dibaca toleran, kecuali
-- gabung ke pengadaan yang memang butuh kolom pengadaan_id).
--
-- Isi migrasi ini:
--   1. users: kolom role ('ADMIN' | 'WAKIL_DIVISI', default 'ADMIN' —
--      akun yang sudah ada tetap Admin GA), divisi (wajib bila
--      WAKIL_DIVISI; satu dari 6 divisi stok Title Case), aktif
--      (boolean, default true — akun nonaktif tidak bisa login).
--   2. permintaan_barang: user_id (siapa yang mengajukan; NULL untuk
--      baris lama), pengadaan_id (tautan ke pengadaan hasil gabungan;
--      NULL bila belum digabung).
--   3. Status permintaan diperluas dengan 'DALAM PENGADAAN' (permintaan
--      yang sudah digabung ke pengadaan — tidak bisa digabung dua kali).
--   4. GRANT service_role (service_role melewati RLS tapi tetap butuh
--      GRANT tabel — pelajaran dari migrasi 202612090002).
--
-- ---------- 1. Tabel users: peran, divisi, aktif ----------
alter table public.users
  add column if not exists role text not null default 'ADMIN'
  check (role in ('ADMIN', 'WAKIL_DIVISI'));

alter table public.users
  add column if not exists divisi text
  check (divisi is null or divisi in ('UFS', 'Kino GT', 'Kino MT', 'FFI', 'Head Office', 'Unilever'));

alter table public.users
  add column if not exists aktif boolean not null default true;

-- Wakil divisi wajib punya divisi; admin tidak wajib.
-- (ADD CONSTRAINT tidak mendukung IF NOT EXISTS, jadi pakai DO block.)
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'users_divisi_wakil_check'
  ) then
    alter table public.users
      add constraint users_divisi_wakil_check
      check (role <> 'WAKIL_DIVISI' or divisi is not null);
  end if;
end $$;

-- ---------- 2. Tabel permintaan_barang: user_id + pengadaan_id ----------
alter table public.permintaan_barang
  add column if not exists user_id bigint
  references public.users(id) on delete set null;

alter table public.permintaan_barang
  add column if not exists pengadaan_id bigint
  references public.pengadaan(id) on delete set null;

create index if not exists permintaan_barang_user_idx
  on public.permintaan_barang (user_id);
create index if not exists permintaan_barang_pengadaan_idx
  on public.permintaan_barang (pengadaan_id);

-- ---------- 3. Status baru 'DALAM PENGADAAN' ----------
-- Check constraint lama bernama permintaan_barang_status_check (dibuat
-- inline di migrasi 202612100003_stok.sql) — ganti dengan daftar baru.
alter table public.permintaan_barang
  drop constraint if exists permintaan_barang_status_check;
alter table public.permintaan_barang
  add constraint permintaan_barang_status_check
  check (status in ('DIAJUKAN', 'DISETUJUI', 'DITOLAK', 'DALAM PENGADAAN'));

-- ---------- 4. Hak akses service_role ----------
grant select, insert, update, delete on table public.users to service_role;
grant select, insert, update, delete on table public.permintaan_barang to service_role;
grant usage, select on all sequences in schema public to service_role;

-- ---------- Verifikasi (angka yang diharapkan ada di komentar) ----------
-- Akun yang sudah ada harus tetap ADMIN dan aktif.
select 'pengguna_total' as cek, count(*) as jumlah from public.users;
select 'pengguna_admin' as cek, count(*) as jumlah from public.users where role = 'ADMIN';
select 'pengguna_wakil' as cek, count(*) as jumlah from public.users where role = 'WAKIL_DIVISI';
select 'pengguna_nonaktif' as cek, count(*) as jumlah from public.users where aktif = false;
-- Kolom baru harus ada.
select 'kolom_users_role' as cek, count(*) as jumlah from information_schema.columns
  where table_schema = 'public' and table_name = 'users' and column_name = 'role';
select 'kolom_users_divisi' as cek, count(*) as jumlah from information_schema.columns
  where table_schema = 'public' and table_name = 'users' and column_name = 'divisi';
select 'kolom_users_aktif' as cek, count(*) as jumlah from information_schema.columns
  where table_schema = 'public' and table_name = 'users' and column_name = 'aktif';
select 'kolom_permintaan_user_id' as cek, count(*) as jumlah from information_schema.columns
  where table_schema = 'public' and table_name = 'permintaan_barang' and column_name = 'user_id';
select 'kolom_permintaan_pengadaan_id' as cek, count(*) as jumlah from information_schema.columns
  where table_schema = 'public' and table_name = 'permintaan_barang' and column_name = 'pengadaan_id';
-- Tidak ada baris lama yang berstatus di luar daftar baru.
select 'status_tidak_dikenal' as cek, count(*) as jumlah from public.permintaan_barang
  where status not in ('DIAJUKAN', 'DISETUJUI', 'DITOLAK', 'DALAM PENGADAAN');

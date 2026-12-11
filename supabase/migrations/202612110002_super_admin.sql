-- Peran SUPER_ADMIN + kolom status_sebelum_gabung (Zan, 11 Des 2026 10:44 WIB).
-- Jalankan di Supabase Dashboard > SQL Editor (project sistem-aset-ptr),
-- SEKALI saja, sebelum/sesudah deploy kode baru (kode baru tetap jalan
-- bila migrasi belum dijalankan: peran SUPER_ADMIN belum ada di DB sampai
-- migrasi ini jalan, tapi pengguna lama tetap ADMIN + aktif).
--
-- Isi migrasi ini:
--   1. users.role diperluas jadi ('SUPER_ADMIN', 'ADMIN', 'WAKIL_DIVISI')
--      — check constraint lama dari 202612110001 diganti. Akun Zan
--      (uzhantheforev@gmail.com) diubah jadi SUPER_ADMIN; 2 akun lain
--      tetap ADMIN.
--   2. permintaan_barang.status_sebelum_gabung: status permintaan
--      sebelum digabung ke pengadaan (DIAJUKAN/DISETUJUI; NULL bila belum
--      pernah digabung) — dipakai untuk mengembalikan status bila
--      pengadaan gabungan dihapus.
--   3. GRANT tidak perlu ditambah (kolom baru di tabel yang sudah
--      diberi GRANT service_role di migrasi sebelumnya).
--
-- ---------- 1. Peran SUPER_ADMIN ----------
-- Check constraint role dari 202612110001 dibuat inline (nama bawaan
-- Postgres: users_role_check). Hapus dulu semua check constraint peran
-- yang masih menyebut WAKIL_DIVISI (kecuali yang mengatur divisi),
-- supaya migrasi ini idempoten dan tidak gagal bila nama constraint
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
      check (role in ('SUPER_ADMIN', 'ADMIN', 'WAKIL_DIVISI'));
  end if;
end $$;

-- Akun Zan (pembuat + pemilik sistem) menjadi Super Admin.
update public.users set role = 'SUPER_ADMIN'
where email = 'uzhantheforev@gmail.com';

-- ---------- 2. Kolom status_sebelum_gabung ----------
alter table public.permintaan_barang
  add column if not exists status_sebelum_gabung text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'permintaan_status_sebelum_gabung_check'
  ) then
    alter table public.permintaan_barang
      add constraint permintaan_status_sebelum_gabung_check
      check (status_sebelum_gabung is null
        or status_sebelum_gabung in ('DIAJUKAN', 'DISETUJUI'));
  end if;
end $$;

-- ---------- Verifikasi (angka yang diharapkan ada di komentar) ----------
-- Tepat 1 Super Admin, yaitu akun Zan.
select 'pengguna_super_admin' as cek, count(*) as jumlah from public.users where role = 'SUPER_ADMIN';
select 'super_admin_zan' as cek, count(*) as jumlah from public.users where role = 'SUPER_ADMIN' and email = 'uzhantheforev@gmail.com';
select 'pengguna_admin' as cek, count(*) as jumlah from public.users where role = 'ADMIN';
select 'pengguna_wakil' as cek, count(*) as jumlah from public.users where role = 'WAKIL_DIVISI';
select 'pengguna_total' as cek, count(*) as jumlah from public.users;
-- Tidak ada peran di luar daftar baru.
select 'peran_tidak_dikenal' as cek, count(*) as jumlah from public.users
  where role not in ('SUPER_ADMIN', 'ADMIN', 'WAKIL_DIVISI');
-- Kolom baru harus ada.
select 'kolom_status_sebelum_gabung' as cek, count(*) as jumlah from information_schema.columns
  where table_schema = 'public' and table_name = 'permintaan_barang' and column_name = 'status_sebelum_gabung';
-- Tidak ada nilai status_sebelum_gabung di luar daftar.
select 'status_sebelum_tidak_dikenal' as cek, count(*) as jumlah from public.permintaan_barang
  where status_sebelum_gabung is not null
    and status_sebelum_gabung not in ('DIAJUKAN', 'DISETUJUI');

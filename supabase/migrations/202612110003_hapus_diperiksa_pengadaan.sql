-- Hapus langkah "Diperiksa" dari alur pengadaan (Zan, 11 Des 2026 11:16 WIB).
-- Alur baru 2 langkah: DIAJUKAN -> DISETUJUI (Manager/Finance, hanya lewat
-- validasi foto form bertanda tangan) atau DITOLAK.
-- Jalankan di Supabase Dashboard > SQL Editor (project sistem-aset-ptr),
-- SEKALI saja, sebelum/sesudah deploy kode baru (kode baru menolak
-- DIPERIKSA di zod; tanpa migrasi ini, pengajuan lama yang masih DIPERIKSA
-- akan gagal disimpan ulang karena check constraint baru menolaknya).
--
-- Isi migrasi ini:
--   1. Pengadaan yang masih berstatus DIPERIKSA diubah jadi DIAJUKAN
--      (masih menunggu persetujuan Manager Finance — contoh: pengajuan
--      HRGA–Desember Rp170.000).
--   2. Check constraint status pengadaan diganti: 'DIPERIKSA' tidak lagi
--      valid; yang tersisa ('DIAJUKAN', 'DISETUJUI', 'DITOLAK').
--
-- ---------- 1. DIPERIKSA lama -> DIAJUKAN ----------
update public.pengadaan set status = 'DIAJUKAN' where status = 'DIPERIKSA';

-- ---------- 2. Ganti check constraint status ----------
-- Check constraint status dari 202612100003 dibuat inline (nama bawaan
-- Postgres: pengadaan_status_check). Hapus dulu semua check constraint
-- status yang masih menyebut DIPERIKSA, supaya migrasi ini idempoten
-- dan tidak gagal bila nama constraint berbeda.
do $$
declare
  c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.pengadaan'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%status%'
      and pg_get_constraintdef(oid) like '%DIPERIKSA%'
  loop
    execute 'alter table public.pengadaan drop constraint ' || quote_ident(c.conname);
  end loop;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'pengadaan_status_check'
  ) then
    alter table public.pengadaan
      add constraint pengadaan_status_check
      check (status in ('DIAJUKAN', 'DISETUJUI', 'DITOLAK'));
  end if;
end $$;

-- ---------- Verifikasi (angka yang diharapkan ada di komentar) ----------
-- Setelah migrasi (data live 11 Des 2026: 2 pengajuan): DIAJUKAN 1
-- (HRGA–Desember, tadinya DIPERIKSA), DISETUJUI 1 (5 Nov 2026),
-- DITOLAK 0, DIPERIKSA 0.
select 'pengadaan_diajukan' as cek, count(*) as jumlah from public.pengadaan where status = 'DIAJUKAN';
select 'pengadaan_disetujui' as cek, count(*) as jumlah from public.pengadaan where status = 'DISETUJUI';
select 'pengadaan_ditolak' as cek, count(*) as jumlah from public.pengadaan where status = 'DITOLAK';
select 'pengadaan_diperiksa' as cek, count(*) as jumlah from public.pengadaan where status = 'DIPERIKSA';
select 'pengadaan_total' as cek, count(*) as jumlah from public.pengadaan;
-- Tidak ada status di luar daftar baru.
select 'status_tidak_dikenal' as cek, count(*) as jumlah from public.pengadaan
  where status not in ('DIAJUKAN', 'DISETUJUI', 'DITOLAK');
-- Constraint lama yang menyebut DIPERIKSA harus sudah tidak ada.
select 'constraint_lama_diperiksa' as cek, count(*) as jumlah from pg_constraint
  where conrelid = 'public.pengadaan'::regclass and contype = 'c'
    and pg_get_constraintdef(oid) like '%DIPERIKSA%';
-- Constraint baru harus ada.
select 'constraint_baru_ada' as cek, count(*) as jumlah from pg_constraint
  where conname = 'pengadaan_status_check';

-- Migrasi 202612100002 — Rename Lokasi→Divisi, Sub Lokasi→Lokasi;
-- kendaraan.kategori + kendaraan.divisi; tabel servis_kendaraan.
-- Idempoten (aman dijalankan ulang).
-- URUTAN JALAN DI SUPABASE SQL EDITOR (setelah deploy kode baru):
--   1. file ini
--   2. supabase/seed-kendaraan-pengiriman.sql
--   3. supabase/seed-monitoring-service.sql

-- 1) Rename kolom assets.lokasi -> divisi, assets.sub_lokasi -> lokasi
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'assets'
               and column_name = 'lokasi') then
    alter table public.assets rename column lokasi to divisi;
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'assets'
               and column_name = 'sub_lokasi') then
    alter table public.assets rename column sub_lokasi to lokasi;
  end if;
end $$;

-- 2) Kategori master_items mengikuti nama baru.
--    WAJIB dulu: CHECK lama (dari migrasi awal) hanya mengizinkan
--    ('jenis','nama_aset','lokasi','sub_lokasi','ruangan','pengguna') —
--    nilai baru 'divisi' ditolak (ERROR 23514) kalau constraint tidak diperbarui.
do $$
begin
  if exists (select 1 from pg_constraint where conname = 'master_items_category_check') then
    alter table public.master_items drop constraint master_items_category_check;
  end if;
end $$;
alter table public.master_items
  add constraint master_items_category_check
  check (category in ('jenis','nama_aset','divisi','lokasi','ruangan','pengguna'));
update public.master_items set category = 'divisi' where category = 'lokasi';
update public.master_items set category = 'lokasi' where category = 'sub_lokasi';

-- 3) Kendaraan: kategori + divisi
alter table public.kendaraan
  add column if not exists kategori text
    check (kategori is null or kategori in ('Pengiriman', 'Operasional'));
alter table public.kendaraan add column if not exists divisi text;
-- Backfill 3 kendaraan lama (semuanya KOPO MIX, Pengiriman)
update public.kendaraan
  set kategori = coalesce(kategori, 'Pengiriman'),
      divisi = coalesce(divisi, 'KOPO MIX')
  where nomor_polisi in ('B 9787 BXI', 'B 9857 SCM', 'D 8764 GL');

-- 4) Tabel servis_kendaraan (riwayat service per unit)
create table if not exists public.servis_kendaraan (
  id bigint generated always as identity primary key,
  kendaraan_id bigint references public.kendaraan(id) on delete set null,
  nomor_polisi text not null,
  divisi text,
  tanggal date,
  km_awal numeric,
  km_akhir numeric,
  jenis_service text,
  item text,
  qty numeric,
  satuan text,
  harga_satuan numeric,
  total numeric,
  pic text,
  remark text,
  created_at timestamptz not null default now()
);
alter table public.servis_kendaraan enable row level security;
-- RLS terkunci: tanpa policy anon/authenticated (akses hanya via service_role)
grant select, insert, update, delete on public.servis_kendaraan to service_role;
grant usage, select on sequence public.servis_kendaraan_id_seq to service_role;
-- Index dedupe (plat, tanggal, jenis, item, total); NULLS NOT DISTINCT
-- (Postgres 15+, ditaruh di level index — BUKAN per kolom — supaya sintaks diterima).
create unique index if not exists servis_kendaraan_dedupe_idx
  on public.servis_kendaraan
  (nomor_polisi, tanggal, jenis_service, item, total) nulls not distinct;
create index if not exists servis_kendaraan_plat_idx
  on public.servis_kendaraan (nomor_polisi);
create index if not exists servis_kendaraan_divisi_idx
  on public.servis_kendaraan (divisi);
create index if not exists servis_kendaraan_tanggal_idx
  on public.servis_kendaraan (tanggal);

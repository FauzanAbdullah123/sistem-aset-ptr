-- Update 10 Des 2026: kolom Spesifikasi + Tahun Perolehan di aset,
-- dan tabel Data Kendaraan. Jalankan sekali di SQL Editor Supabase
-- (project sistem-aset-ptr) sebelum deploy kode baru. Aman dijalankan ulang.
--
-- Disalin dari migrasi artifact yang sama (202612100001 di demo), ditambah
-- GRANT ke service_role untuk tabel kendaraan + sequence-nya. Tanpa GRANT
-- ini, API serverless (yang memakai service_role key) tidak bisa
-- membaca/menulis tabel kendaraan sama sekali — pelajaran dari error
-- 42501/403 saat registrasi dulu (migrasi 202612090002): service_role
-- memang melewati RLS, tapi tetap butuh hak akses tingkat tabel.

alter table public.assets
  add column if not exists spesifikasi text
    check (spesifikasi is null or char_length(spesifikasi) <= 500);
alter table public.assets
  add column if not exists tahun_perolehan integer
    check (tahun_perolehan is null or tahun_perolehan between 1950 and 2100);
update public.assets
  set tahun_perolehan = extract(year from tanggal_masuk)::integer
  where tahun_perolehan is null;

create table if not exists public.kendaraan (
  id bigint generated always as identity primary key,
  pic text check (pic is null or char_length(pic) <= 80),
  nomor_polisi text not null unique
    check (char_length(nomor_polisi) between 1 and 20),
  merk text not null check (char_length(merk) between 1 and 80),
  jenis_kendaraan text not null
    check (char_length(jenis_kendaraan) between 1 and 80),
  tahun integer check (tahun is null or tahun between 1950 and 2100),
  no_rangka text check (no_rangka is null or char_length(no_rangka) <= 40),
  no_mesin text check (no_mesin is null or char_length(no_mesin) <= 40),
  no_bpkb text check (no_bpkb is null or char_length(no_bpkb) <= 40),
  tgl_perpanjang_stnk date,
  tgl_pajak date,
  no_kir text check (no_kir is null or char_length(no_kir) <= 40),
  tgl_kir date,
  kondisi text not null default 'BAIK'
    check (char_length(kondisi) between 1 and 80),
  tanggal_beli date,
  harga bigint check (harga is null or harga >= 0),
  catatan text check (catatan is null or char_length(catatan) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- RLS aktif tanpa policy anon/authenticated = terkunci, sama seperti
-- tabel lain; hanya API serverless (service_role) yang mengakses.
alter table public.kendaraan enable row level security;

-- Hak akses service_role (wajib; lihat catatan di atas).
grant select, insert, update, delete on table public.kendaraan to service_role;
grant usage, select on sequence public.kendaraan_id_seq to service_role;

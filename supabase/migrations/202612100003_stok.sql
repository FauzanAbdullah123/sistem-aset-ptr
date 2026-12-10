-- Migrasi 202612100003 — Menu Manajemen Stok (Zan, 10 Des 2026 22:38 WIB).
-- Tabel: stok_gudang, stok_barang, stok_transaksi, permintaan_barang,
--        pengadaan, pengadaan_item.
-- Data awal diimpor dari file Sistem_ATK_2026_Bulanan_Mingguan_6_Divisi
-- (supabase/seed-stok.sql, dihasilkan scripts/gen-seed-stok.py).
-- URUTAN JALAN DI SUPABASE SQL EDITOR (setelah deploy kode baru):
--   1. file ini
--   2. supabase/seed-stok.sql
-- Idempoten (aman dijalankan ulang).

-- 1) Master gudang (satu gudang pusat ATK di seed; gudang lain ditambah
--    admin dari aplikasi). Lokasi/penanggung jawab boleh kosong.
create table if not exists public.stok_gudang (
  id bigint generated always as identity primary key,
  kode text not null unique,
  nama text not null,
  lokasi text,
  penanggung_jawab text,
  keterangan text,
  created_at timestamptz not null default now()
);
alter table public.stok_gudang enable row level security;
grant select, insert, update, delete on public.stok_gudang to service_role;
grant usage, select on sequence public.stok_gudang_id_seq to service_role;

-- 2) Master barang ATK. stok_awal = stok awal periode (dari file Excel);
--    stok_minimum = ambang restock per item (status "Perlu Restock" dihitung
--    dari sisa < stok_minimum, BUKAN di-hardcode). Sisa stok dihitung
--    aplikasi: stok_awal + total MASUK - total KELUAR.
create table if not exists public.stok_barang (
  id bigint generated always as identity primary key,
  kode_barang text not null unique,
  nama_barang text not null,
  satuan text,
  harga_satuan numeric,
  stok_awal numeric not null default 0,
  stok_minimum numeric not null default 0,
  keterangan text,
  created_at timestamptz not null default now()
);
alter table public.stok_barang enable row level security;
grant select, insert, update, delete on public.stok_barang to service_role;
grant usage, select on sequence public.stok_barang_id_seq to service_role;
-- Nama barang unik tanpa peduli huruf besar/kecil (di Excel ada
-- 'Slip Bank'/'Slip bank' dan 'CAP PTR'/'Cap PTR' yang barangnya sama).
create unique index if not exists stok_barang_nama_unik_idx
  on public.stok_barang (lower(btrim(nama_barang)));

-- 3) Permintaan barang per divisi. Status mengikuti file Excel:
--    DIAJUKAN / DISETUJUI / DITOLAK. Jumlah boleh NULL (ada baris Excel
--    yang jumlahnya kosong karena belum diisi).
create table if not exists public.permintaan_barang (
  id bigint generated always as identity primary key,
  tanggal date not null,
  divisi text not null,
  pemohon text,
  barang_id bigint references public.stok_barang(id) on delete set null,
  nama_barang text not null,
  spesifikasi text,
  jumlah numeric,
  satuan text,
  harga_satuan numeric,
  total numeric,
  status text not null default 'DIAJUKAN'
    check (status in ('DIAJUKAN', 'DISETUJUI', 'DITOLAK')),
  created_at timestamptz not null default now()
);
alter table public.permintaan_barang enable row level security;
grant select, insert, update, delete on public.permintaan_barang to service_role;
grant usage, select on sequence public.permintaan_barang_id_seq to service_role;
create index if not exists permintaan_barang_divisi_idx on public.permintaan_barang (divisi);
create index if not exists permintaan_barang_tanggal_idx on public.permintaan_barang (tanggal);
create index if not exists permintaan_barang_status_idx on public.permintaan_barang (status);

-- 4) Transaksi keluar/masuk barang. MASUK = pembelian (dari sheet
--    "Barang Masuk"); KELUAR = permintaan yang DISETUJUI (dari sheet
--    "Permintaan Divisi", permintaan_id menautkan ke permintaan asalnya).
--    nama_barang disimpan sebagai snapshot supaya riwayat tetap utuh
--    walau master barang dihapus/diubah namanya.
create table if not exists public.stok_transaksi (
  id bigint generated always as identity primary key,
  tanggal date not null,
  jenis text not null check (jenis in ('MASUK', 'KELUAR')),
  barang_id bigint references public.stok_barang(id) on delete set null,
  nama_barang text not null,
  no_nota text,
  jumlah numeric not null,
  satuan text,
  harga_satuan numeric,
  total numeric,
  supplier text,
  gudang_id bigint references public.stok_gudang(id) on delete set null,
  divisi text,
  dicatat_oleh text,
  permintaan_id bigint references public.permintaan_barang(id) on delete set null,
  keterangan text,
  created_at timestamptz not null default now()
);
alter table public.stok_transaksi enable row level security;
grant select, insert, update, delete on public.stok_transaksi to service_role;
grant usage, select on sequence public.stok_transaksi_id_seq to service_role;
create index if not exists stok_transaksi_barang_idx on public.stok_transaksi (barang_id);
create index if not exists stok_transaksi_tanggal_idx on public.stok_transaksi (tanggal);
create index if not exists stok_transaksi_divisi_idx on public.stok_transaksi (divisi);
create index if not exists stok_transaksi_permintaan_idx on public.stok_transaksi (permintaan_id);

-- 5) Pengadaan barang — satu pengajuan berisi banyak item (header + lines),
--    mengikuti sheet 6 "Form Belanja ATK": Tanggal Pengajuan, Periode
--    Kebutuhan, Divisi/Departemen, Nama Pemohon, lalu daftar item.
--    Status mengikuti alur persetujuan form: DIAJUKAN -> DIPERIKSA (GA)
--    -> DISETUJUI (Manager/Finance), atau DITOLAK.
--    ppn_persen = PPN opsional di form (11% di kedua contoh form Excel).
create table if not exists public.pengadaan (
  id bigint generated always as identity primary key,
  tanggal_pengajuan date not null,
  periode_kebutuhan text not null,
  divisi text not null,
  pemohon text not null,
  ppn_persen numeric not null default 0,
  status text not null default 'DIAJUKAN'
    check (status in ('DIAJUKAN', 'DIPERIKSA', 'DISETUJUI', 'DITOLAK')),
  keterangan text,
  created_at timestamptz not null default now()
);
alter table public.pengadaan enable row level security;
grant select, insert, update, delete on public.pengadaan to service_role;
grant usage, select on sequence public.pengadaan_id_seq to service_role;
create index if not exists pengadaan_divisi_idx on public.pengadaan (divisi);
create index if not exists pengadaan_tanggal_idx on public.pengadaan (tanggal_pengajuan);
create index if not exists pengadaan_status_idx on public.pengadaan (status);

create table if not exists public.pengadaan_item (
  id bigint generated always as identity primary key,
  pengadaan_id bigint not null references public.pengadaan(id) on delete cascade,
  nama_barang text not null,
  merk_spesifikasi text,
  satuan text,
  qty numeric not null,
  harga_satuan numeric,
  keterangan text,
  created_at timestamptz not null default now()
);
alter table public.pengadaan_item enable row level security;
grant select, insert, update, delete on public.pengadaan_item to service_role;
grant usage, select on sequence public.pengadaan_item_id_seq to service_role;
create index if not exists pengadaan_item_pengadaan_idx on public.pengadaan_item (pengadaan_id);

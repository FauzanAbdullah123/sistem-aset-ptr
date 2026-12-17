-- Migrasi 202612170001 — Penerimaan barang pengadaan (Zan, 17 Des 2026).
-- Semi-otomatis: pengadaan DISETUJUI Finance, barang tiba di HO, HRGA
-- konfirmasi qty diterima per item lewat tombol "Barang Diterima";
-- server membuat transaksi MASUK (stok nambah) + baris riwayat di
-- tabel ini. Kunci unik (kunci_idempoten, pengadaan_item_id) membuat
-- submit ulang/retry/dobel klik tidak menggandakan penerimaan.
-- Jalankan di Supabase Dashboard > SQL Editor. Idempoten (aman diulang).
-- Catatan: kode aplikasi tetap jalan sebelum migrasi ini dijalankan —
-- penerimaan dicatat sebagai transaksi MASUK bertanda khusus dan
-- riwayatnya digabung tanpa dobel sesudah tabel ini ada.

create table if not exists public.pengadaan_penerimaan (
  id bigint generated always as identity primary key,
  pengadaan_id bigint not null references public.pengadaan(id) on delete cascade,
  pengadaan_item_id bigint not null references public.pengadaan_item(id) on delete cascade,
  stok_transaksi_id bigint references public.stok_transaksi(id) on delete set null,
  qty numeric not null check (qty > 0),
  tanggal date not null,
  catatan text,
  diterima_oleh text,
  kunci_idempoten text not null,
  created_at timestamptz not null default now(),
  unique (kunci_idempoten, pengadaan_item_id)
);
alter table public.pengadaan_penerimaan enable row level security;
grant select, insert, update, delete on public.pengadaan_penerimaan to service_role;
grant usage, select on sequence public.pengadaan_penerimaan_id_seq to service_role;
create index if not exists pengadaan_penerimaan_pengadaan_idx
  on public.pengadaan_penerimaan (pengadaan_id);
create index if not exists pengadaan_penerimaan_item_idx
  on public.pengadaan_penerimaan (pengadaan_item_id);

-- Verifikasi: tabel ada + kunci unik anti-dobel terpasang.
select 'tabel pengadaan_penerimaan' as cek, count(*) as jumlah
  from information_schema.tables
  where table_schema = 'public' and table_name = 'pengadaan_penerimaan'; -- harap 1
select 'kunci unik idempoten' as cek, count(*) as jumlah
  from pg_indexes
  where schemaname = 'public'
    and tablename = 'pengadaan_penerimaan'
    and indexdef ilike '%unique%kunci_idempoten%pengadaan_item_id%'; -- harap >= 1

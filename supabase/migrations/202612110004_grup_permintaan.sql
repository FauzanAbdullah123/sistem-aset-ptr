-- Migrasi 202612110004 — Identitas pengajuan permintaan multi-item
-- (Zan, 11 Des 2026 11:27 WIB: form permintaan bisa input BANYAK item
-- sekaligus dalam satu kali simpan).
--
-- Satu pengajuan = satu permintaan dengan N item yang disimpan sebagai N
-- baris permintaan_barang. Kolom grup_id mengikat item-item satu
-- pengajuan supaya tetap bersama (mis. untuk edit/hapus per pengajuan
-- di kemudian hari). Nilainya UUID yang dibuat server saat
-- createPermintaanMulti; baris LAMA dibiarkan NULL — tiap baris lama
-- diperlakukan sebagai pengajuannya sendiri.
--
-- Jalankan di Supabase Dashboard > SQL Editor (project sistem-aset-ptr),
-- SEKALI saja, setelah deploy kode baru. Kode baru tetap jalan bila
-- migrasi belum dijalankan: createPermintaanMulti menyimpan tanpa
-- grup_id bila kolom belum ada (pola yang sama dengan fallback user_id
-- di migrasi 202612110001).
--
-- Idempoten (aman dijalankan ulang).

-- ---------- 1. Kolom grup_id di permintaan_barang ----------
alter table public.permintaan_barang
  add column if not exists grup_id text;

create index if not exists permintaan_barang_grup_idx
  on public.permintaan_barang (grup_id);

-- ---------- 2. Hak akses service_role ----------
grant select, insert, update, delete on table public.permintaan_barang to service_role;

-- ---------- Verifikasi (angka yang diharapkan ada di komentar) ----------
-- Kolom baru harus ada.
select 'kolom_permintaan_grup_id' as cek, count(*) as jumlah from information_schema.columns
  where table_schema = 'public' and table_name = 'permintaan_barang' and column_name = 'grup_id';
-- Index harus ada.
select 'index_permintaan_grup' as cek, count(*) as jumlah from pg_indexes
  where schemaname = 'public' and tablename = 'permintaan_barang' and indexname = 'permintaan_barang_grup_idx';
-- Data lama tidak berubah: semua baris tetap ada, grup_id masih NULL
-- (pengajuan lama = satu baris satu pengajuan).
select 'permintaan_total' as cek, count(*) as jumlah from public.permintaan_barang;
select 'permintaan_tanpa_grup' as cek, count(*) as jumlah from public.permintaan_barang
  where grup_id is null;

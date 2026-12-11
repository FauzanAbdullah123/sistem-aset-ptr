-- Migrasi 202612110006 — Jenis aset Inggris diganti Indonesia
-- (Zan, 11 Des 2026 15:11 WIB: "Office Equipment" tidak muncul di
-- pilihan jenis saat edit; artinya sama dengan "Peralatan Kantor"
-- yang sudah ada di master jenis, jadi dobel. Keputusan Zan:
--   Office Equipment    -> Peralatan Kantor
--   Warehouse Equipment -> Peralatan Gudang
-- di semua tempat.)
--
-- Latar: 283 aset FFI Horeca dari Excel berjenis Inggris
-- (Office Equipment 28 unit, Warehouse Equipment 255 unit) dan seed
-- FFI juga memasukkan baris master jenis Inggris + extra nama_aset
-- Inggris ('Office equipment' huruf e kecil di extra). Master jenis
-- bawaan API memakai nama Indonesia, jadi nilai Inggris tidak cocok
-- dengan opsi mana pun di form edit (tampil blank).
--
-- Yang diubah migrasi ini (pencocokan tidak peka huruf besar/kecil
-- dan spasi tepi, karena extra lama 'Office equipment'):
--   1. assets.jenis
--   2. master_items.extra untuk category='nama_aset'
--   3. master_items category='jenis': pastikan tepat satu
--      'Peralatan Kantor' dan satu 'Peralatan Gudang'; baris Inggris
--      (dan varian kapitalisasi nama Indonesia) dihapus setelah
--      baris Indonesia dipastikan ada. Unique (category, name)
--      menjaga tidak ada duplikat persis.
--
-- Tabel lain sudah dicek dan TIDAK menyimpan jenis aset, jadi tidak
-- disentuh: kendaraan.jenis_kendaraan (jenis kendaraan),
-- stok_barang.jenis_barang (kode kategori stok ATK/AKB/dst),
-- servis_kendaraan.jenis_service, permintaan_barang/pengadaan_item
-- (snapshot nama barang, bukan jenis aset). Tidak ada tabel riwayat
-- aset.
--
-- Jalankan di Supabase Dashboard > SQL Editor (project
-- sistem-aset-ptr), SEKALI saja. Idempoten (aman dijalankan ulang:
-- sesudah jalan pertama tidak ada lagi nilai Inggris yang cocok,
-- insert master kena on conflict do nothing).
-- Urutan aman: migrasi ini murni data; boleh sebelum/sesudah deploy
-- kode seed. Begitu migrasi jalan, form edit langsung menampilkan
-- jenis Indonesia yang cocok dengan opsi master.

-- ---------- 1. assets.jenis ----------
update public.assets
  set jenis = 'Peralatan Kantor'
  where lower(btrim(jenis)) = 'office equipment';

update public.assets
  set jenis = 'Peralatan Gudang'
  where lower(btrim(jenis)) = 'warehouse equipment';

-- ---------- 2. master_items.extra (standar jenis per nama aset) ----------
update public.master_items
  set extra = 'Peralatan Kantor'
  where category = 'nama_aset'
    and extra is not null
    and lower(btrim(extra)) = 'office equipment';

update public.master_items
  set extra = 'Peralatan Gudang'
  where category = 'nama_aset'
    and extra is not null
    and lower(btrim(extra)) = 'warehouse equipment';

-- ---------- 3. master_items category='jenis': gabung Inggris ----------
-- Pastikan baris Indonesia ada persis satu (unique category+name).
insert into public.master_items (category, name) values
  ('jenis', 'Peralatan Kantor'),
  ('jenis', 'Peralatan Gudang')
on conflict (category, name) do nothing;

-- Hapus baris jenis Inggris + varian kapitalisasi/spasi nama
-- Indonesia yang bukan ejaan persis, supaya tersisa tepat satu
-- 'Peralatan Kantor' dan satu 'Peralatan Gudang'.
delete from public.master_items
  where category = 'jenis'
    and (
      lower(btrim(name)) in ('office equipment', 'warehouse equipment')
      or (
        lower(btrim(name)) in ('peralatan kantor', 'peralatan gudang')
        and name not in ('Peralatan Kantor', 'Peralatan Gudang')
      )
    );

-- ---------- Verifikasi (satu hasil, angka diharapkan di komentar) ----------
-- aset_jenis: Peralatan Gudang = 255, Peralatan Kantor = 28
-- (jenis lain apa adanya bila ada), aset_total = 283,
-- master_jenis_peralatan_kantor = 1, master_jenis_peralatan_gudang = 1,
-- semua sisa_*_inggris = 0.
select cek, jumlah from (
  select 'aset_jenis: ' || jenis as cek, count(*) as jumlah
    from public.assets group by jenis
  union all
  select 'aset_total', count(*) from public.assets
  union all
  select 'master_jenis_peralatan_kantor', count(*)
    from public.master_items
    where category = 'jenis' and name = 'Peralatan Kantor'
  union all
  select 'master_jenis_peralatan_gudang', count(*)
    from public.master_items
    where category = 'jenis' and name = 'Peralatan Gudang'
  union all
  select 'sisa_assets_jenis_inggris', count(*)
    from public.assets
    where lower(btrim(jenis)) in ('office equipment', 'warehouse equipment')
  union all
  select 'sisa_master_name_inggris', count(*)
    from public.master_items
    where lower(btrim(name)) in ('office equipment', 'warehouse equipment')
  union all
  select 'sisa_master_extra_inggris', count(*)
    from public.master_items
    where extra is not null
      and lower(btrim(extra)) in ('office equipment', 'warehouse equipment')
) as verifikasi
order by cek;

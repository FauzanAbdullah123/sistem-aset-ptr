-- Migrasi 202612170002 — Backfill transaksi stok yatim (Zan, 17 Des 2026).
-- Transaksi Keluar Masuk manual lama bisa tersimpan barang_id NULL +
-- nama bebas, sedangkan Stok Gudang hanya menampilkan master
-- stok_barang, jadi transaksi yatim tidak muncul dan stoknya tidak
-- terhitung. Kode aplikasi sekarang membuatkan master otomatis saat
-- transaksi manual disimpan; file ini membereskan data yatim yang
-- sudah terlanjur ada: buat master per nama yatim (jenis AUL, kode
-- AUL-### lanjut dari terbesar, satuan + harga dari transaksi
-- terakhir nama itu), lalu hubungkan transaksinya.
-- Jalankan di Supabase Dashboard > SQL Editor. Idempoten (aman diulang).

-- 0) Sisa data tes "bawang" (Zan cuma ngetes lalu menghapusnya
--    sendiri): bersihkan bila masih ada yang tertinggal, supaya
--    Stok Gudang tidak kotor. Master hanya dihapus bila hasil
--    buatan otomatis transaksi manual/backfill dan sudah tidak
--    dirujuk transaksi/permintaan/pengadaan mana pun.
delete from public.stok_transaksi
 where barang_id is null
   and lower(btrim(nama_barang)) = 'bawang';
delete from public.stok_barang b
 where lower(btrim(b.nama_barang)) = 'bawang'
   and b.keterangan in ('Dari transaksi manual', 'Dari transaksi manual (backfill)')
   and not exists (select 1 from public.stok_transaksi t where t.barang_id = b.id)
   and not exists (select 1 from public.permintaan_barang p where p.barang_id = b.id)
   and not exists (select 1 from public.pengadaan_item i where i.barang_id = b.id);

-- 1) Buat master untuk tiap nama yatim yang belum ada di katalog.
with yatim as (
  select distinct on (lower(btrim(t.nama_barang)))
         lower(btrim(t.nama_barang)) as kunci,
         initcap(lower(btrim(t.nama_barang))) as nama,
         t.satuan,
         t.harga_satuan
    from public.stok_transaksi t
   where t.barang_id is null
     and btrim(t.nama_barang) <> ''
     and not exists (
       select 1 from public.stok_barang b
        where lower(btrim(b.nama_barang)) = lower(btrim(t.nama_barang))
     )
   order by lower(btrim(t.nama_barang)), t.tanggal desc, t.id desc
),
awal as (
  select coalesce(max((substring(kode_barang from '^AUL-([0-9]+)$'))::int), 0) as maks
    from public.stok_barang
   where kode_barang ~ '^AUL-[0-9]+$'
),
bernomor as (
  select y.*, row_number() over (order by y.nama) as urut
    from yatim y
)
insert into public.stok_barang
  (kode_barang, jenis_barang, nama_barang, satuan, harga_satuan,
   stok_awal, stok_minimum, keterangan)
select 'AUL-' || lpad((a.maks + b.urut)::text, 3, '0'),
       'AUL',
       b.nama,
       nullif(initcap(lower(btrim(coalesce(b.satuan, '')))), ''),
       b.harga_satuan,
       0,
       5,
       'Dari transaksi manual (backfill)'
  from bernomor b cross join awal a
on conflict do nothing;

-- 2) Hubungkan semua transaksi yatim ke master nama yang sama
--    (case-insensitive), samakan snapshot namanya dengan master.
update public.stok_transaksi t
   set barang_id = b.id,
       nama_barang = b.nama_barang
  from public.stok_barang b
 where t.barang_id is null
   and lower(btrim(b.nama_barang)) = lower(btrim(t.nama_barang));

-- Verifikasi: transaksi yatim tersisa harap 0, sisa tes bawang harap 0.
select 'transaksi yatim tersisa' as cek, count(*) as jumlah
  from public.stok_transaksi
 where barang_id is null;
select 'sisa tes bawang' as cek, count(*) as jumlah
  from public.stok_transaksi
 where lower(btrim(nama_barang)) = 'bawang';

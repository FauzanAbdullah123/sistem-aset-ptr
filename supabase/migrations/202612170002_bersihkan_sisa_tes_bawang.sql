-- Migrasi 202612170002 — Bersihkan sisa data tes "bawang"
-- (Zan, 17 Des 2026). Zan cuma ngetes mengisi barang "bawang" yang
-- tidak ada di katalog di menu Keluar Masuk, lalu menghapusnya
-- sendiri. Arah final Zan: barang baru diinput lewat Stok
-- Gudang/Data Master, BUKAN dibuat otomatis dari form transaksi;
-- form + server sekarang menolak nama yang tidak ada di katalog.
-- File ini hanya memastikan tidak ada sisa tes itu yang tertinggal
-- (transaksi yatim dan/atau master hasil buatan otomatis sesaat),
-- supaya Stok Gudang tidak kotor. Idempoten (aman diulang).
-- Jalankan di Supabase Dashboard > SQL Editor.

delete from public.stok_transaksi
 where barang_id is null
   and lower(btrim(nama_barang)) = 'bawang';

delete from public.stok_barang b
 where lower(btrim(b.nama_barang)) = 'bawang'
   and b.keterangan in ('Dari transaksi manual', 'Dari transaksi manual (backfill)')
   and not exists (select 1 from public.stok_transaksi t where t.barang_id = b.id)
   and not exists (select 1 from public.permintaan_barang p where p.barang_id = b.id)
   and not exists (select 1 from public.pengadaan_item i where i.barang_id = b.id);

-- Verifikasi: sisa tes bawang harap 0. Transaksi yatim lain (bila
-- ada) hanya dilaporkan, tidak diubah — barangnya ditambahkan
-- lewat Stok Gudang/Data Master lalu transaksinya diedit.
select 'sisa tes bawang (transaksi)' as cek, count(*) as jumlah
  from public.stok_transaksi
 where lower(btrim(nama_barang)) = 'bawang';
select 'sisa tes bawang (master)' as cek, count(*) as jumlah
  from public.stok_barang
 where lower(btrim(nama_barang)) = 'bawang';
select 'transaksi yatim lain' as cek, count(*) as jumlah
  from public.stok_transaksi
 where barang_id is null;

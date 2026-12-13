-- Samakan ambang restock dengan rumus Status Stok Excel Teh Rifa
-- (persetujuan Zan, 13 Des 2026):
--   IF(sisa<=5,"Perlu Restock","Aman") untuk semua barang, kecuali
--   Tinta Epson 664 Cyan dan Tinta Epson 664 Yellow: IF(sisa<=1,...).
-- Aplikasi menghitung perluRestock sebagai sisa <= stok_minimum.
-- Barang yang ditambah setelah import Excel juga disamakan ke 5.
-- Aman dijalankan ulang. Transaksi dibatalkan bila dua nama pengecualian
-- tidak ditemukan tepat satu-satu, supaya tidak ada penyamaan setengah jalan.

begin;

update public.stok_barang
set stok_minimum = case
  when lower(btrim(nama_barang)) in (
    'tinta epson 664 cyan',
    'tinta epson 664 yellow'
  ) then 1
  else 5
end
where stok_minimum is distinct from case
  when lower(btrim(nama_barang)) in (
    'tinta epson 664 cyan',
    'tinta epson 664 yellow'
  ) then 1
  else 5
end;

do $$
declare
  jumlah_cyan integer;
  jumlah_yellow integer;
  jumlah_salah integer;
begin
  select count(*) into jumlah_cyan
  from public.stok_barang
  where lower(btrim(nama_barang)) = 'tinta epson 664 cyan'
    and stok_minimum = 1;

  select count(*) into jumlah_yellow
  from public.stok_barang
  where lower(btrim(nama_barang)) = 'tinta epson 664 yellow'
    and stok_minimum = 1;

  select count(*) into jumlah_salah
  from public.stok_barang
  where stok_minimum is distinct from case
    when lower(btrim(nama_barang)) in (
      'tinta epson 664 cyan',
      'tinta epson 664 yellow'
    ) then 1
    else 5
  end;

  if jumlah_cyan <> 1 or jumlah_yellow <> 1 or jumlah_salah <> 0 then
    raise exception 'Ambang restock belum sesuai Excel: Cyan %, Yellow %, baris salah %',
      jumlah_cyan, jumlah_yellow, jumlah_salah;
  end if;
end $$;

commit;

-- Verifikasi hasil (jalankan bersama migrasi ini di SQL Editor):
select stok_minimum, count(*) as jumlah_barang
from public.stok_barang
group by stok_minimum
order by stok_minimum;

select kode_barang, nama_barang, stok_minimum
from public.stok_barang
where lower(btrim(nama_barang)) in (
  'tinta epson 664 cyan',
  'tinta epson 664 yellow'
)
order by nama_barang;

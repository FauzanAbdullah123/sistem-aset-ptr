-- Migrasi Title Case RIWAYAT (Zan, 11 Des 2026 09:17 WIB): snapshot
-- nama barang di riwayat JUGA diselaraskan (keputusan baru — 0006
-- sengaja membiarkan riwayat utuh, keputusan ini membatalkannya).
-- Nilai baru = nama standar 0005 bila snapshot cocok dengan nama
-- lama master; bila tidak cocok (mis. 17 item pengadaan manual),
-- Title Case dari teks yang ada (aturan titleCaseID yang sama).
-- UPDATE per nilai (WHERE btrim exact — spasi di ujung nilai live
-- tidak menggagalkan pencocokan). IDEMPOTEN, aman diulang.
-- JANGAN jalankan sebelum 0005 + 0006. Urutan: 0005 -> 0006 -> 0007.
-- SETELAH migrasi jalan, jalankan supabase/diagnostik-title-case.sql
-- (tahap 0007): hasilnya HARUS 0 baris; tiap baris yang muncul =
-- nilai lama yang masih tersisa — jalankan UPDATE itu satu per satu.

-- ---------- pengadaan_item (13 baris terdampak) ----------
-- nama_barang: 'Karet Duck Two Lingkar besar' -> 'Karet Duck Two Lingkar Besar' (1 baris; title_case teks)
update public.pengadaan_item set nama_barang = 'Karet Duck Two Lingkar Besar' where btrim(nama_barang) = 'Karet Duck Two Lingkar besar';
-- nama_barang: 'Obat batuk' -> 'Obat Batuk' (1 baris; title_case teks)
update public.pengadaan_item set nama_barang = 'Obat Batuk' where btrim(nama_barang) = 'Obat batuk';
-- nama_barang: 'Pita E-print SO10031' -> 'Pita E-Print SO10031' (1 baris; nama standar 0005)
update public.pengadaan_item set nama_barang = 'Pita E-Print SO10031' where btrim(nama_barang) = 'Pita E-print SO10031';
-- nama_barang: 'Plastik uk.40x60' -> 'Plastik Uk. 40x60' (1 baris; title_case teks)
update public.pengadaan_item set nama_barang = 'Plastik Uk. 40x60' where btrim(nama_barang) = 'Plastik uk.40x60';
-- nama_barang: 'Segitiga mas opp bening' -> 'Segitiga Mas Opp Bening' (1 baris; title_case teks)
update public.pengadaan_item set nama_barang = 'Segitiga Mas Opp Bening' where btrim(nama_barang) = 'Segitiga mas opp bening';
-- nama_barang: 'Snowman refill bolpen hitam' -> 'Snowman Refill Bolpen Hitam' (1 baris; nama standar 0005)
update public.pengadaan_item set nama_barang = 'Snowman Refill Bolpen Hitam' where btrim(nama_barang) = 'Snowman refill bolpen hitam';
-- nama_barang: 'Stella spray' -> 'Stella Spray' (1 baris; nama standar 0005)
update public.pengadaan_item set nama_barang = 'Stella Spray' where btrim(nama_barang) = 'Stella spray';
-- nama_barang: 'Terminal 5 colokan 3/2meter' -> 'Terminal 5 Colokan 3/2meter' (1 baris; title_case teks)
update public.pengadaan_item set nama_barang = 'Terminal 5 Colokan 3/2meter' where btrim(nama_barang) = 'Terminal 5 colokan 3/2meter';
-- nama_barang: 'Tinta Epson 003 black' -> 'Tinta Epson 003 Black' (1 baris; nama standar 0005)
update public.pengadaan_item set nama_barang = 'Tinta Epson 003 Black' where btrim(nama_barang) = 'Tinta Epson 003 black';
-- nama_barang: 'Tinta cap merah' -> 'Tinta Cap Merah' (1 baris; title_case teks)
update public.pengadaan_item set nama_barang = 'Tinta Cap Merah' where btrim(nama_barang) = 'Tinta cap merah';
-- nama_barang: 'kresek hitam uk.24' -> 'Kresek Hitam Uk. 24' (1 baris; title_case teks)
update public.pengadaan_item set nama_barang = 'Kresek Hitam Uk. 24' where btrim(nama_barang) = 'kresek hitam uk.24';
-- nama_barang: 'kresek hitam uk.28' -> 'Kresek Hitam Uk. 28' (1 baris; title_case teks)
update public.pengadaan_item set nama_barang = 'Kresek Hitam Uk. 28' where btrim(nama_barang) = 'kresek hitam uk.28';
-- nama_barang: 'kresek sampah uk.60' -> 'Kresek Sampah Uk. 60' (1 baris; title_case teks)
update public.pengadaan_item set nama_barang = 'Kresek Sampah Uk. 60' where btrim(nama_barang) = 'kresek sampah uk.60';
-- ---------- permintaan_barang (81 baris terdampak) ----------
-- nama_barang: 'AE7 Bolben Merah' -> 'AE7 Bolpen Merah' (3 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'AE7 Bolpen Merah' where btrim(nama_barang) = 'AE7 Bolben Merah';
-- nama_barang: 'Amplop Coklat uk. 1/2 Folio' -> 'Amplop Coklat Uk. 1/2 Folio' (2 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Amplop Coklat Uk. 1/2 Folio' where btrim(nama_barang) = 'Amplop Coklat uk. 1/2 Folio';
-- nama_barang: 'Amplop Coklat uk.Folio' -> 'Amplop Coklat Uk. Folio' (5 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Amplop Coklat Uk. Folio' where btrim(nama_barang) = 'Amplop Coklat uk.Folio';
-- nama_barang: 'Ban uang semua nominall' -> 'Ban Uang Semua Nominal' (1 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Ban Uang Semua Nominal' where btrim(nama_barang) = 'Ban uang semua nominall';
-- nama_barang: 'Binder Clips No.105' -> 'Binder Clips No. 105' (1 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Binder Clips No. 105' where btrim(nama_barang) = 'Binder Clips No.105';
-- nama_barang: 'Binder Clips No.107' -> 'Binder Clips No. 107' (5 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Binder Clips No. 107' where btrim(nama_barang) = 'Binder Clips No.107';
-- nama_barang: 'Binder Clips No.155' -> 'Binder Clips No. 155' (4 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Binder Clips No. 155' where btrim(nama_barang) = 'Binder Clips No.155';
-- nama_barang: 'Binder Clips No.200' -> 'Binder Clips No. 200' (1 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Binder Clips No. 200' where btrim(nama_barang) = 'Binder Clips No.200';
-- nama_barang: 'Buku Nota 2PLY' -> 'Buku Nota 2 Ply' (1 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Buku Nota 2 Ply' where btrim(nama_barang) = 'Buku Nota 2PLY';
-- nama_barang: 'Buku Nota 3PLY' -> 'Buku Nota 3 Ply' (2 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Buku Nota 3 Ply' where btrim(nama_barang) = 'Buku Nota 3PLY';
-- nama_barang: 'Gembok Gudang Haston uk.60' -> 'Gembok Gudang Haston Uk. 60' (2 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Gembok Gudang Haston Uk. 60' where btrim(nama_barang) = 'Gembok Gudang Haston uk.60';
-- nama_barang: 'Kertas 2 PLY Normal' -> 'Kertas 2 Ply Normal' (3 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Kertas 2 Ply Normal' where btrim(nama_barang) = 'Kertas 2 PLY Normal';
-- nama_barang: 'Kertas 3 PLY Normal' -> 'Kertas 3 Ply Normal' (3 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Kertas 3 Ply Normal' where btrim(nama_barang) = 'Kertas 3 PLY Normal';
-- nama_barang: 'Kresek Uk.28' -> 'Kresek Uk. 28' (3 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Kresek Uk. 28' where btrim(nama_barang) = 'Kresek Uk.28';
-- nama_barang: 'Map Zipper ukuran B5' -> 'Map Zipper Ukuran B5' (3 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Map Zipper Ukuran B5' where btrim(nama_barang) = 'Map Zipper ukuran B5';
-- nama_barang: 'Nikiko Box file' -> 'Nikiko Box File' (1 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Nikiko Box File' where btrim(nama_barang) = 'Nikiko Box file';
-- nama_barang: 'Orbit wifi' -> 'Orbit WiFi' (1 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Orbit WiFi' where btrim(nama_barang) = 'Orbit wifi';
-- nama_barang: 'Pita E-print SO10031' -> 'Pita E-Print SO10031' (15 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Pita E-Print SO10031' where btrim(nama_barang) = 'Pita E-print SO10031';
-- nama_barang: 'Plastik ukuran 40x60' -> 'Plastik Ukuran 40x60' (3 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Plastik Ukuran 40x60' where btrim(nama_barang) = 'Plastik ukuran 40x60';
-- nama_barang: 'Salonpas /Koyo' -> 'Salonpas/Koyo' (6 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Salonpas/Koyo' where btrim(nama_barang) = 'Salonpas /Koyo';
-- nama_barang: 'Slip bank' -> 'Slip Bank' (1 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Slip Bank' where btrim(nama_barang) = 'Slip bank';
-- nama_barang: 'Tempat sampah Yutaka 10 Liter' -> 'Tempat Sampah Yutaka 10 Liter' (1 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Tempat Sampah Yutaka 10 Liter' where btrim(nama_barang) = 'Tempat sampah Yutaka 10 Liter';
-- nama_barang: 'Terminal 5 colokan Torch' -> 'Terminal 5 Colokan Torch' (2 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Terminal 5 Colokan Torch' where btrim(nama_barang) = 'Terminal 5 colokan Torch';
-- nama_barang: 'Tinta Stamp pad' -> 'Tinta Stamp Pad' (1 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Tinta Stamp Pad' where btrim(nama_barang) = 'Tinta Stamp pad';
-- nama_barang: 'Tinta stempel Merah' -> 'Tinta Stempel Merah' (1 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Tinta Stempel Merah' where btrim(nama_barang) = 'Tinta stempel Merah';
-- nama_barang: 'Tong Biru ukuran 60 Liter' -> 'Tong Biru Ukuran 60 Liter' (1 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Tong Biru Ukuran 60 Liter' where btrim(nama_barang) = 'Tong Biru ukuran 60 Liter';
-- nama_barang: 'Trashbag uk.60' -> 'Trashbag Uk. 60' (6 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Trashbag Uk. 60' where btrim(nama_barang) = 'Trashbag uk.60';
-- nama_barang: 'Trigonal Clips No.3' -> 'Trigonal Clips No. 3' (3 baris; nama standar 0005)
update public.permintaan_barang set nama_barang = 'Trigonal Clips No. 3' where btrim(nama_barang) = 'Trigonal Clips No.3';
-- ---------- stok_transaksi (88 baris terdampak) ----------
-- nama_barang: 'AE7 Bolben Merah' -> 'AE7 Bolpen Merah' (4 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'AE7 Bolpen Merah' where btrim(nama_barang) = 'AE7 Bolben Merah';
-- nama_barang: 'Amplop Coklat uk. 1/2 Folio' -> 'Amplop Coklat Uk. 1/2 Folio' (2 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Amplop Coklat Uk. 1/2 Folio' where btrim(nama_barang) = 'Amplop Coklat uk. 1/2 Folio';
-- nama_barang: 'Amplop Coklat uk.Folio' -> 'Amplop Coklat Uk. Folio' (6 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Amplop Coklat Uk. Folio' where btrim(nama_barang) = 'Amplop Coklat uk.Folio';
-- nama_barang: 'Binder Clips No.105' -> 'Binder Clips No. 105' (1 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Binder Clips No. 105' where btrim(nama_barang) = 'Binder Clips No.105';
-- nama_barang: 'Binder Clips No.107' -> 'Binder Clips No. 107' (6 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Binder Clips No. 107' where btrim(nama_barang) = 'Binder Clips No.107';
-- nama_barang: 'Binder Clips No.155' -> 'Binder Clips No. 155' (5 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Binder Clips No. 155' where btrim(nama_barang) = 'Binder Clips No.155';
-- nama_barang: 'Binder Clips No.200' -> 'Binder Clips No. 200' (1 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Binder Clips No. 200' where btrim(nama_barang) = 'Binder Clips No.200';
-- nama_barang: 'Binder Clips No.260' -> 'Binder Clips No. 260' (1 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Binder Clips No. 260' where btrim(nama_barang) = 'Binder Clips No.260';
-- nama_barang: 'Buku Nota 2PLY' -> 'Buku Nota 2 Ply' (2 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Buku Nota 2 Ply' where btrim(nama_barang) = 'Buku Nota 2PLY';
-- nama_barang: 'Buku Nota 3PLY' -> 'Buku Nota 3 Ply' (1 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Buku Nota 3 Ply' where btrim(nama_barang) = 'Buku Nota 3PLY';
-- nama_barang: 'Double tape Kecil' -> 'Double Tape Kecil' (1 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Double Tape Kecil' where btrim(nama_barang) = 'Double tape Kecil';
-- nama_barang: 'Gembok Gudang Haston uk.60' -> 'Gembok Gudang Haston Uk. 60' (2 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Gembok Gudang Haston Uk. 60' where btrim(nama_barang) = 'Gembok Gudang Haston uk.60';
-- nama_barang: 'Kabel HDMI VENTION AACBH 2m 4K 60hz' -> 'Kabel HDMI Vention AACBH 2m 4K 60Hz' (1 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Kabel HDMI Vention AACBH 2m 4K 60Hz' where btrim(nama_barang) = 'Kabel HDMI VENTION AACBH 2m 4K 60hz';
-- nama_barang: 'Kertas 2 PLY Normal' -> 'Kertas 2 Ply Normal' (2 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Kertas 2 Ply Normal' where btrim(nama_barang) = 'Kertas 2 PLY Normal';
-- nama_barang: 'Kertas 3 PLY Normal' -> 'Kertas 3 Ply Normal' (2 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Kertas 3 Ply Normal' where btrim(nama_barang) = 'Kertas 3 PLY Normal';
-- nama_barang: 'Kresek Uk.28' -> 'Kresek Uk. 28' (3 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Kresek Uk. 28' where btrim(nama_barang) = 'Kresek Uk.28';
-- nama_barang: 'Nikiko Box file' -> 'Nikiko Box File' (2 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Nikiko Box File' where btrim(nama_barang) = 'Nikiko Box file';
-- nama_barang: 'Pita E-print SO10031' -> 'Pita E-Print SO10031' (16 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Pita E-Print SO10031' where btrim(nama_barang) = 'Pita E-print SO10031';
-- nama_barang: 'Plastik ukuran 40x60' -> 'Plastik Ukuran 40x60' (4 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Plastik Ukuran 40x60' where btrim(nama_barang) = 'Plastik ukuran 40x60';
-- nama_barang: 'Salonpas /Koyo' -> 'Salonpas/Koyo' (7 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Salonpas/Koyo' where btrim(nama_barang) = 'Salonpas /Koyo';
-- nama_barang: 'Tempat sampah Yutaka 10 Liter' -> 'Tempat Sampah Yutaka 10 Liter' (2 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Tempat Sampah Yutaka 10 Liter' where btrim(nama_barang) = 'Tempat sampah Yutaka 10 Liter';
-- nama_barang: 'Terminal 5 colokan Torch' -> 'Terminal 5 Colokan Torch' (2 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Terminal 5 Colokan Torch' where btrim(nama_barang) = 'Terminal 5 colokan Torch';
-- nama_barang: 'Tinta stempel Merah' -> 'Tinta Stempel Merah' (1 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Tinta Stempel Merah' where btrim(nama_barang) = 'Tinta stempel Merah';
-- nama_barang: 'Tong Biru ukuran 60 Liter' -> 'Tong Biru Ukuran 60 Liter' (2 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Tong Biru Ukuran 60 Liter' where btrim(nama_barang) = 'Tong Biru ukuran 60 Liter';
-- nama_barang: 'Trashbag uk.60' -> 'Trashbag Uk. 60' (8 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Trashbag Uk. 60' where btrim(nama_barang) = 'Trashbag uk.60';
-- nama_barang: 'Trigonal Clips No.3' -> 'Trigonal Clips No. 3' (4 baris; nama standar 0005)
update public.stok_transaksi set nama_barang = 'Trigonal Clips No. 3' where btrim(nama_barang) = 'Trigonal Clips No.3';

-- Verifikasi (angka yang diharapkan ada di komentar tiap baris):
select 'permintaan_barang' as tabel, count(*) as jumlah from public.permintaan_barang; -- harap 334
select 'stok_transaksi' as tabel, count(*) as jumlah from public.stok_transaksi; -- harap 346
select 'pengadaan_item' as tabel, count(*) as jumlah from public.pengadaan_item; -- harap 29

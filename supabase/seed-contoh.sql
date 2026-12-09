-- Data aset CONTOH untuk demo (opsional — jangan jalankan di produksi
-- yang sudah berisi data asli). Isinya sama dengan aksi loadContoh di
-- aplikasi: 8 aset, catatan "Data contoh demo" supaya bisa dihapus
-- sekaligus dari aplikasi. Kode aset contoh dibuat tetap di sini;
-- formatnya sama dengan format aplikasi (PTR + kode lokasi + 8 digit).
-- Jalankan seed-master.sql terlebih dahulu.

insert into public.assets
  (kode, grup, jenis, nama, lokasi, sub_lokasi, ruangan, pengguna,
   harga_beli, harga_pasar, tanggal_masuk, keterangan, status, catatan)
values
  ('PTRKPS10000001', 'General Affair', 'Furniture', 'Meja Kerja', 'Kantor Pusat', 'Lantai 1', 'Office', null, 450000, null, current_date, 'BAIK', 'DI LOKASI', 'Data contoh demo'),
  ('PTRKPS10000002', 'General Affair', 'Furniture', 'Kursi Kerja', 'Kantor Pusat', 'Lantai 1', 'Office', null, 650000, null, current_date, 'BAIK', 'DI LOKASI', 'Data contoh demo'),
  ('PTRKPS10000003', 'General Affair', 'Furniture', 'Lemari Arsip', 'Kantor Pusat', 'Lantai 2', 'Office', null, 1800000, null, current_date, 'BAIK', 'DI LOKASI', 'Data contoh demo'),
  ('PTRKPS10000004', 'General Affair', 'Elektronik', 'Laptop', 'Kantor Pusat', 'Lantai 1', 'Office', null, 8500000, null, current_date, 'BAIK', 'DI LOKASI', 'Data contoh demo'),
  ('PTRKPS10000005', 'General Affair', 'Elektronik', 'Printer', 'Kantor Pusat', 'Lantai 1', 'Office', null, 2500000, null, current_date, 'RUSAK RINGAN', 'DI LOKASI', 'Data contoh demo'),
  ('PTRKPS10000006', 'General Affair', 'Elektronik', 'AC Split', 'Kantor Pusat', 'Lantai 2', 'Ruang Meeting', null, 4200000, null, current_date, 'BAIK', 'DI LOKASI', 'Data contoh demo'),
  ('PTRGDG10000007', 'General Affair', 'Furniture', 'Rak Besi', 'Gudang', 'Lantai 1', 'Gudang', null, 1200000, null, current_date, 'BAIK', 'DI LOKASI', 'Data contoh demo'),
  ('PTRKPS10000008', 'General Affair', 'Peralatan Kantor', 'Dispenser', 'Kantor Pusat', 'Lantai 1', 'Office', null, 900000, null, current_date, 'BAIK', 'DI LOKASI', 'Data contoh demo')
on conflict (kode) do nothing;

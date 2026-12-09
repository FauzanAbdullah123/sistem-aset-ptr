-- Data master awal Sistem Aset PT Pintu Tiga Raharja.
-- Sama persis dengan DEFAULT_MASTER di server/src/actions.ts.
-- Aman dijalankan berulang (on conflict do nothing).

insert into public.master_items (category, name, code, extra, harga) values
  ('jenis', 'Furniture', null, null, null),
  ('jenis', 'Elektronik', null, null, null),
  ('jenis', 'Peralatan Kantor', null, null, null),
  ('jenis', 'Kendaraan', null, null, null),
  ('jenis', 'Lainnya', null, null, null),
  ('nama_aset', 'Meja Kerja', null, 'Furniture', 450000),
  ('nama_aset', 'Kursi Kerja', null, 'Furniture', 650000),
  ('nama_aset', 'Lemari Arsip', null, 'Furniture', 1800000),
  ('nama_aset', 'Rak Besi', null, 'Furniture', 1200000),
  ('nama_aset', 'Laptop', null, 'Elektronik', 8500000),
  ('nama_aset', 'Printer', null, 'Elektronik', 2500000),
  ('nama_aset', 'AC Split', null, 'Elektronik', 4200000),
  ('nama_aset', 'Kipas Angin', null, 'Elektronik', 350000),
  ('nama_aset', 'Dispenser', null, 'Peralatan Kantor', 900000),
  ('nama_aset', 'Whiteboard', null, 'Peralatan Kantor', 750000),
  ('lokasi', 'Kantor Pusat', 'KPS', null, null),
  ('lokasi', 'Gudang', 'GDG', null, null),
  ('sub_lokasi', 'Lantai 1', null, null, null),
  ('sub_lokasi', 'Lantai 2', null, null, null),
  ('ruangan', 'Office', null, null, null),
  ('ruangan', 'Ruang Meeting', null, null, null),
  ('ruangan', 'Gudang', null, null, null),
  ('ruangan', 'Mess', null, null, null)
on conflict (category, name) do nothing;

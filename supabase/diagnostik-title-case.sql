-- Diagnostik pasca-migrasi 0006 (Title Case) — 11 Des 2026.
-- Jalankan di Supabase SQL Editor SETELAH migrasi 0006.
-- Hasil HARUS 0 baris. Tiap baris yang muncul = satu nilai LAMA yang
-- masih tersisa di database (UPDATE-nya terlewat — mis. salah ketik
-- saat pengetikan manual ke SQL Editor). Perbaiki dengan menjalankan
-- UPDATE itu satu per satu (nilai baru ada di
-- supabase/mapping-title-case-2026-12-11.md):
--   update public.<tabel> set <kolom> = '<nilai baru>' where btrim(<kolom>) = '<nilai lama>';
-- Dibangkitkan otomatis dari 202612100006_title_case.sql oleh
-- scripts/buat-diagnostik-titlecase.py — jangan edit manual.

select 'assets.divisi' as field, btrim(divisi) as nilai_lama, count(*) as jumlah from public.assets where btrim(divisi) in ('FFI HORECA - KOPO') group by btrim(divisi)
union all
select 'assets.jenis' as field, btrim(jenis) as nilai_lama, count(*) as jumlah from public.assets where btrim(jenis) in ('Office equipment') group by btrim(jenis)
union all
select 'assets.keterangan' as field, btrim(keterangan) as nilai_lama, count(*) as jumlah from public.assets where btrim(keterangan) in ('BAIK') group by btrim(keterangan)
union all
select 'assets.nama' as field, btrim(nama) as nilai_lama, count(*) as jumlah from public.assets where btrim(nama) in ('Keyboard set Mouse', 'Meja panjang', 'Pallet kayu', 'Routher', 'Troli roda-2') group by btrim(nama)
union all
select 'assets.pengguna' as field, btrim(pengguna) as nilai_lama, count(*) as jumlah from public.assets where btrim(pengguna) in ('Pengirman') group by btrim(pengguna)
union all
select 'assets.spesifikasi' as field, btrim(spesifikasi) as nilai_lama, count(*) as jumlah from public.assets where btrim(spesifikasi) in ('Custome (bikin sendiri)', 'Modem TP-Link Archer AX1500 WI_FI6 AX12', 'Troley TR200 Orange', 'ukuran 120 x 100') group by btrim(spesifikasi)
union all
select 'kendaraan.catatan' as field, btrim(catatan) as nilai_lama, count(*) as jumlah from public.kendaraan where btrim(catatan) in ('Bekas Kino GT (dari file migrasi FFI HORECA KOPO)', 'Di Astina Mobil (dari file migrasi FFI HORECA KOPO)', 'Migrasi FFI HORECA KOPO') group by btrim(catatan)
union all
select 'kendaraan.divisi' as field, btrim(divisi) as nilai_lama, count(*) as jumlah from public.kendaraan where btrim(divisi) in ('KINO MT') group by btrim(divisi)
union all
select 'kendaraan.jenis_kendaraan' as field, btrim(jenis_kendaraan) as nilai_lama, count(*) as jumlah from public.kendaraan where btrim(jenis_kendaraan) in ('BV GRANDMAX', 'Blind/Del.Van', 'COLT T 120 SS', 'carry ST100') group by btrim(jenis_kendaraan)
union all
select 'kendaraan.kondisi' as field, btrim(kondisi) as nilai_lama, count(*) as jumlah from public.kendaraan where btrim(kondisi) in ('BAIK', 'Harus turun Mesin', 'Mobil sudah tua', 'Non aktif', 'Sering service', 'Storing bengkel') group by btrim(kondisi)
union all
select 'kendaraan.merk' as field, btrim(merk) as nilai_lama, count(*) as jumlah from public.kendaraan where btrim(merk) in ('DAIHATSU', 'MITSUBISHI', 'SUZUKI', 'TOYOTA') group by btrim(merk)
union all
select 'master_items.name' as field, btrim(name) as nilai_lama, count(*) as jumlah from public.master_items where btrim(name) in ('FFI HORECA - KOPO', 'Keyboard set Mouse', 'Meja panjang', 'Office equipment', 'Pallet kayu', 'Pengirman', 'Routher', 'Troli roda-2') group by btrim(name)
union all
select 'permintaan_barang.divisi' as field, btrim(divisi) as nilai_lama, count(*) as jumlah from public.permintaan_barang where btrim(divisi) in ('KINO GT', 'KINO MT') group by btrim(divisi)
union all
select 'servis_kendaraan.divisi' as field, btrim(divisi) as nilai_lama, count(*) as jumlah from public.servis_kendaraan where btrim(divisi) in ('KINO MT') group by btrim(divisi)
union all
select 'servis_kendaraan.item' as field, btrim(item) as nilai_lama, count(*) as jumlah from public.servis_kendaraan where btrim(item) in ('Accu GS N50 Z hybrid', 'Ban dalam second + jasa', 'Bearing crankshaft', 'Busi grand max', 'Cor pala accu', 'Dempul sanpolax (2kg) Kawat Kas (1 dus) Cutting WD Resibon Amplas dudukan amplas kuas 24', 'Filter Oli Grandmax', 'Ganti ban dalam', 'Ganti ban luar ganti ban da;am ganti kampas ban jasa bongkar pasang', 'Ganti ban luar, ban dalam, dan kamoas ban + biaya bongkar pasang', 'Ganti karet rem belakang', 'Ganti plat kopling original Dekrup Drag Laher Klakson Kampas rem tangan Slang in Joint Kopel Service Radiator', 'Ganti speedometer mobil', 'Insulator/dudukan mesin depan kanan', 'Insulator/dudukan mesinbelakang', 'Kabel gas', 'Kabel paralel accu', 'Kampas rem, karet rem (*2),dan oli rem', 'Karet mangkok', 'Karet rem belakang', 'Karet rem belakang (30263)', 'Karet rem depan', 'Karet shock Bracker', 'Karet shock bracker depan', 'Karet shock braker belakang', 'Kit master kopling', 'Klakson 24 volt', 'Klakson 24Volt', 'Klakson 24volt', 'Kleman accu', 'Kontrol Angin , dan tambal ban', 'Korsleting kabel accu saringan solar', 'Kruk as metal duduk dan metal jalan (0.25)', 'Laher roda 32206, Laher roda 32208, Seal roda depan, karet rem (*4)', 'Laher roda depan (luar dan dalam), dan seal roda', 'Las kruk as', 'Las stang', 'Master Kopling bawah sanyco', 'Master kopling atas', 'Master kopling atas (samyoon)', 'Master kopling atas (samyoon) Kit master kopling bawah oli rem (seiken)', 'Master kopling atas (sanyco) Master kopling bawah (sanyco)', 'Oli Rem (1000 ml)', 'Oli mesin diesel meditrans', 'Oli rem (1000 ml)', 'Oli rem (1000ml)', 'Ongkos Tes Bosch pump', 'Overbosh silinder 4 Lobang', 'Pedal gas', 'Pedal kopling', 'Pemasangan ban vulkanisir uk 750-15', 'Pemasangan ban vulkanisir uk 750-16', 'Penambahan Oli hydrolik', 'Pirodo belakang', 'Pirodo depan', 'Piston pin', 'Regulator kanan (Ragasa)', 'Rilley AC', 'SHIM Governoor', 'SHIM SHAFT', 'Seal kruk AS', 'Slang solar atas', 'Slang solar bawah', 'Stang Wiper luar Wiper Wiper Link switch rem', 'Stop lamp', 'Switch break', 'Switch rem, karet rem belakang (*4), master kopling atas', 'Tambah angin ban', 'Tambal ban', 'Tambal ban dan ganti ban dalam (scnd)', 'Tambal ban mobil', 'Tambal ban mobil engkel', 'Tambal ban, ganti kampas ban', 'Tutp Radiator Toyota Dyna (double)', 'draglink (fuji LRLDSX Tie road (Turbo 7508/09)*2', 'kabel paralel accu', 'meditrans', 'plat kopling original dekrup drag laher', 'service radiator las alumunium termostarter', 'tambal ban', 'tambal ban dan tambah angin') group by btrim(item)
union all
select 'servis_kendaraan.jenis_service' as field, btrim(jenis_service) as nilai_lama, count(*) as jumlah from public.servis_kendaraan where btrim(jenis_service) in ('Filter oli Karet rem (2*10rb)', 'Ganti joint kopel', 'Ganti oli Mesin', 'Ganti oli mesin', 'Ganti part', 'Ganti slang Radiator atas', 'Ganti tutup Radiator', 'Packing karet mesin', 'Perawatan roda mobil', 'Perbaikan rem', 'Press pegas daun mobil', 'Service Rem dan Shock Braker', 'Service Shockbraker', 'Service accu', 'Service ban', 'Service box mobil', 'Service kopling', 'Service pedal gas mobil', 'Service rem', 'Tie Road', 'ganti oli mesin', 'service Rem', 'service rem', 'service roda mobil') group by btrim(jenis_service)
union all
select 'servis_kendaraan.remark' as field, btrim(remark) as nilai_lama, count(*) as jumlah from public.servis_kendaraan where btrim(remark) in ('Barter dengan ban mobil cadangan', 'Belum diganti', 'Cek/perbaikan kabel', 'Dipasang tanggal 03 Maret 2026', 'Input harga sesuai nota', 'PD ASCO Jln.Banceuy', 'PT SAMPURNA (Spesialis Bubut)', 'Pajajaran Diesel/ Parahyangan Diesel BiZZPARK', 'Subur Motor (Jln.A.Yani)', 'Toyo Motor Moh.Toha', 'atas belum input harga') group by btrim(remark)
union all
select 'servis_kendaraan.satuan' as field, btrim(satuan) as nilai_lama, count(*) as jumlah from public.servis_kendaraan where btrim(satuan) in ('botol', 'liter', 'paket', 'pc', 'pcs', 'set') group by btrim(satuan)
union all
select 'stok_barang.nama_barang' as field, btrim(nama_barang) as nilai_lama, count(*) as jumlah from public.stok_barang where btrim(nama_barang) in ('AE7 Bolben Merah', 'Amplop Coklat Panjang kecil', 'Amplop Coklat uk. 1/2 Folio', 'Amplop Coklat uk.Folio', 'Ban uang semua nominall', 'Binder Clips No.105', 'Binder Clips No.107', 'Binder Clips No.155', 'Binder Clips No.200', 'Binder Clips No.260', 'Buku Nota 2PLY', 'Buku Nota 3PLY', 'CAP PTR', 'Double tape Kecil', 'Gembok Gudang Haston uk.60', 'Kabel HDMI VENTION AACBH 2m 4K 60hz', 'Kertas 2 PLY Normal', 'Kertas 3 PLY Normal', 'Kertas 4 PLY PRS', 'Kresek Uk.24', 'Kresek Uk.28', 'Kresek Uk.35', 'Kresek uk.30', 'Lampu inLite 12WATT', 'Lampu inLite 15WATT', 'Map Bussines File', 'Map Sneil Hecter', 'Map Zipper ukuran B5', 'Nikiko Box file', 'Orbit wifi', 'Paper Clips No.5', 'Pengharum Ruangan gantung', 'Pita E-print SO10031', 'Plastik Nametag uk.B5', 'Plastik ukuran 10x20', 'Plastik ukuran 40x60', 'Push PIN', 'Salonpas /Koyo', 'Tempat sampah Yutaka 10 Liter', 'Terminal 5 colokan Torch', 'Tinta Stamp pad', 'Tinta stempel Merah', 'Tinta stempel Violet', 'Tong Biru ukuran 60 Liter', 'Trashbag uk.60', 'Trigonal Clips No.3', 'Zipper bag A5') group by btrim(nama_barang)
union all
select 'stok_transaksi.divisi' as field, btrim(divisi) as nilai_lama, count(*) as jumlah from public.stok_transaksi where btrim(divisi) in ('KINO GT', 'KINO MT') group by btrim(divisi)
order by 1, 2;

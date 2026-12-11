-- Chunk 06-servis_kendaraan-b dari migrasi 0006 (Title Case) — JANGAN EDIT, diregenerasi oleh scripts/pecah-migrasi-0006.py.
-- Jalankan setelah 0005. Urutan chunk bebas (tiap UPDATE independen, WHERE nilai lama). IDEMPOTEN.
-- Seksi: servis_kendaraan, bagian b dari 2 — 61 UPDATE.

-- item: 'Slang solar atas' -> 'Slang Solar Atas' (1 baris)
update public.servis_kendaraan set item = 'Slang Solar Atas' where btrim(item) = 'Slang solar atas';
-- item: 'Slang solar bawah' -> 'Slang Solar Bawah' (1 baris)
update public.servis_kendaraan set item = 'Slang Solar Bawah' where btrim(item) = 'Slang solar bawah';
-- item: 'Stang Wiper luar Wiper Wiper Link switch rem' -> 'Stang Wiper Luar Wiper Wiper Link Switch Rem' (1 baris)
update public.servis_kendaraan set item = 'Stang Wiper Luar Wiper Wiper Link Switch Rem' where btrim(item) = 'Stang Wiper luar Wiper Wiper Link switch rem';
-- item: 'Stop lamp' -> 'Stop Lamp' (1 baris)
update public.servis_kendaraan set item = 'Stop Lamp' where btrim(item) = 'Stop lamp';
-- item: 'Switch break' -> 'Switch Break' (1 baris)
update public.servis_kendaraan set item = 'Switch Break' where btrim(item) = 'Switch break';
-- item: 'Switch rem, karet rem belakang (*4), master kopling atas' -> 'Switch Rem, Karet Rem Belakang (*4), Master Kopling Atas' (1 baris)
update public.servis_kendaraan set item = 'Switch Rem, Karet Rem Belakang (*4), Master Kopling Atas' where btrim(item) = 'Switch rem, karet rem belakang (*4), master kopling atas';
-- item: 'Tambah angin ban' -> 'Tambah Angin Ban' (1 baris)
update public.servis_kendaraan set item = 'Tambah Angin Ban' where btrim(item) = 'Tambah angin ban';
-- item: 'Tambal ban' -> 'Tambal Ban' (5 baris)
update public.servis_kendaraan set item = 'Tambal Ban' where btrim(item) = 'Tambal ban';
-- item: 'Tambal ban dan ganti ban dalam (scnd)' -> 'Tambal Ban Dan Ganti Ban Dalam (Second)' (1 baris)
update public.servis_kendaraan set item = 'Tambal Ban Dan Ganti Ban Dalam (Second)' where btrim(item) = 'Tambal ban dan ganti ban dalam (scnd)';
-- item: 'Tambal ban mobil' -> 'Tambal Ban Mobil' (1 baris)
update public.servis_kendaraan set item = 'Tambal Ban Mobil' where btrim(item) = 'Tambal ban mobil';
-- item: 'Tambal ban mobil engkel' -> 'Tambal Ban Mobil Engkel' (1 baris)
update public.servis_kendaraan set item = 'Tambal Ban Mobil Engkel' where btrim(item) = 'Tambal ban mobil engkel';
-- item: 'Tambal ban, ganti kampas ban' -> 'Tambal Ban, Ganti Kampas Ban' (1 baris)
update public.servis_kendaraan set item = 'Tambal Ban, Ganti Kampas Ban' where btrim(item) = 'Tambal ban, ganti kampas ban';
-- item: 'Tutp Radiator Toyota Dyna (double)' -> 'Tutup Radiator Toyota Dyna (Double)' (1 baris)
update public.servis_kendaraan set item = 'Tutup Radiator Toyota Dyna (Double)' where btrim(item) = 'Tutp Radiator Toyota Dyna (double)';
-- item: 'draglink (fuji LRLDSX Tie road (Turbo 7508/09)*2' -> 'Draglink (Fuji LRLDSX Tie Rod (Turbo 7508/09)*2' (1 baris)
update public.servis_kendaraan set item = 'Draglink (Fuji LRLDSX Tie Rod (Turbo 7508/09)*2' where btrim(item) = 'draglink (fuji LRLDSX Tie road (Turbo 7508/09)*2';
-- item: 'kabel paralel accu' -> 'Kabel Paralel Accu' (2 baris)
update public.servis_kendaraan set item = 'Kabel Paralel Accu' where btrim(item) = 'kabel paralel accu';
-- item: 'meditrans' -> 'Meditrans' (2 baris)
update public.servis_kendaraan set item = 'Meditrans' where btrim(item) = 'meditrans';
-- item: 'plat kopling original dekrup drag laher' -> 'Plat Kopling Original Dekrup Drag Laher' (1 baris)
update public.servis_kendaraan set item = 'Plat Kopling Original Dekrup Drag Laher' where btrim(item) = 'plat kopling original dekrup drag laher';
-- item: 'service radiator las alumunium termostarter' -> 'Service Radiator Las Aluminium Termostarter' (1 baris)
update public.servis_kendaraan set item = 'Service Radiator Las Aluminium Termostarter' where btrim(item) = 'service radiator las alumunium termostarter';
-- item: 'tambal ban' -> 'Tambal Ban' (2 baris)
update public.servis_kendaraan set item = 'Tambal Ban' where btrim(item) = 'tambal ban';
-- item: 'tambal ban dan tambah angin' -> 'Tambal Ban Dan Tambah Angin' (1 baris)
update public.servis_kendaraan set item = 'Tambal Ban Dan Tambah Angin' where btrim(item) = 'tambal ban dan tambah angin';
-- jenis_service: 'Filter oli Karet rem (2*10rb)' -> 'Filter Oli Karet Rem (2*10rb)' (1 baris)
update public.servis_kendaraan set jenis_service = 'Filter Oli Karet Rem (2*10rb)' where btrim(jenis_service) = 'Filter oli Karet rem (2*10rb)';
-- jenis_service: 'Ganti joint kopel' -> 'Ganti Joint Kopel' (1 baris)
update public.servis_kendaraan set jenis_service = 'Ganti Joint Kopel' where btrim(jenis_service) = 'Ganti joint kopel';
-- jenis_service: 'Ganti oli Mesin' -> 'Ganti Oli Mesin' (4 baris)
update public.servis_kendaraan set jenis_service = 'Ganti Oli Mesin' where btrim(jenis_service) = 'Ganti oli Mesin';
-- jenis_service: 'Ganti oli mesin' -> 'Ganti Oli Mesin' (14 baris)
update public.servis_kendaraan set jenis_service = 'Ganti Oli Mesin' where btrim(jenis_service) = 'Ganti oli mesin';
-- jenis_service: 'Ganti part' -> 'Ganti Part' (4 baris)
update public.servis_kendaraan set jenis_service = 'Ganti Part' where btrim(jenis_service) = 'Ganti part';
-- jenis_service: 'Ganti slang Radiator atas' -> 'Ganti Slang Radiator Atas' (1 baris)
update public.servis_kendaraan set jenis_service = 'Ganti Slang Radiator Atas' where btrim(jenis_service) = 'Ganti slang Radiator atas';
-- jenis_service: 'Ganti tutup Radiator' -> 'Ganti Tutup Radiator' (1 baris)
update public.servis_kendaraan set jenis_service = 'Ganti Tutup Radiator' where btrim(jenis_service) = 'Ganti tutup Radiator';
-- jenis_service: 'Packing karet mesin' -> 'Packing Karet Mesin' (1 baris)
update public.servis_kendaraan set jenis_service = 'Packing Karet Mesin' where btrim(jenis_service) = 'Packing karet mesin';
-- jenis_service: 'Perawatan roda mobil' -> 'Perawatan Roda Mobil' (1 baris)
update public.servis_kendaraan set jenis_service = 'Perawatan Roda Mobil' where btrim(jenis_service) = 'Perawatan roda mobil';
-- jenis_service: 'Perbaikan rem' -> 'Perbaikan Rem' (1 baris)
update public.servis_kendaraan set jenis_service = 'Perbaikan Rem' where btrim(jenis_service) = 'Perbaikan rem';
-- jenis_service: 'Press pegas daun mobil' -> 'Press Pegas Daun Mobil' (1 baris)
update public.servis_kendaraan set jenis_service = 'Press Pegas Daun Mobil' where btrim(jenis_service) = 'Press pegas daun mobil';
-- jenis_service: 'Service Rem dan Shock Braker' -> 'Service Rem Dan Shock Braker' (8 baris)
update public.servis_kendaraan set jenis_service = 'Service Rem Dan Shock Braker' where btrim(jenis_service) = 'Service Rem dan Shock Braker';
-- jenis_service: 'Service Shockbraker' -> 'Service Shock Braker' (1 baris)
update public.servis_kendaraan set jenis_service = 'Service Shock Braker' where btrim(jenis_service) = 'Service Shockbraker';
-- jenis_service: 'Service accu' -> 'Service Accu' (6 baris)
update public.servis_kendaraan set jenis_service = 'Service Accu' where btrim(jenis_service) = 'Service accu';
-- jenis_service: 'Service ban' -> 'Service Ban' (9 baris)
update public.servis_kendaraan set jenis_service = 'Service Ban' where btrim(jenis_service) = 'Service ban';
-- jenis_service: 'Service box mobil' -> 'Service Box Mobil' (1 baris)
update public.servis_kendaraan set jenis_service = 'Service Box Mobil' where btrim(jenis_service) = 'Service box mobil';
-- jenis_service: 'Service kopling' -> 'Service Kopling' (5 baris)
update public.servis_kendaraan set jenis_service = 'Service Kopling' where btrim(jenis_service) = 'Service kopling';
-- jenis_service: 'Service pedal gas mobil' -> 'Service Pedal Gas Mobil' (2 baris)
update public.servis_kendaraan set jenis_service = 'Service Pedal Gas Mobil' where btrim(jenis_service) = 'Service pedal gas mobil';
-- jenis_service: 'Service rem' -> 'Service Rem' (2 baris)
update public.servis_kendaraan set jenis_service = 'Service Rem' where btrim(jenis_service) = 'Service rem';
-- jenis_service: 'Tie Road' -> 'Tie Rod' (1 baris)
update public.servis_kendaraan set jenis_service = 'Tie Rod' where btrim(jenis_service) = 'Tie Road';
-- jenis_service: 'ganti oli mesin' -> 'Ganti Oli Mesin' (1 baris)
update public.servis_kendaraan set jenis_service = 'Ganti Oli Mesin' where btrim(jenis_service) = 'ganti oli mesin';
-- jenis_service: 'service Rem' -> 'Service Rem' (1 baris)
update public.servis_kendaraan set jenis_service = 'Service Rem' where btrim(jenis_service) = 'service Rem';
-- jenis_service: 'service rem' -> 'Service Rem' (1 baris)
update public.servis_kendaraan set jenis_service = 'Service Rem' where btrim(jenis_service) = 'service rem';
-- jenis_service: 'service roda mobil' -> 'Service Roda Mobil' (1 baris)
update public.servis_kendaraan set jenis_service = 'Service Roda Mobil' where btrim(jenis_service) = 'service roda mobil';
-- remark: 'Barter dengan ban mobil cadangan' -> 'Barter Dengan Ban Mobil Cadangan' (1 baris)
update public.servis_kendaraan set remark = 'Barter Dengan Ban Mobil Cadangan' where btrim(remark) = 'Barter dengan ban mobil cadangan';
-- remark: 'Belum diganti' -> 'Belum Diganti' (1 baris)
update public.servis_kendaraan set remark = 'Belum Diganti' where btrim(remark) = 'Belum diganti';
-- remark: 'Cek/perbaikan kabel' -> 'Cek/Perbaikan Kabel' (1 baris)
update public.servis_kendaraan set remark = 'Cek/Perbaikan Kabel' where btrim(remark) = 'Cek/perbaikan kabel';
-- remark: 'Dipasang tanggal 03 Maret 2026' -> 'Dipasang Tanggal 03 Maret 2026' (2 baris)
update public.servis_kendaraan set remark = 'Dipasang Tanggal 03 Maret 2026' where btrim(remark) = 'Dipasang tanggal 03 Maret 2026';
-- remark: 'Input harga sesuai nota' -> 'Input Harga Sesuai Nota' (1 baris)
update public.servis_kendaraan set remark = 'Input Harga Sesuai Nota' where btrim(remark) = 'Input harga sesuai nota';
-- remark: 'PD ASCO Jln.Banceuy' -> 'PD Asco Jln. Banceuy' (1 baris)
update public.servis_kendaraan set remark = 'PD Asco Jln. Banceuy' where btrim(remark) = 'PD ASCO Jln.Banceuy';
-- remark: 'PT SAMPURNA (Spesialis Bubut)' -> 'PT Sampurna (Spesialis Bubut)' (1 baris)
update public.servis_kendaraan set remark = 'PT Sampurna (Spesialis Bubut)' where btrim(remark) = 'PT SAMPURNA (Spesialis Bubut)';
-- remark: 'Pajajaran Diesel/ Parahyangan Diesel BiZZPARK' -> 'Pajajaran Diesel/Parahyangan Diesel Bizzpark' (1 baris)
update public.servis_kendaraan set remark = 'Pajajaran Diesel/Parahyangan Diesel Bizzpark' where btrim(remark) = 'Pajajaran Diesel/ Parahyangan Diesel BiZZPARK';
-- remark: 'Subur Motor (Jln.A.Yani)' -> 'Subur Motor (Jln. A. Yani)' (1 baris)
update public.servis_kendaraan set remark = 'Subur Motor (Jln. A. Yani)' where btrim(remark) = 'Subur Motor (Jln.A.Yani)';
-- remark: 'Toyo Motor Moh.Toha' -> 'Toyo Motor Moh. Toha' (2 baris)
update public.servis_kendaraan set remark = 'Toyo Motor Moh. Toha' where btrim(remark) = 'Toyo Motor Moh.Toha';
-- remark: 'atas belum input harga' -> 'Atas Belum Input Harga' (1 baris)
update public.servis_kendaraan set remark = 'Atas Belum Input Harga' where btrim(remark) = 'atas belum input harga';
-- satuan: 'botol' -> 'Botol' (4 baris)
update public.servis_kendaraan set satuan = 'Botol' where btrim(satuan) = 'botol';
-- satuan: 'liter' -> 'Liter' (16 baris)
update public.servis_kendaraan set satuan = 'Liter' where btrim(satuan) = 'liter';
-- satuan: 'paket' -> 'Paket' (1 baris)
update public.servis_kendaraan set satuan = 'Paket' where btrim(satuan) = 'paket';
-- satuan: 'pc' -> 'Pcs' (1 baris)
update public.servis_kendaraan set satuan = 'Pcs' where btrim(satuan) = 'pc';
-- satuan: 'pcs' -> 'Pcs' (113 baris)
update public.servis_kendaraan set satuan = 'Pcs' where btrim(satuan) = 'pcs';
-- satuan: 'set' -> 'Set' (14 baris)
update public.servis_kendaraan set satuan = 'Set' where btrim(satuan) = 'set';
-- Verifikasi chunk ini (HARUS 0): jumlah baris yang masih berisi nilai lama dari UPDATE di atas.
select count(*) as sisa_nilai_lama from public.servis_kendaraan where btrim(item) in ('Slang solar atas', 'Slang solar bawah', 'Stang Wiper luar Wiper Wiper Link switch rem', 'Stop lamp', 'Switch break', 'Switch rem, karet rem belakang (*4), master kopling atas', 'Tambah angin ban', 'Tambal ban', 'Tambal ban dan ganti ban dalam (scnd)', 'Tambal ban mobil', 'Tambal ban mobil engkel', 'Tambal ban, ganti kampas ban', 'Tutp Radiator Toyota Dyna (double)', 'draglink (fuji LRLDSX Tie road (Turbo 7508/09)*2', 'kabel paralel accu', 'meditrans', 'plat kopling original dekrup drag laher', 'service radiator las alumunium termostarter', 'tambal ban', 'tambal ban dan tambah angin') or btrim(jenis_service) in ('Filter oli Karet rem (2*10rb)', 'Ganti joint kopel', 'Ganti oli Mesin', 'Ganti oli mesin', 'Ganti part', 'Ganti slang Radiator atas', 'Ganti tutup Radiator', 'Packing karet mesin', 'Perawatan roda mobil', 'Perbaikan rem', 'Press pegas daun mobil', 'Service Rem dan Shock Braker', 'Service Shockbraker', 'Service accu', 'Service ban', 'Service box mobil', 'Service kopling', 'Service pedal gas mobil', 'Service rem', 'Tie Road', 'ganti oli mesin', 'service Rem', 'service rem', 'service roda mobil') or btrim(remark) in ('Barter dengan ban mobil cadangan', 'Belum diganti', 'Cek/perbaikan kabel', 'Dipasang tanggal 03 Maret 2026', 'Input harga sesuai nota', 'PD ASCO Jln.Banceuy', 'PT SAMPURNA (Spesialis Bubut)', 'Pajajaran Diesel/ Parahyangan Diesel BiZZPARK', 'Subur Motor (Jln.A.Yani)', 'Toyo Motor Moh.Toha', 'atas belum input harga') or btrim(satuan) in ('botol', 'liter', 'paket', 'pc', 'pcs', 'set');

-- Migrasi Title Case (Zan, 11 Des 2026 07:47 WIB): semua data
-- aset, kendaraan, service, dan stok ditulis Title Case + typo
-- yang jelas dibetulkan. UPDATE per nilai (WHERE old exact dengan
-- btrim — spasi di ujung nilai live tidak menggagalkan pencocokan).
-- IDEMPOTEN, aman diulang; jalankan kedua tidak mengubah apa-apa.
-- JANGAN jalankan sebelum membaca mapping-title-case-2026-12-11.md.
-- Urutan yang dianjurkan: 0005 dulu, baru 0006 (konvergen bila dibalik).
-- Nilai yang SENGAJA dibiarkan (kode/plat/nomor/model/akronim)
-- tidak ada di file ini — lihat mapping untuk daftar pengecualian.
-- SETELAH migrasi jalan, jalankan supabase/diagnostik-title-case.sql:
-- hasilnya HARUS 0 baris; tiap baris yang muncul = nilai lama yang
-- masih tersisa karena UPDATE-nya terlewat (mis. salah ketik saat
-- pengetikan manual ke SQL Editor) — jalankan UPDATE itu satu per satu.

-- ---------- assets (1110 baris terdampak) ----------
-- divisi: 'FFI HORECA - KOPO' -> 'FFI Horeca - Kopo' (283 baris)
update public.assets set divisi = 'FFI Horeca - Kopo' where btrim(divisi) = 'FFI HORECA - KOPO';
-- jenis: 'Office equipment' -> 'Office Equipment' (28 baris)
update public.assets set jenis = 'Office Equipment' where btrim(jenis) = 'Office equipment';
-- keterangan: 'BAIK' -> 'Baik' (283 baris)
update public.assets set keterangan = 'Baik' where btrim(keterangan) = 'BAIK';
-- nama: 'Keyboard set Mouse' -> 'Keyboard Set Mouse' (2 baris)
update public.assets set nama = 'Keyboard Set Mouse' where btrim(nama) = 'Keyboard set Mouse';
-- nama: 'Meja panjang' -> 'Meja Panjang' (1 baris)
update public.assets set nama = 'Meja Panjang' where btrim(nama) = 'Meja panjang';
-- nama: 'Pallet kayu' -> 'Pallet Kayu' (250 baris)
update public.assets set nama = 'Pallet Kayu' where btrim(nama) = 'Pallet kayu';
-- nama: 'Routher' -> 'Router' (1 baris)
update public.assets set nama = 'Router' where btrim(nama) = 'Routher';
-- nama: 'Troli roda-2' -> 'Troli Roda-2' (3 baris)
update public.assets set nama = 'Troli Roda-2' where btrim(nama) = 'Troli roda-2';
-- pengguna: 'Pengirman' -> 'Pengiriman' (3 baris)
update public.assets set pengguna = 'Pengiriman' where btrim(pengguna) = 'Pengirman';
-- spesifikasi: 'Custome (bikin sendiri)' -> 'Custom (Bikin Sendiri)' (2 baris)
update public.assets set spesifikasi = 'Custom (Bikin Sendiri)' where btrim(spesifikasi) = 'Custome (bikin sendiri)';
-- spesifikasi: 'Modem TP-Link Archer AX1500 WI_FI6 AX12' -> 'Modem TP-Link Archer AX1500 Wi-Fi 6 AX12' (1 baris)
update public.assets set spesifikasi = 'Modem TP-Link Archer AX1500 Wi-Fi 6 AX12' where btrim(spesifikasi) = 'Modem TP-Link Archer AX1500 WI_FI6 AX12';
-- spesifikasi: 'Troley TR200 Orange' -> 'Trolley TR200 Orange' (3 baris)
update public.assets set spesifikasi = 'Trolley TR200 Orange' where btrim(spesifikasi) = 'Troley TR200 Orange';
-- spesifikasi: 'ukuran 120 x 100' -> 'Ukuran 120 x 100' (250 baris)
update public.assets set spesifikasi = 'Ukuran 120 x 100' where btrim(spesifikasi) = 'ukuran 120 x 100';
-- ---------- kendaraan (121 baris terdampak) ----------
-- catatan: 'Bekas Kino GT (dari file migrasi FFI HORECA KOPO)' -> 'Bekas Kino GT (Dari File Migrasi FFI Horeca Kopo)' (1 baris)
update public.kendaraan set catatan = 'Bekas Kino GT (Dari File Migrasi FFI Horeca Kopo)' where btrim(catatan) = 'Bekas Kino GT (dari file migrasi FFI HORECA KOPO)';
-- catatan: 'Di Astina Mobil (dari file migrasi FFI HORECA KOPO)' -> 'Di Astina Mobil (Dari File Migrasi FFI Horeca Kopo)' (1 baris)
update public.kendaraan set catatan = 'Di Astina Mobil (Dari File Migrasi FFI Horeca Kopo)' where btrim(catatan) = 'Di Astina Mobil (dari file migrasi FFI HORECA KOPO)';
-- catatan: 'Migrasi FFI HORECA KOPO' -> 'Migrasi FFI Horeca Kopo' (1 baris)
update public.kendaraan set catatan = 'Migrasi FFI Horeca Kopo' where btrim(catatan) = 'Migrasi FFI HORECA KOPO';
-- divisi: 'KINO MT' -> 'Kino MT' (8 baris)
update public.kendaraan set divisi = 'Kino MT' where btrim(divisi) = 'KINO MT';
-- jenis_kendaraan: 'BV GRANDMAX' -> 'BV Grand Max' (6 baris)
update public.kendaraan set jenis_kendaraan = 'BV Grand Max' where btrim(jenis_kendaraan) = 'BV GRANDMAX';
-- jenis_kendaraan: 'Blind/Del.Van' -> 'Blind/Del. Van' (2 baris)
update public.kendaraan set jenis_kendaraan = 'Blind/Del. Van' where btrim(jenis_kendaraan) = 'Blind/Del.Van';
-- jenis_kendaraan: 'COLT T 120 SS' -> 'Colt T 120 SS' (1 baris)
update public.kendaraan set jenis_kendaraan = 'Colt T 120 SS' where btrim(jenis_kendaraan) = 'COLT T 120 SS';
-- jenis_kendaraan: 'carry ST100' -> 'Carry ST100' (1 baris)
update public.kendaraan set jenis_kendaraan = 'Carry ST100' where btrim(jenis_kendaraan) = 'carry ST100';
-- kondisi: 'BAIK' -> 'Baik' (55 baris)
update public.kendaraan set kondisi = 'Baik' where btrim(kondisi) = 'BAIK';
-- kondisi: 'Harus turun Mesin' -> 'Harus Turun Mesin' (3 baris)
update public.kendaraan set kondisi = 'Harus Turun Mesin' where btrim(kondisi) = 'Harus turun Mesin';
-- kondisi: 'Mobil sudah tua' -> 'Mobil Sudah Tua' (1 baris)
update public.kendaraan set kondisi = 'Mobil Sudah Tua' where btrim(kondisi) = 'Mobil sudah tua';
-- kondisi: 'Non aktif' -> 'Non Aktif' (1 baris)
update public.kendaraan set kondisi = 'Non Aktif' where btrim(kondisi) = 'Non aktif';
-- kondisi: 'Sering service' -> 'Sering Service' (1 baris)
update public.kendaraan set kondisi = 'Sering Service' where btrim(kondisi) = 'Sering service';
-- kondisi: 'Storing bengkel' -> 'Storing Bengkel' (1 baris)
update public.kendaraan set kondisi = 'Storing Bengkel' where btrim(kondisi) = 'Storing bengkel';
-- merk: 'DAIHATSU' -> 'Daihatsu' (4 baris)
update public.kendaraan set merk = 'Daihatsu' where btrim(merk) = 'DAIHATSU';
-- merk: 'MITSUBISHI' -> 'Mitsubishi' (32 baris)
update public.kendaraan set merk = 'Mitsubishi' where btrim(merk) = 'MITSUBISHI';
-- merk: 'SUZUKI' -> 'Suzuki' (1 baris)
update public.kendaraan set merk = 'Suzuki' where btrim(merk) = 'SUZUKI';
-- merk: 'TOYOTA' -> 'Toyota' (1 baris)
update public.kendaraan set merk = 'Toyota' where btrim(merk) = 'TOYOTA';
-- ---------- master_items (8 baris terdampak) ----------
-- name: 'FFI HORECA - KOPO' -> 'FFI Horeca - Kopo' (1 baris)
update public.master_items set name = 'FFI Horeca - Kopo' where btrim(name) = 'FFI HORECA - KOPO';
-- name: 'Keyboard set Mouse' -> 'Keyboard Set Mouse' (1 baris)
update public.master_items set name = 'Keyboard Set Mouse' where btrim(name) = 'Keyboard set Mouse';
-- name: 'Meja panjang' -> 'Meja Panjang' (1 baris)
update public.master_items set name = 'Meja Panjang' where btrim(name) = 'Meja panjang';
-- name: 'Office equipment' -> 'Office Equipment' (1 baris)
update public.master_items set name = 'Office Equipment' where btrim(name) = 'Office equipment';
-- name: 'Pallet kayu' -> 'Pallet Kayu' (1 baris)
update public.master_items set name = 'Pallet Kayu' where btrim(name) = 'Pallet kayu';
-- name: 'Pengirman' -> 'Pengiriman' (1 baris)
update public.master_items set name = 'Pengiriman' where btrim(name) = 'Pengirman';
-- name: 'Routher' -> 'Router' (1 baris)
update public.master_items set name = 'Router' where btrim(name) = 'Routher';
-- name: 'Troli roda-2' -> 'Troli Roda-2' (1 baris)
update public.master_items set name = 'Troli Roda-2' where btrim(name) = 'Troli roda-2';
-- ---------- permintaan_barang (109 baris terdampak) ----------
-- divisi: 'KINO GT' -> 'Kino GT' (46 baris)
update public.permintaan_barang set divisi = 'Kino GT' where btrim(divisi) = 'KINO GT';
-- divisi: 'KINO MT' -> 'Kino MT' (63 baris)
update public.permintaan_barang set divisi = 'Kino MT' where btrim(divisi) = 'KINO MT';
-- ---------- servis_kendaraan (344 baris terdampak) ----------
-- divisi: 'KINO MT' -> 'Kino MT' (15 baris)
update public.servis_kendaraan set divisi = 'Kino MT' where btrim(divisi) = 'KINO MT';
-- item: 'Accu GS N50 Z hybrid' -> 'Accu GS N50 Z Hybrid' (3 baris)
update public.servis_kendaraan set item = 'Accu GS N50 Z Hybrid' where btrim(item) = 'Accu GS N50 Z hybrid';
-- item: 'Ban dalam second + jasa' -> 'Ban Dalam Second + Jasa' (1 baris)
update public.servis_kendaraan set item = 'Ban Dalam Second + Jasa' where btrim(item) = 'Ban dalam second + jasa';
-- item: 'Bearing crankshaft' -> 'Bearing Crankshaft' (1 baris)
update public.servis_kendaraan set item = 'Bearing Crankshaft' where btrim(item) = 'Bearing crankshaft';
-- item: 'Busi grand max' -> 'Busi Grand Max' (1 baris)
update public.servis_kendaraan set item = 'Busi Grand Max' where btrim(item) = 'Busi grand max';
-- item: 'Cor pala accu' -> 'Cor Pala Accu' (1 baris)
update public.servis_kendaraan set item = 'Cor Pala Accu' where btrim(item) = 'Cor pala accu';
-- item: 'Dempul sanpolax (2kg) Kawat Kas (1 dus) Cutting WD Resibon Amplas dudukan amplas kuas 24' -> 'Dempul Sanpolax (2kg) Kawat Kas (1 Dus) Cutting WD Resibon Amplas Dudukan Amplas Kuas 24' (1 baris)
update public.servis_kendaraan set item = 'Dempul Sanpolax (2kg) Kawat Kas (1 Dus) Cutting WD Resibon Amplas Dudukan Amplas Kuas 24' where btrim(item) = 'Dempul sanpolax (2kg) Kawat Kas (1 dus) Cutting WD Resibon Amplas dudukan amplas kuas 24';
-- item: 'Filter Oli Grandmax' -> 'Filter Oli Grand Max' (1 baris)
update public.servis_kendaraan set item = 'Filter Oli Grand Max' where btrim(item) = 'Filter Oli Grandmax';
-- item: 'Ganti ban dalam' -> 'Ganti Ban Dalam' (1 baris)
update public.servis_kendaraan set item = 'Ganti Ban Dalam' where btrim(item) = 'Ganti ban dalam';
-- item: 'Ganti ban luar ganti ban da;am ganti kampas ban jasa bongkar pasang' -> 'Ganti Ban Luar Ganti Ban Dalam Ganti Kampas Ban Jasa Bongkar Pasang' (1 baris)
update public.servis_kendaraan set item = 'Ganti Ban Luar Ganti Ban Dalam Ganti Kampas Ban Jasa Bongkar Pasang' where btrim(item) = 'Ganti ban luar ganti ban da;am ganti kampas ban jasa bongkar pasang';
-- item: 'Ganti ban luar, ban dalam, dan kamoas ban + biaya bongkar pasang' -> 'Ganti Ban Luar, Ban Dalam, Dan Kampas Ban + Biaya Bongkar Pasang' (1 baris)
update public.servis_kendaraan set item = 'Ganti Ban Luar, Ban Dalam, Dan Kampas Ban + Biaya Bongkar Pasang' where btrim(item) = 'Ganti ban luar, ban dalam, dan kamoas ban + biaya bongkar pasang';
-- item: 'Ganti karet rem belakang' -> 'Ganti Karet Rem Belakang' (1 baris)
update public.servis_kendaraan set item = 'Ganti Karet Rem Belakang' where btrim(item) = 'Ganti karet rem belakang';
-- item: 'Ganti plat kopling original Dekrup Drag Laher Klakson Kampas rem tangan Slang in Joint Kopel Service Radiator' -> 'Ganti Plat Kopling Original Dekrup Drag Laher Klakson Kampas Rem Tangan Slang In Joint Kopel Service Radiator' (1 baris)
update public.servis_kendaraan set item = 'Ganti Plat Kopling Original Dekrup Drag Laher Klakson Kampas Rem Tangan Slang In Joint Kopel Service Radiator' where btrim(item) = 'Ganti plat kopling original Dekrup Drag Laher Klakson Kampas rem tangan Slang in Joint Kopel Service Radiator';
-- item: 'Ganti speedometer mobil' -> 'Ganti Speedometer Mobil' (1 baris)
update public.servis_kendaraan set item = 'Ganti Speedometer Mobil' where btrim(item) = 'Ganti speedometer mobil';
-- item: 'Insulator/dudukan mesin depan kanan' -> 'Insulator/Dudukan Mesin Depan Kanan' (1 baris)
update public.servis_kendaraan set item = 'Insulator/Dudukan Mesin Depan Kanan' where btrim(item) = 'Insulator/dudukan mesin depan kanan';
-- item: 'Insulator/dudukan mesinbelakang' -> 'Insulator/Dudukan Mesin Belakang' (1 baris)
update public.servis_kendaraan set item = 'Insulator/Dudukan Mesin Belakang' where btrim(item) = 'Insulator/dudukan mesinbelakang';
-- item: 'Kabel gas' -> 'Kabel Gas' (1 baris)
update public.servis_kendaraan set item = 'Kabel Gas' where btrim(item) = 'Kabel gas';
-- item: 'Kabel paralel accu' -> 'Kabel Paralel Accu' (1 baris)
update public.servis_kendaraan set item = 'Kabel Paralel Accu' where btrim(item) = 'Kabel paralel accu';
-- item: 'Kampas rem, karet rem (*2),dan oli rem' -> 'Kampas Rem, Karet Rem (*2), Dan Oli Rem' (1 baris)
update public.servis_kendaraan set item = 'Kampas Rem, Karet Rem (*2), Dan Oli Rem' where btrim(item) = 'Kampas rem, karet rem (*2),dan oli rem';
-- item: 'Karet mangkok' -> 'Karet Mangkok' (1 baris)
update public.servis_kendaraan set item = 'Karet Mangkok' where btrim(item) = 'Karet mangkok';
-- item: 'Karet rem belakang' -> 'Karet Rem Belakang' (1 baris)
update public.servis_kendaraan set item = 'Karet Rem Belakang' where btrim(item) = 'Karet rem belakang';
-- item: 'Karet rem belakang (30263)' -> 'Karet Rem Belakang (30263)' (1 baris)
update public.servis_kendaraan set item = 'Karet Rem Belakang (30263)' where btrim(item) = 'Karet rem belakang (30263)';
-- item: 'Karet rem depan' -> 'Karet Rem Depan' (1 baris)
update public.servis_kendaraan set item = 'Karet Rem Depan' where btrim(item) = 'Karet rem depan';
-- item: 'Karet shock Bracker' -> 'Karet Shock Braker' (1 baris)
update public.servis_kendaraan set item = 'Karet Shock Braker' where btrim(item) = 'Karet shock Bracker';
-- item: 'Karet shock bracker depan' -> 'Karet Shock Braker Depan' (1 baris)
update public.servis_kendaraan set item = 'Karet Shock Braker Depan' where btrim(item) = 'Karet shock bracker depan';
-- item: 'Karet shock braker belakang' -> 'Karet Shock Braker Belakang' (1 baris)
update public.servis_kendaraan set item = 'Karet Shock Braker Belakang' where btrim(item) = 'Karet shock braker belakang';
-- item: 'Kit master kopling' -> 'Kit Master Kopling' (1 baris)
update public.servis_kendaraan set item = 'Kit Master Kopling' where btrim(item) = 'Kit master kopling';
-- item: 'Klakson 24 volt' -> 'Klakson 24 Volt' (1 baris)
update public.servis_kendaraan set item = 'Klakson 24 Volt' where btrim(item) = 'Klakson 24 volt';
-- item: 'Klakson 24Volt' -> 'Klakson 24 Volt' (1 baris)
update public.servis_kendaraan set item = 'Klakson 24 Volt' where btrim(item) = 'Klakson 24Volt';
-- item: 'Klakson 24volt' -> 'Klakson 24 Volt' (1 baris)
update public.servis_kendaraan set item = 'Klakson 24 Volt' where btrim(item) = 'Klakson 24volt';
-- item: 'Kleman accu' -> 'Kleman Accu' (3 baris)
update public.servis_kendaraan set item = 'Kleman Accu' where btrim(item) = 'Kleman accu';
-- item: 'Kontrol Angin , dan tambal ban' -> 'Kontrol Angin, Dan Tambal Ban' (1 baris)
update public.servis_kendaraan set item = 'Kontrol Angin, Dan Tambal Ban' where btrim(item) = 'Kontrol Angin , dan tambal ban';
-- item: 'Korsleting kabel accu saringan solar' -> 'Korsleting Kabel Accu Saringan Solar' (1 baris)
update public.servis_kendaraan set item = 'Korsleting Kabel Accu Saringan Solar' where btrim(item) = 'Korsleting kabel accu saringan solar';
-- item: 'Kruk as metal duduk dan metal jalan (0.25)' -> 'Kruk As Metal Duduk Dan Metal Jalan (0.25)' (1 baris)
update public.servis_kendaraan set item = 'Kruk As Metal Duduk Dan Metal Jalan (0.25)' where btrim(item) = 'Kruk as metal duduk dan metal jalan (0.25)';
-- item: 'Laher roda 32206, Laher roda 32208, Seal roda depan, karet rem (*4)' -> 'Laher Roda 32206, Laher Roda 32208, Seal Roda Depan, Karet Rem (*4)' (1 baris)
update public.servis_kendaraan set item = 'Laher Roda 32206, Laher Roda 32208, Seal Roda Depan, Karet Rem (*4)' where btrim(item) = 'Laher roda 32206, Laher roda 32208, Seal roda depan, karet rem (*4)';
-- item: 'Laher roda depan (luar dan dalam), dan seal roda' -> 'Laher Roda Depan (Luar Dan Dalam), Dan Seal Roda' (1 baris)
update public.servis_kendaraan set item = 'Laher Roda Depan (Luar Dan Dalam), Dan Seal Roda' where btrim(item) = 'Laher roda depan (luar dan dalam), dan seal roda';
-- item: 'Las kruk as' -> 'Las Kruk As' (1 baris)
update public.servis_kendaraan set item = 'Las Kruk As' where btrim(item) = 'Las kruk as';
-- item: 'Las stang' -> 'Las Stang' (1 baris)
update public.servis_kendaraan set item = 'Las Stang' where btrim(item) = 'Las stang';
-- item: 'Master Kopling bawah sanyco' -> 'Master Kopling Bawah Sanyco' (1 baris)
update public.servis_kendaraan set item = 'Master Kopling Bawah Sanyco' where btrim(item) = 'Master Kopling bawah sanyco';
-- item: 'Master kopling atas' -> 'Master Kopling Atas' (1 baris)
update public.servis_kendaraan set item = 'Master Kopling Atas' where btrim(item) = 'Master kopling atas';
-- item: 'Master kopling atas (samyoon)' -> 'Master Kopling Atas (Samyoon)' (1 baris)
update public.servis_kendaraan set item = 'Master Kopling Atas (Samyoon)' where btrim(item) = 'Master kopling atas (samyoon)';
-- item: 'Master kopling atas (samyoon) Kit master kopling bawah oli rem (seiken)' -> 'Master Kopling Atas (Samyoon) Kit Master Kopling Bawah Oli Rem (Seiken)' (1 baris)
update public.servis_kendaraan set item = 'Master Kopling Atas (Samyoon) Kit Master Kopling Bawah Oli Rem (Seiken)' where btrim(item) = 'Master kopling atas (samyoon) Kit master kopling bawah oli rem (seiken)';
-- item: 'Master kopling atas (sanyco) Master kopling bawah (sanyco)' -> 'Master Kopling Atas (Sanyco) Master Kopling Bawah (Sanyco)' (1 baris)
update public.servis_kendaraan set item = 'Master Kopling Atas (Sanyco) Master Kopling Bawah (Sanyco)' where btrim(item) = 'Master kopling atas (sanyco) Master kopling bawah (sanyco)';
-- item: 'Oli rem (1000ml)' -> 'Oli Rem (1000 ml)' (1 baris)
update public.servis_kendaraan set item = 'Oli Rem (1000 ml)' where btrim(item) = 'Oli rem (1000ml)';
-- item: 'Oli Rem (1000 ml)' -> 'Oli Rem (1000 Ml)' (1 baris)
update public.servis_kendaraan set item = 'Oli Rem (1000 Ml)' where btrim(item) = 'Oli Rem (1000 ml)';
-- item: 'Oli mesin diesel meditrans' -> 'Oli Mesin Diesel Meditrans' (6 baris)
update public.servis_kendaraan set item = 'Oli Mesin Diesel Meditrans' where btrim(item) = 'Oli mesin diesel meditrans';
-- item: 'Oli rem (1000 ml)' -> 'Oli Rem (1000 Ml)' (1 baris)
update public.servis_kendaraan set item = 'Oli Rem (1000 Ml)' where btrim(item) = 'Oli rem (1000 ml)';
-- item: 'Ongkos Tes Bosch pump' -> 'Ongkos Tes Bosch Pump' (1 baris)
update public.servis_kendaraan set item = 'Ongkos Tes Bosch Pump' where btrim(item) = 'Ongkos Tes Bosch pump';
-- item: 'Overbosh silinder 4 Lobang' -> 'Overbosh Silinder 4 Lubang' (1 baris)
update public.servis_kendaraan set item = 'Overbosh Silinder 4 Lubang' where btrim(item) = 'Overbosh silinder 4 Lobang';
-- item: 'Pedal gas' -> 'Pedal Gas' (1 baris)
update public.servis_kendaraan set item = 'Pedal Gas' where btrim(item) = 'Pedal gas';
-- item: 'Pedal kopling' -> 'Pedal Kopling' (1 baris)
update public.servis_kendaraan set item = 'Pedal Kopling' where btrim(item) = 'Pedal kopling';
-- item: 'Pemasangan ban vulkanisir uk 750-15' -> 'Pemasangan Ban Vulkanisir Uk. 750-15' (2 baris)
update public.servis_kendaraan set item = 'Pemasangan Ban Vulkanisir Uk. 750-15' where btrim(item) = 'Pemasangan ban vulkanisir uk 750-15';
-- item: 'Pemasangan ban vulkanisir uk 750-16' -> 'Pemasangan Ban Vulkanisir Uk. 750-16' (1 baris)
update public.servis_kendaraan set item = 'Pemasangan Ban Vulkanisir Uk. 750-16' where btrim(item) = 'Pemasangan ban vulkanisir uk 750-16';
-- item: 'Penambahan Oli hydrolik' -> 'Penambahan Oli Hidrolik' (1 baris)
update public.servis_kendaraan set item = 'Penambahan Oli Hidrolik' where btrim(item) = 'Penambahan Oli hydrolik';
-- item: 'Pirodo belakang' -> 'Pirodo Belakang' (1 baris)
update public.servis_kendaraan set item = 'Pirodo Belakang' where btrim(item) = 'Pirodo belakang';
-- item: 'Pirodo depan' -> 'Pirodo Depan' (1 baris)
update public.servis_kendaraan set item = 'Pirodo Depan' where btrim(item) = 'Pirodo depan';
-- item: 'Piston pin' -> 'Piston Pin' (1 baris)
update public.servis_kendaraan set item = 'Piston Pin' where btrim(item) = 'Piston pin';
-- item: 'Regulator kanan (Ragasa)' -> 'Regulator Kanan (Ragasa)' (1 baris)
update public.servis_kendaraan set item = 'Regulator Kanan (Ragasa)' where btrim(item) = 'Regulator kanan (Ragasa)';
-- item: 'Rilley AC' -> 'Relay AC' (1 baris)
update public.servis_kendaraan set item = 'Relay AC' where btrim(item) = 'Rilley AC';
-- item: 'SHIM Governoor' -> 'Shim Governor' (1 baris)
update public.servis_kendaraan set item = 'Shim Governor' where btrim(item) = 'SHIM Governoor';
-- item: 'SHIM SHAFT' -> 'Shim Shaft' (1 baris)
update public.servis_kendaraan set item = 'Shim Shaft' where btrim(item) = 'SHIM SHAFT';
-- item: 'Seal kruk AS' -> 'Seal Kruk As' (1 baris)
update public.servis_kendaraan set item = 'Seal Kruk As' where btrim(item) = 'Seal kruk AS';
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
-- ---------- stok_barang (47 baris terdampak) ----------
-- nama_barang: 'AE7 Bolben Merah' -> 'AE7 Bolpen Merah' (1 baris)
update public.stok_barang set nama_barang = 'AE7 Bolpen Merah' where btrim(nama_barang) = 'AE7 Bolben Merah';
-- nama_barang: 'Amplop Coklat Panjang kecil' -> 'Amplop Coklat Panjang Kecil' (1 baris)
update public.stok_barang set nama_barang = 'Amplop Coklat Panjang Kecil' where btrim(nama_barang) = 'Amplop Coklat Panjang kecil';
-- nama_barang: 'Amplop Coklat uk. 1/2 Folio' -> 'Amplop Coklat Uk. 1/2 Folio' (1 baris)
update public.stok_barang set nama_barang = 'Amplop Coklat Uk. 1/2 Folio' where btrim(nama_barang) = 'Amplop Coklat uk. 1/2 Folio';
-- nama_barang: 'Amplop Coklat uk.Folio' -> 'Amplop Coklat Uk. Folio' (1 baris)
update public.stok_barang set nama_barang = 'Amplop Coklat Uk. Folio' where btrim(nama_barang) = 'Amplop Coklat uk.Folio';
-- nama_barang: 'Ban uang semua nominall' -> 'Ban Uang Semua Nominal' (1 baris)
update public.stok_barang set nama_barang = 'Ban Uang Semua Nominal' where btrim(nama_barang) = 'Ban uang semua nominall';
-- nama_barang: 'Binder Clips No.105' -> 'Binder Clips No. 105' (1 baris)
update public.stok_barang set nama_barang = 'Binder Clips No. 105' where btrim(nama_barang) = 'Binder Clips No.105';
-- nama_barang: 'Binder Clips No.107' -> 'Binder Clips No. 107' (1 baris)
update public.stok_barang set nama_barang = 'Binder Clips No. 107' where btrim(nama_barang) = 'Binder Clips No.107';
-- nama_barang: 'Binder Clips No.155' -> 'Binder Clips No. 155' (1 baris)
update public.stok_barang set nama_barang = 'Binder Clips No. 155' where btrim(nama_barang) = 'Binder Clips No.155';
-- nama_barang: 'Binder Clips No.200' -> 'Binder Clips No. 200' (1 baris)
update public.stok_barang set nama_barang = 'Binder Clips No. 200' where btrim(nama_barang) = 'Binder Clips No.200';
-- nama_barang: 'Binder Clips No.260' -> 'Binder Clips No. 260' (1 baris)
update public.stok_barang set nama_barang = 'Binder Clips No. 260' where btrim(nama_barang) = 'Binder Clips No.260';
-- nama_barang: 'Buku Nota 2PLY' -> 'Buku Nota 2 Ply' (1 baris)
update public.stok_barang set nama_barang = 'Buku Nota 2 Ply' where btrim(nama_barang) = 'Buku Nota 2PLY';
-- nama_barang: 'Buku Nota 3PLY' -> 'Buku Nota 3 Ply' (1 baris)
update public.stok_barang set nama_barang = 'Buku Nota 3 Ply' where btrim(nama_barang) = 'Buku Nota 3PLY';
-- nama_barang: 'CAP PTR' -> 'Cap PTR' (1 baris)
update public.stok_barang set nama_barang = 'Cap PTR' where btrim(nama_barang) = 'CAP PTR';
-- nama_barang: 'Double tape Kecil' -> 'Double Tape Kecil' (1 baris)
update public.stok_barang set nama_barang = 'Double Tape Kecil' where btrim(nama_barang) = 'Double tape Kecil';
-- nama_barang: 'Gembok Gudang Haston uk.60' -> 'Gembok Gudang Haston Uk. 60' (1 baris)
update public.stok_barang set nama_barang = 'Gembok Gudang Haston Uk. 60' where btrim(nama_barang) = 'Gembok Gudang Haston uk.60';
-- nama_barang: 'Kabel HDMI VENTION AACBH 2m 4K 60hz' -> 'Kabel HDMI Vention AACBH 2m 4K 60Hz' (1 baris)
update public.stok_barang set nama_barang = 'Kabel HDMI Vention AACBH 2m 4K 60Hz' where btrim(nama_barang) = 'Kabel HDMI VENTION AACBH 2m 4K 60hz';
-- nama_barang: 'Kertas 2 PLY Normal' -> 'Kertas 2 Ply Normal' (1 baris)
update public.stok_barang set nama_barang = 'Kertas 2 Ply Normal' where btrim(nama_barang) = 'Kertas 2 PLY Normal';
-- nama_barang: 'Kertas 3 PLY Normal' -> 'Kertas 3 Ply Normal' (1 baris)
update public.stok_barang set nama_barang = 'Kertas 3 Ply Normal' where btrim(nama_barang) = 'Kertas 3 PLY Normal';
-- nama_barang: 'Kertas 4 PLY PRS' -> 'Kertas 4 Ply PRS' (1 baris)
update public.stok_barang set nama_barang = 'Kertas 4 Ply PRS' where btrim(nama_barang) = 'Kertas 4 PLY PRS';
-- nama_barang: 'Kresek Uk.24' -> 'Kresek Uk. 24' (1 baris)
update public.stok_barang set nama_barang = 'Kresek Uk. 24' where btrim(nama_barang) = 'Kresek Uk.24';
-- nama_barang: 'Kresek Uk.28' -> 'Kresek Uk. 28' (1 baris)
update public.stok_barang set nama_barang = 'Kresek Uk. 28' where btrim(nama_barang) = 'Kresek Uk.28';
-- nama_barang: 'Kresek Uk.35' -> 'Kresek Uk. 35' (1 baris)
update public.stok_barang set nama_barang = 'Kresek Uk. 35' where btrim(nama_barang) = 'Kresek Uk.35';
-- nama_barang: 'Kresek uk.30' -> 'Kresek Uk. 30' (1 baris)
update public.stok_barang set nama_barang = 'Kresek Uk. 30' where btrim(nama_barang) = 'Kresek uk.30';
-- nama_barang: 'Lampu inLite 12WATT' -> 'Lampu Inlite 12 Watt' (1 baris)
update public.stok_barang set nama_barang = 'Lampu Inlite 12 Watt' where btrim(nama_barang) = 'Lampu inLite 12WATT';
-- nama_barang: 'Lampu inLite 15WATT' -> 'Lampu Inlite 15 Watt' (1 baris)
update public.stok_barang set nama_barang = 'Lampu Inlite 15 Watt' where btrim(nama_barang) = 'Lampu inLite 15WATT';
-- nama_barang: 'Map Bussines File' -> 'Map Business File' (1 baris)
update public.stok_barang set nama_barang = 'Map Business File' where btrim(nama_barang) = 'Map Bussines File';
-- nama_barang: 'Map Sneil Hecter' -> 'Map Snelhecter' (1 baris)
update public.stok_barang set nama_barang = 'Map Snelhecter' where btrim(nama_barang) = 'Map Sneil Hecter';
-- nama_barang: 'Map Zipper ukuran B5' -> 'Map Zipper Ukuran B5' (1 baris)
update public.stok_barang set nama_barang = 'Map Zipper Ukuran B5' where btrim(nama_barang) = 'Map Zipper ukuran B5';
-- nama_barang: 'Nikiko Box file' -> 'Nikiko Box File' (1 baris)
update public.stok_barang set nama_barang = 'Nikiko Box File' where btrim(nama_barang) = 'Nikiko Box file';
-- nama_barang: 'Orbit wifi' -> 'Orbit WiFi' (1 baris)
update public.stok_barang set nama_barang = 'Orbit WiFi' where btrim(nama_barang) = 'Orbit wifi';
-- nama_barang: 'Paper Clips No.5' -> 'Paper Clips No. 5' (1 baris)
update public.stok_barang set nama_barang = 'Paper Clips No. 5' where btrim(nama_barang) = 'Paper Clips No.5';
-- nama_barang: 'Pengharum Ruangan gantung' -> 'Pengharum Ruangan Gantung' (1 baris)
update public.stok_barang set nama_barang = 'Pengharum Ruangan Gantung' where btrim(nama_barang) = 'Pengharum Ruangan gantung';
-- nama_barang: 'Pita E-print SO10031' -> 'Pita E-Print SO10031' (1 baris)
update public.stok_barang set nama_barang = 'Pita E-Print SO10031' where btrim(nama_barang) = 'Pita E-print SO10031';
-- nama_barang: 'Plastik Nametag uk.B5' -> 'Plastik Nametag Uk. B5' (1 baris)
update public.stok_barang set nama_barang = 'Plastik Nametag Uk. B5' where btrim(nama_barang) = 'Plastik Nametag uk.B5';
-- nama_barang: 'Plastik ukuran 10x20' -> 'Plastik Ukuran 10x20' (1 baris)
update public.stok_barang set nama_barang = 'Plastik Ukuran 10x20' where btrim(nama_barang) = 'Plastik ukuran 10x20';
-- nama_barang: 'Plastik ukuran 40x60' -> 'Plastik Ukuran 40x60' (1 baris)
update public.stok_barang set nama_barang = 'Plastik Ukuran 40x60' where btrim(nama_barang) = 'Plastik ukuran 40x60';
-- nama_barang: 'Push PIN' -> 'Push Pin' (1 baris)
update public.stok_barang set nama_barang = 'Push Pin' where btrim(nama_barang) = 'Push PIN';
-- nama_barang: 'Salonpas /Koyo' -> 'Salonpas/Koyo' (1 baris)
update public.stok_barang set nama_barang = 'Salonpas/Koyo' where btrim(nama_barang) = 'Salonpas /Koyo';
-- nama_barang: 'Tempat sampah Yutaka 10 Liter' -> 'Tempat Sampah Yutaka 10 Liter' (1 baris)
update public.stok_barang set nama_barang = 'Tempat Sampah Yutaka 10 Liter' where btrim(nama_barang) = 'Tempat sampah Yutaka 10 Liter';
-- nama_barang: 'Terminal 5 colokan Torch' -> 'Terminal 5 Colokan Torch' (1 baris)
update public.stok_barang set nama_barang = 'Terminal 5 Colokan Torch' where btrim(nama_barang) = 'Terminal 5 colokan Torch';
-- nama_barang: 'Tinta Stamp pad' -> 'Tinta Stamp Pad' (1 baris)
update public.stok_barang set nama_barang = 'Tinta Stamp Pad' where btrim(nama_barang) = 'Tinta Stamp pad';
-- nama_barang: 'Tinta stempel Merah' -> 'Tinta Stempel Merah' (1 baris)
update public.stok_barang set nama_barang = 'Tinta Stempel Merah' where btrim(nama_barang) = 'Tinta stempel Merah';
-- nama_barang: 'Tinta stempel Violet' -> 'Tinta Stempel Violet' (1 baris)
update public.stok_barang set nama_barang = 'Tinta Stempel Violet' where btrim(nama_barang) = 'Tinta stempel Violet';
-- nama_barang: 'Tong Biru ukuran 60 Liter' -> 'Tong Biru Ukuran 60 Liter' (1 baris)
update public.stok_barang set nama_barang = 'Tong Biru Ukuran 60 Liter' where btrim(nama_barang) = 'Tong Biru ukuran 60 Liter';
-- nama_barang: 'Trashbag uk.60' -> 'Trashbag Uk. 60' (1 baris)
update public.stok_barang set nama_barang = 'Trashbag Uk. 60' where btrim(nama_barang) = 'Trashbag uk.60';
-- nama_barang: 'Trigonal Clips No.3' -> 'Trigonal Clips No. 3' (1 baris)
update public.stok_barang set nama_barang = 'Trigonal Clips No. 3' where btrim(nama_barang) = 'Trigonal Clips No.3';
-- nama_barang: 'Zipper bag A5' -> 'Zipper Bag A5' (1 baris)
update public.stok_barang set nama_barang = 'Zipper Bag A5' where btrim(nama_barang) = 'Zipper bag A5';
-- ---------- stok_transaksi (92 baris terdampak) ----------
-- divisi: 'KINO GT' -> 'Kino GT' (39 baris)
update public.stok_transaksi set divisi = 'Kino GT' where btrim(divisi) = 'KINO GT';
-- divisi: 'KINO MT' -> 'Kino MT' (53 baris)
update public.stok_transaksi set divisi = 'Kino MT' where btrim(divisi) = 'KINO MT';

-- Verifikasi (angka yang diharapkan ada di komentar tiap baris):
select 'master_items' as tabel, count(*) as jumlah from public.master_items;
select 'assets' as tabel, count(*) as jumlah from public.assets;
select 'kendaraan' as tabel, count(*) as jumlah from public.kendaraan;
select 'servis_kendaraan' as tabel, count(*) as jumlah from public.servis_kendaraan;
select 'stok_barang' as tabel, count(*) as jumlah from public.stok_barang;
select 'permintaan_barang' as tabel, count(*) as jumlah from public.permintaan_barang;
select 'stok_transaksi' as tabel, count(*) as jumlah from public.stok_transaksi;
select 'pengadaan' as tabel, count(*) as jumlah from public.pengadaan;

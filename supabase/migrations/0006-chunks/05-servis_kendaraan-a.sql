-- Chunk 05-servis_kendaraan-a dari migrasi 0006 (Title Case) — JANGAN EDIT, diregenerasi oleh scripts/pecah-migrasi-0006.py.
-- Jalankan setelah 0005. Urutan chunk bebas (tiap UPDATE independen, WHERE nilai lama). IDEMPOTEN.
-- Seksi: servis_kendaraan, bagian a dari 2 — 62 UPDATE.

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
-- Verifikasi chunk ini (HARUS 0): jumlah baris yang masih berisi nilai lama dari UPDATE di atas.
select count(*) as sisa_nilai_lama from public.servis_kendaraan where btrim(divisi) in ('KINO MT') or btrim(item) in ('Accu GS N50 Z hybrid', 'Ban dalam second + jasa', 'Bearing crankshaft', 'Busi grand max', 'Cor pala accu', 'Dempul sanpolax (2kg) Kawat Kas (1 dus) Cutting WD Resibon Amplas dudukan amplas kuas 24', 'Filter Oli Grandmax', 'Ganti ban dalam', 'Ganti ban luar ganti ban da;am ganti kampas ban jasa bongkar pasang', 'Ganti ban luar, ban dalam, dan kamoas ban + biaya bongkar pasang', 'Ganti karet rem belakang', 'Ganti plat kopling original Dekrup Drag Laher Klakson Kampas rem tangan Slang in Joint Kopel Service Radiator', 'Ganti speedometer mobil', 'Insulator/dudukan mesin depan kanan', 'Insulator/dudukan mesinbelakang', 'Kabel gas', 'Kabel paralel accu', 'Kampas rem, karet rem (*2),dan oli rem', 'Karet mangkok', 'Karet rem belakang', 'Karet rem belakang (30263)', 'Karet rem depan', 'Karet shock Bracker', 'Karet shock bracker depan', 'Karet shock braker belakang', 'Kit master kopling', 'Klakson 24 volt', 'Klakson 24Volt', 'Klakson 24volt', 'Kleman accu', 'Kontrol Angin , dan tambal ban', 'Korsleting kabel accu saringan solar', 'Kruk as metal duduk dan metal jalan (0.25)', 'Laher roda 32206, Laher roda 32208, Seal roda depan, karet rem (*4)', 'Laher roda depan (luar dan dalam), dan seal roda', 'Las kruk as', 'Las stang', 'Master Kopling bawah sanyco', 'Master kopling atas', 'Master kopling atas (samyoon)', 'Master kopling atas (samyoon) Kit master kopling bawah oli rem (seiken)', 'Master kopling atas (sanyco) Master kopling bawah (sanyco)', 'Oli rem (1000ml)', 'Oli Rem (1000 ml)', 'Oli mesin diesel meditrans', 'Oli rem (1000 ml)', 'Ongkos Tes Bosch pump', 'Overbosh silinder 4 Lobang', 'Pedal gas', 'Pedal kopling', 'Pemasangan ban vulkanisir uk 750-15', 'Pemasangan ban vulkanisir uk 750-16', 'Penambahan Oli hydrolik', 'Pirodo belakang', 'Pirodo depan', 'Piston pin', 'Regulator kanan (Ragasa)', 'Rilley AC', 'SHIM Governoor', 'SHIM SHAFT', 'Seal kruk AS');

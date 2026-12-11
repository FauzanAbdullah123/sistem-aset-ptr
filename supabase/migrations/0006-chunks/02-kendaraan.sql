-- Chunk 02-kendaraan dari migrasi 0006 (Title Case) — JANGAN EDIT, diregenerasi oleh scripts/pecah-migrasi-0006.py.
-- Jalankan setelah 0005. Urutan chunk bebas (tiap UPDATE independen, WHERE nilai lama). IDEMPOTEN.
-- Seksi: kendaraan — 18 UPDATE.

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
-- Verifikasi chunk ini (HARUS 0): jumlah baris yang masih berisi nilai lama dari UPDATE di atas.
select count(*) as sisa_nilai_lama from public.kendaraan where btrim(catatan) in ('Bekas Kino GT (dari file migrasi FFI HORECA KOPO)', 'Di Astina Mobil (dari file migrasi FFI HORECA KOPO)', 'Migrasi FFI HORECA KOPO') or btrim(divisi) in ('KINO MT') or btrim(jenis_kendaraan) in ('BV GRANDMAX', 'Blind/Del.Van', 'COLT T 120 SS', 'carry ST100') or btrim(kondisi) in ('BAIK', 'Harus turun Mesin', 'Mobil sudah tua', 'Non aktif', 'Sering service', 'Storing bengkel') or btrim(merk) in ('DAIHATSU', 'MITSUBISHI', 'SUZUKI', 'TOYOTA');

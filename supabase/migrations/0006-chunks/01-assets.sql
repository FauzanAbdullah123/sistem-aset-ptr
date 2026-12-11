-- Chunk 01-assets dari migrasi 0006 (Title Case) — JANGAN EDIT, diregenerasi oleh scripts/pecah-migrasi-0006.py.
-- Jalankan setelah 0005. Urutan chunk bebas (tiap UPDATE independen, WHERE nilai lama). IDEMPOTEN.
-- Seksi: assets — 13 UPDATE.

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
-- Verifikasi chunk ini (HARUS 0): jumlah baris yang masih berisi nilai lama dari UPDATE di atas.
select count(*) as sisa_nilai_lama from public.assets where btrim(divisi) in ('FFI HORECA - KOPO') or btrim(jenis) in ('Office equipment') or btrim(keterangan) in ('BAIK') or btrim(nama) in ('Keyboard set Mouse', 'Meja panjang', 'Pallet kayu', 'Routher', 'Troli roda-2') or btrim(pengguna) in ('Pengirman') or btrim(spesifikasi) in ('Custome (bikin sendiri)', 'Modem TP-Link Archer AX1500 WI_FI6 AX12', 'Troley TR200 Orange', 'ukuran 120 x 100');

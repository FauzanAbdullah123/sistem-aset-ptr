-- Chunk 03-master_items dari migrasi 0006 (Title Case) — JANGAN EDIT, diregenerasi oleh scripts/pecah-migrasi-0006.py.
-- Jalankan setelah 0005. Urutan chunk bebas (tiap UPDATE independen, WHERE nilai lama). IDEMPOTEN.
-- Seksi: master_items — 8 UPDATE.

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
-- Verifikasi chunk ini (HARUS 0): jumlah baris yang masih berisi nilai lama dari UPDATE di atas.
select count(*) as sisa_nilai_lama from public.master_items where btrim(name) in ('FFI HORECA - KOPO', 'Keyboard set Mouse', 'Meja panjang', 'Office equipment', 'Pallet kayu', 'Pengirman', 'Routher', 'Troli roda-2');

-- Chunk 04-permintaan_barang dari migrasi 0006 (Title Case) — JANGAN EDIT, diregenerasi oleh scripts/pecah-migrasi-0006.py.
-- Jalankan setelah 0005. Urutan chunk bebas (tiap UPDATE independen, WHERE nilai lama). IDEMPOTEN.
-- Seksi: permintaan_barang — 2 UPDATE.

-- divisi: 'KINO GT' -> 'Kino GT' (46 baris)
update public.permintaan_barang set divisi = 'Kino GT' where btrim(divisi) = 'KINO GT';
-- divisi: 'KINO MT' -> 'Kino MT' (63 baris)
update public.permintaan_barang set divisi = 'Kino MT' where btrim(divisi) = 'KINO MT';
-- Verifikasi chunk ini (HARUS 0): jumlah baris yang masih berisi nilai lama dari UPDATE di atas.
select count(*) as sisa_nilai_lama from public.permintaan_barang where btrim(divisi) in ('KINO GT', 'KINO MT');

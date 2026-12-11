-- Migrasi 202612100005 — Standardisasi barang stok + kode per jenis
-- (Zan, 11 Des 2026).
--
-- 1) Kode lama (ATK-001..ATK-212, semua prefix ATK) DIHAPUS, diganti kode
--    baru per jenis: ATK (Alat Tulis Kantor), AKB (Alat Kebersihan),
--    OBT (Obat & P3K), ELK (Elektronik & Komputer), KMN (Kemasan & Plastik),
--    AUL (Alat Umum & Lainnya). Nomor urut 001..N per jenis, alfabetis
--    berdasarkan nama standar (deterministik).
-- 2) Nama barang dibetulkan typo + Title Case (lihat
--    supabase/mapping-kode-barang-2026-12-11.md untuk tabel lengkap).
-- 3) Kolom baru jenis_barang di stok_barang + barang_id (nullable, FK)
--    di pengadaan_item (untuk picker pengadaan).
-- 4) RIWAYAT TIDAK DISENTUH: nama_barang snapshot di permintaan_barang,
--    stok_transaksi, dan pengadaan_item tetap apa adanya.
-- IDEMPOTEN: aman dijalankan ulang (fase 1 & 2 no-op bila sudah jalan).
-- JALANKAN di Supabase SQL Editor SETELAH deploy kode baru.

alter table public.stok_barang add column if not exists jenis_barang text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'stok_barang_jenis_check') then
    alter table public.stok_barang add constraint stok_barang_jenis_check
      check (jenis_barang is null or jenis_barang in ('ATK','AKB','OBT','ELK','KMN','AUL'));
  end if;
end $$;
alter table public.pengadaan_item add column if not exists barang_id bigint
  references public.stok_barang(id) on delete set null;
create index if not exists pengadaan_item_barang_idx on public.pengadaan_item (barang_id);

-- Fase 1: pindahkan SEMUA kode lama ke kode sementara dalam SATU
-- statement, supaya tidak bentrok unique constraint saat ganti kode
-- (mis. ATK-001 lama vs ATK-001 baru). SENGAJA tanpa mencocokkan
-- nama: nama di database live bisa berbeda satu karakter dari seed
-- (huruf O vs angka 0, spasi di ujung) dan pencocokan nama persis
-- pernah membuat migrasi GAGAL di live 11 Des 2026 (ATK-009 tidak
-- pindah ke TMP lalu Fase 2 tabrakan unique constraint).
-- Penjaga idempotensi: hanya baris yang jenis_barang-nya masih NULL
-- yang dipindah. Setelah migrasi sukses semua baris punya jenis,
-- jadi jalankan ulang = no-op; seed BARU (jenis sudah terisi) juga
-- tidak tersentuh. Baris TMP dari run yang terputus di tengah tidak
-- cocok LIKE 'ATK-%' sehingga Fase 2 di bawah tetap bisa
-- menyelesaikannya. Baris yang ditambah admin setelah seed (jenis
-- sudah terisi lewat aplikasi) tidak tersentuh; baris lama yang
-- tidak ada di pemetaan akan tertinggal sebagai TMP-... dan ketahuan
-- di query verifikasi 'kode TMP tersisa' di akhir file.
update public.stok_barang set kode_barang = 'TMP-' || kode_barang where kode_barang like 'ATK-%' and jenis_barang is null;

-- Fase 2: kode baru + nama standar + jenis (dicocokkan kode sementara).
update public.stok_barang set kode_barang = 'AKB-001', nama_barang = 'Cling Botol', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-136';
update public.stok_barang set kode_barang = 'AKB-002', nama_barang = 'Cling Refill', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-137';
update public.stok_barang set kode_barang = 'AKB-003', nama_barang = 'Handwash', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-135';
update public.stok_barang set kode_barang = 'AKB-004', nama_barang = 'Kamper Dahlia', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-164';
update public.stok_barang set kode_barang = 'AKB-005', nama_barang = 'Kamper Swallow', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-159';
update public.stok_barang set kode_barang = 'AKB-006', nama_barang = 'Kanebo', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-204';
update public.stok_barang set kode_barang = 'AKB-007', nama_barang = 'Kanebo Kobe', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-169';
update public.stok_barang set kode_barang = 'AKB-008', nama_barang = 'Kemoceng', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-205';
update public.stok_barang set kode_barang = 'AKB-009', nama_barang = 'Keset Karet', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-165';
update public.stok_barang set kode_barang = 'AKB-010', nama_barang = 'Pengharum Ruangan Gantung', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-139';
update public.stok_barang set kode_barang = 'AKB-011', nama_barang = 'Sapu Lantai', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-144';
update public.stok_barang set kode_barang = 'AKB-012', nama_barang = 'Sapu Lidi', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-145';
update public.stok_barang set kode_barang = 'AKB-013', nama_barang = 'Sapu Plafon/Rakbol Dragon Bulat', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-166';
update public.stok_barang set kode_barang = 'AKB-014', nama_barang = 'Soklin Lantai', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-133';
update public.stok_barang set kode_barang = 'AKB-015', nama_barang = 'Stella Spray', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-138';
update public.stok_barang set kode_barang = 'AKB-016', nama_barang = 'Sunlight', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-134';
update public.stok_barang set kode_barang = 'AKB-017', nama_barang = 'Tempat Sampah Yutaka 10 Liter', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-167';
update public.stok_barang set kode_barang = 'AKB-018', nama_barang = 'Tissue Toilet', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-143';
update public.stok_barang set kode_barang = 'AKB-019', nama_barang = 'Tissue Wajah', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-142';
update public.stok_barang set kode_barang = 'AKB-020', nama_barang = 'Tong Biru Ukuran 60 Liter', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-170';
update public.stok_barang set kode_barang = 'AKB-021', nama_barang = 'Trashbag Uk. 60', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-123';
update public.stok_barang set kode_barang = 'AKB-022', nama_barang = 'Vixal Botol', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-132';
update public.stok_barang set kode_barang = 'AKB-023', nama_barang = 'WPC', jenis_barang = 'AKB' where kode_barang = 'TMP-ATK-162';
update public.stok_barang set kode_barang = 'ATK-001', nama_barang = 'AE7 Bolpen Biru', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-021';
update public.stok_barang set kode_barang = 'ATK-002', nama_barang = 'AE7 Bolpen Hitam', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-020';
update public.stok_barang set kode_barang = 'ATK-003', nama_barang = 'AE7 Bolpen Merah', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-022';
update public.stok_barang set kode_barang = 'ATK-004', nama_barang = 'Amplop Coklat Panjang Kecil', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-060';
update public.stok_barang set kode_barang = 'ATK-005', nama_barang = 'Amplop Coklat Uk. 1/2 Folio', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-059';
update public.stok_barang set kode_barang = 'ATK-006', nama_barang = 'Amplop Coklat Uk. Folio', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-058';
update public.stok_barang set kode_barang = 'ATK-007', nama_barang = 'Amplop Putih Kecil', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-071';
update public.stok_barang set kode_barang = 'ATK-008', nama_barang = 'Amplop Putih Panjang', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-070';
update public.stok_barang set kode_barang = 'ATK-009', nama_barang = 'BABR', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-108';
update public.stok_barang set kode_barang = 'ATK-010', nama_barang = 'Binder Clips No. 105', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-080';
update public.stok_barang set kode_barang = 'ATK-011', nama_barang = 'Binder Clips No. 107', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-082';
update public.stok_barang set kode_barang = 'ATK-012', nama_barang = 'Binder Clips No. 155', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-083';
update public.stok_barang set kode_barang = 'ATK-013', nama_barang = 'Binder Clips No. 200', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-084';
update public.stok_barang set kode_barang = 'ATK-014', nama_barang = 'Binder Clips No. 260', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-081';
update public.stok_barang set kode_barang = 'ATK-015', nama_barang = 'Bindex Besar', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-148';
update public.stok_barang set kode_barang = 'ATK-016', nama_barang = 'Bindex Faktur', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-149';
update public.stok_barang set kode_barang = 'ATK-017', nama_barang = 'Buku Batik Besar', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-053';
update public.stok_barang set kode_barang = 'ATK-018', nama_barang = 'Buku Batik Folio', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-052';
update public.stok_barang set kode_barang = 'ATK-019', nama_barang = 'Buku Bigg Boss', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-050';
update public.stok_barang set kode_barang = 'ATK-020', nama_barang = 'Buku Campus', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-051';
update public.stok_barang set kode_barang = 'ATK-021', nama_barang = 'Buku Nota 2 Ply', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-056';
update public.stok_barang set kode_barang = 'ATK-022', nama_barang = 'Buku Nota 3 Ply', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-057';
update public.stok_barang set kode_barang = 'ATK-023', nama_barang = 'Buku Tulis Sidu 58 Lembar', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-049';
update public.stok_barang set kode_barang = 'ATK-024', nama_barang = 'Cloth Tape Hitam', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-077';
update public.stok_barang set kode_barang = 'ATK-025', nama_barang = 'Cutter Besar', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-089';
update public.stok_barang set kode_barang = 'ATK-026', nama_barang = 'Document Tray', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-069';
update public.stok_barang set kode_barang = 'ATK-027', nama_barang = 'Double Tape Kecil', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-076';
update public.stok_barang set kode_barang = 'ATK-028', nama_barang = 'Form Batalan', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-106';
update public.stok_barang set kode_barang = 'ATK-029', nama_barang = 'Form Kas/Parkir', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-107';
update public.stok_barang set kode_barang = 'ATK-030', nama_barang = 'Gunting Sedang', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-088';
update public.stok_barang set kode_barang = 'ATK-031', nama_barang = 'Hekter Besar', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-091';
update public.stok_barang set kode_barang = 'ATK-032', nama_barang = 'Hekter Kecil', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-093';
update public.stok_barang set kode_barang = 'ATK-033', nama_barang = 'Isi Hekter Besar', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-092';
update public.stok_barang set kode_barang = 'ATK-034', nama_barang = 'Isi Hekter Kecil', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-094';
update public.stok_barang set kode_barang = 'ATK-035', nama_barang = 'Kalkulator', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-151';
update public.stok_barang set kode_barang = 'ATK-036', nama_barang = 'Karet', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-128';
update public.stok_barang set kode_barang = 'ATK-037', nama_barang = 'Kertas 2 Ply Normal', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-007';
update public.stok_barang set kode_barang = 'ATK-038', nama_barang = 'Kertas 2 Ply PRS', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-004';
update public.stok_barang set kode_barang = 'ATK-039', nama_barang = 'Kertas 3 Ply Normal', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-006';
update public.stok_barang set kode_barang = 'ATK-040', nama_barang = 'Kertas 3 Ply PRS', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-005';
update public.stok_barang set kode_barang = 'ATK-041', nama_barang = 'Kertas 4 Ply PRS', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-008';
update public.stok_barang set kode_barang = 'ATK-042', nama_barang = 'Kertas A4', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-001';
update public.stok_barang set kode_barang = 'ATK-043', nama_barang = 'Kertas Buram', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-003';
update public.stok_barang set kode_barang = 'ATK-044', nama_barang = 'Kertas F4', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-002';
update public.stok_barang set kode_barang = 'ATK-045', nama_barang = 'Kwitansi Besar', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-054';
update public.stok_barang set kode_barang = 'ATK-046', nama_barang = 'Kwitansi Kecil', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-055';
update public.stok_barang set kode_barang = 'ATK-047', nama_barang = 'Lakban 2 Jari', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-074';
update public.stok_barang set kode_barang = 'ATK-048', nama_barang = 'Lakban 3 Jari Bening', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-072';
update public.stok_barang set kode_barang = 'ATK-049', nama_barang = 'Lakban 3 Jari Coklat', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-073';
update public.stok_barang set kode_barang = 'ATK-050', nama_barang = 'Lem Kertas Cair', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-078';
update public.stok_barang set kode_barang = 'ATK-051', nama_barang = 'Lem Kertas Stick', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-079';
update public.stok_barang set kode_barang = 'ATK-052', nama_barang = 'Map Biola', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-066';
update public.stok_barang set kode_barang = 'ATK-053', nama_barang = 'Map Business File', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-065';
update public.stok_barang set kode_barang = 'ATK-054', nama_barang = 'Map Kancing', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-064';
update public.stok_barang set kode_barang = 'ATK-055', nama_barang = 'Map L Carinex', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-063';
update public.stok_barang set kode_barang = 'ATK-056', nama_barang = 'Map Snelhecter', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-062';
update public.stok_barang set kode_barang = 'ATK-057', nama_barang = 'Map Zipper Ukuran B5', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-207';
update public.stok_barang set kode_barang = 'ATK-058', nama_barang = 'Materai 10.000', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-102';
update public.stok_barang set kode_barang = 'ATK-059', nama_barang = 'Nikiko Box File', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-161';
update public.stok_barang set kode_barang = 'ATK-060', nama_barang = 'Paper Clips No. 5', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-085';
update public.stok_barang set kode_barang = 'ATK-061', nama_barang = 'Paper Fastener', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-087';
update public.stok_barang set kode_barang = 'ATK-062', nama_barang = 'Penggaris ZRM', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-032';
update public.stok_barang set kode_barang = 'ATK-063', nama_barang = 'Penghapus Joyko', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-034';
update public.stok_barang set kode_barang = 'ATK-064', nama_barang = 'Penjepit Pita', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-019';
update public.stok_barang set kode_barang = 'ATK-065', nama_barang = 'Pensil Faber Castle', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-027';
update public.stok_barang set kode_barang = 'ATK-066', nama_barang = 'Pensil Joyko', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-028';
update public.stok_barang set kode_barang = 'ATK-067', nama_barang = 'Pita E-Print SO10031', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-010';
update public.stok_barang set kode_barang = 'ATK-068', nama_barang = 'Pita Epson SO15531/15086', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-009';
update public.stok_barang set kode_barang = 'ATK-069', nama_barang = 'PO Cibaduyut', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-156';
update public.stok_barang set kode_barang = 'ATK-070', nama_barang = 'PO Cinunuk', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-157';
update public.stok_barang set kode_barang = 'ATK-071', nama_barang = 'PO Cipadung', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-158';
update public.stok_barang set kode_barang = 'ATK-072', nama_barang = 'PO Dakota', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-155';
update public.stok_barang set kode_barang = 'ATK-073', nama_barang = 'Push Pin', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-095';
update public.stok_barang set kode_barang = 'ATK-074', nama_barang = 'Refill Cutter Besar', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-090';
update public.stok_barang set kode_barang = 'ATK-075', nama_barang = 'Selotip', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-075';
update public.stok_barang set kode_barang = 'ATK-076', nama_barang = 'Serutan Pensil', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-035';
update public.stok_barang set kode_barang = 'ATK-077', nama_barang = 'Snowman Refill Bolpen Biru', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-025';
update public.stok_barang set kode_barang = 'ATK-078', nama_barang = 'Snowman Refill Bolpen Hitam', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-026';
update public.stok_barang set kode_barang = 'ATK-079', nama_barang = 'Snowman Refill Bolpen Merah', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-024';
update public.stok_barang set kode_barang = 'ATK-080', nama_barang = 'Spidol Marker Biru', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-042';
update public.stok_barang set kode_barang = 'ATK-081', nama_barang = 'Spidol Marker Hitam', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-041';
update public.stok_barang set kode_barang = 'ATK-082', nama_barang = 'Spidol Marker Merah', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-043';
update public.stok_barang set kode_barang = 'ATK-083', nama_barang = 'Spidol Permanen Biru', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-045';
update public.stok_barang set kode_barang = 'ATK-084', nama_barang = 'Spidol Permanen Hitam', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-044';
update public.stok_barang set kode_barang = 'ATK-085', nama_barang = 'Spidol Permanen Merah', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-046';
update public.stok_barang set kode_barang = 'ATK-086', nama_barang = 'Spidol Snowman Kecil Hitam', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-029';
update public.stok_barang set kode_barang = 'ATK-087', nama_barang = 'Stabilo Boss', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-030';
update public.stok_barang set kode_barang = 'ATK-088', nama_barang = 'Stabilo Kenko', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-031';
update public.stok_barang set kode_barang = 'ATK-089', nama_barang = 'Stamp Date', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-040';
update public.stok_barang set kode_barang = 'ATK-090', nama_barang = 'Stamp Pad', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-036';
update public.stok_barang set kode_barang = 'ATK-091', nama_barang = 'Stapler Remover', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-210';
update public.stok_barang set kode_barang = 'ATK-092', nama_barang = 'Sticky Notes 6301', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-098';
update public.stok_barang set kode_barang = 'ATK-093', nama_barang = 'Sticky Notes 6306', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-100';
update public.stok_barang set kode_barang = 'ATK-094', nama_barang = 'Sticky Notes 6307', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-099';
update public.stok_barang set kode_barang = 'ATK-095', nama_barang = 'Sticky Notes 6542', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-096';
update public.stok_barang set kode_barang = 'ATK-096', nama_barang = 'Sticky Notes 6561', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-097';
update public.stok_barang set kode_barang = 'ATK-097', nama_barang = 'Stopmap Folio', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-061';
update public.stok_barang set kode_barang = 'ATK-098', nama_barang = 'Tinta Epson 003 Black', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-011';
update public.stok_barang set kode_barang = 'ATK-099', nama_barang = 'Tinta Epson 003 Cyan', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-014';
update public.stok_barang set kode_barang = 'ATK-100', nama_barang = 'Tinta Epson 003 Magenta', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-012';
update public.stok_barang set kode_barang = 'ATK-101', nama_barang = 'Tinta Epson 003 Yellow', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-013';
update public.stok_barang set kode_barang = 'ATK-102', nama_barang = 'Tinta Epson 664 Black', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-015';
update public.stok_barang set kode_barang = 'ATK-103', nama_barang = 'Tinta Epson 664 Cyan', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-018';
update public.stok_barang set kode_barang = 'ATK-104', nama_barang = 'Tinta Epson 664 Magenta', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-016';
update public.stok_barang set kode_barang = 'ATK-105', nama_barang = 'Tinta Epson 664 Yellow', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-017';
update public.stok_barang set kode_barang = 'ATK-106', nama_barang = 'Tinta Spidol Non Permanen', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-048';
update public.stok_barang set kode_barang = 'ATK-107', nama_barang = 'Tinta Spidol Permanen', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-047';
update public.stok_barang set kode_barang = 'ATK-108', nama_barang = 'Tinta Stamp Pad', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-037';
update public.stok_barang set kode_barang = 'ATK-109', nama_barang = 'Tinta Stempel Merah', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-039';
update public.stok_barang set kode_barang = 'ATK-110', nama_barang = 'Tinta Stempel Violet', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-038';
update public.stok_barang set kode_barang = 'ATK-111', nama_barang = 'Tipe-x Roll Joyko', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-033';
update public.stok_barang set kode_barang = 'ATK-112', nama_barang = 'Topla File Bag Mini', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-068';
update public.stok_barang set kode_barang = 'ATK-113', nama_barang = 'Trigonal Clips No. 3', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-086';
update public.stok_barang set kode_barang = 'ATK-114', nama_barang = 'Zebra Gel Pen Kokoro Red', jenis_barang = 'ATK' where kode_barang = 'TMP-ATK-023';
update public.stok_barang set kode_barang = 'AUL-001', nama_barang = 'Ban Uang Semua Nominal', jenis_barang = 'AUL' where kode_barang = 'TMP-ATK-202';
update public.stok_barang set kode_barang = 'AUL-002', nama_barang = 'Cap Lunas', jenis_barang = 'AUL' where kode_barang = 'TMP-ATK-203';
update public.stok_barang set kode_barang = 'AUL-003', nama_barang = 'Cap PTR', jenis_barang = 'AUL' where kode_barang = 'TMP-ATK-171';
update public.stok_barang set kode_barang = 'AUL-004', nama_barang = 'Gembok Gudang Haston Uk. 60', jenis_barang = 'AUL' where kode_barang = 'TMP-ATK-154';
update public.stok_barang set kode_barang = 'AUL-005', nama_barang = 'Gembok Mobil', jenis_barang = 'AUL' where kode_barang = 'TMP-ATK-153';
update public.stok_barang set kode_barang = 'AUL-006', nama_barang = 'Laci Meja', jenis_barang = 'AUL' where kode_barang = 'TMP-ATK-206';
update public.stok_barang set kode_barang = 'AUL-007', nama_barang = 'Papan Dada', jenis_barang = 'AUL' where kode_barang = 'TMP-ATK-152';
update public.stok_barang set kode_barang = 'AUL-008', nama_barang = 'Slip Bank', jenis_barang = 'AUL' where kode_barang = 'TMP-ATK-209';
update public.stok_barang set kode_barang = 'AUL-009', nama_barang = 'Styrofoam', jenis_barang = 'AUL' where kode_barang = 'TMP-ATK-101';
update public.stok_barang set kode_barang = 'AUL-010', nama_barang = 'Tas Setor', jenis_barang = 'AUL' where kode_barang = 'TMP-ATK-211';
update public.stok_barang set kode_barang = 'ELK-001', nama_barang = 'Baterai AA', jenis_barang = 'ELK' where kode_barang = 'TMP-ATK-147';
update public.stok_barang set kode_barang = 'ELK-002', nama_barang = 'Baterai AAA', jenis_barang = 'ELK' where kode_barang = 'TMP-ATK-146';
update public.stok_barang set kode_barang = 'ELK-003', nama_barang = 'Kabel HDMI Vention AACBH 2m 4K 60Hz', jenis_barang = 'ELK' where kode_barang = 'TMP-ATK-168';
update public.stok_barang set kode_barang = 'ELK-004', nama_barang = 'Keyboard', jenis_barang = 'ELK' where kode_barang = 'TMP-ATK-104';
update public.stok_barang set kode_barang = 'ELK-005', nama_barang = 'Lampu Inlite 12 Watt', jenis_barang = 'ELK' where kode_barang = 'TMP-ATK-141';
update public.stok_barang set kode_barang = 'ELK-006', nama_barang = 'Lampu Inlite 15 Watt', jenis_barang = 'ELK' where kode_barang = 'TMP-ATK-140';
update public.stok_barang set kode_barang = 'ELK-007', nama_barang = 'Mouse', jenis_barang = 'ELK' where kode_barang = 'TMP-ATK-103';
update public.stok_barang set kode_barang = 'ELK-008', nama_barang = 'Mouse Set Keyboard', jenis_barang = 'ELK' where kode_barang = 'TMP-ATK-105';
update public.stok_barang set kode_barang = 'ELK-009', nama_barang = 'Orbit WiFi', jenis_barang = 'ELK' where kode_barang = 'TMP-ATK-208';
update public.stok_barang set kode_barang = 'ELK-010', nama_barang = 'Terminal 5 Colokan Torch', jenis_barang = 'ELK' where kode_barang = 'TMP-ATK-160';
update public.stok_barang set kode_barang = 'KMN-001', nama_barang = 'Karung', jenis_barang = 'KMN' where kode_barang = 'TMP-ATK-131';
update public.stok_barang set kode_barang = 'KMN-002', nama_barang = 'Kresek Uk. 24', jenis_barang = 'KMN' where kode_barang = 'TMP-ATK-126';
update public.stok_barang set kode_barang = 'KMN-003', nama_barang = 'Kresek Uk. 28', jenis_barang = 'KMN' where kode_barang = 'TMP-ATK-125';
update public.stok_barang set kode_barang = 'KMN-004', nama_barang = 'Kresek Uk. 30', jenis_barang = 'KMN' where kode_barang = 'TMP-ATK-124';
update public.stok_barang set kode_barang = 'KMN-005', nama_barang = 'Kresek Uk. 35', jenis_barang = 'KMN' where kode_barang = 'TMP-ATK-130';
update public.stok_barang set kode_barang = 'KMN-006', nama_barang = 'Plastik Koin 15x30', jenis_barang = 'KMN' where kode_barang = 'TMP-ATK-121';
update public.stok_barang set kode_barang = 'KMN-007', nama_barang = 'Plastik Nametag Uk. B5', jenis_barang = 'KMN' where kode_barang = 'TMP-ATK-150';
update public.stok_barang set kode_barang = 'KMN-008', nama_barang = 'Plastik Ukuran 10x20', jenis_barang = 'KMN' where kode_barang = 'TMP-ATK-122';
update public.stok_barang set kode_barang = 'KMN-009', nama_barang = 'Plastik Ukuran 40x60', jenis_barang = 'KMN' where kode_barang = 'TMP-ATK-127';
update public.stok_barang set kode_barang = 'KMN-010', nama_barang = 'Rafia', jenis_barang = 'KMN' where kode_barang = 'TMP-ATK-129';
update public.stok_barang set kode_barang = 'KMN-011', nama_barang = 'Zipper Bag A5', jenis_barang = 'KMN' where kode_barang = 'TMP-ATK-067';
update public.stok_barang set kode_barang = 'OBT-001', nama_barang = 'Betadine 5ml', jenis_barang = 'OBT' where kode_barang = 'TMP-ATK-118';
update public.stok_barang set kode_barang = 'OBT-002', nama_barang = 'Diapet', jenis_barang = 'OBT' where kode_barang = 'TMP-ATK-115';
update public.stok_barang set kode_barang = 'OBT-003', nama_barang = 'Hansaplast', jenis_barang = 'OBT' where kode_barang = 'TMP-ATK-120';
update public.stok_barang set kode_barang = 'OBT-004', nama_barang = 'Kayu Putih 60ml', jenis_barang = 'OBT' where kode_barang = 'TMP-ATK-119';
update public.stok_barang set kode_barang = 'OBT-005', nama_barang = 'Komix', jenis_barang = 'OBT' where kode_barang = 'TMP-ATK-117';
update public.stok_barang set kode_barang = 'OBT-006', nama_barang = 'Mixagrif', jenis_barang = 'OBT' where kode_barang = 'TMP-ATK-116';
update public.stok_barang set kode_barang = 'OBT-007', nama_barang = 'Panadol Hijau', jenis_barang = 'OBT' where kode_barang = 'TMP-ATK-111';
update public.stok_barang set kode_barang = 'OBT-008', nama_barang = 'Panadol Merah', jenis_barang = 'OBT' where kode_barang = 'TMP-ATK-112';
update public.stok_barang set kode_barang = 'OBT-009', nama_barang = 'Promagh', jenis_barang = 'OBT' where kode_barang = 'TMP-ATK-113';
update public.stok_barang set kode_barang = 'OBT-010', nama_barang = 'Salonpas/Koyo', jenis_barang = 'OBT' where kode_barang = 'TMP-ATK-109';
update public.stok_barang set kode_barang = 'OBT-011', nama_barang = 'Sanmol', jenis_barang = 'OBT' where kode_barang = 'TMP-ATK-114';
update public.stok_barang set kode_barang = 'OBT-012', nama_barang = 'Tolak Angin', jenis_barang = 'OBT' where kode_barang = 'TMP-ATK-110';
update public.stok_barang set kode_barang = 'OBT-013', nama_barang = 'Tolak Linu', jenis_barang = 'OBT' where kode_barang = 'TMP-ATK-212';

-- Verifikasi (angka yang diharapkan ada di komentar tiap baris).
select 'stok_barang' as tabel, count(*) as jumlah from public.stok_barang; -- harap 181
select 'tanpa jenis' as cek, count(*) as jumlah from public.stok_barang where jenis_barang is null; -- harap 0 (kecuali barang yang ditambah admin setelah seed)
select 'kode duplikat' as cek, count(*) as jumlah from (select kode_barang from public.stok_barang group by kode_barang having count(*) > 1) t; -- harap 0
select 'nama duplikat (case-insensitive)' as cek, count(*) as jumlah from (select lower(btrim(nama_barang)) from public.stok_barang group by 1 having count(*) > 1) t; -- harap 0
select jenis_barang, count(*) as jumlah from public.stok_barang group by jenis_barang order by jenis_barang;
select 'kolom barang_id pengadaan_item' as cek, count(*) as jumlah from information_schema.columns where table_name = 'pengadaan_item' and column_name = 'barang_id'; -- harap 1
select 'kode TMP tersisa' as cek, count(*) as jumlah from public.stok_barang where kode_barang like 'TMP-%'; -- harap 0 (fase 2 tidak jalan penuh bila > 0)

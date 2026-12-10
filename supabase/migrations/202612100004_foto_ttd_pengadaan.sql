-- Foto form pengadaan yang sudah ditandatangani Finance + hasil validasi otomatis.
--
-- Alur (Zan, 11 Des 2026):
--   1. Admin memfoto form pengajuan yang sudah ditandatangani Finance, lalu
--      mengunggahnya di halaman detail pengajuan barang.
--   2. Server menyimpan foto di bucket privat (foto_ttd_key) dan memvalidasinya
--      dengan vision model (Google Gemini, key dari env GEMINI_API_KEY):
--        - foto harus benar form pengajuan (Form Belanja ATK), dan
--        - kotak "Disetujui oleh (Manager/Finance)" harus sudah ditandatangani.
--   3. Hanya kalau kedua cek lolos, status otomatis menjadi DISETUJUI.
--      Kalau tidak valid, status TIDAK berubah; alasan disimpan di
--      alasan_verifikasi dan ditampilkan di detail supaya admin bisa foto ulang.
--   4. FALLBACK AMAN: kalau layanan vision belum dikonfigurasi (key belum diisi)
--      atau gagal dihubungi, foto tersimpan sebagai MENUNGGU dan status TIDAK
--      berubah — foto yang belum tervalidasi tidak boleh lolos.
--
-- Status pengajuan sendiri TIDAK ditambah nilai baru: DISETUJUI manual lewat
-- API sudah dihapus (hanya upload foto tervalidasi yang bisa menyetujui).
-- Kalau foto yang sudah diunggah dihapus/diganti setelah DISETUJUI, status
-- TETAP DISETUJUI (keputusan Zan, 11 Des 2026).
alter table public.pengadaan add column if not exists foto_ttd_key text;
alter table public.pengadaan add column if not exists verifikasi_foto text
  check (verifikasi_foto is null or verifikasi_foto in ('MENUNGGU', 'VALID', 'TIDAK_VALID'));
alter table public.pengadaan add column if not exists alasan_verifikasi text;

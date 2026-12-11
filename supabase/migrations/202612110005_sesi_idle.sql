-- Migrasi 202612110005 — Sesi idle timeout 20 menit
-- (Zan, 11 Des 2026 14:54 WIB: akun yang lebih dari 20 menit tidak
-- dipakai logout sendiri, semua peran).
--
-- Kolom last_seen_at mencatat aktivitas terakhir sesi. Server
-- (requireSession di kedua file API) memperbaruinya pada request
-- terautentikasi yang sah (ter-throttle 60 detik) dan menolak +
-- menghapus sesi yang idle lebih dari 20 menit. Client punya timer
-- idle sendiri (peringatan menit ke-19, auto-logout menit ke-20,
-- ping sentuhSesi saat ada aktivitas); server adalah penegak akhir,
-- jadi menutup lalu membuka tab lagi setelah >20 menit tidak
-- menghidupkan sesi lama.
--
-- Urutan aman: kode baru sudah toleran pra-migrasi (select=* tidak
-- mengembalikan last_seen_at -> penegakan idle dilewati, tidak ada
-- yang ter-logout mendadak), jadi migrasi boleh dijalankan sebelum
-- atau sesudah deploy. Begitu migrasi jalan, sesi yang sudah ada
-- mendapat last_seen_at = waktu migrasi (default now()), jadi hitungan
-- idle 20 menit mulai dari saat migrasi — bukan dari login lama.
-- Sesi baru otomatis terisi default now() saat dibuat (buatSesi tidak
-- perlu diubah).
--
-- Jalankan di Supabase Dashboard > SQL Editor (project sistem-aset-ptr),
-- SEKALI saja. Idempoten (aman dijalankan ulang).

-- ---------- 1. Kolom last_seen_at di sessions ----------
alter table public.sessions
  add column if not exists last_seen_at timestamptz not null default now();

-- ---------- 2. Hak akses service_role ----------
grant select, insert, update, delete on table public.sessions to service_role;

-- ---------- Verifikasi (angka yang diharapkan ada di komentar) ----------
-- Kolom baru harus ada (jumlah = 1).
select 'kolom_sessions_last_seen_at' as cek, count(*) as jumlah from information_schema.columns
  where table_schema = 'public' and table_name = 'sessions' and column_name = 'last_seen_at';
-- Tidak ada sesi tanpa last_seen_at (jumlah = 0).
select 'sessions_tanpa_last_seen' as cek, count(*) as jumlah from public.sessions
  where last_seen_at is null;
-- Total sesi yang ada saat migrasi (informasi saja).
select 'sessions_total' as cek, count(*) as jumlah from public.sessions;

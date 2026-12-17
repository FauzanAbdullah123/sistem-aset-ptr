-- Migrasi 202612170003 — Pengaturan Profil (Zan, 17 Des 2026).
-- Foto profil di users.foto_key (file di bucket foto-aset yang sama,
-- signed URL seperti foto aset) + pencatatan perangkat login di
-- sessions (ip_address, user_agent) mulai login berikutnya.
-- Sesi lama tidak punya IP/perangkat dan ditampilkan apa adanya
-- ("Perangkat tidak tercatat"), tidak dikarang riwayatnya.
-- Jalankan di Supabase Dashboard > SQL Editor. Idempoten.

alter table public.users add column if not exists foto_key text;
alter table public.sessions add column if not exists ip_address text;
alter table public.sessions add column if not exists user_agent text;

-- Verifikasi: tiga kolom baru harap masing-masing 1.
select 'users.foto_key' as cek, count(*) as jumlah
  from information_schema.columns
 where table_schema = 'public' and table_name = 'users' and column_name = 'foto_key';
select 'sessions.ip_address' as cek, count(*) as jumlah
  from information_schema.columns
 where table_schema = 'public' and table_name = 'sessions' and column_name = 'ip_address';
select 'sessions.user_agent' as cek, count(*) as jumlah
  from information_schema.columns
 where table_schema = 'public' and table_name = 'sessions' and column_name = 'user_agent';

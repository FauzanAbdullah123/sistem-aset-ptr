-- Status online + terakhir aktif pengguna (Zan, 12 Des 2026 20:28 WIB).
-- Jalankan di Supabase Dashboard > SQL Editor (project sistem-aset-ptr),
-- SEKALI saja. Idempoten: aman dijalankan ulang.
--
-- Isi migrasi ini:
--   1. Kolom users.last_seen_at (timestamptz, boleh kosong) mencatat
--      aktivitas terakhir pengguna di website. Server memperbaruinya
--      pada request terautentikasi (ter-throttle 60 detik, bersamaan
--      dengan sessions.last_seen_at untuk idle timeout 20 menit).
--   2. Backfill dari sesi yang masih ada: last_seen_at pengguna diisi
--      aktivitas sesi terbarunya, supaya riwayat sebelum migrasi ini
--      tidak hilang. Pengguna yang belum pernah login tetap kosong
--      (= "Belum pernah aktif" di UI).
--   3. Tampilan status online/terakhir aktif HANYA untuk Super Admin
--      (ditegakkan di API listPengguna: peran lain tidak menerima
--      field-nya sama sekali). Online = last_seen_at dalam 5 menit
--      terakhir. GRANT tidak perlu ditambah (kolom baru di tabel lama).

-- ---------- 1. Kolom last_seen_at di users ----------
alter table public.users
  add column if not exists last_seen_at timestamptz;

-- ---------- 2. Backfill dari sesi yang masih ada ----------
update public.users u
set last_seen_at = s.terbaru
from (
  select email, max(last_seen_at) as terbaru
  from public.sessions
  group by email
) s
where s.email = u.email
  and (u.last_seen_at is null or u.last_seen_at < s.terbaru);

-- ---------- Verifikasi (satu hasil, UNION ALL) ----------
select 'kolom_users_last_seen_at' as cek, count(*)::text as jumlah
  from information_schema.columns
  where table_schema = 'public' and table_name = 'users'
    and column_name = 'last_seen_at'
union all
select 'pengguna_sudah_pernah_aktif', count(*)::text
  from public.users where last_seen_at is not null
union all
select 'pengguna_belum_pernah_aktif', count(*)::text
  from public.users where last_seen_at is null;

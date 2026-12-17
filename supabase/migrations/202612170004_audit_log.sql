-- Migrasi 202612170004 — Audit log Riwayat Perubahan (Zan, 17 Des 2026).
-- Server mencatat siapa edit apa kapan untuk tambah/ubah/hapus data
-- penting. Jalankan di Supabase Dashboard > SQL Editor. Idempoten.
-- Kode aplikasi tetap jalan sebelum migrasi: pencatatan dilewati dan
-- halaman Riwayat Perubahan menampilkan pemberitahuan migrasi.

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id bigint,
  user_nama text,
  user_email text,
  user_role text,
  aksi text not null,
  entitas text not null,
  entitas_id text,
  entitas_nama text,
  ringkasan text not null,
  perubahan jsonb
);
alter table public.audit_log enable row level security;
grant select, insert on public.audit_log to service_role;
grant usage, select on sequence public.audit_log_id_seq to service_role;
create index if not exists audit_log_created_idx on public.audit_log (created_at desc);
create index if not exists audit_log_entitas_idx on public.audit_log (entitas, created_at desc);
create index if not exists audit_log_user_idx on public.audit_log (user_email, created_at desc);

select 'tabel audit_log' as cek, count(*) as jumlah
  from information_schema.tables
  where table_schema = 'public' and table_name = 'audit_log'; -- harap 1

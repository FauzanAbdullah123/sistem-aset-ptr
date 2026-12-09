-- Skema database Sistem Aset PT Pintu Tiga Raharja (Supabase / PostgreSQL)
-- Sinkron dengan skema aplikasi saat ini (server/src/schema.ts):
-- users, sessions, master_items, assets (termasuk penjualan aset rusak).
-- Jalankan di Supabase Dashboard > SQL Editor, atau lewat Supabase CLI.
--
-- KEAMANAN: Row Level Security aktif di SEMUA tabel dan TIDAK ada policy
-- untuk anon/authenticated — artinya akses langsung dari browser dengan
-- anon key ditolak total. Satu-satunya jalur data adalah Netlify Function
-- yang memakai service_role key di server (service_role melewati RLS).

create table if not exists public.users (
  id bigint generated always as identity primary key,
  nama text not null check (char_length(nama) between 2 and 80),
  username text not null unique
    check (username ~ '^[a-z0-9._]{3,30}$'),
  -- Password TIDAK disimpan apa adanya: PBKDF2-SHA256 + salt acak per user.
  password_hash text not null,
  salt text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.sessions (
  id bigint generated always as identity primary key,
  -- Yang disimpan hanya hash SHA-256 dari token sesi, bukan token aslinya.
  token_hash text not null unique,
  username text not null,
  nama text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists sessions_expires_at_idx
  on public.sessions (expires_at);

-- Catatan percobaan login/daftar untuk rate limiting (anti brute-force).
create table if not exists public.login_attempts (
  id bigint generated always as identity primary key,
  username text not null,
  ip_hash text not null,
  success boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists login_attempts_created_idx
  on public.login_attempts (created_at desc);
create index if not exists login_attempts_username_idx
  on public.login_attempts (username, created_at desc);

create table if not exists public.master_items (
  id bigint generated always as identity primary key,
  category text not null
    check (category in ('jenis','nama_aset','lokasi','sub_lokasi','ruangan','pengguna')),
  name text not null check (char_length(name) between 1 and 120),
  code text check (code is null or char_length(code) <= 6),
  extra text check (extra is null or char_length(extra) <= 80),
  harga bigint check (harga is null or harga >= 0),
  created_at timestamptz not null default now(),
  unique (category, name)
);

create table if not exists public.assets (
  id bigint generated always as identity primary key,
  kode text not null unique,
  grup text not null check (char_length(grup) between 1 and 80),
  jenis text not null check (char_length(jenis) between 1 and 80),
  nama text not null check (char_length(nama) between 1 and 120),
  lokasi text not null check (char_length(lokasi) between 1 and 120),
  sub_lokasi text check (sub_lokasi is null or char_length(sub_lokasi) <= 80),
  ruangan text check (ruangan is null or char_length(ruangan) <= 80),
  pengguna text check (pengguna is null or char_length(pengguna) <= 80),
  harga_beli bigint not null default 0 check (harga_beli >= 0),
  harga_pasar bigint check (harga_pasar is null or harga_pasar >= 0),
  tanggal_masuk date not null,
  keterangan text not null default 'BAIK'
    check (char_length(keterangan) between 1 and 40),
  status text not null default 'DI LOKASI'
    check (char_length(status) between 1 and 40),
  catatan text check (catatan is null or char_length(catatan) <= 500),
  -- Kunci objek foto di bucket Storage privat "foto-aset" (bukan URL publik).
  foto_key text,
  harga_jual bigint check (harga_jual is null or harga_jual >= 1),
  tanggal_jual date,
  pembeli text check (pembeli is null or char_length(pembeli) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists assets_lokasi_idx on public.assets (lokasi);
create index if not exists assets_status_idx on public.assets (status);

-- RLS aktif di semua tabel, tanpa policy anon/authenticated = terkunci.
alter table public.users enable row level security;
alter table public.sessions enable row level security;
alter table public.login_attempts enable row level security;
alter table public.master_items enable row level security;
alter table public.assets enable row level security;

-- Bucket foto PRIVAT (tidak publik). Foto hanya bisa diakses lewat
-- signed URL berumur pendek yang dibuat Netlify Function.
insert into storage.buckets (id, name, public)
values ('foto-aset', 'foto-aset', false)
on conflict (id) do update set public = false;

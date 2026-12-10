# Deploy Sistem Manajemen GA — PT Pintu Tiga Raharja (Netlify + Supabase, Gratis)

Paket deploy sudah disiapkan di repo ini:

| Bagian | Lokasi |
| --- | --- |
| Konfigurasi Netlify + security headers | `netlify.toml` |
| Frontend build khusus Netlify | `deploy/` (`npm run build` → `deploy/dist`) |
| API server (Netlify Function) | `deploy/netlify/functions/api.mjs` |
| Skema database Supabase | `supabase/migrations/202612090001_initial.sql` |
| Data master awal | `supabase/seed-master.sql` |
| Data contoh (opsional, demo saja) | `supabase/seed-contoh.sql` |
| Migrasi data dari `app.db` | `scripts/migrate-sqlite-to-supabase.mjs` |
| Cek keamanan sebelum deploy | `scripts/check-security.mjs` |

Arsitektur: browser hanya bicara ke Netlify Function. Function itulah
satu-satunya yang memegang `SUPABASE_SERVICE_ROLE_KEY` dan mengakses
Supabase. Client tidak memakai kunci Supabase apa pun (tidak ada
`VITE_SUPABASE_*`), dan semua tabel Supabase terkunci Row Level
Security tanpa policy anon.

## Paket ZIP: Netlify Drop atau import repo Git?

Paketnya dibagikan sebagai `sistem-aset-ptr-netlify-deploy.zip`.
Isinya satu folder `sistem-aset-ptr-netlify/` berisi seluruh struktur
di tabel atas, ditambah `client/src/` (sumber frontend yang dibuild
oleh `deploy/build.mjs`), frontend yang sudah jadi di `deploy/dist/`,
`.env.example`, dan `.gitignore`. Database lokal `app.db`, file
`.env`, dan `node_modules/` sengaja tidak ikut.

**Jangan mengandalkan Netlify Drop untuk paket ini.** Menurut
dokumentasi resmi Netlify, ZIP harus di-unzip dulu sebelum foldernya
di-drag ke Drop, dan jalur deploy Netlify Functions yang disebut
resmi adalah Git, Netlify CLI, atau API — bukan drag-and-drop.
Drop memang bisa membuild folder proyek saat sudah login, tetapi
Function API (`deploy/netlify/functions/api.mjs`) beserta environment
variable rahasianya tidak dijamin ikut ter-deploy lewat jalur itu;
tanpa Function, aplikasi hanya tampil sebagai halaman statis dan
login/data tidak akan jalan.

Jalur yang pasti: **import repo Git** (langkah 2 di bawah). Ekstrak
ZIP, push isi folder `sistem-aset-ptr-netlify/` ke repo Git
(GitHub/GitLab/Bitbucket) — `netlify.toml` harus berada di root repo,
dengan `client/`, `deploy/`, `supabase/`, dan `scripts/` di
sebelahnya — lalu di Netlify pilih **Add new site > Import an
existing project**. `deploy/dist/` tidak perlu ikut ter-commit
(sudah masuk `.gitignore`); Netlify membuild ulang frontend dari
sumbernya setiap push, dan revisi berikutnya tinggal push lagi
tanpa downtime. Alternatif tanpa Git: Netlify CLI
(`netlify deploy --prod`) dari folder hasil ekstrak, yang juga
mendukung Functions — tetapi untuk revisi sambil jalan, repo Git
tetap yang direkomendasikan.

## Langkah 1 — Supabase (database)

1. Daftar/masuk ke supabase.com, buat project baru (free tier).
   Simpan password database yang dibuat saat itu di tempat aman.
2. Buka **SQL Editor**, jalankan isi
   `supabase/migrations/202612090001_initial.sql`
   (membuat tabel `users`, `sessions`, `login_attempts`,
   `master_items`, `assets`, mengaktifkan RLS di semua tabel, dan
   membuat bucket Storage **privat** `foto-aset`).
3. Jalankan `supabase/seed-master.sql` untuk data master awal.
4. (Opsional, hanya untuk demo) jalankan `supabase/seed-contoh.sql`.
5. Buka **Project Settings > API**, catat **Project URL** dan
   **service_role key**. Service role key adalah rahasia penuh —
   jangan dibagikan, jangan dimasukkan ke kode/repo.

### Migrasi data lama dari app.db (bila ada)

```bash
node scripts/migrate-sqlite-to-supabase.mjs
```

Hasilnya `supabase/import-from-app-db.sql` — jalankan di SQL Editor
setelah langkah 2 (sebelum/sesudah seed master sama saja; data master
yang sama tidak akan dobel). Akun pengguna ikut pindah dengan hash
password yang sama, jadi login lama tetap jalan. Sesi tidak ikut
(semua login ulang) dan file foto tidak ikut (unggah ulang lewat
aplikasi). File hasil berisi hash password: jangan di-commit
(sudah masuk `.gitignore`) dan hapus setelah dipakai.

## Langkah 2 — Netlify (hosting)

1. Push isi folder hasil ekstrak ZIP (`sistem-aset-ptr-netlify/`)
   ke repo Git (GitHub/GitLab/Bitbucket), dengan `netlify.toml` di
   root repo. Pastikan `.env`, `app.db`, dan
   `supabase/import-from-app-db.sql` tidak ikut ter-commit.
2. Di Netlify: **Add new site > Import an existing project**, pilih repo.
   Pengaturan build terbaca otomatis dari `netlify.toml`
   (base directory `deploy`, build command `npm run build`,
   publish directory `dist`, functions `netlify/functions`).
   Bila diminta mengisi manual, pakai nilai itu.
3. Buka **Site settings > Environment variables**, tambahkan:

   | Nama | Nilai | Scope |
   | --- | --- | --- |
   | `SUPABASE_URL` | Project URL dari Supabase | Functions |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role key dari Supabase | Functions |
   | `ALLOW_REGISTRATION` | `false` (lihat langkah 3) | Functions |

   Tidak ada variabel `VITE_*` — tidak ada kunci yang masuk bundle client.
4. Deploy. Netlify memberi subdomain gratis `*.netlify.app` dengan
   HTTPS otomatis. Domain `.com` bisa disambungkan belakangan di
   **Domain settings** (domainnya sendiri berbayar di registrar).

## Langkah 3 — Akun admin pertama

- **Bila data dimigrasi dari app.db:** akun lama sudah ada, biarkan
  `ALLOW_REGISTRATION=false`. Selesai.
- **Bila mulai dari kosong:** set `ALLOW_REGISTRATION=true`, redeploy,
  buka situsnya dan daftar akun admin (password minimal 8 karakter,
  wajib huruf besar, angka, dan simbol),
  lalu **kembalikan ke `false` dan redeploy lagi**. Selama `false`,
  pendaftaran dari halaman login ditolak server.

## Cek deploy berhasil

1. Buka URL `*.netlify.app` — halaman login muncul lewat HTTPS.
2. Login dengan akun admin; dashboard dan daftar aset tampil.
3. Tambah satu aset + unggah foto; foto tampil (dari bucket privat
   lewat signed URL), label QR bisa diunduh, scan QR menemukan aset.
4. Coba daftar akun baru — harus ditolak ("Pendaftaran akun ditutup").
5. Coba login password salah 10 kali — percobaan berikutnya ditahan
   15 menit (rate limit).
6. Di Supabase **Table Editor**, pastikan semua tabel berlabel
   RLS enabled. Uji anon key dari luar (mis. REST
   `GET /rest/v1/assets` dengan anon key) harus mengembalikan kosong/ditolak.
7. Jalankan `node scripts/check-security.mjs` di repo — harus OK
   (tidak ada kredensial hardcoded / nilai kunci di kode client).
8. Cek header keamanan, mis. di terminal:
   `curl -I https://<situs>.netlify.app` — ada
   `content-security-policy`, `x-frame-options: DENY`,
   `strict-transport-security`.

## Keamanan yang sudah diterapkan

- Tidak ada akun/kredensial demo hardcoded; pendaftaran tertutup
  secara default di produksi.
- Password: PBKDF2-SHA256, salt acak per pengguna, perbandingan
  waktu-konstan; email tidak bocor lewat waktu respons login.
- Sesi: cookie `HttpOnly; Secure; SameSite=Lax`, database hanya
  menyimpan hash token, kedaluwarsa 30 hari.
- `SUPABASE_SERVICE_ROLE_KEY` hanya di environment Netlify Function;
  RLS aktif di semua tabel tanpa policy anon; bucket foto privat
  dengan signed URL 1 jam.
- Validasi input zod di semua aksi server; error internal hanya
  masuk log server, client menerima pesan umum berbahasa Indonesia.
- Anti-CSRF: header khusus + cek Origin; batas ukuran body 12,5 MB;
  foto dibatasi JPG/PNG/WebP/GIF maks 8 MB dan dicek magic bytes-nya.
- Security headers: CSP, X-Frame-Options DENY, nosniff,
  Referrer-Policy, Permissions-Policy, HSTS; HTTPS dari Netlify.
- Rate limit login/daftar: 10 kegagalan per 15 menit per
  email/IP, lalu ditahan.

## Migrasi ke Vercel (10 Des 2026 — branch `vercel`)

Alasan: kredit deploy Netlify hampir habis (29,1 dari 300; satu deploy
produksi = 15 kredit). Vercel Hobby gratis tanpa sistem kredit —
100 deploy/hari. Yang dipindah SEMUANYA (frontend + backend); situs
Netlify tetap hidup sebagai fallback supaya QR lama
(`enterprise-ptr.netlify.app/scan/<id>`) tetap jalan.

| Bagian | Lokasi |
| --- | --- |
| Konfigurasi Vercel + security headers | `deploy/vercel.json` |
| API server (Vercel Serverless Function) | `deploy/api/index.js` |
| API server (Netlify Function, fallback) | `deploy/netlify/functions/api.mjs` |

`deploy/api/index.js` adalah port 1:1 dari Netlify Function — seluruh
logika, validasi, auth, dan keamanan sama; yang berubah hanya adaptor
req/res, sumber IP (`x-real-ip`), dan origin check (origin Vercel
otomatis lolos karena same-origin; `enterprise-ptr.netlify.app` tetap
diizinkan selama transisi; tambahan via env `ALLOWED_ORIGINS`).
Client memanggil `/api` di kedua platform — di Netlify, `netlify.toml`
mem-proxy `/api` ke `/.netlify/functions/api`.

### Import ke Vercel (dashboard)

1. **Add New > Project**, import repo `FauzanAbdullah123/sistem-aset-ptr`,
   pilih branch `vercel` (jangan `main` dulu — `main` masih Netlify).
2. Pengaturan (isi manual, jangan biarkan auto-detect menebak):
   - **Root Directory:** `deploy`
   - **Framework Preset:** Other (build-nya esbuild via `node build.mjs`,
     BUKAN Vite — jangan pilih Vite)
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - **Install Command:** `npm install` (default)
   - **Node.js Version:** 22 (atau biarkan default; `engines >= 20`)
3. **Environment Variables** (isi nilainya dari Supabase + situs Netlify
   yang sedang live — JANGAN tulis nilai di repo/chat):

   | Nama | Nilai |
   | --- | --- |
   | `SUPABASE_URL` | Project URL Supabase (sama seperti di Netlify) |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role key (sama seperti di Netlify) |
   | `ALLOW_REGISTRATION` | `true` (sama seperti Netlify saat ini; tutup lagi setelah admin GA terdaftar) |
   | `ALLOWED_ORIGINS` | (opsional, kosongkan dulu) |

4. **Deploy.** Vercel memberi subdomain gratis `*.vercel.app` dengan
   HTTPS otomatis. Cek: login, dashboard, tambah aset, scan `/scan/<id>`,
   favicon transparan (`/favicon-v2.png`).

### Batasan Vercel yang perlu diketahui

- **Body request maks 4,5 MB** (limit platform Vercel) — lebih kecil dari
  batas 12,5 MB di kode. Foto aset di-compress client? Belum: foto sampai
  ~3 MB (base64 ~4 MB) masih aman; foto 8 MB (batas lama) akan ditolak
  platform sebelum sampai ke function. Kalau admin GA mengeluh foto besar
  gagal upload, solusinya: kompres foto di client sebelum kirim, atau
  upload langsung ke Supabase Storage.
- **Durasi function maks 60 detik** (Hobby). Aksi `createAsset` dengan
  jumlah besar (maks 100) melakukan ratusan query berurutan ke Supabase
  Singapore — sudah lambat di Netlify juga; jangan isi jumlah terlalu
  besar sekaligus.
- **Hobby hanya untuk proyek personal/non-komersial.** Sistem ini
  portofolio untuk PT Pintu Tiga Raharja — abu-abu secara lisensi;
  kalau nanti dipakai operasional perusahaan sungguhan, pertimbangkan
  Pro ($20/bulan) atau hosting lain.

## Update 10 Des 2026 — Spesifikasi, Tahun Perolehan, Data Kendaraan, Seed FFI HORECA

Port dari demo artifact side chat (Spesifikasi, Qty, migrasi Excel FFI
HORECA + menu Kendaraan) ke repo deploy ini, supaya live di
ga-ptr.vercel.app. Yang berubah:

- Aset punya kolom **Spesifikasi** (teks, maks 500 karakter, boleh kosong)
  dan **Tahun Perolehan** (1950–2100; kosong = ikut tahun Tanggal Masuk).
  Tampil di form tambah/edit, kolom tabel Daftar Aset (bisa diurutkan),
  pencarian, detail aset, hasil scan, dan ekspor CSV.
- Label jumlah di form jadi **"Qty (Jumlah Unit)"** — qty 5 membuat 5 unit
  terpisah dengan 5 kode unik (perilaku lama, sudah ada di API).
- Menu baru **Kendaraan** (tanpa kode aset PTR): Dashboard Kendaraan
  (ringkasan + peringatan STNK/pajak/KIR lewat atau ≤ 30 hari) dan Data
  Kendaraan (tambah/edit/hapus; PIC, nomor polisi, merk, jenis, tahun,
  rangka, mesin, BPKB, STNK, pajak, KIR, kondisi, tanggal beli, harga).
  Sidebar berkelompok: Aset (Dashboard Aset, Daftar Aset, Tambah Aset),
  Kendaraan (Dashboard Kendaraan, Data Kendaraan), Lainnya (Data Master).
  Nav bawah HP: Dash / Aset / Tambah / Kendaraan / Master (grid-cols-5).
  Menu Scan QR TIDAK ditambahkan kembali (dihapus atas permintaan Zan,
  9 Des 2026; halaman publik /scan/<id> tetap ada).

### Urutan menjalankan SQL di Supabase (wajib, sebelum kode baru dipakai)

Jalankan di **Supabase Dashboard > SQL Editor** (project sistem-aset-ptr),
berurutan:

1. `supabase/migrations/202612100001_spesifikasi_tahun_perolehan_kendaraan.sql`
   — menambah kolom `spesifikasi` + `tahun_perolehan` di `assets` dan tabel
   `kendaraan` (RLS terkunci + GRANT ke service_role). Aman dijalankan ulang.
2. `supabase/seed-ffi-horeca-kopo.sql` — 283 unit equipment (kode
   PTRFFI10000001–PTRFFI10000283) + 3 kendaraan FFI HORECA - KOPO dari file
   `DATA_ASSET_DAN_KENDARAAN_FFI_HORECA-KOPO.xlsx`. Idempoten (aman
   dijalankan 2x; `ON CONFLICT DO NOTHING`). Kode di seed memakai urutan
   deterministik PTRFFI10000001.. karena impor artifact memakai 8 digit
   acak — formatnya sama (PTR + kode divisi FFI + 8 digit), datanya sama
   persis dengan impor artifact.

Setelah SQL jalan, push kode ke `main` — Vercel auto-deploy ke
ga-ptr.vercel.app. Kalau SQL belum dijalankan, menu Kendaraan akan gagal
memuat (tabel belum ada) dan kolom baru aset akan error saat disimpan.

## Validasi foto form pengadaan (Gemini Vision) — 11 Des 2026

Alur (permintaan Zan): admin GA memfoto form pengajuan yang sudah
ditandatangani Finance, lalu mengunggahnya di halaman detail Pengadaan
Barang. Server menyimpan foto di bucket privat `foto-aset`, lalu
memvalidasinya dengan vision model Google Gemini SEBELUM status berubah:
foto harus benar form pengajuan (Form Belanja ATK) DAN ada tanda tangan
di kotak "Disetujui oleh (Manager/Finance)". Hanya kalau kedua cek lolos,
status otomatis menjadi DISETUJUI. Kalau tidak valid, status TIDAK berubah
dan alasan tampil di detail (mis. "Foto bukan form pengajuan" atau
"Belum ada tanda tangan di kolom Manager/Finance") supaya admin bisa foto
ulang. Hasil validasi (VALID / TIDAK_VALID / MENUNGGU + alasan) tersimpan
di pengajuan dan terlihat di detail.

Persetujuan manual lewat tombol sudah DIHAPUS — DISETUJUI hanya bisa
terjadi lewat foto yang lolos validasi server. Kalau foto yang sudah
diunggah dihapus/diganti setelah DISETUJUI, status TETAP DISETUJUI.

### Environment variable (wajib diisi supaya validasi aktif)

| Nama | Nilai |
| --- | --- |
| `GEMINI_API_KEY` | API key Google Gemini (gratis dari Google AI Studio) |
| `GEMINI_VISION_MODEL` | (opsional) nama model, default `gemini-2.0-flash` |

Cara mendapatkan key (gratis): buka https://aistudio.google.com/
(login akun Google) → **Get API key** → **Create API key**. Key ini
JANGAN pernah ditulis di repo/chat — isi hanya di **Vercel Dashboard >
Project > Settings > Environment Variables** (dan Netlify bila dipakai),
lalu **Redeploy** supaya function membaca key yang baru.

### Biaya (perkiraan, cek harga terbaru di Google)

- Gemini 2.0 Flash punya free tier (sekitar 15 request/menit, 1.500
  request/hari — cukup untuk volume pengajuan ATK yang hanya beberapa
  foto per hari).
- Di luar free tier, satu foto (dikompres client ke sisi terpanjang
  1600 px, JPEG 0.85) hanya ratusan token gambar — biayanya di bawah
  Rp20 per foto (kurang dari $0,001). Praktisnya: gratis untuk pemakaian
  sistem ini.

### Fallback aman (tanpa key)

Kalau `GEMINI_API_KEY` belum diisi, atau layanan Gemini gagal dihubungi /
jawabannya tidak bisa dibaca, foto TETAP tersimpan tapi pengajuan hanya
ditandai **MENUNGGU** dan status TIDAK berubah — foto yang belum
tervalidasi tidak boleh lolos. Setelah key diisi + redeploy, unggah ulang
foto yang masih MENUNGGU untuk memvalidasinya.

### Migrasi (wajib dijalankan di Supabase SQL Editor)

`supabase/migrations/202612100004_foto_ttd_pengadaan.sql` — menambah kolom
`foto_ttd_key`, `verifikasi_foto`, `alasan_verifikasi` di tabel `pengadaan`
(aman dijalankan ulang; tidak butuh GRANT baru). Sebelum migrasi jalan,
aplikasi tetap jalan normal (foto belum bisa diunggah — server menolak
karena kolom belum ada) dan Data Gudang tetap tampil di tab Data Master.

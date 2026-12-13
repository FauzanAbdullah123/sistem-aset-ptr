/* QA form permintaan (Zan, 11 Des 2026):
   - kolom STATUS dihapus dari form buat/edit permintaan; permintaan baru
     SELALU DIAJUKAN (pemaksaan server-side diuji di
     qa-permintaan-digital.mjs seksi 2 + 12).
   - kolom Nama Pemohon read-only menampilkan nama akun login.
   - tambah barang manual LEWAT tombol ＋ di samping search bar picker
     (bukan lagi tombol "Tambah Barang Manual" terpisah).
   Statis (membaca client/src/App.tsx); alur ＋ diuji headless lewat
   /tmp/qa-browser/repro-picker-manual.mjs (lihat laporan).
   Jalankan: node scripts/qa-form-permintaan.mjs
   Keluar non-zero bila ada cek yang gagal. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const app = readFileSync(join(DIR, "..", "client", "src", "App.tsx"), "utf-8");

let lolos = 0;
let gagal = 0;
function cek(nama, ok, info = "") {
  if (ok) { lolos++; console.log(`  OK   ${nama}`); }
  else { gagal++; console.log(`  FAIL ${nama} ${info}`); }
}

/* Potong badan PermintaanView (sampai PengadaanView) supaya cek "tidak
   ada" tidak tertukar dengan form pengadaan yang memang beda aturan. */
const awal = app.indexOf("function PermintaanView(");
const akhir = app.indexOf("function PengadaanView(");
const permintaan = app.slice(awal, akhir);
cek("badan PermintaanView ditemukan", awal > 0 && akhir > awal);

/* ----- 1. Kolom STATUS dihapus dari form permintaan ----- */
cek(
  "tidak ada lagi label Status di form permintaan",
  !permintaan.includes("Status (berlaku untuk semua item)"),
);
cek(
  "tidak ada lagi set(\"status\") (pemilih status) di form permintaan",
  !permintaan.includes('set("status")'),
);
cek(
  "createPermintaanMulti tidak lagi dikirimi status dari form",
  !permintaan.includes('status: form.status === "DALAM PENGADAAN"'),
);
cek(
  "ada komentar penjelas status tidak dikirim",
  permintaan.includes("Status TIDAK dikirim"),
);
cek(
  "tidak ada tulisan bantuan status/KELUAR di form permintaan (Zan, 13 Des 2026)",
  !permintaan.includes("Menyimpan dengan status") &&
    !permintaan.includes("Permintaan baru selalu berstatus Diajukan. Setelah disetujui HRGA"),
);
/* Edit tetap mempertahankan status baris (bukan mengubahnya): update
   di edit mengirim status form yang diisi dari baris lama. */
cek(
  "edit permintaan tetap mengirim status baris lama (dipertahankan)",
  /editingId != null[\s\S]{0,1200}?status: form\.status/.test(permintaan),
);

/* ----- 2. Nama Pemohon read-only = akun login ----- */
cek(
  "kolom Nama Pemohon permintaan read-only",
  /value=\{form\.pemohon\} readOnly aria-readonly/.test(permintaan),
);
cek(
  "kolom Nama Pemohon menjelaskan mengikuti akun login",
  permintaan.includes("Pemohon mengikuti nama akun yang login"),
);
cek(
  "tidak ada lagi onChange pemohon di form permintaan",
  !permintaan.includes('set("pemohon")'),
);
cek(
  "buat baru mengisi pemohon dari nama akun login (semua peran)",
  /pemohon: pengguna\?\.nama \?\? ""/.test(permintaan),
);

/* ----- 3. Tambah manual lewat ＋ di search bar picker ----- */
cek(
  "FormPermintaanPicker menerima prop tambahManual",
  /tambahManual: \(nama: string\) => void/.test(app),
);
cek(
  "tombol ＋ Manual muncul bila nama tidak ketemu di katalog",
  /tidakKetemu && \(/.test(app) && app.includes("sebagai barang manual"),
);
cek(
  "tidakKetemu menghitung katalog tanpa filter jenis",
  /adaDiKatalog = qPicker !== "" && barang\.some/.test(app),
);
cek(
  "picker dipakai dengan tambahManual",
  permintaan.includes("tambahManual={tambahManualDariPicker}"),
);
cek(
  "ada fungsi tambahManualDariPicker (manual masuk pengajuan yang sama)",
  /function tambahManualDariPicker\(nama: string\)/.test(permintaan),
);
cek(
  "tambahManualDariPicker menolak nama yang sudah ada di daftar",
  /tambahManualDariPicker[\s\S]{0,900}?sudah ada di daftar/.test(permintaan),
);
cek(
  "tidak ada lagi tombol Tambah Barang Manual terpisah di permintaan",
  !permintaan.includes("const tambahItem") && !permintaan.includes("onClick={tambahItem}"),
);
/* Form pengadaan TIDAK diubah tugas ini — tombol manualnya tetap ada. */
cek(
  "form pengadaan tetap punya tombol Tambah Barang Manual (di luar scope)",
  app.slice(akhir).includes("Tambah Barang Manual"),
);

console.log(`\nRINGKASAN: ${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

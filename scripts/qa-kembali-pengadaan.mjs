/* QA tombol "Kembali ke Daftar" di detail pengadaan (Zan, 11 Des 2026)
   + cek tombol kembali serupa di tampilan detail lain.
   Statis (membaca client/src/App.tsx) — interaksi tombolnya diuji
   headless lewat /tmp/qa-browser/repro-kembali.mjs (lihat laporan).
   Jalankan: node scripts/qa-kembali-pengadaan.mjs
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

/* ----- 1. Tombol "Kembali ke Daftar" pengadaan ----- */
const mKembali = /function kembaliKeDaftar\(\) \{([\s\S]*?)\n  \}/.exec(app);
cek("handler bernama kembaliKeDaftar ada", !!mKembali);
if (mKembali) {
  cek("kembaliKeDaftar membersihkan detailId", /setDetailId\(null\)/.test(mKembali[1]));
  cek("kembaliKeDaftar membersihkan state cetak yang nyangkut", /setCetak\(null\)/.test(mKembali[1]));
  cek("kembaliKeDaftar menggulir ke atas", /window\.scrollTo\(\{ top: 0 \}\)/.test(mKembali[1]));
}
cek(
  "tombol Kembali ke Daftar memakai kembaliKeDaftar (bukan inline setDetailId)",
  /onClick=\{kembaliKeDaftar\}[^>]*>\s*\n?\s*<ArrowRight[^>]*\/> Kembali ke Daftar/.test(app),
);
cek(
  "tidak ada lagi onClick inline setDetailId(null) di tombol Kembali ke Daftar",
  !/onClick=\{\(\) => setDetailId\(null\)\}/.test(app),
);

/* ----- 2. Efek cetak: cadangan focus bila afterprint tidak jalan ----- */
const mCetak = /Cetak: setelah form cetak ter-render([\s\S]*?)\}, \[cetak\]\);/.exec(app);
cek("efek cetak ada", !!mCetak);
if (mCetak) {
  cek("efek cetak memasang listener focus", /window\.addEventListener\("focus", selesai\)/.test(mCetak[1]));
  cek("efek cetak tetap memasang listener afterprint", /window\.addEventListener\("afterprint", selesai\)/.test(mCetak[1]));
  cek("efek cetak melepas kedua listener saat cleanup", /window\.removeEventListener\("afterprint", selesai\); window\.removeEventListener\("focus", selesai\)/.test(mCetak[1]));
}

/* ----- 3. Tombol kembali serupa di tampilan detail lain ----- */
/* KartuServiceView: kembali lewat go("monitoring-service") — navigasi
   nyata, bukan setter yang salah. */
cek(
  "KartuServiceView kembali lewat go(\"monitoring-service\")",
  /onKembali=\{\(\) => go\("monitoring-service"\)\}/.test(app),
);
/* AssetDetail: modal dengan tombol Tutup (onClose) — bukan halaman
   detail, tidak ada tombol kembali yang bisa rusak. */
cek(
  "AssetDetail modal punya tombol Tutup detail (onClose)",
  /aria-label="Tutup detail" onClick=\{onClose\}/.test(app),
);
/* KendaraanView: tidak ada halaman detail (edit lewat modal) — tidak
   ada tombol kembali yang perlu dicek. */
const mKendaraan = /function KendaraanView\([\s\S]*?\nfunction /.exec(app);
cek(
  "KendaraanView tidak punya tombol Kembali (edit lewat modal)",
  !!mKendaraan && !/Kembali/.test(mKendaraan[0]),
);
/* Hanya ada dua tombol "Kembali ke" di seluruh aplikasi: pengadaan dan
   kartu service — tidak ada tombol kembali lain yang terlewat.
   (Dihitung dari label tombol JSX, bukan dari komentar kode.) */
const tombolKembali = [
  ...app.matchAll(/<ArrowRight size=\{16\} className="rotate-180" \/> Kembali ke Daftar/g),
  ...app.matchAll(/‹ Kembali ke Monitoring Service/g),
];
cek(
  "hanya 2 tombol 'Kembali ke' (pengadaan + kartu service)",
  tombolKembali.length === 2,
  `ditemukan ${tombolKembali.length}`,
);

console.log(`\nRINGKASAN: ${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

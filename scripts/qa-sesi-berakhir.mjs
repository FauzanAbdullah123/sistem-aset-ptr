/* QA sesi berakhir -> langsung ke layar login (Zan, 13 Des 2026).
   Bug: muat pertama dengan sesi tersimpan kedaluwarsa menampilkan
   "Gagal memuat data." karena keluarRef baru dipasang setelah gerbang
   identitas (yang tidak pernah lolos bila sesi ditolak).
   Cek statis: keluar() + keluarRef dipasang sebelum early return,
   shim API mengirim event ptr-sesi-berakhir pada 401 (login/register/
   logout dikecualikan), App mendengarkan event + error 401 getData,
   layar error generik disembunyikan untuk error sesi.
   Jalankan: node scripts/qa-sesi-berakhir.mjs */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");
const shim = readFileSync(join(ROOT, "deploy/shims/space-sdk-client.ts"), "utf8");

let lolos = 0, gagal = 0;
function cek(nama, ok, info = "") {
  if (ok) { lolos++; console.log(`  OK   ${nama}`); }
  else { gagal++; console.log(`  FAIL ${nama} ${info}`); }
}

const idxKeluar = app.indexOf("function keluar(pesan?: string)");
const idxRef = app.indexOf("keluarRef.current = keluar;");
const idxGate = app.indexOf("if (!pengguna) {");
const idxLogin = app.indexOf("if (!user) {");
cek("keluar() hanya satu definisi", app.split("function keluar(pesan?: string)").length === 2);
cek("keluar() sebelum early return login", idxKeluar > 0 && idxKeluar < idxLogin);
cek("keluarRef dipasang sebelum gerbang identitas", idxRef > 0 && idxRef < idxGate);
cek("pesan ramah sesi berakhir", app.includes('"Sesi berakhir, silakan login lagi."'));
cek("App mendengarkan event ptr-sesi-berakhir",
  app.includes('window.addEventListener("ptr-sesi-berakhir"'));
cek("event hanya jalan bila masih ada user (anti-loop)",
  /useEffect\(\(\) => \{\n    if \(!user\) return;\n    const saatSesiBerakhir/.test(app));
cek("error getData 401 mengalihkan ke login", app.includes("err?.status === 401"));
cek("layar Gagal memuat disembunyikan untuk error sesi (gerbang)",
  app.includes("{data.error && !errSesi ? ("));
cek("layar Gagal memuat disembunyikan untuk error sesi (utama)",
  app.includes("{data.error && !errSesi && ("));
cek("shim: status HTTP ditempel ke error", shim.includes("err.status = res.status;"));
cek("shim: 401 mengirim event sesi berakhir",
  shim.includes('res.status === 401') && shim.includes('"ptr-sesi-berakhir"'));
cek("shim: login/register/logout dikecualikan",
  shim.includes('!["login", "register", "logout"].includes(prop)'));
cek("peringatan idle Tetap masuk tetap ada", app.includes("function tetapMasuk()"));

console.log(`\n${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

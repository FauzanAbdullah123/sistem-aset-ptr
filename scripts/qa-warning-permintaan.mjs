/* QA warning analisa permintaan berulang (Zan, 14 Des 2026).
   Mengekstrak helper ASLI peringatanPermintaanBerulang + tanggalID
   dari client/src/App.tsx, menguji kasus buatan, lalu mensimulasikan
   ke data riwayat seed (supabase/seed-stok.sql) supaya ambangnya
   terbukti tidak me-warning hampir semua item.
   Jalankan: node scripts/qa-warning-permintaan.mjs */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");
let lolos = 0, gagal = 0;
const cek = (nama, ok, info = "") => { if (ok) { lolos++; console.log(`  OK   ${nama}`); } else { gagal++; console.log(`  FAIL ${nama} ${info}`); } };

function ekstrak(src, nama) {
  const awal = src.indexOf(`function ${nama}`);
  if (awal < 0) return null;
  const buka = src.indexOf("{\n", awal);
  let dalam = 0;
  for (let i = buka; i < src.length; i++) {
    if (src[i] === "{") dalam++;
    else if (src[i] === "}") { dalam--; if (dalam === 0) return src.slice(awal, i + 1); }
  }
  return null;
}
const bersih = (s) => s
  .replace(/: Permintaan\[\]/g, "").replace(/: Permintaan/g, "")
  .replace(/: string \| null/g, "").replace(/: string/g, "")
  .replace(/: number\[\]/g, "").replace(/\(n: string\)/g, "(n)")
  .replace(/\(k\)/g, "(k)");
const srcTanggal = ekstrak(app, "tanggalID");
const srcWarn = ekstrak(app, "peringatanPermintaanBerulang");
cek("helper peringatanPermintaanBerulang bisa diekstrak", srcWarn != null);
const warn = new Function(`${bersih(srcTanggal)}\n${bersih(srcWarn)}\nreturn peringatanPermintaanBerulang;`)();
cek("helper bisa dievaluasi", typeof warn === "function");
cek("UI: warning hanya untuk bukan wakil", app.includes("if (!isWakil) for (const p of permintaan)"));
cek("UI: warning tampil kuning di kartu HP + tabel desktop", (app.match(/peringatanById\.get\(p\.id\)/g) || []).length >= 2);

const P = (id, tanggal, divisi, namaBarang, jumlah, status, barangId = null, satuan = "Pcs") =>
  ({ id, tanggal, divisi, namaBarang, jumlah, status, barangId, satuan });

/* Kasus Zan: Kino minta sapu lagi seminggu setelah menerima. */
{
  const data = [
    P(1, "2026-12-07", "Kino GT", "Sapu Lantai", 2, "DISETUJUI", 50),
    P(2, "2026-12-14", "Kino GT", "Sapu Lantai", 2, "MENUNGGU ANALISA", 50),
  ];
  const w = warn(data[1], data);
  cek("sapu lambat diminta lagi 7 hari kemudian -> warning", w != null, String(w));
  cek("warning menyebut divisi, qty, tanggal, perkiraan minggu", !!w && w.includes("Kino GT") && w.includes("2 Pcs") && w.includes("±4 minggu"), String(w));
}
/* Barang cepat habis ritme mingguan: tidak warning. */
{
  const data = [
    P(1, "2026-12-07", "Kino GT", "Tisu Wajah", 10, "DISETUJUI", 51, "Pak"),
    P(2, "2026-12-14", "Kino GT", "Tisu Wajah", 10, "MENUNGGU ANALISA", 51, "Pak"),
  ];
  cek("tisu cepat habis ritme mingguan -> tidak warning", warn(data[1], data) == null);
}
/* Riwayat multi: laju median menentukan perkiraan. Kertas 5 rim tiap
   7 hari (laju 0,71/hari), terakhir 5 rim -> cukup ±7 hari; minta
   lagi 3 hari kemudian -> warning; 7 hari kemudian -> tidak. */
{
  const hist = [
    P(1, "2026-11-16", "UFS", "Kertas A4", 5, "DISETUJUI", 70, "Rim"),
    P(2, "2026-11-23", "UFS", "Kertas A4", 5, "DISETUJUI", 70, "Rim"),
    P(3, "2026-11-30", "UFS", "Kertas A4", 5, "DISETUJUI", 70, "Rim"),
  ];
  cek("riwayat multi, minta 3 hari setelah terima -> warning", warn(P(4, "2026-12-03", "UFS", "Kertas A4", 5, "MENUNGGU ANALISA", 70, "Rim"), hist) != null);
  cek("riwayat multi, minta 7 hari setelah terima -> tidak warning", warn(P(4, "2026-12-07", "UFS", "Kertas A4", 5, "MENUNGGU ANALISA", 70, "Rim"), hist) == null);
}
/* Tanpa riwayat / divisi lain / status sudah diputuskan: tidak warning. */
{
  const data = [P(1, "2026-12-07", "FFI", "Sapu Lantai", 2, "DISETUJUI", 50)];
  cek("divisi lain tidak memicu warning", warn(P(2, "2026-12-14", "Kino GT", "Sapu Lantai", 2, "MENUNGGU ANALISA", 50), data) == null);
  cek("status DISETUJUI tidak di-warning", warn(P(2, "2026-12-08", "FFI", "Sapu Lantai", 2, "DISETUJUI", 50), data) == null);
  cek("status DITOLAK tidak di-warning", warn(P(2, "2026-12-08", "FFI", "Sapu Lantai", 2, "DITOLAK", 50), data) == null);
}

/* Simulasi data riwayat asli (seed): item DIAJUKAN yang kena warning
   harus minoritas kecil, bukan hampir semua. */
{
  const seed = readFileSync(join(ROOT, "supabase/seed-stok.sql"), "utf8");
  const rows = [];
  const re = /^\s*\((\d+), '([\d-]+)', '([^']+)', '[^']*', (?:\(select id from public\.stok_barang where kode_barang = '([^']+)'\)|NULL), '([^']+)', NULL, (\d+|NULL), '([^']*)', [\d.]+, [\d.]+, '(\w+)'\)/gm;
  for (const m of seed.matchAll(re)) {
    rows.push({ id: Number(m[1]), tanggal: m[2], divisi: m[3], barangId: m[4] ? m[4] : null, namaBarang: m[5], jumlah: m[6] === "NULL" ? null : Number(m[6]), satuan: m[7], status: m[8] });
  }
  const diajukan = rows.filter((r) => r.status === "DIAJUKAN");
  const kena = diajukan.map((r) => ({ r, w: warn(r, rows) })).filter((x) => x.w);
  console.log(`  INFO seed: ${rows.length} permintaan, DIAJUKAN ${diajukan.length}, kena warning ${kena.length}`);
  for (const x of kena) console.log(`  INFO   - ${x.w}`);
  cek("simulasi seed: warning minoritas (<25% item DIAJUKAN)", diajukan.length > 0 && kena.length / diajukan.length < 0.25, `${kena.length}/${diajukan.length}`);
}

console.log(`\nRINGKASAN: ${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

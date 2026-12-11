/* QA supplier ikut transaksi terakhir (Zan, 11 Des 2026 09:43 WIB):
   di form Keluar Masuk Barang, saat pilih barang dari katalog, supplier
   ikut terisi otomatis dari pemasok transaksi TERAKHIR barang itu
   (diutamakan MASUK). Bila tidak ada riwayat supplier, field dibiarkan
   apa adanya; hasil auto-isi tetap bisa diubah manual.
   Script ini mengekstrak fungsi ASLI supplierTerakhirBarang dari
   client/src/App.tsx dan mengujinya dengan data tiruan, jadi logika
   yang diuji adalah kode yang benar-benar dipakai, bukan tiruan.
   Jalankan: node scripts/qa-supplier-terakhir.mjs
   Keluar non-zero bila ada cek yang gagal. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(DIR, "..");
const app = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");

let lolos = 0;
let gagal = 0;
function cek(nama, ok, info = "") {
  if (ok) { lolos++; console.log(`  OK   ${nama}`); }
  else { gagal++; console.log(`  FAIL ${nama} ${info}`); }
}

/* ---------- cek statis ---------- */
const jumlahHelper = (app.match(/function supplierTerakhirBarang/g) || []).length;
cek("helper supplierTerakhirBarang ada tepat 1x", jumlahHelper === 1, `ketemu ${jumlahHelper}x`);
cek("pilihBarang memanggil supplierTerakhirBarang", app.includes("supplierTerakhirBarang(transaksi, b?.id ?? null, nama)"));
cek("pilihBarang mengisi supplier (atau biarkan bila null)", app.includes("supplier: supplier ?? f.supplier"));
cek("pilihBarang tetap mengisi satuan + harga dari master", app.includes("satuan: b?.satuan ?? f.satuan") && app.includes("hargaSatuan: b?.hargaSatuan == null ? f.hargaSatuan : String(b.hargaSatuan)"));
cek("helper mengutamakan MASUK", app.includes('.find((t) => t.jenis === "MASUK")'));
cek("helper mencocokkan lewat barangId", app.includes("t.barangId === barangId"));
cek("helper jatuh ke cocok-nama untuk transaksi lama (barangId NULL)", app.includes("t.barangId == null && t.namaBarang.trim().toLowerCase() === namaKunci"));
cek("helper mengurutkan tanggal terbaru dulu, id terbesar bila tanggal sama", app.includes("a.tanggal === b.tanggal ? b.id - a.id"));
cek("helper mengabaikan supplier kosong / spasi saja", app.includes('(t.supplier ?? "").trim() !== ""'));

/* Field Supplier di form transaksi tidak dikunci (bisa diubah manual). */
const mSupplier = app.match(/<Field label="Supplier">\s*<input[^>]*>/);
cek("field Supplier ada di form Keluar Masuk Barang", mSupplier != null);
cek("field Supplier tidak readOnly / tidak disabled", mSupplier != null && !/readOnly|disabled/.test(mSupplier[0]), mSupplier ? mSupplier[0] : "");

/* Tidak ada kolom supplier baru di master barang (Zan memilih opsi ikut
   transaksi terakhir, bukan kolom master). */
const stokSql = readFileSync(join(ROOT, "supabase/migrations/202612100003_stok.sql"), "utf8");
const buatStokBarang = stokSql.slice(stokSql.indexOf("create table if not exists public.stok_barang"), stokSql.indexOf(");", stokSql.indexOf("create table if not exists public.stok_barang")) + 2);
cek("tidak ada kolom supplier di tabel stok_barang", !/supplier/i.test(buatStokBarang));
cek("supplier tetap ada di stok_transaksi (sumber riwayat)", /create table if not exists public\.stok_transaksi[\s\S]{0,800}supplier/.test(stokSql));

/* ---------- uji fungsional helper asli ---------- */
function ekstrakFungsi(src) {
  const awal = src.indexOf("function supplierTerakhirBarang");
  if (awal < 0) return null;
  const buka = src.indexOf("{", awal);
  let dalam = 0;
  for (let i = buka; i < src.length; i++) {
    if (src[i] === "{") dalam++;
    else if (src[i] === "}") { dalam--; if (dalam === 0) return src.slice(awal, i + 1); }
  }
  return null;
}
let fnSrc = ekstrakFungsi(app);
cek("helper bisa diekstrak utuh dari App.tsx", fnSrc != null && fnSrc.includes("MASUK"));
let supplierTerakhirBarang = null;
if (fnSrc) {
  fnSrc = fnSrc
    .replace("function supplierTerakhirBarang(transaksi: StokTransaksi[], barangId: number | null, nama: string): string | null {", "function supplierTerakhirBarang(transaksi, barangId, nama) {")
    .replaceAll("(t: StokTransaksi)", "(t)");
  try { supplierTerakhirBarang = eval(`(${fnSrc})`); } catch (e) { console.log(`  FAIL eval helper: ${e}`); gagal++; }
}
cek("helper hasil ekstrak bisa dievaluasi", typeof supplierTerakhirBarang === "function");

if (typeof supplierTerakhirBarang === "function") {
  const T = (id, tanggal, jenis, barangId, namaBarang, supplier) => ({ id, tanggal, jenis, barangId, namaBarang, supplier });
  const data = [
    T(10, "2026-11-21", "MASUK", 68, "Pita Epson SO15531/15086", "Megacomp"),
    T(20, "2026-11-25", "KELUAR", 68, "Pita Epson SO15531/15086", "Toko X"),
    T(21, "2026-11-26", "KELUAR", 68, "Pita Epson SO15531/15086", null),
    T(30, "2026-11-20", "KELUAR", 5, "Pulpen", "Toko Y"),
    T(40, "2026-11-12", "MASUK", null, "Stapler", "Toko Lama"),
    T(50, "2026-11-15", "MASUK", 7, "Penghapus", "   "),
    T(51, "2026-11-16", "KELUAR", 7, "Penghapus", null),
    T(60, "2026-11-18", "MASUK", 9, "Kertas A4", "Pemasok A"),
    T(61, "2026-11-18", "MASUK", 9, "Kertas A4", "Pemasok B"),
    T(70, "2026-11-19", "MASUK", 11, "Amplop", null),
  ];
  cek("MASUK lama menang atas KELUAR baru (Megacomp)", supplierTerakhirBarang(data, 68, "Pita Epson SO15531/15086") === "Megacomp");
  cek("hanya ada KELUAR bersupplier -> supplier itu dipakai", supplierTerakhirBarang(data, 5, "Pulpen") === "Toko Y");
  cek("transaksi lama barangId NULL cocok lewat nama (case-insensitive)", supplierTerakhirBarang(data, 4, "stapler") === "Toko Lama");
  cek("supplier spasi/kosong saja dianggap tidak ada -> null", supplierTerakhirBarang(data, 7, "Penghapus") === null);
  cek("barang tanpa riwayat supplier -> null", supplierTerakhirBarang(data, 999, "Tidak Ada") === null);
  cek("tanggal sama -> id terbesar menang", supplierTerakhirBarang(data, 9, "Kertas A4") === "Pemasok B");
  cek("nama kosong -> null", supplierTerakhirBarang(data, null, "   ") === null);
  cek("barang tidak di katalog cocok lewat nama saja", supplierTerakhirBarang(data, null, "Stapler") === "Toko Lama");
  cek("supplier null di semua transaksi -> null", supplierTerakhirBarang(data, 11, "Amplop") === null);
  /* Kasus nyata dari seed: MASUK Pita Epson SO15531/15086 dari Megacomp. */
  const seed = [T(1, "2026-11-21", "MASUK", 68, "Pita Epson SO15531/15086", "Megacomp")];
  cek("kasus seed: Pita Epson SO15531/15086 -> Megacomp", supplierTerakhirBarang(seed, 68, "Pita Epson SO15531/15086") === "Megacomp");
}

console.log(`\n${lolos} lolos, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);

/* QA warna form cetak pengadaan (Zan, 11 Des 2026 11:32 WIB):
   Form cetak "FORMULIR PENGAJUAN & BELANJA ATK" diwarnai seperti Excel
   aslinya: judul + header tabel navy #1F3864 teks putih, isian info
   biru muda pucat #D9E1F2, baris TOTAL biru muda #BDD7EE. Format tetap
   form aplikasi: 1 baris TOTAL (= subtotal, tanpa PPN), 2 kolom tanda
   tangan (tanpa "Diperiksa oleh"). Warna harus ikut tercetak
   (print-color-adjust: exact).
   Skrip ini: (1) cek statis markup FormCetakPengadaan di App.tsx +
   theme.css, (2) render markup form dengan CSS hasil build di headless
   Chromium dan simpan gambar bukti.
   Jalankan: node scripts/qa-form-cetak-warna.mjs
   Keluar non-zero bila ada cek yang gagal. */
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(DIR, "..");
const BUKTI = "/home/hatch/workspace/goals/sistem-aset-pt-pintu-tiga-raharja/hidden_files/qa-warna-form-cetak-2026-12-11.png";

let lolos = 0;
let gagal = 0;
function cek(nama, ok, info = "") {
  if (ok) { lolos++; console.log(`  OK   ${nama}`); }
  else { gagal++; console.log(`  FAIL ${nama} ${info}`); }
}

function ekstrakFungsi(src, nama) {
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

/* ================= 1. Cek statis markup FormCetakPengadaan ================= */
console.log("== 1. Cek statis: warna form cetak di App.tsx + theme.css ==");
const app = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");
const theme = readFileSync(join(ROOT, "client/src/theme.css"), "utf8");
const form = ekstrakFungsi(app, "FormCetakPengadaan");
cek("FormCetakPengadaan bisa diekstrak", form != null);
if (form) {
  const hitung = (pola) => (form.match(new RegExp(pola, "g")) || []).length;
  cek("judul navy #1F3864 + teks putih", form.includes('className="bg-[#1F3864] py-2 text-center text-[16px] font-extrabold tracking-wide text-white"'));
  cek("header tabel navy #1F3864 + teks putih", form.includes('className="bg-[#1F3864] text-white"'));
  cek("navy #1F3864 dipakai 2x (judul + header)", hitung("bg-\\[#1F3864\\]") === 2, `ditemukan ${hitung("bg-\\[#1F3864\\]")}`);
  cek("isian info 4x latar biru muda #D9E1F2", hitung("bg-\\[#D9E1F2\\]") === 4, `ditemukan ${hitung("bg-\\[#D9E1F2\\]")}`);
  cek("baris TOTAL latar biru muda #BDD7EE", form.includes('className="bg-[#BDD7EE]"'));
  cek("baris TOTAL tetap tebal", form.includes("font-extrabold\">TOTAL<"));
  cek("print-color-adjust exact di wadah form (inline style)", form.includes('printColorAdjust: "exact"') && form.includes('WebkitPrintColorAdjust: "exact"'));
  cek("tanda tangan: 'Diajukan oleh' ada", form.includes("Diajukan oleh"));
  cek("tanda tangan: 'Disetujui oleh' ada", form.includes("Disetujui oleh"));
  cek("tanda tangan: tetap 2 kolom (grid-cols-2)", form.includes("grid grid-cols-2 gap-6 text-center"));
  cek("tanda tangan: TIDAK ada kolom 'Diperiksa oleh'", !form.includes("Diperiksa oleh"));
  cek("tanda tangan: nama pemohon + placeholder titik-titik panjang Manager/Finance", form.includes("( {pengadaan.pemohon} )") && /\( …{8,} \)/.test(form) && form.includes("Manager / Finance"));
  cek("tanda tangan: jabatan pemohon HRGA (bukan Staff / Pemohon)", form.includes(">HRGA<") && !form.includes("Staff / Pemohon"));
  /* Cek PPN/SUBTOTAL pada kode JSX-nya saja (bukan komentar penjelas). */
  const formBersih = form.replace(/\/\*[\s\S]*?\*\//g, "");
  cek("TIDAK ada PPN di form cetak", !/PPN/i.test(formBersih));
  cek("TIDAK ada baris SUBTOTAL terpisah", !formBersih.includes("SUBTOTAL"));
  const tfoot = form.slice(form.indexOf("<tfoot>"), form.indexOf("</tfoot>"));
  cek("hanya 1 baris total di tfoot (TOTAL = subtotal)", (tfoot.match(/<tr/g) || []).length === 1, tfoot.slice(0, 120));
}
cek("theme.css @media print: print-color-adjust exact", theme.includes("print-color-adjust: exact"));
cek("theme.css @media print: -webkit-print-color-adjust exact", theme.includes("-webkit-print-color-adjust: exact"));
cek("judul form FORMULIR PENGADAAN BARANG (Zan 11 Des 2026), judul lama hilang dari JSX",
  form != null && form.includes(">FORMULIR PENGADAAN BARANG<") && !form.replace(/\/\*[\s\S]*?\*\//g, "").includes("BELANJA ATK"));
cek("margin cetak normal, tidak mepet atas (@page 18mm 15mm 15mm + pt-6)",
  theme.includes("@page { size: A4; margin: 18mm 15mm 15mm; }") && form != null && form.includes("max-w-[180mm] px-2 pb-2 pt-6"));
/* Kerapian kolom cetak (Zan, 13 Des 2026: form pengajuan "jingjet"). */
cek("tabel cetak table-layout fixed + colgroup 8 kolom (6/24/15/9/7/13/13/13)",
  theme.includes(".area-cetak table") && theme.includes("table-layout: fixed") &&
  form != null && ["6%", "24%", "15%", "9%", "7%", "13%"].every((w) => form.includes(`width: "${w}"`)) &&
  (form.match(/<col /g) || []).length === 8);
cek("header cetak rata tengah + tengah vertikal, isi mulai dari atas baris",
  /\.area-cetak th \{\s*text-align: center;\s*vertical-align: middle;/.test(theme) &&
  /\.area-cetak td \{\s*text-align: left;\s*vertical-align: top;/.test(theme));
cek("angka cetak rata kanan tidak membungkus, No/Satuan rata tengah",
  theme.includes(".area-cetak .text-right { text-align: right; white-space: nowrap; }") &&
  form != null && (form.match(/text-center">\{i \+ 1\}/g) || []).length === 1);
cek("kop: kolom kanan lebih lebar + 4 nilai nowrap (periode panjang satu baris, Zan 13 Des 21:12)",
  form != null && form.includes("grid-cols-[minmax(0,5fr)_minmax(0,7fr)]") &&
  (form.match(/whitespace-nowrap bg-\[#D9E1F2\]/g) || []).length === 4);
cek("garis nama tanda tangan sama lebar (w-56) di kedua kolom",
  form != null && (form.match(/w-56 max-w-full border-t/g) || []).length === 2);

/* ================= 2. Render bukti di headless Chromium ================= */
console.log("== 2. Render: markup form + CSS hasil build -> gambar bukti ==");
const cssFiles = readdirSync(join(ROOT, "deploy", "dist", "assets")).filter((f) => /^app-.*\.css$/.test(f));
cek("CSS hasil build ditemukan", cssFiles.length === 1, JSON.stringify(cssFiles));
const cssPath = cssFiles.length === 1 ? join(ROOT, "deploy", "dist", "assets", cssFiles[0]) : "";
const cssIsi = cssPath ? readFileSync(cssPath, "utf8") : "";
cek("CSS hasil build mengandung #1F3864", cssIsi.includes("#1F3864") || cssIsi.includes("#1f3864"));
cek("CSS hasil build mengandung #D9E1F2", /#D9E1F2/i.test(cssIsi));
cek("CSS hasil build mengandung #BDD7EE", /#BDD7EE/i.test(cssIsi));

/* Data contoh = pengadaan live HRGA–Desember (DIAJUKAN, Rp170.000). */
const html = `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8">
<title>Form Cetak Pengadaan — bukti warna</title>
<link rel="stylesheet" href="file://${cssPath}">
<style>body{margin:0;background:#fff;font-family:ui-sans-serif,system-ui,sans-serif}</style>
</head><body>
<div class="area-cetak bg-white text-neutral-900" style="display:block;print-color-adjust:exact;-webkit-print-color-adjust:exact">
  <div class="mx-auto max-w-[180mm] px-2 pb-2 pt-6 text-[12px] leading-relaxed">
    <h1 class="bg-[#1F3864] py-2 text-center text-[16px] font-extrabold tracking-wide text-white">FORMULIR PENGADAAN BARANG</h1>
    <div class="mt-4 grid grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-x-6 gap-y-1 border-b-2 border-neutral-900 pb-3">
      <p class="min-w-0"><span class="inline-block w-[7.5rem] font-semibold">Tanggal Pengajuan</span>: <span class="whitespace-nowrap bg-[#D9E1F2] px-1">13 Des 2026</span></p>
      <p class="min-w-0"><span class="inline-block w-[7.5rem] font-semibold">Periode Kebutuhan</span>: <span class="whitespace-nowrap bg-[#D9E1F2] px-1">Minggu 50 (7 Des–13 Des 2026)</span></p>
      <p class="min-w-0"><span class="inline-block w-[7.5rem] font-semibold">Divisi / Departemen</span>: <span class="whitespace-nowrap bg-[#D9E1F2] px-1">Semua Divisi</span></p>
      <p class="min-w-0"><span class="inline-block w-[7.5rem] font-semibold">Nama Pemohon</span>: <span class="whitespace-nowrap bg-[#D9E1F2] px-1">Rifa Alya Yunizar</span></p>
    </div>
    <table class="mt-3 w-full border-collapse text-[12px]">
      <colgroup><col style="width:6%"><col style="width:24%"><col style="width:15%"><col style="width:9%"><col style="width:7%"><col style="width:13%"><col style="width:13%"><col style="width:13%"></colgroup>
      <thead><tr class="bg-[#1F3864] text-white">
        <th class="border border-neutral-900 px-2 py-1">No</th>
        <th class="border border-neutral-900 px-2 py-1">Nama Barang</th>
        <th class="border border-neutral-900 px-2 py-1">Merk / Spesifikasi</th>
        <th class="border border-neutral-900 px-2 py-1">Satuan</th>
        <th class="border border-neutral-900 px-2 py-1">Qty</th>
        <th class="border border-neutral-900 px-2 py-1">Harga Satuan</th>
        <th class="border border-neutral-900 px-2 py-1">Total Harga</th>
        <th class="border border-neutral-900 px-2 py-1">Keterangan / Urgensi</th>
      </tr></thead>
      <tbody>
      <tr><td class="border border-neutral-900 px-2 py-1 text-center">1</td><td class="border border-neutral-900 px-2 py-1">Ban Uang Semua Nominal</td><td class="border border-neutral-900 px-2 py-1">—</td><td class="border border-neutral-900 px-2 py-1 text-center">Set</td><td class="border border-neutral-900 px-2 py-1 text-right">1</td><td class="border border-neutral-900 px-2 py-1 text-right">Rp0</td><td class="border border-neutral-900 px-2 py-1 text-right">Rp0</td><td class="border border-neutral-900 px-2 py-1">—</td></tr>
      <tr><td class="border border-neutral-900 px-2 py-1 text-center">2</td><td class="border border-neutral-900 px-2 py-1">Binder Clips No. 107</td><td class="border border-neutral-900 px-2 py-1">—</td><td class="border border-neutral-900 px-2 py-1 text-center">Box</td><td class="border border-neutral-900 px-2 py-1 text-right">2</td><td class="border border-neutral-900 px-2 py-1 text-right">Rp2.700</td><td class="border border-neutral-900 px-2 py-1 text-right">Rp5.400</td><td class="border border-neutral-900 px-2 py-1">—</td></tr>
      <tr><td class="border border-neutral-900 px-2 py-1 text-center">3</td><td class="border border-neutral-900 px-2 py-1">Bindex Besar</td><td class="border border-neutral-900 px-2 py-1">—</td><td class="border border-neutral-900 px-2 py-1 text-center">Pcs</td><td class="border border-neutral-900 px-2 py-1 text-right">2</td><td class="border border-neutral-900 px-2 py-1 text-right">Rp0</td><td class="border border-neutral-900 px-2 py-1 text-right">Rp0</td><td class="border border-neutral-900 px-2 py-1">—</td></tr>
      </tbody>
      <tfoot><tr class="bg-[#BDD7EE]">
        <td colspan="6" class="border border-neutral-900 px-2 py-1 text-right font-extrabold">TOTAL</td>
        <td class="border border-neutral-900 px-2 py-1 text-right font-extrabold">Rp5.400</td>
        <td class="border border-neutral-900"></td>
      </tr></tfoot>
    </table>
    <div class="mt-10 grid grid-cols-2 gap-6 text-center">
      <div>
        <p class="text-center">Diajukan oleh,</p>
        <div class="h-16"></div>
        <div class="flex justify-center">
          <p class="w-56 max-w-full border-t border-neutral-900 px-3 pt-1 text-center font-semibold">( Rifa Alya Yunizar )</p>
        </div>
        <p class="text-center">HRGA</p>
      </div>
      <div>
        <p class="text-center">Disetujui oleh,</p>
        <div class="h-16"></div>
        <div class="flex justify-center">
          <p class="w-56 max-w-full border-t border-neutral-900 px-3 pt-1 text-center font-semibold">( ……………………… )</p>
        </div>
        <p class="text-center">Manager / Finance</p>
      </div>
    </div>
    <p class="mt-8 text-center text-[10px] text-neutral-500">Dicetak dari Sistem Manajemen GA — PT Pintu Tiga Raharja · 11 Desember 2026</p>
  </div>
</div>
</body></html>`;
const htmlPath = "/tmp/form-cetak-warna.html";
writeFileSync(htmlPath, html);
mkdirSync(dirname(BUKTI), { recursive: true });
let renderOk = false;
/* Binary /opt/meta-chromium/chrome diblokir kebijakan WebGL Hatch;
   pakai headless shell dari cache Playwright (dipakai juga untuk bukti
   qa-ttd-center sebelumnya). */
const CHROME = "/home/hatch/.cache/ms-playwright/chromium_headless_shell-1148/chrome-linux/headless_shell";
try {
  execSync(`${CHROME} --disable-gpu --no-sandbox --hide-scrollbars --virtual-time-budget=3000 --window-size=900,1250 --screenshot=${BUKTI} file://${htmlPath}`, { stdio: "pipe", timeout: 60000 });
  renderOk = existsSync(BUKTI) && statSync(BUKTI).size > 10000;
} catch (e) {
  console.log(`  render gagal: ${String(e.message).slice(0, 300)}`);
}
cek("gambar bukti ter-render (PNG > 10 KB)", renderOk, BUKTI);

console.log(`\nRINGKASAN: ${lolos} lolos, ${gagal} gagal`);
if (renderOk) console.log(`Bukti: ${BUKTI}`);
process.exit(gagal ? 1 : 0);

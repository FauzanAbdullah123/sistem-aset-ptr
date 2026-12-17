/* QA tombol scroll tabel "‹ Geser ›" (Zan, 17 Des 2026).
   Simulasi logika ujung scroll + cek sumber App.tsx/theme.css.
   Jalankan: node scripts/qa-tombol-geser-tabel.mjs */
import { readFileSync } from "node:fs";
let lolos = 0, gagal = 0;
const cek = (nama, ok) => { ok ? lolos++ : gagal++; console.log(`${ok ? "OK " : "GAGAL"} ${nama}`); };

const maks = 1000 - 600;
const kiriNonaktif = (x) => x <= 1;
const kananNonaktif = (x) => x >= maks - 1;
cek("di awal panah kiri redup, kanan aktif", kiriNonaktif(0) && !kananNonaktif(0));
cek("di tengah dua panah aktif", !kiriNonaktif(200) && !kananNonaktif(200));
cek("di ujung kanan redup, kiri aktif", kananNonaktif(maks) && !kiriNonaktif(maks));
const langkah = (lebar) => Math.max(240, lebar * 0.6);
cek("klik geser 60% lebar wadah", langkah(800) === 480);
cek("klik geser minimum 240px", langkah(300) === 240);

const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../client/src/theme.css", import.meta.url), "utf8");
cek("pil dibuat dengan label Geser", app.includes('"tombol-geser-tabel"') && app.includes('teks.textContent = "Geser"'));
cek("panah kiri+kanan berlabel aksesibel", app.includes('"Geser tabel ke kiri"') && app.includes('"Geser tabel ke kanan"'));
cek("klik panah menggeser wadah", app.includes("wadah.scrollBy({ left: arah * Math.max(240, wadah.clientWidth * 0.6)"));
cek("reduced-motion tanpa geser halus", app.includes('matchMedia("(prefers-reduced-motion: reduce)")') && app.includes('behavior: halus ? "smooth" : "auto"'));
cek("pil hilang bila tabel muat", app.includes('pil.style.display = "none"') && app.includes("!overflow || wadah.clientWidth === 0"));
cek("panah redup di ujung", app.includes("wadah.scrollLeft <= 1") && app.includes("wadah.scrollLeft >= maks - 1"));
cek("ruang bawah dicadangkan, tidak menutupi data", app.includes('wadah.style.marginBottom = "42px"'));
cek("hanya wadah overflow-x auto/scroll", app.includes('getComputedStyle(wadah).overflowX === "auto"'));
cek("pil yatim dibersihkan", app.includes("if (!wadah.isConnected) { pil.remove();"));
cek("CSS pil kaca kapsul", /\.tombol-geser-tabel \{[^}]*border-radius: 999px/.test(css) && css.includes("backdrop-filter: blur(14px) saturate(1.4)"));
cek("CSS panah nonaktif redup", css.includes(".tombol-geser-tabel button:disabled { opacity: 0.3;"));
cek("CSS mode gelap + cetak disembunyikan", css.includes('[data-theme="dark"] .tombol-geser-tabel') && /@media print \{\s*\n\s*\.ga-shell \.tombol-geser-tabel \{ display: none !important; \}/.test(css));
console.log(`\n${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

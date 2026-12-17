/* QA geser sentuh nav bawah iOS (Zan, 17 Des 2026).
   Simulasi logika gestur yang sama dengan App.tsx + cek sumber.
   Jalankan: node scripts/qa-navbawah-geser.mjs */
import { readFileSync } from "node:fs";
let lolos = 0, gagal = 0;
const cek = (nama, ok) => { ok ? lolos++ : gagal++; console.log(`${ok ? "OK " : "GAGAL"} ${nama}`); };

const N = 5, LEBAR = 350, KIRI = 10;
const posisi = (x) => Math.min(N - 1, Math.max(0, (x - KIRI) / (LEBAR / N) - 0.5));
cek("sentuh tengah sel 0 -> posisi 0", posisi(KIRI + 35) === 0);
cek("sentuh tengah sel 4 -> posisi 4", posisi(KIRI + 315) === 4);
cek("geser di antara sel -> pecahan", Math.abs(posisi(KIRI + 105) - 1) < 1e-9 && posisi(KIRI + 122.5) === 1.25);
cek("keluar kiri dijepit 0", posisi(-500) === 0);
cek("keluar kanan dijepit 4", posisi(9999) === 4);
cek("lepas -> menu terdekat", Math.round(posisi(KIRI + 122.5)) === 1 && Math.round(posisi(KIRI + 140)) === 2);
const regang = (v) => Math.min(0.22, v * 0.14);
cek("regang air dibatasi 0.22", regang(10) === 0.22 && regang(0) === 0);

const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../client/src/theme.css", import.meta.url), "utf8");
for (const t of ["onPointerDown={navPointerDown}", "onPointerMove={navPointerMove}", "onPointerUp={navPointerUp}", "onPointerCancel={navPointerCancel}", "setPointerCapture", 'touchAction: "pan-y"', "abaikanKlikNavRef", "prefers-reduced-motion"])
  cek(`App.tsx memuat ${t}`, app.includes(t));
cek("CSS pil geser tanpa transisi", css.includes(".pil-navbawah-geser") && /pil-navbawah-geser \{\s*\n\s*transition: none;/.test(css));
cek("tap biasa tidak ditelan (bergerak=false -> klik jalan)", app.includes("if (!g.bergerak) return;"));
cek("cancel membatalkan geser", app.includes("function navPointerCancel"));
cek("nav hilang scroll bawah ambang 28", app.includes("st.kumulatif > 28"));
cek("nav tampil scroll atas ambang 14", app.includes("st.kumulatif < -14"));
cek("selalu tampil di atas/modal/geser", app.includes("y < 80") && app.includes("aria-modal") && app.includes("geserNavRef.current?.bergerak"));
cek("CSS nav meluncur hilang", css.includes(".navbawah-sembunyi"));
/* Lensa kaca iOS dari video referensi Zan (17 Des 2026). */
const dekat = (posisi, i) => Math.max(0, 1 - Math.abs(posisi - i));
cek("ikon tepat di bawah lensa terisi penuh", dekat(2, 2) === 1);
cek("ikon tetangga tidak terisi", dekat(2, 1) === 0 && dekat(2, 3) === 0);
cek("fill mengikuti posisi lensa (setengah jalan)", dekat(2.5, 2) === 0.5 && dekat(2.5, 3) === 0.5);
cek("App.tsx memakai kelas lensa saat geser", app.includes("lensa-navbawah") && app.includes("--isi-ikon"));
cek("ikon membesar di bawah lensa", app.includes("1 + 0.5 * dekatLensa"));
cek("CSS lensa fallback blur kaca halus", /\.lensa-navbawah \{[^}]*backdrop-filter: blur\(2px\) saturate\(1\.3\) brightness\(1\.1\)/.test(css));
cek("refraksi SVG feDisplacementMap di App.tsx", app.includes("feDisplacementMap") && app.includes("refraksi-lensa") && app.includes("PETA_REFRAKSI_LENSA"));
cek("CSS refraksi backdrop url Chromium + fallback", css.includes('@supports (backdrop-filter: url("#refraksi-lensa"))'));
cek("saturasi gelap rendah anti blok biru", css.includes("saturate(1.1) brightness(1.05)"));
cek("pil/lensa di atas ikon supaya ikon membias", /\.pil-navbawah \{[^}]*z-index: 20/.test(css) && /\.lensa-navbawah \{\s*\n\s*z-index: 20/.test(css));
cek("CSS lensa fringe warna tepi tipis", css.includes("inset 1px 0 2px rgb(255 120 120") && css.includes("inset -1px 0 2px rgb(90 170 255"));
cek("ikon aktif tetap terisi sesudah lepas", app.includes("viewAktif === n.view ? 1 : 0"));
cek("pil kapsul bulet radius 999", /\.pil-navbawah \{[^}]*border-radius: 999px/.test(css) && css.includes("border-radius: 34px"));
cek("pantulan kaca atas+bawah lensa", css.includes(".lensa-navbawah::before") && css.includes(".lensa-navbawah::after"));
cek("CSS ikon fill tint tembus mengikuti --isi-ikon", css.includes("fill-opacity: calc(var(--isi-ikon, 0) * 0.32)") && css.includes("--tint-ikon: #fb923c") && css.includes("--tint-ikon: #fdba74"));
cek("garis ikon tetap kelihatan di atas tint (stroke tegas)", css.includes("stroke: currentColor") && css.includes("stroke-width: calc(2 + var(--isi-ikon, 0) * 0.5)"));
cek("aksen lensa terang+gelap", css.includes("--aksen-lensa: #c2410c") && css.includes("--aksen-lensa: #fdba74"));
console.log(`\n${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

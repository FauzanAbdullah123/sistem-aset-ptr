/* QA aksi lepas sticky saat scroll mentok kanan, pudar halus ala
   Apple (Zan, 17 Des 2026). */
import { readFileSync } from "node:fs";
let lolos = 0, gagal = 0;
const cek = (nama, ok) => { ok ? lolos++ : gagal++; console.log(`${ok ? "OK " : "GAGAL"} ${nama}`); };
const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../client/src/theme.css", import.meta.url), "utf8");

cek("sisa scroll dihitung dari wadah", app.includes("wadah.scrollWidth - wadah.clientWidth - wadah.scrollLeft"));
cek("mentok hanya saat overflow dan sisa <= 1", app.includes("const mentok = overflow && sisa <= 1;"));
cek("kelas aksi-mentok ditoggle", app.includes('tabel.classList.toggle("aksi-mentok", mentok)'));
cek("pudar bertahap 140px terakhir", app.includes("sisa / 140") && app.includes('setProperty("--aksi-tempel"'));
cek("reduced-motion tanpa pudar bertahap", app.includes('matchMedia("(prefers-reduced-motion: reduce)")') && app.includes("kurangiGerak.matches ? 1"));
cek("scroll wadah ditangkap capture+passive", app.includes('document.addEventListener("scroll", jadwalkan, { capture: true, passive: true })'));
cek("listener scroll dibersihkan", app.includes('document.removeEventListener("scroll", jadwalkan, { capture: true })'));
cek("sticky tetap hanya tabel overflow", css.includes(".tabel-aksi-sticky.aksi-overflow th:last-child"));
cek("latar kaca memudar via --aksi-tempel", css.includes("color-mix(in srgb, var(--surface) calc(var(--aksi-tempel, 1) * 100%), transparent)"));
cek("blur kaca memudar via --aksi-tempel", css.includes("blur(calc(var(--aksi-tempel, 1) * 14px))"));
cek("bayangan terang memudar", css.includes("rgb(15 42 67 / calc(var(--aksi-tempel, 1) * 0.28))"));
cek("bayangan gelap memudar", css.includes("rgb(0 0 0 / calc(var(--aksi-tempel, 1) * 0.55))"));
cek("mentok: sticky lepas posisi alami", /\.aksi-overflow\.aksi-mentok th:last-child,[\s\S]*?position: static;/.test(css));
cek("mentok: tanpa latar/bayangan kaca", /\.aksi-overflow\.aksi-mentok td:last-child \{[^}]*box-shadow: none;/.test(css));
cek("header Aksi sticky = warna header tabel surface2", css.includes(".tabel-aksi-sticky.aksi-overflow thead th:last-child") && css.includes("color-mix(in srgb, var(--surface2) calc(var(--aksi-tempel, 1) * 100%), transparent)"));
cek("sel Aksi sticky = warna baris surface", css.includes(".tabel-aksi-sticky.aksi-overflow tbody td:last-child"));
cek("mentok: header Aksi tetap surface2 tidak belang putih", /\.aksi-mentok thead th:last-child \{\s*background: var\(--surface2\);/.test(css));
cek("mentok: sel Aksi transparan ikut baris", /\.aksi-mentok tbody td:last-child \{\s*background: transparent;/.test(css));
cek("variabel surface/surface2 berganti di mode gelap", /\[data-theme="dark"\][\s\S]*?--surface2:/.test(css));
cek("padding kolom dipertahankan anti-lompat", css.includes("padding-left: 10px;") && !/\.aksi-mentok td:last-child \{[^}]*padding/.test(css));
console.log(`\n${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

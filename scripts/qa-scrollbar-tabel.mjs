/* QA scrollbar tabel jelas, tanpa tombol Geser (Zan, 17 Des 2026). */
import { readFileSync } from "node:fs";
let lolos = 0, gagal = 0;
const cek = (nama, ok) => { ok ? lolos++ : gagal++; console.log(`${ok ? "OK " : "GAGAL"} ${nama}`); };
const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../client/src/theme.css", import.meta.url), "utf8");
cek("pil tombol Geser dihapus dari App", !app.includes("tombol-geser-tabel") && !app.includes("pilPerWadah"));
cek("pil tombol Geser dihapus dari CSS", !css.includes(".tombol-geser-tabel"));
cek("kelas overflow dipasang ke wadah tabel", app.includes('wadah.classList.toggle("tabel-overflow-scroll", overflow)'));
cek("semua tabel diperiksa overflow-nya", app.includes('querySelectorAll<HTMLTableElement>("table")'));
cek("aksi sticky tetap hanya tabel aksi + overflow", app.includes('tabel.classList.contains("tabel-aksi-sticky")') && css.includes(".tabel-aksi-sticky.aksi-overflow th:last-child"));
cek("scrollbar tebal 14px", css.includes(".tabel-overflow-scroll::-webkit-scrollbar { height: 14px; }"));
cek("trek terlihat kontras", /\.tabel-overflow-scroll::-webkit-scrollbar-track \{[^}]*background: var\(--surface2\)/.test(css));
cek("thumb aksen perusahaan membulat", /\.tabel-overflow-scroll::-webkit-scrollbar-thumb \{[^}]*var\(--accent\)[^}]*border-radius: 999px/.test(css));
cek("thumb hover+aktif", css.includes("::-webkit-scrollbar-thumb:hover") && css.includes("::-webkit-scrollbar-thumb:active"));
cek("Firefox scrollbar jelas", css.includes("scrollbar-width: auto;") && css.includes("scrollbar-color: var(--accent) var(--surface2);"));
cek("mode gelap diatur", css.includes('[data-theme="dark"] .tabel-overflow-scroll::-webkit-scrollbar-thumb'));
console.log(`\n${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

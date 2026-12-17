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
cek("scrollbar tebal 14px", css.includes("::-webkit-scrollbar { height: 14px; }"));
cek("trek terlihat kontras", /::-webkit-scrollbar-track \{[^}]*background: var\(--surface2\)/.test(css));
cek("thumb aksen perusahaan membulat", /::-webkit-scrollbar-thumb \{[^}]*var\(--accent\)[^}]*border-radius: 999px/.test(css));
cek("thumb hover+aktif", css.includes("::-webkit-scrollbar-thumb:hover") && css.includes("::-webkit-scrollbar-thumb:active"));
cek("Firefox scrollbar jelas", css.includes("scrollbar-width: auto;") && css.includes("scrollbar-color: var(--accent) var(--surface2);"));
cek("mode gelap diatur", css.includes('[data-theme="dark"] .tabel-overflow-scroll::-webkit-scrollbar-thumb'));
/* Scrollbar atas tersinkron (Zan, 17 Des 2026). */
cek("scrollbar atas hanya tabel overflow terlihat", app.includes("if (overflow && wadah.clientWidth > 0)"));
cek("scrollbar atas disisipkan di atas wadah", app.includes("insertBefore(atas, wadah)"));
cek("lebar isi scrollbar atas = lebar tabel", app.includes("isi.style.width = lebar") && app.includes("wadah.scrollWidth"));
cek("geser atas menggeser tabel", app.includes("wadah.scrollLeft = atas!.scrollLeft"));
cek("geser tabel menggeser atas", app.includes("atas.scrollLeft = wadah.scrollLeft"));
cek("tabel muat scrollbar atas dihapus", app.includes("atas.remove()"));
cek("gaya scrollbar atas sama dengan bawah", css.includes(".tabel-scrollbar-atas::-webkit-scrollbar-thumb") && css.includes(".tabel-scrollbar-atas {"));
cek("scrollbar atas mode gelap + print disembunyikan", css.includes('[data-theme="dark"] .tabel-scrollbar-atas::-webkit-scrollbar-thumb') && css.includes(".ga-shell .tabel-scrollbar-atas { display: none; }"));
console.log(`\n${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

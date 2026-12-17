/* QA aksi lepas sticky saat scroll mentok kanan, pudar halus ala
   Apple (Zan, 17 Des 2026). */
import { readFileSync } from "node:fs";
let lolos = 0, gagal = 0;
const cek = (nama, ok) => { ok ? lolos++ : gagal++; console.log(`${ok ? "OK " : "GAGAL"} ${nama}`); };
const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../client/src/theme.css", import.meta.url), "utf8");

cek("sisa scroll dihitung dari wadah", app.includes("wadahAksi.scrollWidth - wadahAksi.clientWidth - wadahAksi.scrollLeft"));
cek("mentok hanya saat overflow dan sisa <= 1", app.includes("const mentok = overflow && sisa <= 1;"));
cek("kelas aksi-mentok ditoggle", app.includes('tabel.classList.toggle("aksi-mentok", mentok)'));
cek("pudar bertahap 220px terakhir", app.includes("sisa / 220") && app.includes('setProperty("--aksi-tempel"'));
cek("reduced-motion tanpa pudar bertahap", app.includes('matchMedia("(prefers-reduced-motion: reduce)")') && app.includes("kurangiGerak.matches ? 1"));
cek("scroll wadah ditangkap capture+passive", app.includes('document.addEventListener("scroll", saatScroll, { capture: true, passive: true })'));
cek("listener scroll dibersihkan", app.includes('document.removeEventListener("scroll", saatScroll, { capture: true })'));
cek("sticky tetap hanya tabel overflow", css.includes(".tabel-aksi-sticky.aksi-overflow th:last-child"));
cek("tanpa backdrop-filter di kolom Aksi (sumber glitch navy gelap)", !/tabel-aksi-sticky[^}]*backdrop-filter/.test(css));
cek("latar judul kolom abu solid ala iOS per mode, gelap langsung benar", css.includes("--aksi-header: #1d334d;") && css.includes("--aksi-baris: #0e192d;"));
cek("latar Aksi solid kuat alpha 1, campuran dua warna solid (tidak transparan)", (css.match(/color-mix\(in srgb, var\(--aksi-(header|baris)-tempel\) calc\(var\(--aksi-tempel, 0\) \* 100%\), var\(--aksi-(header|baris)\)\)/g)||[]).length>=3 && !/--aksi-(header|baris)[^}]*transparent/.test(css));
cek("sel tetangga solid token sama, mentok persis sewarna", css.includes(".tabel-aksi-sticky thead th {\n  background: var(--aksi-header);") && css.includes(".tabel-aksi-sticky tbody td {\n  background: var(--aksi-baris);"));
cek("sel Aksi tanpa transisi warna tertunda", /\.tabel-aksi-sticky tbody td:last-child:not\(\[colspan\]\) \{[^}]*transition: none;/.test(css));
cek("baris tabel tanpa transisi warna (ganti mode tidak tertinggal)", css.includes(".ga-shell tbody tr { transition: none; }"));
cek("bayangan terang memudar", css.includes("-22px 0 34px -14px rgb(15 42 67 / calc(var(--aksi-tempel, 1) * 0.45))"));
cek("bayangan gelap memudar", css.includes("-22px 0 34px -14px rgb(0 0 0 / calc(var(--aksi-tempel, 1) * 0.72))"));
cek("mentok: sticky lepas posisi alami", /\.aksi-overflow\.aksi-mentok th:last-child,[\s\S]*?position: static;/.test(css));
cek("mentok: tanpa latar/bayangan kaca", /\.aksi-overflow\.aksi-mentok td:last-child \{[^}]*box-shadow: none;/.test(css));
cek("mentok: header Aksi solid persis token header th lain", /\.aksi-mentok thead th:last-child \{\s*background: var\(--aksi-header\);/.test(css));
cek("mentok: sel Aksi solid persis token baris, tidak transparan", /\.aksi-mentok tbody td:last-child:not\(\[colspan\]\) \{\s*background: var\(--aksi-baris\);/.test(css));
cek("variabel surface/surface2 berganti di mode gelap", /\[data-theme="dark"\][\s\S]*?--surface2:/.test(css));
cek("padding kolom dipertahankan anti-lompat", css.includes("padding-left: 6px;") && !/\.aksi-mentok td:last-child \{[^}]*padding/.test(css));
cek("garis baris isi Aksi+Status hilang saat menempel, muncul saat mentok (1 - tempel)",
  (css.match(/border-bottom: 1px solid color-mix\(in srgb, var\(--border\) calc\(\(1 - var\(--aksi-tempel, 0\)\) \* 100%\), transparent\);/g) || []).length === 2);
cek("garis bawah judul STATUS+AKSI penuh sama tetangga, tidak memudar (Zan 18:14)",
  /\.tabel-aksi-sticky thead th:last-child \{\s*border-bottom: 1px solid var\(--border\);/.test(css) &&
  /thead > tr\[class\*="border-b"\] > th\.kolom-status \{\s*border-bottom: 1px solid var\(--border\);/.test(css));
cek("tepi kanan panel AKSI detail bersarang rata inset 12px, tidak offside (Zan 18:15)",
  /\.tabel-detail-bersarang\.aksi-overflow th:last-child,[\s\S]*?right: 12px;/.test(css) &&
  /right: calc\(var\(--lebar-aksi, 0px\) \+ 12px\);/.test(css) &&
  (app.match(/tabel-detail-bersarang/g) || []).length >= 2);
cek("overlay judul tempel + strip detail selebar detail, inset kanan dihitung (Zan 18:15)",
  app.includes("insetKananHeader") && app.includes("clientWidth - geserAwal - insetKananHeader") &&
  app.includes("clientWidth - insetTabel - insetKanan") &&
  app.includes("clientWidth - insetKanan - lebarPanel"));
cek("isi kolom Status center, judul STATUS center (Zan 18:14)",
  /\.tabel-aksi-sticky tbody td\.kolom-status \{\s*text-align: center;/.test(css) &&
  app.includes("text-center text-[11px] font-bold leading-tight"));
cek("tabel Aksi border-separate, garis dipindah ke sel (bukan tr divide-y)",
  /\.tabel-aksi-sticky \{\s*border-collapse: separate;\s*border-spacing: 0;/.test(css) &&
  css.includes('tbody[class*="divide-y"] > tr:not(:last-child) > td:not(:last-child)'));
cek("penutup strip ::after lama sudah dihapus", !css.includes("td:last-child:not([colspan])::after"));
cek("edit/Reset/Nonaktifkan satu token latar+border persis",
  css.includes("--aksi-btn-bg: #1d3d5c;") && css.includes("--aksi-btn-bg: #ffffff;") &&
  /button\[class\*="bg-\[var\(--surface\)\]"\][\s\S]*?background-color: var\(--aksi-btn-bg\);[\s\S]*?border-color: var\(--aksi-btn-border\);/.test(css));
cek("tombol aksi disabled tidak kena opacity (biru tidak tercampur latar)",
  /button\[class\*="bg-\[var\(--surface\)\]"\]:disabled \{[^}]*opacity: 1;[^}]*background-color: var\(--aksi-btn-bg\);/.test(css));
cek("hapus aksen merah sejajar tingkatnya terang+gelap",
  css.includes("--aksi-hapus-bg: #3f2431;") && css.includes("--aksi-hapus-bg: #fdf1f1;"));
cek("ikon edit BtnEdit oranye perusahaan (aksen), bukan warna teks",
  /function BtnEdit[\s\S]*?text-\[var\(--accent\)\][\s\S]*?<Pencil/.test(app));
cek("ikon edit daftar master oranye perusahaan (aksen)",
  /aria-label=\{`Edit \$\{m\.name\}`\}[\s\S]*?text-\[var\(--accent\)\]/.test(app));
cek("aksen oranye terang+gelap terdefinisi",
  css.includes("--accent: #c65302;") && css.includes("--accent: #d97a1e;"));
cek("tombol Aksi rata kanan seragam antarbaris (tidak pasengsol)",
  /td:last-child:not\(\[colspan\]\) > div \{[^}]*justify-content: flex-end;[^}]*gap: 6px;[^}]*flex-wrap: nowrap;/.test(css));
cek("tombol Aksi tinggi seragam, ikon kotak tetap, teks ramping mengikuti isi",
  /td:last-child:not\(\[colspan\]\) button,[\s\S]*?height: 34px;/.test(css) &&
  /button:has\(> svg:only-child\)[\s\S]*?width: 34px;/.test(css) &&
  /button:not\(:has\(> svg:only-child\)\) \{[^}]*min-width: 0;[^}]*padding-inline: 9px;/.test(css));
cek("Kelola Pengguna grid kolom tetap + slot kosong, rata antarbaris",
  /aksi-pengguna-grid \{[^}]*display: grid;[^}]*grid-template-columns: 34px 54px 94px 34px;/.test(css) &&
  app.includes('className="aksi-pengguna-grid flex items-center gap-1.5"') &&
  app.includes('className="aksi-pengguna-kosong"'));
cek("Status Permintaan nempel lagi bareng Aksi (data-status-nempel hanya detail Permintaan, Zan 17:43)",
  app.includes('tabel.hasAttribute("data-status-nempel")') &&
  (app.match(/data-status-nempel=""/g) || []).length === 1);
cek("judul AKSI latar persis abu tetangganya, tanpa campuran warna tempel (Zan 17:15)",
  /\.tabel-aksi-sticky thead th:last-child \{\s*background: var\(--aksi-header\);/.test(css) &&
  !/thead th:last-child \{[^}]*--aksi-header-tempel/.test(css));
cek("teks judul kolom semibold kontras, bukan dim tipis",
  /\.tabel-aksi-sticky thead th,[\s\S]*?color: var\(--text\);[\s\S]*?font-weight: 600;/.test(css) &&
  css.includes("--aksi-header: #e7ebef;"));
console.log(`\n${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

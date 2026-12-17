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
cek("latar trek utama sewarna tetangga, detail navy muda + rata tanpa bayangan membelah", /\.tabel-overflow-scroll::-webkit-scrollbar-track,[\s\S]*?background: var\(--aksi-baris\);[\s\S]*?box-shadow: none;/.test(css) && css.includes(".tabel-scrollbar-atas.tabel-scrollbar-rincian::-webkit-scrollbar-track") && /tabel-scrollbar-rincian-flow::-webkit-scrollbar-track \{[\s\S]*?background: var\(--aksi-header\);/.test(css));
cek("thumb aksen perusahaan membulat", /::-webkit-scrollbar-thumb \{[^}]*var\(--accent\)[^}]*border-radius: 999px/.test(css));
cek("thumb hover+aktif", css.includes("::-webkit-scrollbar-thumb:hover") && css.includes("::-webkit-scrollbar-thumb:active"));
cek("Firefox scrollbar jelas", css.includes("scrollbar-width: auto;") && css.includes("scrollbar-color: var(--accent) var(--surface2);"));
cek("mode gelap diatur", css.includes('[data-theme="dark"] .tabel-overflow-scroll::-webkit-scrollbar-thumb'));
/* Scrollbar atas tersinkron (Zan, 17 Des 2026). */
cek("scrollbar atas hanya tabel overflow terlihat", app.includes("if (overflow && bisaScroll && !tanpaAtas && wadah.clientWidth > 0)"));
cek("scrollbar di bawah judul kolom (top = wadah + tinggi header)", app.includes("kotak.top + tinggiHeader") && app.includes("tabel.tHead?.offsetHeight"));
cek("scrollbar stay: overlay fixed di shell, bukan sisipan React tabel", app.includes('querySelector(".ga-shell")') && css.includes("position: fixed;"));
cek("strip scrollbar dicadangkan di baris pertama", css.includes("tbody > tr:first-child > td"));
cek("lebar isi scrollbar atas = lebar tabel", app.includes("isi.style.width = lebar") && app.includes("wadah.scrollWidth"));
cek("geser atas menggeser tabel", app.includes("wadah.scrollLeft = atas!.scrollLeft"));
cek("geser tabel menggeser atas", app.includes("atas.scrollLeft = wadah.scrollLeft"));
cek("tabel muat scrollbar atas dihapus", app.includes("atas.remove()"));
cek("gaya scrollbar atas sama dengan bawah", css.includes(".tabel-scrollbar-atas::-webkit-scrollbar-thumb") && css.includes(".tabel-scrollbar-atas {"));
cek("scrollbar atas mode gelap + print disembunyikan", css.includes('[data-theme="dark"] .tabel-scrollbar-atas::-webkit-scrollbar-thumb') && css.includes(".ga-shell .tabel-scrollbar-atas { display: none; }"));
/* Scrollbar di belakang kolom Aksi + menu Aset tanpa scrollbar atas
   (Zan, 17 Des 2026). */
cek("penutup scrollbar dibuat untuk tabel Aksi-sticky", app.includes("tabel-scrollbar-atas-tutup") && app.includes('tabel.classList.contains("tabel-aksi-sticky")'));
cek("penutup selebar panel Status+Aksi di tepi kanan wadah", app.includes("kotak.left + wadah.clientWidth - lebarPanel") && app.includes("th.kolom-status"));
cek("penutup di lapisan atas scrollbar (z-21 > z-20)", /\.tabel-scrollbar-atas-tutup \{[^}]*z-index: 21;/.test(css) && /\.tabel-scrollbar-atas \{[^}]*z-index: 20;/.test(css));
cek("cover utama sewarna tetangga, cover detail navy muda, tanpa bayangan membelah", /\.tabel-scrollbar-atas-tutup \{[^}]*background: var\(--aksi-baris\);[^}]*box-shadow: none;/.test(css) && css.includes(".tabel-scrollbar-atas-tutup.tabel-scrollbar-rincian-tutup") && app.includes("tabel-scrollbar-atas-tutup tabel-scrollbar-rincian-tutup"));
cek("scrollbar tidak berpengaruh ke cover: tanpa hover cover + print disembunyikan", !css.includes("tutup-hover") && !app.includes("tutup-hover") && css.includes(".ga-shell .tabel-scrollbar-atas-tutup { display: none; }"));
cek("penutup tidak menghalangi klik", /\.tabel-scrollbar-atas-tutup \{[^}]*pointer-events: none;/.test(css));
cek("menu Aset tanpa scrollbar atas (tabel utama + rincian unit)", (app.match(/data-tanpa-scrollbar-atas/g) ?? []).length >= 3 && app.includes('tabel.hasAttribute("data-tanpa-scrollbar-atas")'));
cek("scrollbar bawah Aset tetap (kelas overflow wadah tidak dikecualikan)", app.includes('wadah.classList.toggle("tabel-overflow-scroll", overflow)') && !app.includes("tanpaAtas && wadah.classList"));
cek("overlay hanya wadah yang benar-benar bisa scroll", app.includes("bisaScrollDari(wadah)") && app.includes("overflow && bisaScroll && !tanpaAtas"));
cek("overlay yatim pindah menu dibuang", app.includes("wadahOverlay") && app.includes("!w.isConnected"));
/* Scrollbar tabel rincian bersarang atas+bawah sinkron, <5 baris
   bawah saja (Zan, 17 Des 2026). */
cek("rincian bersarang terdeteksi dari wadah scroll leluhur", app.includes("overflowRincian") && app.includes("wadahRincian"));
cek("scrollbar bawah rincian selalu saat overflow, strip di alur dokumen", app.includes("tabel-scrollbar-rincian-bawah-wrap") && app.includes('tabel.classList.add("ada-scrollbar-bawah")'));
cek("scrollbar atas rincian di bawah judul kolom, hanya >=5 baris", app.includes("buatOverlayRincian(scrollbarRincianAtas)") && app.includes("bawahHeader") && app.includes("if (!tanpaAtas)"));
cek("overlay rincian sinkron dua arah dengan wadah luar", app.includes("wadahScroll.scrollLeft = el!.scrollLeft") && app.includes("el.scrollLeft = wadahRincian!.scrollLeft"));
cek("strip bawah rincian sticky kiri di alur, bukan overlay fixed", /\.tabel-scrollbar-rincian-bawah-wrap \{[^}]*position: sticky;[^}]*left: 0;/.test(css) && /\.tabel-scrollbar-rincian-flow \{[^}]*position: relative;/.test(css));
cek("section scrollbar detail di dalam detail, bukan menjorok keluar wadah", app.includes("kotakWadah.left + insetTabel") && app.includes("wadahRincian.clientWidth - insetTabel") && app.includes("bungkusBawah.style.left = `${insetTabel}px`") && !app.includes("bungkusBawah.style.marginLeft = `${-insetTabel}px`"));
cek("overlay rincian yatim dibuang", app.includes("tabelRincianOverlay"));
/* Judul menempel hanya detail berdata banyak, satu scrollbar atas
   (Zan, 17 Des 2026 16:20: 2 scroll saling menimpa, judul utama
   jangan ikut nempel, detail nempel kalau datanya banyak saja). */
cek("judul tempel hanya tabel detail bersarang", app.includes("const layakHeader = bersarang && dataBanyak"));
cek("data banyak = >=20 baris + lebih tinggi dari layar", app.includes("jumlahBaris >= 20") && app.includes("getBoundingClientRect().height > window.innerHeight"));
cek("scrollbar atas utama hilang saat judulnya lewat navbar", app.includes("judulLewat") && app.includes("kotakHeader.bottom <= atasTempel + 1"));
cek("saat detail nempel scrollbar atas tabel lain disembunyikan", /if \(pemenang\) \{[\s\S]*?scrollbarAtasEl\.style\.display = "none"/.test(app));
cek("sticky judul CSS hanya tabel di dalam sel detail", css.includes("td .tabel-aksi-sticky thead th {") && !/^\.ga-shell \.tabel-aksi-sticky thead th \{\n  position: sticky;/m.test(css));
cek("salinan judul tempel dilewati loop (tidak dapat scrollbar sendiri)", app.includes('tabel.closest(".tabel-header-tempel")) return'));
cek("overlay judul overflow hidden !important", /\.tabel-header-tempel \{[^}]*overflow: hidden !important;/.test(css));
/* Scrollbar bawah lebih ke bawah, tidak menempel isi (Zan, 17 Des
   2026 16:59 Kelola Pengguna): ruang napas bawah wadah scroll. */
cek("scrollbar bawah turun: padding bawah wadah overflow 14px", /\.tabel-overflow-scroll \{ padding-bottom: 14px; \}/.test(css));
/* Rekap Permintaan per divisi tanpa scrollbar atas, bawah saja
   (Zan, 17 Des 2026). */
cek("rekap per divisi tanpa scrollbar atas", /data-tanpa-scrollbar-atas="" className="w-full min-w-\[780px\]/.test(app));
cek("rekap PENGAJUAN/ITEM/TOTAL QTY tanpa scrollbar atas", /data-tanpa-scrollbar-atas="" className="w-full min-w-\[880px\]/.test(app) && /data-tanpa-scrollbar-atas="" className="animasi-buka w-full/.test(app));
cek("Detail Permintaan grup divisi tanpa scrollbar atas", /data-tanpa-scrollbar-atas="" className="w-full min-w-\[1020px\]/.test(app));
/* Judul tempel sinkron langsung di event scroll, tidak tertinggal
   satu frame (Zan, 17 Des 2026 17:03: nama kolom detail Permintaan
   ngebug saat scroll bawah lalu scrollbar ke kanan). */
cek("sinkron judul tempel langsung di event scroll", app.includes("const saatScroll") && app.includes("tempelAktif.overlay.scrollLeft = target.scrollLeft"));
/* Geter STATUS/AKSI judul tempel (Zan, 17 Des 2026 17:56, data
   ~30 baris, scroll bawah judul nempel lalu scroll kanan):
   scroll horizontal tidak memicu periksa() penuh tiap frame,
   salinan sinkron lewat overlay.scrollLeft (scrollport asli),
   MO mati selama periksa, tanpa transisi bayangan panel. */
cek("scroll horizontal tanpa periksa penuh (anti-geter)", app.includes("scrollTopTerakhir") && app.includes("Scroll horizontal wadah/overlay"));
cek("salinan judul di bungkus scrollport overlay", app.includes("tabel-header-tempel-isi") && css.includes(".tabel-header-tempel-isi"));
cek("MO mati selama periksa, mutasi overlay tidak berantai", app.includes("mo.disconnect()") && app.includes("periksaInti"));
cek("tanpa transisi bayangan panel sticky (anti-geter)", !css.includes("transition: box-shadow 120ms"));
cek("jarak STATUS-AKSI rapat: badge+judul rata kanan", /th\.kolom-status \{[^}]*text-align: right;[^}]*padding-right: 6px;/.test(css) && /td\.kolom-status \{[^}]*text-align: right;/.test(css));
cek("scrollbar overlay + panel Aksi ikut sinkron langsung", app.includes("sinkronScrollbar.get(target)") && app.includes("sinkronAksi.get(target)") && app.includes("aturTempelAksi(tabel, target)"));
/* Lebar kolom salinan disamakan ulang tiap periksa (Zan, 17 Des
   2026 17:52 video: STATUS/AKSI judul tempel bergeser saat scroll
   kanan karena lebar kolom salinan basi sementara tabel w-full
   lebar totalnya tetap); ditulis hanya bila berubah, handler
   scroll langsung tidak ikut mengukur. */
cek("lebar kolom salinan disamakan ulang, STATUS/AKSI stay sejajar panel", app.includes("salinan.dataset.lebarKolom") && app.includes("const kunciLebar = lebarKolom.join") && !app.includes("salinan.dataset.lebarTabel"));
/* Penutup scrollbar bawah solid menutupi Aksi, navy sama dengan
   bawahnya (Zan, 17 Des 2026 17:20). */
cek("penutup bawah dibuat untuk tabel utama + rincian", app.includes("tutupScrollbarBawah") && app.includes("tutupRincianBawah") && app.includes("tabel-scrollbar-bawah-tutup"));
cek("penutup bawah di strip scrollbar bawah selebar panel Aksi", app.includes("kotakBawah.left + wadah.clientWidth - lebarPanelBawah"));
/* Strip bawah rincian Permintaan tidak menimpa baris/tombol
   terakhir (Zan, 17 Des 2026 17:37): strip + penutupnya persis
   di bawah tabel rincian, bukan bottom-15 di dalam tabel. */
cek("strip+penutup bawah rincian di alur sesudah tabel, tidak menimpa tombol (Zan 17:43 Penjepit Pita)", app.includes("tabel.after(bungkusBawah)") && !app.includes("kotakTabel.bottom + 2") && !app.includes("kotakTabel.bottom - 15"));
/* Tombol baris terakhir tidak kepotong penutup bawah (Zan, 17 Des
   2026 17:33 Kelola Pengguna): penutup mulai persis di bawah tabel,
   tingginya diukur nyata, bukan asumsi bottom-29. */
cek("penutup bawah mulai di bawah tabel, tombol baris terakhir penuh", app.includes("const atasTutupBawah = Math.ceil(kotakTabelHeader.bottom)") && app.includes("Math.ceil(kotakBawah.bottom) - atasTutupBawah") && !app.includes("kotakBawah.bottom - 29"));
cek("penutup bawah utama solid sewarna tetangga, detail navy muda", css.includes("Penutup scrollbar bawah solid menutupi kolom Aksi") && /\.tabel-scrollbar-atas-tutup \{[^}]*background: var\(--aksi-baris\);/.test(css) && /\.tabel-scrollbar-rincian-bawah-tutup-flow \{[^}]*background: var\(--aksi-header\);/.test(css));
cek("penutup bawah yatim dibuang + sinkron pudar panel", app.includes("tutupScrollbarBawah.delete(w)") && app.includes("daftarTutup(tabel, tutupBawah)") && app.includes("daftarTutup(tabel, tutupFlowEl)"));
console.log(`\n${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

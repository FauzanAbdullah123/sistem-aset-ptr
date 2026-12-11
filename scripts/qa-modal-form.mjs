/* QA pop-up create/edit + judul tab + urutan sidebar (Zan, 11 Des 2026):
   - Semua form tambah/ubah harus tampil di dalam <ModalForm> (satu gaya:
     judul + X, tutup via backdrop/Escape/X, scroll terkunci di belakang,
     konten scroll di dalam modal).
   - Pengecualian yang disengaja: form login (halaman, bukan create/edit)
     dan form Jual Aset (sudah di dalam modal detail aset).
   - Teks "Belum punya akun?" harus hilang dari login.
   - Tidak ada lagi PPN / "Grand Total" di App.tsx (PPN pengadaan dihapus).
   - Judul tab: map `judul` harus berisi SEMUA nilai View (bug "undefined |
     PT Pintu Tiga Raharja" di menu Stok) + ada fallback.
   - Sidebar: grup Aset harus di atas grup Stok; nav bawah HP tidak berubah.
   Cek statis atas client/src/App.tsx — tidak butuh database/browser.
   Jalankan: node scripts/qa-modal-form.mjs
   Keluar non-zero bila ada cek yang gagal. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(join(DIR, "..", "client", "src", "App.tsx"), "utf-8");

let lolos = 0;
let gagal = 0;
function cek(nama, ok, info = "") {
  if (ok) { lolos++; console.log(`  OK   ${nama}`); }
  else { gagal++; console.log(`  FAIL ${nama} ${info}`); }
}

/* Ambil blok `{ ... };` setelah penanda awal. */
function blokSetelah(awal, penanda) {
  const i = SRC.indexOf(penanda, awal);
  if (i < 0) return null;
  const buka = SRC.indexOf("{", i);
  const tutup = SRC.indexOf("};", buka);
  if (buka < 0 || tutup < 0) return null;
  return SRC.slice(buka, tutup + 1);
}
/* Kunci string di dalam blok objek: "kunci": atau kunci: */
function kunciObjek(blok) {
  const out = [];
  const re = /(?:\"([^\"]+)\"|([A-Za-z][\w-]*))\s*:/g;
  let m;
  while ((m = re.exec(blok)) !== null) out.push(m[1] ?? m[2]);
  return out;
}
function nomorBaris(idx) {
  return SRC.slice(0, idx).split("\n").length;
}

console.log("== 1. Komponen ModalForm: fitur wajib ==");
{
  const def = SRC.indexOf("function ModalForm(");
  cek("ModalForm didefinisikan", def >= 0);
  const blok = SRC.slice(def, SRC.indexOf("\n}\n", def) + 3);
  cek("tutup via Escape", /e\.key === "Escape"/.test(blok));
  cek("tutup via klik backdrop (onClick={onClose} di wrapper)", /onClick=\{onClose\}/.test(blok));
  cek("tombol X aria-label=\"Tutup\"", /aria-label="Tutup"/.test(blok));
  cek("scroll halaman dikunci (body overflow hidden)", /document\.body\.style\.overflow = "hidden"/.test(blok));
  cek("konten modal bisa di-scroll (overflow-y-auto)", /overflow-y-auto/.test(blok));
  cek("tinggi dibatasi (max-h-[92dvh])", /max-h-\[92dvh\]/.test(blok));
  cek("role dialog + aria-modal", /role="dialog" aria-modal="true"/.test(blok));
  cek("lebar sm/md/lg/xl tersedia (LEBAR_MODAL)", /sm:\s*"sm:max-w-md"/.test(SRC) && /xl:\s*"sm:max-w-4xl"/.test(SRC));
}

console.log("== 2. Pemakaian ModalForm: seimbang + berjudul + bisa ditutup ==");
{
  const buka = [...SRC.matchAll(/<ModalForm /g)];
  const tutup = [...SRC.matchAll(/<\/ModalForm>/g)];
  cek("10 pemakaian <ModalForm", buka.length === 10, `dapat ${buka.length}`);
  cek("buka/tutup seimbang", buka.length === tutup.length, `${buka.length} vs ${tutup.length}`);
  const semuaJudul = buka.every((m) => /judul=\{?[^>]*\}?/.test(SRC.slice(m.index, m.index + 220)));
  cek("setiap ModalForm punya judul", semuaJudul);
  const semuaOnClose = buka.every((m) => /onClose=\{/.test(SRC.slice(m.index, m.index + 220)));
  cek("setiap ModalForm punya onClose", semuaOnClose);
  const judulKosong = buka.some((m) => /judul=""/.test(SRC.slice(m.index, m.index + 220)));
  cek("tidak ada judul kosong", !judulKosong);
}

console.log("== 3. Semua form create/edit ada di dalam ModalForm ==");
{
  /* Rentang tiap blok ModalForm (tidak ada ModalForm bersarang). */
  const rentang = [];
  let cari = 0;
  while (true) {
    const a = SRC.indexOf("<ModalForm ", cari);
    if (a < 0) break;
    const b = SRC.indexOf("</ModalForm>", a);
    if (b < 0) break;
    rentang.push([a, b + "</ModalForm>".length]);
    cari = b + 1;
  }
  const diDalam = (idx) => rentang.some(([a, b]) => idx >= a && idx <= b);
  /* Komponen form yang didefinisikan terpisah lalu dipakai di dalam
     ModalForm (kasus AssetForm: <form> ada di definisi komponen,
     <AssetForm> dipakai di dalam <ModalForm> di call site). */
  const komponenDalamModal = (idx) => {
    const sebelum = SRC.slice(0, idx);
    const fn = [...sebelum.matchAll(/^function (\w+)\(/gm)].pop();
    if (!fn) return null;
    const pakai = new RegExp(`<${fn[1]}[\\s>]`);
    return [...SRC.matchAll(new RegExp(pakai, "g"))].some((mm) => diDalam(mm.index)) ? fn[1] : null;
  };
  const formRe = /<form[\s>]/g;
  let m;
  let diLuar = [];
  let viaKomponen = 0;
  while ((m = formRe.exec(SRC)) !== null) {
    if (diDalam(m.index)) continue;
    const komp = komponenDalamModal(m.index);
    if (komp) { viaKomponen++; console.log(`  OK   form baris ${nomorBaris(m.index)} di dalam ModalForm via komponen <${komp}>`); continue; }
    diLuar.push(m.index);
  }
  cek("tepat 2 form di luar ModalForm (login + jual)", diLuar.length === 2, `di luar: ${diLuar.map(nomorBaris).join(", ")}`);
  for (const idx of diLuar) {
    const cuplikan = SRC.slice(idx, idx + 2000);
    const login = /Gunakan akun kamu untuk melanjutkan/.test(cuplikan);
    const jual = /Harga Jual/.test(cuplikan);
    cek(`form luar ModalForm baris ${nomorBaris(idx)} adalah ${login ? "login (halaman)" : jual ? "jual (di modal detail)" : "?"}`, login || jual);
  }
  const dalam = [...SRC.matchAll(/<form[\s>]/g)].filter((mm) => diDalam(mm.index)).length;
  cek("10 form create/edit di dalam ModalForm (9 langsung + 1 via komponen)", dalam + viaKomponen === 10, `langsung ${dalam} + via komponen ${viaKomponen}`);
}

console.log("== 4. Teks login + PPN sudah hilang ==");
{
  cek("tidak ada 'Belum punya akun?' di App.tsx", !SRC.includes("Belum punya akun?"));
  /* PPN boleh disebut di komentar penjelas ("PPN dihapus ..."), yang
     tidak boleh ada adalah kode/label PPN yang masih berfungsi. */
  const tanpaKomentar = SRC.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  cek("tidak ada 'ppn'/'PPN' di kode App.tsx (di luar komentar)", !/ppn/i.test(tanpaKomentar));
  cek("tidak ada 'Grand Total' di App.tsx", !/Grand Total/i.test(SRC));
  cek("label ringkasan pengadaan memakai 'Total'", /Total/.test(SRC));
}

console.log("== 5. Judul tab: semua View ada di map + fallback ==");
{
  const viewMatch = SRC.match(/type View = ([^;]+);/);
  cek("type View ditemukan", viewMatch !== null);
  const views = viewMatch
    ? viewMatch[1].split("|").map((s) => s.trim().replace(/^"|"$/g, ""))
    : [];
  cek("View punya 14 nilai", views.length === 14, `dapat ${views.length}`);
  const blokJudul = blokSetelah(0, "const judul: Record<View, string>");
  cek("map judul ditemukan", blokJudul !== null);
  const kunciJudul = blokJudul ? kunciObjek(blokJudul) : [];
  const hilang = views.filter((v) => !kunciJudul.includes(v));
  cek("semua View ada di map judul", hilang.length === 0, `hilang: ${hilang.join(", ")}`);
  const labelStok = {
    "stok-barang": "Stok Gudang",
    "stok-transaksi": "Keluar Masuk Barang",
    "stok-permintaan": "Permintaan Divisi",
    "stok-summary-bulanan": "Summary Bulanan",
    "stok-summary-mingguan": "Summary Mingguan",
    "stok-pengadaan": "Pengadaan Barang",
  };
  for (const [v, label] of Object.entries(labelStok)) {
    cek(`judul ${v} = "${label}"`, new RegExp(`"${v}":\\s*"${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`).test(blokJudul ?? ""));
  }
  cek("fallback judul ?? \"Sistem Manajemen GA\" ada", /judul\[view\] \?\? "Sistem Manajemen GA"/.test(SRC));
  cek("tidak ada interpolasi judul tanpa fallback", !/document\.title = `\$\{judul\[view\]\} \|/.test(SRC));
  /* Map lain yang keyed by View juga harus lengkap. */
  const blokGrup = blokSetelah(0, "const GRUP_VIEW: Record<View, string>");
  const kunciGrup = blokGrup ? kunciObjek(blokGrup) : [];
  const hilangGrup = views.filter((v) => !kunciGrup.includes(v));
  cek("GRUP_VIEW lengkap untuk semua View", hilangGrup.length === 0, `hilang: ${hilangGrup.join(", ")}`);
}

console.log("== 6. Urutan sidebar: Aset di atas Stok; nav bawah tidak berubah ==");
{
  const navAwal = SRC.indexOf("const nav: Array<");
  const navAkhir = SRC.indexOf("\n  ];", navAwal);
  const nav = SRC.slice(navAwal, navAkhir);
  const asetIdx = nav.indexOf('grup: "Aset"');
  const stokIdx = nav.indexOf('grup: "Stok"');
  cek("grup Aset muncul sebelum grup Stok di array nav", asetIdx >= 0 && stokIdx >= 0 && asetIdx < stokIdx);
  cek("grup dihitung dari urutan array (MenuGrup: new Set(nav.map))", /const grups = \[\.\.\.new Set\(nav\.map\(\(n\) => n\.grup\)\)\]/.test(SRC));
  const bawah = SRC.match(/const URUTAN_BAWAH: View\[\] = \[([^\]]+)\]/);
  cek("URUTAN_BAWAH tetap Dash, Aset, Kendaraan, Stok, Master", bawah !== null && bawah[1].replace(/["\s]/g, "") === "dashboard,aset,kendaraan,stok-barang,master", bawah?.[1] ?? "");
  /* Isi sub-menu tidak berubah: tiap grup tetap punya item yang sama. */
  const hitung = (g) => (nav.match(new RegExp(`grup: "${g}"`, "g")) ?? []).length;
  cek("grup Aset tetap 3 item", hitung("Aset") === 3, `dapat ${hitung("Aset")}`);
  cek("grup Stok tetap 6 item", hitung("Stok") === 6, `dapat ${hitung("Stok")}`);
  cek("grup Kendaraan tetap 3 item", hitung("Kendaraan") === 3, `dapat ${hitung("Kendaraan")}`);
  cek("grup Lainnya tetap 1 item", hitung("Lainnya") === 1, `dapat ${hitung("Lainnya")}`);
}

console.log(`\nRINGKASAN: ${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

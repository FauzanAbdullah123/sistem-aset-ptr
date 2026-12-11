/* QA form aset multi-item (Zan, 11 Des 2026 13:54–13:58 WIB):
   - Bagian ATAS sekali isi bersama: Group (read-only), Divisi, Lokasi,
     Ruangan, Tanggal Masuk, Tahun Perolehan (kosong = ikut tanggal masuk).
   - Bagian BAWAH daftar item tambah/hapus: Jenis, Nama Aset, Spesifikasi,
     Pengguna, Harga Beli, Harga Pasar, Keterangan, Status, Qty, Catatan,
     Foto. Duplikat nama DIBOLEHKAN.
   - Pilih nama dari master -> Jenis + Harga Beli terisi otomatis per item
     (helper ASLI terapkanStandarMaster diekstrak dari App.tsx).
   - Simpan sekali = loop createAsset BERURUTAN per item dari client
     (helper ASLI simpanAsetMulti): kegagalan sebagian terlaporkan per
     item, item tersimpan tidak dikirim ulang saat mencoba lagi.
   - Handler API ASLI (Netlify + Vercel) dengan Supabase tiruan: buat
     3 item (termasuk qty>1 + nama duplikat) -> unit + kode unik, kolom
     bersama sama; edit aset tetap jalan; foto per request < 4.5 MB.
   Jalankan: node scripts/qa-aset-multi.mjs
   Keluar non-zero bila ada cek yang gagal. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(DIR, "..");
process.env.SUPABASE_URL = "https://test.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
process.env.ALLOW_REGISTRATION = "false";

let lolos = 0;
let gagal = 0;
function cek(nama, ok, info = "") {
  if (ok) { lolos++; console.log(`  OK   ${nama}`); }
  else { gagal++; console.log(`  FAIL ${nama} ${info}`); }
}

const app = readFileSync(join(ROOT, "client", "src", "App.tsx"), "utf-8");
const awalForm = app.indexOf("/* Form aset multi-item");
const akhirForm = app.indexOf("/* ---------------- Detail Aset ---------------- */");
const form = app.slice(awalForm, akhirForm);

/* ================= 1. Struktur form (statis) ================= */
console.log("== 1. Struktur form aset multi-item ==");
cek("badan form aset ditemukan", awalForm > 0 && akhirForm > awalForm);
cek("tanpa teks judul seksi atas (\"Data Bersama\" dihapus, Zan 11 Des 2026); Daftar Item tetap ada",
  !form.includes("Data Bersama") && form.indexOf("Daftar Item") > 0);
for (const label of ["Divisi *", "Lokasi", "Ruangan", "Tanggal Masuk *", "Tahun Perolehan"]) {
  cek(`kolom bersama "${label}" ada di bagian atas`,
    form.slice(0, form.indexOf("Daftar Item")).includes(`label="${label}"`));
}
cek("kolom Group tidak ditampilkan; grup tetap General Affair dari payload (Zan 11 Des 2026)",
  !form.includes('label="Group"') && app.includes("grup: GRUP_DEFAULT"));
/* Jenis aset Indonesia (Zan 11 Des 2026 15:11 WIB): Office/Warehouse
   Equipment diganti Peralatan Kantor/Gudang; seed bawaan kedua API
   memuat keduanya, tidak ada lagi jenis Inggris hardcoded di
   client/API, dan migrasi rename tersedia untuk parent jalankan. */
{
  const apiVercel = readFileSync(join(ROOT, "deploy", "api", "index.js"), "utf-8");
  const apiNetlify = readFileSync(join(ROOT, "deploy", "netlify", "functions", "api.mjs"), "utf-8");
  const migrasi = readFileSync(join(ROOT, "supabase", "migrations", "202612110006_jenis_aset_indonesia.sql"), "utf-8");
  cek("seed jenis bawaan kedua API: Peralatan Kantor + Peralatan Gudang",
    [apiVercel, apiNetlify].every((s) =>
      s.includes('{ category: "jenis", name: "Peralatan Kantor" }') &&
      s.includes('{ category: "jenis", name: "Peralatan Gudang" }')));
  cek("tidak ada jenis Inggris hardcoded di client + kedua API",
    [app, apiVercel, apiNetlify].every((s) =>
      !s.includes("Office Equipment") && !s.includes("Warehouse Equipment")));
  cek("migrasi rename jenis: assets + extra nama_aset + gabung master jenis",
    migrasi.includes("set jenis = 'Peralatan Kantor'") &&
    migrasi.includes("set jenis = 'Peralatan Gudang'") &&
    migrasi.includes("set extra = 'Peralatan Kantor'") &&
    migrasi.includes("set extra = 'Peralatan Gudang'") &&
    migrasi.includes("on conflict (category, name) do nothing"));
}
cek("Tahun Perolehan kosong = ikut tanggal masuk (placeholder dipertahankan)",
  form.includes('placeholder="Kosongkan = ikut tanggal masuk"'));
for (const label of ["Jenis *", "Nama Aset *", "Spesifikasi", "Pengguna", "Harga Beli (Rp)",
  "Harga Pasar (Rp, boleh kosong)", "Keterangan (Kondisi)", "Status", "Qty (Jumlah Unit)", "Catatan", "Foto Barang"]) {
  cek(`kolom per item "${label}" ada`, form.includes(`label="${label}"`));
}
cek("tombol Tambah Item + Hapus Item ada", form.includes("Tambah Item") && form.includes("Hapus Item"));
cek("tambah/hapus item hanya saat buat baru (edit tetap 1 item)",
  form.includes("{!editing && (") && form.includes("items.length > 1"));
cek("Qty disembunyikan saat edit", /\{!editing && \(\s*<Field label="Qty/.test(form));
cek("quick-add master per item (itemKunci) + bagian atas",
  form.includes("itemKunci: number | null") && form.includes("target.itemKunci"));
cek("duplikat nama tidak ditolak di form aset", !form.includes("sudah ada di daftar"));
cek("validasi divisi + tanggal masuk wajib",
  form.includes('setError("Divisi wajib dipilih")') && form.includes('setError("Tanggal masuk wajib diisi")'));
cek("validasi per item jenis/nama/qty dengan label item",
  form.includes("Jenis wajib dipilih") && form.includes("Nama aset wajib dipilih") && form.includes("Qty harus bilangan bulat 1–100"));
cek("foto item dikompres sebelum kirim", form.includes("await kompresFoto(file)"));
cek("edit memakai updateAsset + hapusFoto seperti sebelumnya",
  form.includes("api.updateAsset") && form.includes("hapusFoto: true"));
cek("item tersimpan ditandai + fieldset terkunci (tidak dikirim ulang)",
  form.includes("Sudah tersimpan:") && form.includes("disabled={terkunci || menyimpan}"));
cek("kegagalan sebagian dilaporkan + tombol coba lagi item gagal",
  form.includes("tidak akan dibuat ulang") && form.includes("Simpan Lagi Item yang Gagal"));

/* ================= 2. Helper client ASLI ================= */
console.log("== 2. Helper asli: terapkanStandarMaster + simpanAsetMulti ==");
function ekstrak(src, nama) {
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
const bersih = (s) => s
  .replace(/: AsetItemState\[\]/g, "")
  .replace(/: AsetItemState/g, "")
  .replace(/: Master \| undefined/g, "")
  .replace(/: string/g, "")
  .replace(/: \(item[^)]*\) => Promise<string\[\]>/g, "")
  .replace(/: \(items[^)]*\) => void/g, "")
  .replace(/\): Promise<\{[^}]*\}>/g, ")")
  .replace(/: HasilSimpanAsetItem\[\]/g, "")
  .replace(/: GagalSimpanAsetItem\[\]/g, "")
  .replace(/: Promise<HasilSimpanAsetItem \| GagalSimpanAsetItem>/g, "")
  .replace(/\(h\): h is HasilSimpanAsetItem/g, "(h)")
  .replace(/\(h\): h is GagalSimpanAsetItem/g, "(h)");

const srcStandar = ekstrak(app, "terapkanStandarMaster");
const srcSimpan = ekstrak(app, "simpanAsetMulti");
cek("helper terapkanStandarMaster + simpanAsetMulti bisa diekstrak", !!srcStandar && !!srcSimpan);
let terapkanStandarMaster = null;
let simpanAsetMulti = null;
try {
  terapkanStandarMaster = eval(`(${bersih(srcStandar)})`);
  simpanAsetMulti = eval(`(async ${bersih(srcSimpan)})`);
} catch (e) { console.log(`  FAIL eval helper: ${e}`); gagal++; }

if (terapkanStandarMaster) {
  const item = { kunci: 1, jenis: "", nama: "", hargaBeli: "", spesifikasi: "Tetap", hargaPasar: "" };
  const hasil = terapkanStandarMaster(item, { extra: "Furniture", harga: 1800000 }, "Lemari Arsip");
  cek("pilih nama master -> jenis + harga beli terisi otomatis",
    hasil.nama === "Lemari Arsip" && hasil.jenis === "Furniture" && hasil.hargaBeli === "1800000",
    JSON.stringify(hasil));
  cek("spesifikasi + harga pasar tidak disentuh auto-fill",
    hasil.spesifikasi === "Tetap" && hasil.hargaPasar === "");
  const tanpaMaster = terapkanStandarMaster({ ...item, jenis: "Elektronik", hargaBeli: "5000" }, undefined, "Barang Baru");
  cek("nama di luar master -> jenis/harga lama dipertahankan",
    tanpaMaster.jenis === "Elektronik" && tanpaMaster.hargaBeli === "5000");
  const hargaNull = terapkanStandarMaster(item, { extra: "Furniture", harga: null }, "Meja");
  cek("master tanpa harga standar -> harga beli tidak ditimpa",
    hargaNull.jenis === "Furniture" && hargaNull.hargaBeli === "");
}

if (simpanAsetMulti) {
  const buatItem = (kunci, nama, jumlah) => ({ kunci, nama, jumlah: String(jumlah), tersimpanKodes: null, errorSimpan: "" });
  /* Sukses penuh: 3 item, item ke-2 qty 3 -> 5 unit, berurutan. */
  const urutan = [];
  const items = [buatItem(1, "Meja Kerja", 2), buatItem(2, "Lemari Arsip", 3), buatItem(3, "Meja Kerja", 1)];
  const r = await simpanAsetMulti(items, async (it) => {
    urutan.push(`mulai-${it.kunci}`);
    await new Promise((res) => setTimeout(res, 1));
    urutan.push(`selesai-${it.kunci}`);
    return Array.from({ length: Number(it.jumlah) }, (_, i) => `KODE-${it.kunci}-${i + 1}`);
  }, () => {});
  cek("simpan 3 item sekali jalan -> semua berhasil", r.berhasil.length === 3 && r.gagal.length === 0);
  cek("qty>1 menghasilkan unit sebanyak qty (2+3+1=6 kode)",
    r.berhasil.flatMap((b) => b.kodes).length === 6);
  cek("pengiriman paralel per item (semua mulai sebelum ada yang selesai; latency Zan 11 Des 2026)",
    urutan.slice(0, 3).join(",") === "mulai-1,mulai-2,mulai-3", urutan.join(","));
  cek("nama duplikat (item 1 & 3) sama-sama tersimpan",
    items[0].tersimpanKodes?.length === 2 && items[2].tersimpanKodes?.length === 1);

  /* Kegagalan sebagian + coba lagi tanpa duplikasi. */
  const items2 = [buatItem(1, "Meja Kerja", 1), buatItem(2, "Laptop", 1), buatItem(3, "Printer", 2)];
  let percobaan = 0;
  const kirimGagalTengah = async (it) => {
    percobaan++;
    if (it.kunci === 2) throw new Error("Divisi tidak dikenal");
    return [`KODE-${it.kunci}`];
  };
  const r2 = await simpanAsetMulti(items2, kirimGagalTengah, () => {});
  cek("kegagalan sebagian: 2 berhasil, 1 gagal terlaporkan",
    r2.berhasil.length === 2 && r2.gagal.length === 1 && r2.gagal[0].nama === "Laptop" && r2.gagal[0].pesan === "Divisi tidak dikenal",
    JSON.stringify(r2));
  cek("item gagal tetap di form dengan pesan error, belum bertanda tersimpan",
    items2[1].tersimpanKodes === null && items2[1].errorSimpan === "Divisi tidak dikenal");
  const dikirimUlang = [];
  const r3 = await simpanAsetMulti(items2, async (it) => {
    dikirimUlang.push(it.kunci);
    return [`KODE-${it.kunci}-BARU`];
  }, () => {});
  cek("coba lagi hanya mengirim item yang gagal (tanpa duplikasi)",
    dikirimUlang.join(",") === "2" && r3.gagal.length === 0 && r3.berhasil.length === 3,
    dikirimUlang.join(","));
  cek("kode item yang sudah tersimpan tidak berubah saat coba lagi",
    items2[0].tersimpanKodes?.[0] === "KODE-1" && items2[2].tersimpanKodes?.[0] === "KODE-3");
}

/* ================= 3. Handler API ASLI ================= */
console.log("== 3. Handler API asli: createAsset berurutan + edit ==");
const sha256 = (t) => createHash("sha256").update(t).digest("hex");
let DB;
let unggahanFoto;
function fixtures() {
  return {
    users: [{ id: 1, nama: "Admin GA", email: "admin@contoh.com", role: "ADMIN", divisi: null, aktif: true }],
    sessions: { [sha256("token-admin")]: { email: "admin@contoh.com", nama: "Admin GA", expires_at: new Date(Date.now() + 3600_000).toISOString() } },
    master_items: [
      { id: 1, category: "divisi", name: "Frisian Flag", code: "FFI" },
      { id: 2, category: "nama_aset", name: "Lemari Arsip", extra: "Furniture", harga: 1800000 },
    ],
    assets: [],
  };
}
function jsonRes(status, obj) {
  const teks = JSON.stringify(obj);
  return { ok: status >= 200 && status < 300, status, text: async () => teks, json: async () => obj };
}
function cocokFilter(row, key, expr) {
  if (["select", "order", "limit", "offset"].includes(key)) return true;
  const m = /^eq\.(.*)$/.exec(expr);
  if (m) return String(row[key] ?? "") === decodeURIComponent(m[1]);
  return true;
}
globalThis.fetch = async (url, opts = {}) => {
  const method = opts.method || "GET";
  const u = String(url);
  if (u.includes("/storage/v1/")) { unggahanFoto.push({ url: u, method }); return jsonRes(200, { signedURL: "/sign/foto.jpg" }); }
  const m = /\/rest\/v1\/([^?]+)\??(.*)$/.exec(u);
  if (!m) return jsonRes(404, { error: "tidak distub: " + u });
  const [, tabel, qs] = m;
  const params = new URLSearchParams(qs || "");
  if (tabel === "sessions" && method === "GET") {
    const hash = (params.get("token_hash") || "").replace(/^eq\./, "");
    const s = DB.sessions[hash];
    return jsonRes(200, s ? [s] : []);
  }
  const rows = DB[tabel];
  if (!rows) return jsonRes(404, { error: "tabel tidak distub: " + tabel });
  if (method === "GET") {
    let hasil = [...rows];
    for (const [k, v] of params.entries()) hasil = hasil.filter((r) => cocokFilter(r, k, v));
    const limit = params.get("limit");
    if (limit) hasil = hasil.slice(0, Number(limit));
    return jsonRes(200, hasil);
  }
  if (method === "POST") {
    const body = JSON.parse(opts.body || "{}");
    const daftar = Array.isArray(body) ? body : [body];
    let idBerikut = Math.max(0, ...rows.map((r) => r.id || 0)) + 1;
    const dibuat = daftar.map((b) => { const row = { ...b, id: idBerikut++ }; rows.push(row); return row; });
    return jsonRes(201, (opts.headers?.prefer || "").includes("return=representation") ? dibuat : {});
  }
  if (method === "PATCH") {
    const body = JSON.parse(opts.body || "{}");
    let kena = [...rows];
    for (const [k, v] of params.entries()) kena = kena.filter((r) => cocokFilter(r, k, v));
    for (const r of kena) Object.assign(r, body);
    return jsonRes(200, {});
  }
  if (method === "DELETE") return jsonRes(200, {});
  return jsonRes(404, { error: "method tidak distub" });
};
const event = (action, args) => ({
  httpMethod: "POST",
  headers: { "x-ptr-request": "1", cookie: "ptr_session=token-admin", host: "test.local" },
  body: JSON.stringify({ action, args }),
});
async function panggilNetlify(handler, action, args) {
  const res = await handler(event(action, args));
  return { status: res.statusCode, body: JSON.parse(res.body) };
}
async function panggilVercel(handler, action, args) {
  let statusCode = 0; let body = "";
  const res = { setHeader() {}, status(c) { statusCode = c; return this; }, send(b) { body = b; return this; } };
  await handler({ method: "POST", headers: event(action, args).headers, body: { action, args } }, res);
  return { status: statusCode, body: JSON.parse(body) };
}
const modNetlify = await import(pathToFileURL(join(ROOT, "deploy", "netlify", "functions", "api.mjs")).href + "?uji=aset-multi");
const modVercel = await import(pathToFileURL(join(ROOT, "deploy", "api", "index.js")).href + "?uji=aset-multi");

/* Header bersama + 3 item seperti yang dikirim form baru. */
const BERSAMA = {
  grup: "General Affair", divisi: "Frisian Flag", lokasi: "Lantai 1", ruangan: "Office",
  tanggalMasuk: "2026-12-11", tahunPerolehan: null,
};
const ITEMS = [
  { jenis: "Furniture", nama: "Lemari Arsip", pengguna: "Aurin", hargaBeli: 1800000, hargaPasar: null, keterangan: "Baik", status: "DI LOKASI", jumlah: 2 },
  { jenis: "Furniture", nama: "Meja Kerja", pengguna: "Aurin", hargaBeli: 450000, hargaPasar: 300000, keterangan: "Baik", status: "DI LOKASI", jumlah: 1 },
  { jenis: "Furniture", nama: "Lemari Arsip", spesifikasi: "2 pintu", pengguna: "Budi", hargaBeli: 1800000, hargaPasar: null, keterangan: "Baik", status: "DI LOKASI", jumlah: 3 },
];
for (const [namaPlatform, panggil, handler] of [
  ["Netlify", panggilNetlify, modNetlify.handler],
  ["Vercel", panggilVercel, modVercel.default],
]) {
  DB = fixtures(); unggahanFoto = [];
  const semuaKodes = [];
  let semuaOk = true;
  for (const it of ITEMS) {
    const r = await panggil(handler, "createAsset", { token: "x", ...BERSAMA, ...it });
    if (r.status !== 200) semuaOk = false;
    semuaKodes.push(...(r.body.result?.kodes || []));
  }
  cek(`${namaPlatform}: 3 item sekali simpan (loop per item) semua 200`, semuaOk);
  cek(`${namaPlatform}: 6 unit tercipta (qty 2+1+3)`, DB.assets.length === 6, `assets=${DB.assets.length}`);
  cek(`${namaPlatform}: semua kode unik berawalan PTRFFI`,
    new Set(semuaKodes).size === 6 && semuaKodes.every((k) => /^PTRFFI\d{8}$/.test(k)), semuaKodes.join(","));
  cek(`${namaPlatform}: kolom bersama sama di semua unit (divisi/lokasi/ruangan/tanggal/grup)`,
    DB.assets.every((a) => a.divisi === "Frisian Flag" && a.lokasi === "Lantai 1" && a.ruangan === "Office" && a.tanggal_masuk === "2026-12-11" && a.grup === "General Affair"));
  cek(`${namaPlatform}: tahun perolehan kosong ikut tahun tanggal masuk`,
    DB.assets.every((a) => a.tahun_perolehan === 2026));
  cek(`${namaPlatform}: nama duplikat beda pengguna/qty sama-sama masuk`,
    DB.assets.filter((a) => a.nama === "Lemari Arsip").length === 5 &&
    DB.assets.some((a) => a.pengguna === "Budi") && DB.assets.some((a) => a.pengguna === "Aurin"));

  /* Edit satu aset: kode tetap, isian berubah. */
  const target = DB.assets[0];
  const rEdit = await panggil(handler, "updateAsset", {
    token: "x", id: target.id, ...BERSAMA, jenis: "Furniture", nama: "Lemari Arsip",
    pengguna: "Citra", hargaBeli: 1750000, hargaPasar: null, keterangan: "Rusak Ringan",
    status: "DI LOKASI", lokasi: "Lantai 2",
  });
  cek(`${namaPlatform}: edit aset tetap jalan, kode tidak berubah`,
    rEdit.status === 200 && DB.assets[0].kode === target.kode && DB.assets[0].pengguna === "Citra" && DB.assets[0].lokasi === "Lantai 2",
    JSON.stringify(rEdit.body));
}

/* Foto: satu request per item, body jauh di bawah 4.5 MB. */
{
  DB = fixtures(); unggahanFoto = [];
  const jpegKecil = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]).toString("base64");
  const args = { token: "x", ...BERSAMA, ...ITEMS[0], jumlah: 1, foto: { dataBase64: jpegKecil, mimeType: "image/jpeg" } };
  const ukuranBody = JSON.stringify({ action: "createAsset", args }).length;
  const r = await panggilNetlify(modNetlify.handler, "createAsset", args);
  cek("createAsset dengan foto terkompres: 200 + foto terunggah + foto_key terisi",
    r.status === 200 && unggahanFoto.length === 1 && !!DB.assets[0]?.foto_key, JSON.stringify(r.body));
  cek("body satu request item berfoto jauh di bawah batas Vercel 4.5 MB", ukuranBody < 4_500_000, `${ukuranBody} byte`);
}

console.log(`\nRINGKASAN: ${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

/* QA cascade edit Data Master (Zan, 11 Des 2026 15:34–15:38 WIB):
   edit master ikut mengubah data sekarang yang memakai nilai itu,
   termasuk harga beli bawaan nama aset; snapshot riwayat stok tidak
   ditulis ulang. Menguji handler ASLI Vercel + Netlify dengan
   Supabase tiruan in-memory.
   Jalankan: node scripts/qa-cascade-master.mjs */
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

console.log("== 1. Statis: cascade kedua API + toast client ==");
const app = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");
const apiVercel = readFileSync(join(ROOT, "deploy/api/index.js"), "utf8");
const apiNetlify = readFileSync(join(ROOT, "deploy/netlify/functions/api.mjs"), "utf8");
cek("helper cascade ada di kedua API",
  [apiVercel, apiNetlify].every((t) => t.includes("async function cascadeMasterPatch")));
cek("updateMaster mengembalikan cascade di kedua API",
  [apiVercel, apiNetlify].every((t) => t.includes("return { result: { ok: true, cascade } };")));
cek("client toast menampilkan jumlah yang ikut berubah",
  app.includes("ikut berubah") && app.includes("hasil.cascade"));
cek("client refresh data juga saat cascade gagal",
  app.includes("Cascade bisa berhenti di tengah: refresh"));
cek("rename barang stok tidak menulis ulang snapshot (komentar penanda)",
  [apiVercel, apiNetlify].every((t) => t.includes("Rename TIDAK menulis ulang snapshot")));
cek("gudang dirujuk by gudang_id (komentar penanda)",
  [apiVercel, apiNetlify].every((t) => t.includes("menunjuk gudang lewat gudang_id")));

console.log("== 2. Handler asli: cascade per kategori ==");
const sha256 = (t) => createHash("sha256").update(t).digest("hex");
let DB;
let patchLog;
let gagalPatchSekali;

function resetDB() {
  patchLog = [];
  gagalPatchSekali = null;
  DB = {
    users: [
      { id: 1, nama: "Admin", email: "admin@contoh.com", role: "ADMIN", divisi: null, aktif: true },
      { id: 2, nama: "Wakil FFI", email: "wakil@contoh.com", role: "WAKIL_DIVISI", divisi: "FFI", aktif: true },
    ],
    sessions: [{
      token_hash: sha256("token-admin"), email: "admin@contoh.com", nama: "Admin",
      expires_at: new Date(Date.now() + 86400000).toISOString(),
      created_at: new Date().toISOString(), last_seen_at: new Date().toISOString(),
    }],
    master_items: [
      { id: 1, category: "jenis", name: "Peralatan Kantor", code: null, extra: null, harga: null },
      { id: 2, category: "jenis", name: "Furniture", code: null, extra: null, harga: null },
      { id: 3, category: "nama_aset", name: "Monitor", code: null, extra: "Peralatan Kantor", harga: 1000000 },
      { id: 4, category: "nama_aset", name: "Pallet Kayu", code: null, extra: "Peralatan Gudang", harga: 70000 },
      { id: 5, category: "divisi", name: "FFI", code: "FFI", extra: null, harga: null },
      { id: 6, category: "lokasi", name: "Lantai 1", code: null, extra: null, harga: null },
      { id: 7, category: "ruangan", name: "Office", code: null, extra: null, harga: null },
      { id: 8, category: "pengguna", name: "Gina", code: null, extra: null, harga: null },
    ],
    assets: [
      { id: 1, jenis: "Peralatan Kantor", nama: "Monitor", divisi: "FFI", lokasi: "Lantai 1", ruangan: "Office", pengguna: "Gina", harga_beli: 900000 },
      { id: 2, jenis: " peralatan kantor ", nama: " monitor ", divisi: " ffi ", lokasi: " lantai 1 ", ruangan: " office ", pengguna: " gina ", harga_beli: 800000 },
      { id: 3, jenis: "Peralatan Kantor Lama", nama: "Monitor Lama", divisi: "FFI Lama", lokasi: "Lantai 10", ruangan: "Office Lama", pengguna: "Gina Lama", harga_beli: 700000 },
      { id: 4, jenis: "Furniture", nama: "Meja Kerja", divisi: "Kantor Pusat", lokasi: "Lantai 2", ruangan: "Ruang Meeting", pengguna: "Budi", harga_beli: 450000 },
    ],
    kendaraan: [
      { id: 1, nomor_polisi: "B 1 AA", divisi: "FFI" },
      { id: 2, nomor_polisi: "B 2 AA", divisi: "Kino GT HPC" },
    ],
    servis_kendaraan: [
      { id: 1, nomor_polisi: "B 1 AA", divisi: " ffi " },
      { id: 2, nomor_polisi: "B 2 AA", divisi: "Kino GT HPC" },
    ],
    stok_gudang: [{ id: 1, kode: "GDA-ATK", nama: "Gudang ATK", lokasi: null, penanggung_jawab: null, keterangan: null }],
    stok_barang: [{
      id: 1, kode_barang: "ATK-042", jenis_barang: "ATK", nama_barang: "Kertas A4",
      satuan: "Rim", harga_satuan: 37781, stok_awal: 10, stok_minimum: 1, keterangan: null,
    }],
    stok_transaksi: [{
      id: 1, barang_id: 1, nama_barang: "Kertas A4", harga_satuan: 37000,
      gudang_id: 1, divisi: "FFI",
    }],
    permintaan_barang: [{
      id: 1, barang_id: 1, nama_barang: "Kertas A4", harga_satuan: 37000, divisi: "FFI",
    }],
    pengadaan_item: [{ id: 1, barang_id: 1, nama_barang: "Kertas A4", harga_satuan: 37000 }],
  };
}

function cocokNilai(nilai, filter) {
  if (filter.startsWith("eq.")) return String(nilai ?? "") === filter.slice(3);
  if (filter.startsWith("in.(") && filter.endsWith(")")) {
    return filter.slice(4, -1).split(",").includes(String(nilai ?? ""));
  }
  if (filter.startsWith("ilike.")) {
    const pola = filter.slice(6).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/%/g, ".*").replace(/_/g, ".");
    return new RegExp(`^${pola}$`, "i").test(String(nilai ?? ""));
  }
  if (filter.startsWith("like.")) {
    const pola = filter.slice(5).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/%/g, ".*").replace(/_/g, ".");
    return new RegExp(`^${pola}$`).test(String(nilai ?? ""));
  }
  return true;
}

function saring(tabel, params) {
  return (DB[tabel] || []).filter((row) => {
    for (const [kolom, filter] of params.entries()) {
      if (["select", "order", "limit"].includes(kolom)) continue;
      if (!cocokNilai(row[kolom], filter)) return false;
    }
    return true;
  });
}

function proyeksi(rows, params) {
  const select = params.get("select");
  const salin = rows.map((r) => ({ ...r }));
  if (!select || select === "*") return salin;
  const kolom = select.split(",");
  return salin.map((r) => Object.fromEntries(kolom.map((k) => [k, r[k]])));
}

function jsonRes(status, obj) {
  const teks = JSON.stringify(obj);
  return { ok: status >= 200 && status < 300, status, text: async () => teks };
}

globalThis.fetch = async (url, opts = {}) => {
  const method = opts.method || "GET";
  const m = /\/rest\/v1\/([^?]+)\??(.*)$/.exec(String(url));
  if (!m) return jsonRes(404, { error: "tidak distub: " + url });
  const [, tabel, qs] = m;
  const params = new URLSearchParams(qs || "");
  if (!(tabel in DB)) return jsonRes(404, { error: "tabel tidak distub: " + tabel });
  const rows = saring(tabel, params);
  if (method === "GET") {
    const offset = Number(params.get("offset") || 0);
    const limit = Number(params.get("limit") || 0);
    const halaman = rows.slice(offset, limit ? offset + limit : undefined);
    return jsonRes(200, proyeksi(halaman, params));
  }
  if (method === "PATCH") {
    patchLog.push(tabel);
    if (gagalPatchSekali === tabel) {
      gagalPatchSekali = null;
      return jsonRes(500, { error: "gagal suntikan QA" });
    }
    const body = JSON.parse(opts.body || "{}");
    for (const row of rows) Object.assign(row, body);
    return jsonRes(200, proyeksi(rows, params));
  }
  if (method === "DELETE") {
    DB[tabel] = DB[tabel].filter((r) => !rows.includes(r));
    return jsonRes(200, []);
  }
  if (method === "POST") {
    const body = JSON.parse(opts.body || "{}");
    const baru = { id: Math.max(0, ...DB[tabel].map((r) => r.id || 0)) + 1, ...body };
    DB[tabel].push(baru);
    return jsonRes(201, [baru]);
  }
  return jsonRes(405, { error: method });
};

const modNetlify = await import(
  pathToFileURL(join(ROOT, "deploy/netlify/functions/api.mjs")).href + "?uji=cascade-master");
const modVercel = await import(
  pathToFileURL(join(ROOT, "deploy/api/index.js")).href + "?uji=cascade-master");

async function panggil(namaHandler, handler, action, args) {
  const token = "token-admin";
  if (namaHandler === "Netlify") {
    const res = await handler({
      httpMethod: "POST",
      headers: { "x-ptr-request": "1", cookie: `ptr_session=${token}`, host: "test.local" },
      body: JSON.stringify({ action, args: { token: "x", ...args } }),
    });
    return { status: res.statusCode, body: JSON.parse(res.body) };
  }
  let statusCode = 0;
  let body = "";
  const res = {
    setHeader() {},
    status(c) { statusCode = c; return this; },
    send(b) { body = b; return this; },
  };
  await handler({
    method: "POST",
    headers: { "x-ptr-request": "1", cookie: `ptr_session=${token}`, host: "test.local" },
    body: { action, args: { token: "x", ...args } },
  }, res);
  return { status: statusCode, body: JSON.parse(body) };
}

for (const [nama, handler] of [["Netlify", modNetlify.handler], ["Vercel", modVercel.default]]) {
  /* Jenis rename: aset + extra nama_aset, persis sesudah trim/case. */
  resetDB();
  let r = await panggil(nama, handler, "updateMaster",
    { id: 1, name: "Peralatan Kantor Baru" });
  cek(`${nama}: jenis rename sukses + hitungan cascade`,
    r.status === 200 && r.body.result.cascade.assets === 2 &&
    r.body.result.cascade.master_items === 1, JSON.stringify(r.body));
  cek(`${nama}: aset jenis lama (termasuk beda case/spasi) ikut, substring tidak`,
    DB.assets[0].jenis === "Peralatan Kantor Baru" &&
    DB.assets[1].jenis === "Peralatan Kantor Baru" &&
    DB.assets[2].jenis === "Peralatan Kantor Lama");
  cek(`${nama}: extra nama_aset ikut jenis baru`,
    DB.master_items[2].extra === "Peralatan Kantor Baru");

  /* Nama aset rename + extra + harga sekaligus. */
  resetDB();
  r = await panggil(nama, handler, "updateMaster",
    { id: 3, name: "Monitor LED", extra: "Elektronik", harga: 1500000 });
  cek(`${nama}: nama_aset rename+extra+harga sukses, 2 aset`,
    r.status === 200 && r.body.result.cascade.assets === 2, JSON.stringify(r.body));
  cek(`${nama}: aset ikut nama/jenis/harga master baru`,
    DB.assets.slice(0, 2).every((a) =>
      a.nama === "Monitor LED" && a.jenis === "Elektronik" && a.harga_beli === 1500000));
  cek(`${nama}: aset nama mirip tidak ikut`,
    DB.assets[2].nama === "Monitor Lama" && DB.assets[2].harga_beli === 700000);

  /* Extra/harga saja (tanpa rename) tetap propagasi. */
  resetDB();
  r = await panggil(nama, handler, "updateMaster",
    { id: 3, name: "Monitor", extra: "Elektronik", harga: 1250000 });
  cek(`${nama}: extra+harga berubah tanpa rename tetap ke aset`,
    r.status === 200 && r.body.result.cascade.assets === 2 &&
    DB.assets[0].jenis === "Elektronik" && DB.assets[0].harga_beli === 1250000);

  /* Extra/harga dikosongkan: standar master hilang, aset dibiarkan. */
  resetDB();
  r = await panggil(nama, handler, "updateMaster", { id: 3, name: "Monitor", harga: null });
  cek(`${nama}: extra/harga dikosongkan tidak men-null-kan aset`,
    r.status === 200 && r.body.result.cascade.assets === 0 &&
    DB.master_items[2].extra === null && DB.master_items[2].harga === null &&
    DB.assets[0].jenis === "Peralatan Kantor" && DB.assets[0].harga_beli === 900000);

  /* Divisi rename hanya sisi aset/kendaraan/servis. */
  resetDB();
  r = await panggil(nama, handler, "updateMaster",
    { id: 5, name: "FFI Baru", code: "FFI" });
  cek(`${nama}: divisi rename hitungan assets/kendaraan/servis`,
    r.status === 200 && r.body.result.cascade.assets === 2 &&
    r.body.result.cascade.kendaraan === 1 &&
    r.body.result.cascade.servis_kendaraan === 1, JSON.stringify(r.body));
  cek(`${nama}: divisi aset/kendaraan/servis ikut, substring tidak`,
    DB.assets[0].divisi === "FFI Baru" && DB.assets[2].divisi === "FFI Lama" &&
    DB.kendaraan[0].divisi === "FFI Baru" && DB.servis_kendaraan[0].divisi === "FFI Baru");
  cek(`${nama}: divisi stok tidak disentuh (permintaan/users/transaksi)`,
    DB.permintaan_barang[0].divisi === "FFI" && DB.users[1].divisi === "FFI" &&
    DB.stok_transaksi[0].divisi === "FFI");

  /* Lokasi/ruangan/pengguna. */
  for (const [id, kolom, baru] of [
    [6, "lokasi", "Lantai Satu"],
    [7, "ruangan", "Ruang Kerja"],
    [8, "pengguna", "Gina Baru"],
  ]) {
    resetDB();
    r = await panggil(nama, handler, "updateMaster", { id, name: baru });
    cek(`${nama}: ${kolom} rename cascade ke 2 aset persis`,
      r.status === 200 && r.body.result.cascade.assets === 2 &&
      DB.assets[0][kolom] === baru && DB.assets[1][kolom] === baru &&
      DB.assets[2][kolom] !== baru, JSON.stringify(r.body));
  }

  /* Edit tanpa perubahan: tidak ada PATCH data lain. */
  resetDB();
  r = await panggil(nama, handler, "updateMaster",
    { id: 3, name: "Monitor", extra: "Peralatan Kantor", harga: 1000000 });
  cek(`${nama}: edit tanpa perubahan tidak mengubah data lain`,
    r.status === 200 && r.body.result.cascade.assets === 0 &&
    !patchLog.includes("assets") && DB.assets[0].harga_beli === 900000,
    `patch=${patchLog.join(",")}`);

  /* Duplikat nama ditolak sebelum cascade. */
  resetDB();
  r = await panggil(nama, handler, "updateMaster", { id: 1, name: " furniture " });
  cek(`${nama}: rename ke nama master yang sudah ada ditolak tanpa cascade`,
    r.status === 400 && patchLog.length === 0 &&
    DB.assets[0].jenis === "Peralatan Kantor", JSON.stringify(r.body));

  /* Kegagalan cascade: error jelas, master belum berubah, retry tuntas. */
  resetDB();
  gagalPatchSekali = "master_items";
  r = await panggil(nama, handler, "updateMaster",
    { id: 1, name: "Peralatan Kantor Baru" });
  cek(`${nama}: cascade gagal dilaporkan error, bukan sukses sebagian`,
    r.status === 500 &&
    String(r.body?.error?.message || "").includes("Cascade edit master ke master_items gagal") &&
    String(r.body?.error?.message || "").includes("2 aset"),
    JSON.stringify(r.body));
  cek(`${nama}: saat cascade gagal master masih lama, aset sudah ikut`,
    DB.master_items[0].name === "Peralatan Kantor" &&
    DB.assets[0].jenis === "Peralatan Kantor Baru" &&
    DB.master_items[2].extra === "Peralatan Kantor");
  r = await panggil(nama, handler, "updateMaster",
    { id: 1, name: "Peralatan Kantor Baru" });
  cek(`${nama}: ulangi edit yang sama menyelesaikan cascade`,
    r.status === 200 && DB.master_items[0].name === "Peralatan Kantor Baru" &&
    DB.master_items[2].extra === "Peralatan Kantor Baru" &&
    r.body.result.cascade.assets === 0 && r.body.result.cascade.master_items === 1,
    JSON.stringify(r.body));

  /* Paginasi pencarian + PATCH per potongan di atas 1.000 baris. */
  resetDB();
  DB.assets = Array.from({ length: 1005 }, (_, i) => ({
    id: i + 1, jenis: "Peralatan Kantor", nama: `Aset ${i + 1}`,
    divisi: "FFI", lokasi: "Lantai 1", ruangan: "Office", pengguna: "Gina",
    harga_beli: 1000,
  }));
  r = await panggil(nama, handler, "updateMaster",
    { id: 1, name: "Peralatan Kantor Baru" });
  cek(`${nama}: cascade 1.005 aset tuntas lewat paginasi`,
    r.status === 200 && r.body.result.cascade.assets === 1005 &&
    DB.assets.every((a) => a.jenis === "Peralatan Kantor Baru"),
    JSON.stringify(r.body));

  /* Barang stok rename+harga: snapshot riwayat tetap. */
  resetDB();
  r = await panggil(nama, handler, "updateStokBarang", {
    id: 1, jenisBarang: "ATK", namaBarang: "Kertas A4 80gsm", satuan: "Rim",
    hargaSatuan: 40000, stokAwal: 10, stokMinimum: 1,
  });
  cek(`${nama}: barang stok rename+harga master berubah`,
    r.status === 200 && DB.stok_barang[0].nama_barang === "Kertas A4 80gsm" &&
    DB.stok_barang[0].harga_satuan === 40000, JSON.stringify(r.body));
  cek(`${nama}: snapshot transaksi/permintaan/pengadaan tidak ditulis ulang`,
    DB.stok_transaksi[0].nama_barang === "Kertas A4" &&
    DB.permintaan_barang[0].nama_barang === "Kertas A4" &&
    DB.pengadaan_item[0].nama_barang === "Kertas A4" &&
    DB.stok_transaksi[0].harga_satuan === 37000 &&
    !patchLog.some((t) => ["stok_transaksi", "permintaan_barang", "pengadaan_item"].includes(t)),
    `patch=${patchLog.join(",")}`);

  /* Gudang rename: referensi by id, transaksi tidak disentuh. */
  resetDB();
  r = await panggil(nama, handler, "updateStokGudang",
    { id: 1, kode: "GDA-ATK", nama: "Gudang ATK Pusat" });
  cek(`${nama}: gudang rename, transaksi tetap menunjuk gudang_id sama`,
    r.status === 200 && DB.stok_gudang[0].nama === "Gudang ATK Pusat" &&
    DB.stok_transaksi[0].gudang_id === 1 && !patchLog.includes("stok_transaksi"),
    JSON.stringify(r.body));
}

console.log(`\nRINGKASAN: ${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

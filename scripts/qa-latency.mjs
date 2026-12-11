/* QA optimasi latency (Zan, 11 Des 2026): getData wakil ramping,
   signed URL batch, login paralel + rate-limit tetap, createAsset
   bulk, simpan multi-item client paralel, bundle lazy + region sin1.
   Jalankan: node scripts/qa-latency.mjs */
import { createHash, pbkdf2Sync } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(DIR, "..");
process.env.SUPABASE_URL = "https://test.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
process.env.ALLOW_REGISTRATION = "false";

let lolos = 0, gagal = 0;
function cek(nama, ok, info = "") {
  if (ok) { lolos++; console.log(`  OK   ${nama}`); }
  else { gagal++; console.log(`  FAIL ${nama} ${info}`); }
}

console.log("== 1. Statis: region, lazy bundle, staleTime ==");
const vercel = JSON.parse(readFileSync(join(ROOT, "deploy/vercel.json"), "utf8"));
cek("function Vercel di sin1 (dekat Supabase Singapura)",
  JSON.stringify(vercel.regions) === JSON.stringify(["sin1"]));
const app = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");
cek("ExcelJS tidak di-import statis, dimuat saat ekspor",
  !app.includes('import ExcelJS from "exceljs"') && app.includes('await import("exceljs")'));
cek("recharts tidak di-import statis, dimuat lazy + preload",
  !app.includes('from "recharts"') || app.includes('typeof import("recharts")'));
cek("recharts di-preload sesudah login", app.includes("void muatRecharts()"));
const shim = readFileSync(join(ROOT, "deploy/shims/space-sdk-client.ts"), "utf8");
cek("staleTime 30 detik di QueryClient", shim.includes("staleTime: 30_000"));
const build = readFileSync(join(ROOT, "deploy/build.mjs"), "utf8");
cek("esbuild splitting aktif", build.includes("splitting: true"));
for (const f of ["deploy/api/index.js", "deploy/netlify/functions/api.mjs"]) {
  const api = readFileSync(join(ROOT, f), "utf8");
  cek(`${f}: batch signed URL + wakil ramping + create bulk`,
    api.includes("async function fotoSignedUrls") &&
    api.includes("permintaan_barang?divisi=eq.") &&
    api.includes("kodes.map((kode) => assetRow"));
}

console.log("== 2. Handler asli: hitung request ==");
const sha256 = (t) => createHash("sha256").update(t).digest("hex");
const salt = "00".repeat(16);
const hashPw = pbkdf2Sync("Rahasia1!", Buffer.from(salt, "hex"), 100000, 32, "sha256").toString("hex");
const now = new Date().toISOString();
let DB, log;
function resetDB() {
  log = [];
  DB = {
    users: [
      { id: 1, nama: "Admin", email: "admin@contoh.com", password_hash: hashPw, salt, role: "SUPER_ADMIN", divisi: null, aktif: true },
      { id: 2, nama: "Rifa HRGA", email: "hrga@contoh.com", password_hash: hashPw, salt, role: "ADMIN", divisi: null, aktif: true },
      { id: 3, nama: "Wakil UFS", email: "wakil@contoh.com", password_hash: hashPw, salt, role: "WAKIL_DIVISI", divisi: "UFS", aktif: true },
    ],
    sessions: [
      { token_hash: sha256("token-admin"), email: "admin@contoh.com", nama: "Admin", expires_at: new Date(Date.now() + 86400000).toISOString(), created_at: now, last_seen_at: now },
      { token_hash: sha256("token-wakil"), email: "wakil@contoh.com", nama: "Wakil UFS", expires_at: new Date(Date.now() + 86400000).toISOString(), created_at: now, last_seen_at: now },
    ],
    login_attempts: [],
    master_items: [
      { id: 1, category: "jenis", name: "Peralatan Kantor", code: null, extra: null, harga: null },
      { id: 2, category: "divisi", name: "FFI Horeca - Kopo", code: "FFI", extra: null, harga: null },
    ],
    assets: [1, 2, 3].map((i) => ({
      id: i, kode: `PTRFFI1000000${i}`, grup: "General Affair", jenis: "Peralatan Kantor",
      nama: "Monitor", spesifikasi: null, divisi: "FFI Horeca - Kopo", lokasi: null,
      ruangan: null, pengguna: null, harga_beli: 1000000, harga_pasar: null,
      tanggal_masuk: "2026-01-15", tahun_perolehan: 2024, keterangan: "Baik",
      status: "DI LOKASI", catatan: null, foto_key: `foto-${i}.jpg`,
      harga_jual: null, tanggal_jual: null, pembeli: null, created_at: now,
    })),
    kendaraan: [], servis_kendaraan: [], stok_gudang: [],
    stok_barang: [{ id: 1, kode_barang: "ATK-042", jenis_barang: "ATK", nama_barang: "Kertas A4", satuan: "Rim", harga_satuan: 37781, stok_awal: 10, stok_minimum: 1, keterangan: null }],
    stok_transaksi: [],
    permintaan_barang: [
      { id: 1, tanggal: "2026-12-11", divisi: "UFS", pemohon: "Wakil UFS", user_id: 3, barang_id: 1, nama_barang: "Kertas A4", jumlah: 2, satuan: "Rim", harga_satuan: 37781, total: 75562, status: "DIAJUKAN" },
      { id: 2, tanggal: "2026-12-11", divisi: "FFI", pemohon: "Lain", user_id: 2, barang_id: 1, nama_barang: "Kertas A4", jumlah: 1, satuan: "Rim", harga_satuan: 37781, total: 37781, status: "DIAJUKAN" },
    ],
    pengadaan: [{ id: 1, tanggal_pengajuan: "2026-12-01", periode_kebutuhan: "Desember", divisi: "Head Office", pemohon: "Rifa HRGA", status: "DIAJUKAN", keterangan: null, foto_ttd_key: "form.jpg", verifikasi_foto: null, alasan_verifikasi: null }],
    pengadaan_item: [],
  };
}
function jsonRes(status, obj) {
  const teks = JSON.stringify(obj);
  return { ok: status < 300, status, text: async () => teks };
}
globalThis.fetch = async (url, opts = {}) => {
  const method = opts.method || "GET";
  const u = String(url);
  log.push(`${method} ${u}`);
  if (u.includes("/storage/v1/object/sign/foto-aset") && opts.body && JSON.parse(opts.body).paths) {
    return jsonRes(200, JSON.parse(opts.body).paths.map((p) => ({ path: p, signedURL: `/object/sign/foto-aset/${p}?token=abc` })));
  }
  if (u.includes("/storage/v1/object/sign/")) return jsonRes(200, { signedURL: "/object/sign/foto-aset/x.jpg?token=abc" });
  const m = /\/rest\/v1\/([^?]+)\??(.*)$/.exec(u);
  if (!m) return jsonRes(404, { error: "tidak distub" });
  const [, tabel, qs] = m;
  const params = new URLSearchParams(qs || "");
  let rows = [...(DB[tabel] || [])];
  for (const [kolom, filter] of params.entries()) {
    if (["select", "order", "limit", "offset"].includes(kolom)) continue;
    if (filter.startsWith("eq.")) rows = rows.filter((r) => String(r[kolom] ?? "") === filter.slice(3));
    if (filter.startsWith("in.(")) rows = rows.filter((r) => filter.slice(4, -1).split(",").includes(String(r[kolom] ?? "")));
    if (filter.startsWith("gte.")) rows = rows.filter((r) => String(r[kolom] ?? "") >= filter.slice(4));
    if (filter.startsWith("lt.")) rows = rows.filter((r) => String(r[kolom] ?? "") < filter.slice(3));
    if (kolom === "or") rows = rows; // rate-limit: hitung semua gagal terbaru
  }
  if (method === "GET") {
    const limit = Number(params.get("limit") || 0);
    if (limit) rows = rows.slice(0, limit);
    const select = params.get("select");
    if (select && select !== "*") {
      const k = select.split(",");
      rows = rows.map((r) => Object.fromEntries(k.map((c) => [c, r[c]])));
    }
    return jsonRes(200, rows);
  }
  if (method === "POST") {
    const body = JSON.parse(opts.body || "{}");
    const daftar = Array.isArray(body) ? body : [body];
    for (const b of daftar) DB[tabel].push({ id: Math.max(0, ...DB[tabel].map((r) => r.id || 0)) + 1, ...b });
    return jsonRes(201, daftar);
  }
  if (method === "DELETE") { DB[tabel] = DB[tabel].filter((r) => !rows.includes(r)); return jsonRes(200, []); }
  if (method === "PATCH") {
    const body = JSON.parse(opts.body || "{}");
    for (const r of rows) Object.assign(r, body);
    return jsonRes(200, rows);
  }
  return jsonRes(405, {});
};

const modNetlify = await import(pathToFileURL(join(ROOT, "deploy/netlify/functions/api.mjs")).href + "?uji=latency");
const modVercel = await import(pathToFileURL(join(ROOT, "deploy/api/index.js")).href + "?uji=latency");
async function panggil(nama, handler, action, args, token = "token-admin") {
  log = [];
  if (nama === "Netlify") {
    const res = await handler({
      httpMethod: "POST",
      headers: { "x-ptr-request": "1", cookie: `ptr_session=${token}`, host: "test.local", "x-forwarded-for": "1.2.3.4" },
      body: JSON.stringify({ action, args: { token: "x", ...args } }),
    });
    return { status: res.statusCode, body: JSON.parse(res.body), log: [...log] };
  }
  let statusCode = 0, body = "";
  const res = { setHeader() {}, status(c) { statusCode = c; return this; }, send(b) { body = b; return this; } };
  await handler({
    method: "POST",
    headers: { "x-ptr-request": "1", cookie: `ptr_session=${token}`, host: "test.local", "x-real-ip": "1.2.3.4" },
    body: { action, args: { token: "x", ...args } },
  }, res);
  return { status: statusCode, body: JSON.parse(body), log: [...log] };
}

for (const [nama, handler] of [["Netlify", modNetlify.handler], ["Vercel", modVercel.default]]) {
  resetDB();
  let r = await panggil(nama, handler, "getData", {});
  const sign = r.log.filter((l) => l.includes("/storage/v1/object/sign/"));
  cek(`${nama} getData admin: signed URL 4 foto dalam 1 request batch`,
    r.status === 200 && sign.length === 1 &&
    r.body.result.assets.every((a) => a.fotoUrl?.includes("token=abc")) &&
    r.body.result.pengadaan[0].fotoTtdUrl?.includes("token=abc"), JSON.stringify(sign));
  cek(`${nama} getData admin: namaHrga tetap dari akun ADMIN`,
    r.body.result.namaHrga === "Rifa HRGA");
  cek(`${nama} getData admin: users hanya di-query 2x (sesi + daftar)`,
    r.log.filter((l) => l.includes("/users?")).length === 2, JSON.stringify(r.log));

  resetDB();
  r = await panggil(nama, handler, "getData", {}, "token-wakil");
  const terlarang = ["assets?", "kendaraan?", "servis_kendaraan?", "stok_transaksi?", "pengadaan?", "pengadaan_item?", "master_items?"];
  cek(`${nama} getData wakil: tabel admin tidak di-query sama sekali`,
    r.status === 200 && !r.log.some((l) => terlarang.some((t) => l.includes(t))), JSON.stringify(r.log));
  cek(`${nama} getData wakil: permintaan disaring divisi di query + harga kosong`,
    r.log.some((l) => l.includes("permintaan_barang?divisi=eq.UFS")) &&
    r.body.result.permintaan.length === 1 &&
    r.body.result.permintaan[0].hargaSatuan === null &&
    r.body.result.stokBarang[0].hargaSatuan === null &&
    r.body.result.assets.length === 0 && r.body.result.masters.length === 0);

  resetDB();
  r = await panggil(nama, handler, "login", { email: "admin@contoh.com", password: "Rahasia1!" }, "");
  cek(`${nama} login sukses (paralel, sesi terbuat)`,
    r.status === 200 && r.body.result.ok === true && DB.sessions.length === 3);
  resetDB();
  DB.login_attempts = Array.from({ length: 10 }, (_, i) => ({
    id: i + 1, email: "admin@contoh.com", ip_hash: "x", success: false,
    created_at: new Date().toISOString(),
  }));
  r = await panggil(nama, handler, "login", { email: "admin@contoh.com", password: "Rahasia1!" }, "");
  cek(`${nama} login: rate-limit tetap menolak sesudah 10 gagal`, r.status === 429, `status=${r.status}`);

  resetDB();
  r = await panggil(nama, handler, "createAsset", {
    grup: "General Affair", jenis: "Peralatan Kantor", nama: "Monitor",
    divisi: "FFI Horeca - Kopo", hargaBeli: 1000000, tanggalMasuk: "2026-12-11",
    keterangan: "Baik", status: "DI LOKASI", jumlah: 5,
  });
  const postAset = r.log.filter((l) => l.startsWith("POST") && l.includes("/assets"));
  cek(`${nama} createAsset jumlah 5: satu insert massal, 5 kode unik`,
    r.status === 200 && postAset.length === 1 &&
    r.body.result.kodes.length === 5 && new Set(r.body.result.kodes).size === 5 &&
    DB.assets.length === 8, JSON.stringify(r.log));
}

console.log("== 3. Client: simpanAsetMulti paralel ==");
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
  .replace(/: \(item[^)]*\) => Promise<string\[\]>/g, "")
  .replace(/: \(items[^)]*\) => void/g, "")
  .replace(/\): Promise<\{[^}]*\}>/g, ")")
  .replace(/: Promise<HasilSimpanAsetItem \| GagalSimpanAsetItem>/g, "")
  .replace(/\(h\): h is HasilSimpanAsetItem/g, "(h)")
  .replace(/\(h\): h is GagalSimpanAsetItem/g, "(h)");
let simpanAsetMulti = null;
try { simpanAsetMulti = eval(`(async ${bersih(ekstrak(app, "simpanAsetMulti"))})`); } catch { /* di bawah gagal */ }
cek("helper simpanAsetMulti bisa diekstrak", !!simpanAsetMulti);
if (simpanAsetMulti) {
  let aktif = 0, maksAktif = 0;
  const items = [1, 2, 3, 4].map((i) => ({ kunci: i, nama: `Item ${i}` }));
  const r = await simpanAsetMulti(items, async (it) => {
    aktif++; maksAktif = Math.max(maksAktif, aktif);
    await new Promise((res) => setTimeout(res, 30));
    aktif--;
    if (it.kunci === 3) throw new Error("gagal tes");
    return [`KODE${it.kunci}`];
  }, () => {});
  cek("item dikirim paralel (maks bersamaan > 1)", maksAktif > 1, `maks=${maksAktif}`);
  cek("hasil per item utuh + urutan terjaga + gagal terlaporkan",
    r.berhasil.map((b) => b.kunci).join(",") === "1,2,4" &&
    r.gagal.length === 1 && r.gagal[0].kunci === 3);
}

console.log(`\nRINGKASAN: ${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

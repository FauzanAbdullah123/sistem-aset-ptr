/* QA audit log Riwayat Perubahan (Zan, 17 Des 2026): aksi mutasi
   tercatat server-side (siapa/apa/kapan), password tidak ikut,
   listAuditLog hanya Super Admin/Owner, pra-migrasi aksi tetap jalan.
   Jalankan: node scripts/qa-audit-log.mjs */
import { pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
const DIR = dirname(fileURLToPath(import.meta.url));
process.env.SUPABASE_URL = "https://test.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
let lolos = 0, gagal = 0;
const cek = (nama, ok, info = "") => { if (ok) { lolos++; console.log(`  OK   ${nama}`); } else { gagal++; console.log(`  FAIL ${nama} ${info}`); } };
let sesiEmail = "rifa@contoh.com";
let tabelAuditAda = true;
let DB;
function resetDB() {
  DB = {
    users: [
      { id: 1, nama: "Fauzan Abdullah", email: "zan@contoh.com", role: "SUPER_ADMIN", aktif: true },
      { id: 2, nama: "Rifa Alya Yunizar", email: "rifa@contoh.com", role: "ADMIN", aktif: true },
      { id: 3, nama: "Yudha DP", email: "yudha@contoh.com", role: "OWNER", aktif: true },
      { id: 4, nama: "Wakil Kino", email: "wakil@contoh.com", role: "WAKIL_DIVISI", divisi: "Kino GT", aktif: true },
    ],
    stok_barang: [{ id: 1, kode_barang: "ATK-001", jenis_barang: "ATK", nama_barang: "Kertas A4", satuan: "Rim", harga_satuan: 50000, stok_awal: 10, stok_minimum: 5 }],
    stok_transaksi: [], stok_gudang: [{ id: 1, kode: "GDA-ATK", nama: "Gudang ATK" }],
    master_items: [], assets: [], kendaraan: [], servis_kendaraan: [],
    permintaan_barang: [{ id: 7, tanggal: "2026-12-17", divisi: "Kino GT", pemohon: "Wakil", barang_id: 1, nama_barang: "Kertas A4", jumlah: 2, satuan: "Rim", harga_satuan: 50000, total: 100000, status: "MENUNGGU ANALISA" }],
    pengadaan: [], pengadaan_item: [], pengadaan_penerimaan: [], audit_log: [],
  };
}
resetDB();
let idBerikut = 1000;
const jsonRes = (status, obj) => ({ ok: status < 300, status, text: async () => JSON.stringify(obj) });
function saring(rows, params) {
  let hasil = [...rows];
  for (const [k, nilai] of params.entries()) {
    if (["select", "order", "limit", "or"].includes(k)) continue;
    const m = /^(eq|neq|gte|lte)\.(.*)$/.exec(nilai);
    if (!m) continue;
    hasil = hasil.filter((r) => m[1] === "eq" ? String(r[k]) === m[2] : m[1] === "neq" ? String(r[k]) !== m[2] : m[1] === "gte" ? String(r[k]) >= m[2] : String(r[k]) <= m[2]);
  }
  const limit = Number(params.get("limit"));
  return limit > 0 ? hasil.slice(0, limit) : hasil;
}
globalThis.fetch = async (url, opts = {}) => {
  const method = opts.method || "GET";
  const u = new URL(String(url));
  const tabel = u.pathname.replace("/rest/v1/", "");
  if (tabel === "sessions") return jsonRes(200, method === "GET" ? [{ email: sesiEmail, expires_at: new Date(Date.now() + 3600_000).toISOString() }] : {});
  if (tabel === "audit_log" && !tabelAuditAda) return jsonRes(404, { code: "PGRST205" });
  if (!(tabel in DB)) return jsonRes(404, { error: "tabel tidak distub: " + tabel });
  const body = opts.body ? JSON.parse(opts.body) : null;
  if (method === "GET") return jsonRes(200, saring(DB[tabel], u.searchParams));
  if (method === "POST") {
    const dibuat = (Array.isArray(body) ? body : [body]).map((b) => ({ id: idBerikut++, created_at: new Date().toISOString(), ...b }));
    DB[tabel].push(...dibuat);
    return jsonRes(201, dibuat);
  }
  if (method === "PATCH") { for (const r of saring(DB[tabel], u.searchParams)) Object.assign(r, body); return jsonRes(200, {}); }
  if (method === "DELETE") { const t = new Set(saring(DB[tabel], u.searchParams).map((r) => r.id)); DB[tabel] = DB[tabel].filter((r) => !t.has(r.id)); return jsonRes(200, {}); }
  return jsonRes(405, {});
};
const panggilNetlify = async (handler, action, args) => {
  const res = await handler({ httpMethod: "POST", headers: { "x-ptr-request": "1", cookie: "ptr_session=t", host: "test.local" }, body: JSON.stringify({ action, args }) });
  return { status: res.statusCode, body: JSON.parse(res.body) };
};
const panggilVercel = async (handler, action, args) => {
  let status = 0, body = "";
  const res = { setHeader() {}, status(c) { status = c; return this; }, send(b) { body = b; return this; } };
  await handler({ method: "POST", headers: { "x-ptr-request": "1", cookie: "ptr_session=t", host: "test.local" }, body: { action, args } }, res);
  return { status, body: JSON.parse(body) };
};

async function skenario(label, panggil, handler) {
  console.log(`== ${label} ==`);
  resetDB(); tabelAuditAda = true; sesiEmail = "rifa@contoh.com";
  let r = await panggil(handler, "createStokTransaksi", { token: "x", tanggal: "2026-12-17", jenis: "MASUK", barangId: 1, namaBarang: "Kertas A4", jumlah: 5, satuan: "Rim", hargaSatuan: 50000 });
  cek("tambah transaksi 200", r.status === 200, JSON.stringify(r.body));
  cek("audit tambah transaksi tercatat", DB.audit_log.some((a) => a.aksi === "Tambah" && a.entitas === "Transaksi Stok" && a.user_nama === "Rifa Alya Yunizar" && a.user_role === "ADMIN"), JSON.stringify(DB.audit_log));

  r = await panggil(handler, "updatePermintaan", { token: "x", id: 7, tanggal: "2026-12-17", divisi: "Kino GT", pemohon: "Wakil", barangId: 1, namaBarang: "Kertas A4", jumlah: 2, satuan: "Rim", hargaSatuan: 50000, status: "DITOLAK" });
  cek("ubah status permintaan 200", r.status === 200, JSON.stringify(r.body));
  cek("audit status lama→baru", DB.audit_log.some((a) => a.entitas === "Permintaan" && a.ringkasan.includes("MENUNGGU ANALISA → DITOLAK")), JSON.stringify(DB.audit_log.map((a) => a.ringkasan)));

  sesiEmail = "zan@contoh.com";
  r = await panggil(handler, "createPengguna", { token: "x", nama: "Pengguna Tes", email: "tes@contoh.com", password: "Rahasia123!", role: "WAKIL_DIVISI", divisi: "UFS" });
  cek("tambah pengguna 200", r.status === 200, JSON.stringify(r.body));
  cek("audit pengguna tanpa password", DB.audit_log.some((a) => a.entitas === "Pengguna") && !JSON.stringify(DB.audit_log).includes("Rahasia123"), JSON.stringify(DB.audit_log));

  r = await panggil(handler, "listAuditLog", { token: "x" });
  cek("Super Admin bisa baca riwayat", r.status === 200 && r.body.result.riwayat.length >= 3 && r.body.result.tabelAda === true, JSON.stringify(r.body).slice(0, 200));
  r = await panggil(handler, "listAuditLog", { token: "x", entitas: "Permintaan" });
  cek("filter entitas", r.status === 200 && r.body.result.riwayat.every((a) => a.entitas === "Permintaan") && r.body.result.riwayat.length === 1);
  sesiEmail = "yudha@contoh.com";
  r = await panggil(handler, "listAuditLog", { token: "x" });
  cek("Owner bisa baca riwayat", r.status === 200);
  cek("Owner tidak melihat pelaku Super Admin", r.body.result.riwayat.every((a) => a.peran !== "SUPER_ADMIN") && !JSON.stringify(r.body.result.riwayat).includes("Fauzan"), JSON.stringify(r.body.result.riwayat.map((a) => a.pengguna)));
  r = await panggil(handler, "listPengguna", { token: "x" });
  cek("Owner tidak melihat akun Super Admin di daftar pengguna", r.status === 200 && r.body.result.pengguna.every((u) => u.role !== "SUPER_ADMIN"), JSON.stringify(r.body.result?.pengguna?.map((u) => u.nama)));
  sesiEmail = "rifa@contoh.com";
  r = await panggil(handler, "listAuditLog", { token: "x" });
  cek("HRGA ditolak 403", r.status === 403, JSON.stringify(r.body));
  sesiEmail = "wakil@contoh.com";
  r = await panggil(handler, "listAuditLog", { token: "x" });
  cek("Wakil ditolak 403", r.status === 403);

  // pra-migrasi: tabel audit belum ada, aksi tetap jalan
  tabelAuditAda = false; sesiEmail = "rifa@contoh.com";
  r = await panggil(handler, "createStokTransaksi", { token: "x", tanggal: "2026-12-17", jenis: "MASUK", barangId: 1, namaBarang: "Kertas A4", jumlah: 1, satuan: "Rim" });
  cek("pra-migrasi aksi tetap 200", r.status === 200, JSON.stringify(r.body));
  sesiEmail = "zan@contoh.com";
  r = await panggil(handler, "listAuditLog", { token: "x" });
  cek("pra-migrasi tabelAda=false", r.status === 200 && r.body.result.tabelAda === false && r.body.result.riwayat.length === 0);
}
const modNetlify = await import(pathToFileURL(join(DIR, "..", "deploy", "netlify", "functions", "api.mjs")).href + "?uji=audit1");
await skenario("Netlify", panggilNetlify, modNetlify.handler);
const modVercel = await import(pathToFileURL(join(DIR, "..", "deploy", "api", "index.js")).href + "?uji=audit2");
await skenario("Vercel", panggilVercel, modVercel.default);
/* Detail Riwayat Perubahan log manusiawi, bukan JSON (Zan, 17 Des
   2026): field berubah saja, label manusiawi, lama -> baru. */
const appUi = readFileSync(join(DIR, "..", "client", "src", "App.tsx"), "utf8");
cek("detail audit bukan JSON Sebelum/Sesudah", !appUi.includes("JSON.stringify(r.perubahan"));
cek("detail audit log field berubah lama ke baru", appUi.includes("DetailPerubahanAudit") && appUi.includes("kumpulkanPerubahanAudit") && appUi.includes("→"));
cek("label field manusiawi + kunci snake/camel disamakan", appUi.includes("LABEL_FIELD_AUDIT") && appUi.includes("kunciNormAudit"));
console.log(`\nHasil: ${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

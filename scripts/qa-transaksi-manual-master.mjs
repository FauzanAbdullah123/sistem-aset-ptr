/* QA transaksi Keluar Masuk barang manual anti-yatim (Zan, 17 Des 2026).
   Kasus: isi "bawang" (tidak ada di katalog) di barang MASUK dulu
   tersimpan barang_id NULL sehingga tidak muncul di Stok Gudang.
   Sekarang server membuatkan master-nya (atau memakai master nama
   sama case-insensitive) dan transaksi terhubung barang_id itu.
   Menjalankan handler Netlify DAN Vercel asli dengan stub Supabase.
   Jalankan: node scripts/qa-transaksi-manual-master.mjs */
import { pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
process.env.SUPABASE_URL = "https://test.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
process.env.ALLOW_REGISTRATION = "false";

let lolos = 0, gagal = 0;
function cek(nama, ok, info = "") {
  if (ok) { lolos++; console.log(`  OK   ${nama}`); }
  else { gagal++; console.log(`  FAIL ${nama} ${info}`); }
}

let DB;
function resetDB() {
  DB = {
    users: [
      { id: 1, nama: "Fauzan Abdullah", email: "zan@contoh.com", role: "SUPER_ADMIN", divisi: null, aktif: true },
      { id: 2, nama: "Rifa Alya Yunizar", email: "rifa@contoh.com", role: "ADMIN", divisi: null, aktif: true },
    ],
    stok_barang: [
      { id: 1, kode_barang: "ATK-001", jenis_barang: "ATK", nama_barang: "Kertas A4", satuan: "Rim", harga_satuan: 50000, stok_awal: 0, stok_minimum: 5, keterangan: null },
      { id: 2, kode_barang: "AUL-007", jenis_barang: "AUL", nama_barang: "Tisu Wajah", satuan: "Pak", harga_satuan: 12000, stok_awal: 2, stok_minimum: 5, keterangan: null },
    ],
    stok_transaksi: [
      /* Yatim lama seperti data tes Zan: nama bebas, barang_id NULL. */
      { id: 50, tanggal: "2026-12-17", jenis: "MASUK", barang_id: null, nama_barang: "bawang", jumlah: 3, satuan: "Pcs", harga_satuan: null, total: null, supplier: null, gudang_id: 1, divisi: null, dicatat_oleh: "Fauzan Abdullah", permintaan_id: null, keterangan: null },
    ],
    stok_gudang: [{ id: 1, kode: "GDA-ATK", nama: "Gudang ATK" }],
    master_items: [], assets: [], kendaraan: [], servis_kendaraan: [],
    permintaan_barang: [], pengadaan: [], pengadaan_item: [], pengadaan_penerimaan: [],
  };
}
resetDB();
let idBerikut = 1000;

function jsonRes(status, obj) {
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(obj), json: async () => obj };
}
function saring(rows, params) {
  let hasil = [...rows];
  for (const [kunci, nilai] of params.entries()) {
    if (["select", "order", "limit"].includes(kunci)) continue;
    const m = /^(eq|ilike|like)\.(.*)$/.exec(nilai);
    if (!m) continue;
    const [, op, mentah] = m;
    const v = mentah.replace(/^"|"$/g, "");
    hasil = hasil.filter((r) => {
      const sel = r[kunci];
      if (op === "eq") return String(sel) === v;
      if (op === "ilike") return String(sel ?? "").toLowerCase() === v.toLowerCase();
      if (op === "like") return String(sel ?? "").startsWith(v.replace(/[%*]$/, ""));
      return true;
    });
  }
  const limit = Number(params.get("limit"));
  if (limit > 0) hasil = hasil.slice(0, limit);
  return hasil;
}
globalThis.fetch = async (url, opts = {}) => {
  const method = opts.method || "GET";
  const u = new URL(String(url));
  const tabel = u.pathname.replace("/rest/v1/", "");
  if (tabel === "sessions") {
    if (method === "GET") return jsonRes(200, [{ email: "rifa@contoh.com", nama: "Tes", expires_at: new Date(Date.now() + 3600_000).toISOString() }]);
    return jsonRes(200, {});
  }
  if (!(tabel in DB)) return jsonRes(404, { error: "tabel tidak distub: " + tabel });
  const body = opts.body ? JSON.parse(opts.body) : null;
  if (method === "GET") return jsonRes(200, saring(DB[tabel], u.searchParams));
  if (method === "POST") {
    const baris = Array.isArray(body) ? body : [body];
    if (tabel === "stok_barang") {
      for (const b of baris) {
        if (DB[tabel].some((r) => r.nama_barang.toLowerCase() === String(b.nama_barang).toLowerCase() || r.kode_barang === b.kode_barang)) {
          return jsonRes(409, { code: "23505", message: "duplicate key" });
        }
      }
    }
    const dibuat = baris.map((b) => ({ id: idBerikut++, ...b }));
    DB[tabel].push(...dibuat);
    return jsonRes(201, dibuat);
  }
  if (method === "PATCH") {
    for (const r of saring(DB[tabel], u.searchParams)) Object.assign(r, body);
    return jsonRes(200, {});
  }
  if (method === "DELETE") {
    const target = new Set(saring(DB[tabel], u.searchParams).map((r) => r.id));
    DB[tabel] = DB[tabel].filter((r) => !target.has(r.id));
    return jsonRes(200, {});
  }
  return jsonRes(405, {});
};

const event = (action, args) => ({
  httpMethod: "POST",
  headers: { "x-ptr-request": "1", cookie: "ptr_session=token-tes", host: "test.local" },
  body: JSON.stringify({ action, args }),
});
async function panggilNetlify(handler, action, args) {
  const res = await handler(event(action, args));
  return { status: res.statusCode, body: JSON.parse(res.body) };
}
async function panggilVercel(handler, action, args) {
  let statusCode = 0, body = "";
  const res = { setHeader() {}, status(c) { statusCode = c; return this; }, send(b) { body = b; return this; } };
  await handler({ method: "POST", headers: { "x-ptr-request": "1", cookie: "ptr_session=token-tes", host: "test.local" }, body: { action, args } }, res);
  return { status: statusCode, body: JSON.parse(body) };
}

const sisaStok = (barangId) => {
  const b = DB.stok_barang.find((x) => x.id === barangId);
  return (b?.stok_awal ?? 0) + DB.stok_transaksi
    .filter((t) => t.barang_id === barangId)
    .reduce((s, t) => s + (t.jenis === "MASUK" ? t.jumlah : -t.jumlah), 0);
};

async function skenario(label, panggil, handler) {
  console.log(`== ${label} ==`);
  resetDB();
  const buat = (args) => panggil(handler, "createStokTransaksi", { token: "x", tanggal: "2026-12-17", ...args });

  // 1) Manual baru "bawang merah" MASUK -> master tercipta Title Case,
  //    kode AUL berikutnya, transaksi terhubung, sisa = qty masuk.
  let r = await buat({ jenis: "MASUK", barangId: null, namaBarang: "bawang merah", jumlah: 10, satuan: "Kg", hargaSatuan: 30000, total: 300000 });
  cek("manual baru 200", r.status === 200, JSON.stringify(r.body));
  const masterBawang = DB.stok_barang.find((b) => b.nama_barang === "Bawang Merah");
  cek("master Bawang Merah tercipta", !!masterBawang, JSON.stringify(DB.stok_barang));
  cek("kode AUL-008 (lanjut dari AUL-007)", masterBawang?.kode_barang === "AUL-008", masterBawang?.kode_barang);
  cek("jenis default AUL, satuan+harga dari form", masterBawang?.jenis_barang === "AUL" && masterBawang?.satuan === "Kg" && masterBawang?.harga_satuan === 30000);
  const trxBawang = DB.stok_transaksi.find((t) => t.nama_barang === "Bawang Merah");
  cek("transaksi terhubung barang_id master", trxBawang?.barang_id === masterBawang?.id, JSON.stringify(trxBawang));
  cek("sisa stok = qty masuk 10", sisaStok(masterBawang?.id) === 10, String(sisaStok(masterBawang?.id)));
  cek("respons masterBaru=true", r.body.result?.masterBaru === true, JSON.stringify(r.body));

  // 2) Nama sama beda kapital -> pakai master yang ada, tidak duplikat.
  r = await buat({ jenis: "MASUK", barangId: null, namaBarang: "BAWANG MERAH", jumlah: 5, satuan: "Kg", hargaSatuan: 30000, total: 150000 });
  cek("nama sama beda kapital 200", r.status === 200, JSON.stringify(r.body));
  cek("tidak ada master duplikat", DB.stok_barang.filter((b) => b.nama_barang.toLowerCase() === "bawang merah").length === 1);
  cek("sisa stok 15", sisaStok(masterBawang?.id) === 15, String(sisaStok(masterBawang?.id)));

  // 3) Barang katalog tetap normal (barangId dari katalog).
  r = await buat({ jenis: "MASUK", barangId: 1, namaBarang: "Kertas A4", jumlah: 4, satuan: "Rim", hargaSatuan: 50000, total: 200000 });
  cek("katalog 200 + masterBaru=false", r.status === 200 && r.body.result?.masterBaru === false, JSON.stringify(r.body));
  cek("sisa kertas 4", sisaStok(1) === 4, String(sisaStok(1)));

  // 4) Nama katalog tanpa barangId (ketik manual persis) -> master lama.
  r = await buat({ jenis: "KELUAR", barangId: null, namaBarang: "kertas a4", jumlah: 1, satuan: "Rim", divisi: "Kino GT" });
  cek("ketik nama katalog KELUAR 200", r.status === 200, JSON.stringify(r.body));
  cek("tidak duplikat kertas", DB.stok_barang.filter((b) => b.nama_barang.toLowerCase() === "kertas a4").length === 1);
  cek("sisa kertas 3", sisaStok(1) === 3, String(sisaStok(1)));

  // 5) Jenis dipilih untuk master baru dihormati (kode dari jenis itu).
  r = await buat({ jenis: "MASUK", barangId: null, namaBarang: "paracetamol", jenisBarang: "OBT", jumlah: 20, satuan: "Strip", hargaSatuan: 5000, total: 100000 });
  const masterPara = DB.stok_barang.find((b) => b.nama_barang === "Paracetamol");
  cek("jenis OBT dihormati + kode OBT-001", masterPara?.jenis_barang === "OBT" && masterPara?.kode_barang === "OBT-001", JSON.stringify(masterPara));

  // 6) Edit transaksi yatim lama ("bawang" id 50) -> terhubung master.
  r = await panggil(handler, "updateStokTransaksi", { token: "x", id: 50, tanggal: "2026-12-17", jenis: "MASUK", barangId: null, namaBarang: "bawang", jumlah: 3, satuan: "Pcs" });
  cek("edit yatim lama 200", r.status === 200, JSON.stringify(r.body));
  const masterBawangPolos = DB.stok_barang.find((b) => b.nama_barang === "Bawang");
  const trxYatim = DB.stok_transaksi.find((t) => t.id === 50);
  cek("yatim lama terhubung master Bawang", !!masterBawangPolos && trxYatim?.barang_id === masterBawangPolos.id, JSON.stringify(trxYatim));
  cek("sisa Bawang 3", sisaStok(masterBawangPolos?.id) === 3, String(sisaStok(masterBawangPolos?.id)));

  // 7) Tidak ada transaksi yatim tersisa dari jalur create/update.
  cek("nol transaksi barang_id NULL", DB.stok_transaksi.every((t) => t.barang_id != null), JSON.stringify(DB.stok_transaksi.filter((t) => t.barang_id == null)));

  // 8) getData memuat master baru + transaksi terhubung (Stok Gudang).
  r = await panggil(handler, "getData", { token: "x" });
  const stok = r.body.result?.stokBarang ?? [];
  const trx = r.body.result?.stokTransaksi ?? [];
  cek("getData stokBarang memuat Bawang Merah", stok.some((b) => b.namaBarang === "Bawang Merah"), JSON.stringify(stok.map((b) => b.namaBarang)));
  cek("getData transaksi Bawang Merah barangId terisi", trx.some((t) => t.namaBarang === "Bawang Merah" && t.barangId === masterBawang?.id));
}

const modNetlify = await import(pathToFileURL(join(DIR, "..", "deploy", "netlify", "functions", "api.mjs")).href + "?uji=manual1");
await skenario("Netlify", panggilNetlify, modNetlify.handler);
const modVercel = await import(pathToFileURL(join(DIR, "..", "deploy", "api", "index.js")).href + "?uji=manual2");
await skenario("Vercel", panggilVercel, modVercel.default);

console.log(`\nHasil: ${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

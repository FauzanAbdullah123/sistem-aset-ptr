/* QA hapus barang katalog Master Barang/Stok (Zan, 13 Des 2026).
   Menjalankan handler API ASLI (Vercel + Netlify twin) dengan Supabase
   di-stub in-memory:
   - tambah barang uji -> hapus -> benar-benar hilang (hapus ulang 404),
   - barang yang sudah dipakai di transaksi/permintaan/pengadaan
     ditolak 409 dengan pesan jelas dan barisnya tetap ada,
   - Wakil Divisi ditolak 403.
   Jalankan: node scripts/qa-hapus-barang-stok.mjs */
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
process.env.SUPABASE_URL = "https://test.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";

let peran = "ADMIN"; // HRGA
let barang = [];
let riwayat = { stok_transaksi: [], permintaan_barang: [], pengadaan_item: [] };
let nextId = 500;
const deleteCalls = [];

function jsonRes(status, obj) {
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(obj), json: async () => obj };
}

globalThis.fetch = async (url, opts = {}) => {
  const method = opts.method || "GET";
  const u = new URL(String(url));
  const path = u.pathname.replace("/rest/v1/", "");
  const body = opts.body ? JSON.parse(opts.body) : undefined;

  if (path === "sessions") {
    return jsonRes(200, [{
      email: "hrga@contoh.com", nama: "HRGA Tes",
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
      last_seen_at: new Date().toISOString(),
    }]);
  }
  if (path === "users") {
    return jsonRes(200, [{ id: 2, nama: "HRGA Tes", email: "hrga@contoh.com", role: peran, aktif: true }]);
  }
  if (path === "stok_barang") {
    if (method === "POST") {
      const row = { id: nextId++, ...body };
      barang.push(row);
      return jsonRes(200, [row]);
    }
    if (method === "DELETE") {
      deleteCalls.push(u.search);
      const id = Number((u.searchParams.get("id") || "").replace("eq.", ""));
      const idx = barang.findIndex((b) => b.id === id);
      const terhapus = idx >= 0 ? barang.splice(idx, 1) : [];
      return jsonRes(200, terhapus);
    }
    const kodeLike = u.searchParams.get("kode_barang");
    if (kodeLike?.startsWith("like.")) {
      const prefix = kodeLike.slice(5).replace("-*", "");
      return jsonRes(200, barang.filter((b) => b.kode_barang?.startsWith(`${prefix}-`)));
    }
    const namaIlike = u.searchParams.get("nama_barang");
    if (namaIlike?.startsWith("ilike.")) {
      const nama = namaIlike.slice(6).toLowerCase();
      return jsonRes(200, barang.filter((b) => b.nama_barang.toLowerCase() === nama));
    }
    const idEq = u.searchParams.get("id");
    if (idEq?.startsWith("eq.")) {
      const id = Number(idEq.slice(3));
      return jsonRes(200, barang.filter((b) => b.id === id));
    }
    return jsonRes(200, barang);
  }
  if (path in riwayat) {
    const barangId = u.searchParams.get("barang_id");
    if (barangId?.startsWith("eq.")) {
      const id = Number(barangId.slice(3));
      return jsonRes(200, riwayat[path].filter((r) => r.barang_id === id));
    }
    const namaIlike = u.searchParams.get("nama_barang");
    if (namaIlike?.startsWith("ilike.")) {
      const nama = namaIlike.slice(6).replace(/\\([%_\\])/g, "$1").toLowerCase();
      return jsonRes(200, riwayat[path].filter((r) => r.nama_barang.toLowerCase() === nama));
    }
    return jsonRes(200, riwayat[path]);
  }
  return jsonRes(200, []);
};

let lolos = 0, gagal = 0;
function cek(nama, kond, info = "") {
  if (kond) { lolos++; console.log(`  PASS ${nama}`); }
  else { gagal++; console.log(`  FAIL ${nama} ${info}`); }
}

async function panggilNetlify(handler, action, args) {
  const res = await handler({
    httpMethod: "POST",
    headers: { "x-ptr-request": "1", cookie: "ptr_session=token-tes", host: "test.local" },
    body: JSON.stringify({ action, args }),
  });
  return { status: res.statusCode, body: JSON.parse(res.body) };
}
async function panggilVercel(handler, action, args) {
  let status = 0, teks = "";
  const res = {
    setHeader() {},
    status(kode) { status = kode; return this; },
    send(body) { teks = body; return this; },
  };
  await handler({
    method: "POST",
    headers: { "x-ptr-request": "1", cookie: "ptr_session=token-tes", host: "test.local" },
    body: { action, args },
  }, res);
  return { status, body: JSON.parse(teks) };
}

async function skenario(label, panggil) {
  console.log(`== ${label} ==`);
  peran = "ADMIN";
  barang = [{ id: 42, kode_barang: "ATK-042", nama_barang: "Barang Berriwayat" }];
  riwayat = {
    stok_transaksi: [{ id: 1, barang_id: 42, nama_barang: "Barang Berriwayat" }],
    permintaan_barang: [{ id: 2, barang_id: null, nama_barang: "Barang Berriwayat" }],
    pengadaan_item: [{ id: 3, barang_id: 42, nama_barang: "Barang Berriwayat" }],
  };
  deleteCalls.length = 0;

  // Tambah barang uji (belum terpakai) lalu hapus -> hilang.
  const buat = await panggil("createStokBarang", {
    token: "x", jenisBarang: "ATK", namaBarang: "Barang Uji Hapus",
    satuan: "Pcs", hargaSatuan: 1000, stokAwal: 0, stokMinimum: 5,
  });
  const idUji = buat.body.result?.id;
  cek("tambah barang uji 200", buat.status === 200 && idUji > 0, JSON.stringify(buat.body));
  const hapus = await panggil("deleteStokBarang", { token: "x", id: idUji });
  cek("hapus barang belum terpakai 200", hapus.status === 200 && hapus.body.result?.ok === true, JSON.stringify(hapus.body));
  cek("barang uji benar-benar hilang", !barang.some((b) => b.id === idUji));
  const hapusLagi = await panggil("deleteStokBarang", { token: "x", id: idUji });
  cek("hapus ulang barang hilang -> 404 rapi", hapusLagi.status === 404, JSON.stringify(hapusLagi.body));

  // Barang berriwayat -> ditolak 409, tidak ada DELETE, baris tetap ada.
  const tolak = await panggil("deleteStokBarang", { token: "x", id: 42 });
  cek("hapus barang berriwayat -> 409", tolak.status === 409, JSON.stringify(tolak.body));
  cek("pesan menyebut sumber riwayat",
    /sudah dipakai di/.test(tolak.body.error?.message || "")
      && /transaksi stok/.test(tolak.body.error?.message || "")
      && /permintaan divisi/.test(tolak.body.error?.message || "")
      && /pengadaan/.test(tolak.body.error?.message || ""),
    JSON.stringify(tolak.body));
  cek("barang berriwayat tetap ada", barang.some((b) => b.id === 42));
  cek("tidak ada DELETE untuk barang berriwayat",
    !deleteCalls.some((s) => s.includes("id=eq.42")), deleteCalls.join(" | "));

  // Wakil Divisi tidak boleh menghapus.
  peran = "WAKIL_DIVISI";
  const wakil = await panggil("deleteStokBarang", { token: "x", id: 42 });
  cek("Wakil Divisi hapus -> 403", wakil.status === 403, JSON.stringify(wakil.body));
  peran = "ADMIN";
}

const netlify = await import(pathToFileURL(join(DIR, "..", "deploy", "netlify", "functions", "api.mjs")).href);
await skenario("API Netlify (twin)", (a, args) => panggilNetlify(netlify.handler, a, args));
const vercel = await import(pathToFileURL(join(DIR, "..", "deploy", "api", "index.js")).href);
await skenario("API Vercel (live)", (a, args) => panggilVercel(vercel.default, a, args));

console.log(`\nRINGKASAN qa-hapus-barang-stok: lolos=${lolos} gagal=${gagal}`);
process.exit(gagal ? 1 : 0);

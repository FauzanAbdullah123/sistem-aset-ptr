/* QA kode barang per jenis + picker pengadaan + Title Case + register.
   Menjalankan handler Netlify ASLI dengan fetch di-stub (pura-pura Supabase),
   jadi tidak butuh database sungguhan. Pola sama dengan qa-foto-ttd.mjs.
   Jalankan: node scripts/qa-kode-barang.mjs
   Keluar non-zero bila ada cek yang gagal. */
import { readFile } from "node:fs/promises";
import { pbkdf2Sync } from "node:crypto";
import { pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
process.env.SUPABASE_URL = "https://test.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
process.env.ALLOW_REGISTRATION = "false";

function jsonRes(status, obj) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(obj),
    json: async () => obj,
  };
}

/* ---- Data palsu Supabase (diatur per skenario) ---- */
const canned = {
  kodeRows: {},          // prefix -> [{kode_barang}]
  namaDup: [],           // baris untuk cek duplikat nama (ilike)
  masterByName: {},      // nama lowercase -> {id} (ditemukan di master)
  pengadaan: { id: 1, status: "DISETUJUI", foto_ttd_key: null },
  aset: { id: 5, status: "DI LOKASI", keterangan: "Rusak Ringan" },
  user: null,            // baris users?email (null = belum terdaftar)
  barangRows: [],        // getData: stok_barang
  assetRows: [],         // getData: assets
};
let nextId = 1000;
const posts = [];   // {url, body}
const patchs = [];  // {url, body}
const deletes = []; // {url}
const gets = [];    // {url}

globalThis.fetch = async (url, opts = {}) => {
  const method = opts.method || "GET";
  const u = String(url);
  const body = opts.body ? JSON.parse(opts.body) : undefined;
  if (u.includes("/rest/v1/sessions?")) {
    return jsonRes(200, [{ email: "tes@contoh.com", nama: "Tes", expires_at: new Date(Date.now() + 3600_000).toISOString() }]);
  }
  if (u.includes("/rest/v1/login_attempts")) {
    if (method === "GET") return jsonRes(200, []);
    posts.push({ url: u, body });
    return jsonRes(200, {});
  }
  if (u.includes("/rest/v1/users?email=eq.")) {
    return jsonRes(200, canned.user ? [canned.user] : []);
  }
  if (u.includes("/rest/v1/stok_barang?kode_barang=like.")) {
    const m = /like\.([A-Z]+)-\*/.exec(u);
    gets.push({ url: u });
    return jsonRes(200, canned.kodeRows[m?.[1]] || []);
  }
  if (u.includes("/rest/v1/stok_barang?nama_barang=ilike.")) {
    const nama = decodeURIComponent(u.split("ilike.")[1].split("&")[0]).toLowerCase();
    gets.push({ url: u });
    if (canned.masterByName[nama]) return jsonRes(200, [canned.masterByName[nama]]);
    return jsonRes(200, canned.namaDup);
  }
  if (u.includes("/rest/v1/stok_barang?select=*")) {
    return jsonRes(200, canned.barangRows);
  }
  if (u.includes("/rest/v1/assets?id=eq.") && method === "GET") {
    return jsonRes(200, canned.aset ? [canned.aset] : []);
  }
  if (u.includes("/rest/v1/assets?select=*")) {
    return jsonRes(200, canned.assetRows);
  }
  if (u.includes("/rest/v1/pengadaan?id=eq.") && method === "GET") {
    return jsonRes(200, canned.pengadaan ? [canned.pengadaan] : []);
  }
  if (u.includes("/rest/v1/master_items?")) {
    return jsonRes(200, []);
  }
  if (method === "GET") {
    gets.push({ url: u });
    return jsonRes(200, []);
  }
  if (method === "POST") {
    posts.push({ url: u, body });
    if (u.includes("/rest/v1/stok_barang")) { canned.lastStokId = nextId; return jsonRes(200, [{ id: nextId++ }]); }
    if (u.includes("/rest/v1/pengadaan_item")) return jsonRes(200, [{}]);
    if (u.includes("/rest/v1/pengadaan")) return jsonRes(200, [{ id: 77 }]);
    if (u.includes("/rest/v1/assets")) return jsonRes(200, [{}]);
    if (u.includes("/rest/v1/kendaraan")) return jsonRes(200, [{ id: 55 }]);
    if (u.includes("/rest/v1/servis_kendaraan")) return jsonRes(200, [{ id: 66 }]);
    return jsonRes(200, {});
  }
  if (method === "PATCH") {
    patchs.push({ url: u, body });
    return jsonRes(200, {});
  }
  if (method === "DELETE") {
    deletes.push({ url: u });
    return jsonRes(200, {});
  }
  return jsonRes(200, []);
};

let lolos = 0;
let gagal = 0;
function cek(nama, kond, info = "") {
  if (kond) { lolos++; console.log(`  PASS ${nama}`); }
  else { gagal++; console.log(`  FAIL ${nama} ${info}`); }
}
const event = (action, args) => ({
  httpMethod: "POST",
  headers: { "x-ptr-request": "1", cookie: "ptr_session=token-tes", host: "test.local" },
  body: JSON.stringify({ action, args }),
});
async function panggil(handler, action, args) {
  const res = await handler(event(action, args));
  return { status: res.statusCode, body: JSON.parse(res.body) };
}
async function muatApi(tag) {
  const mod = await import(pathToFileURL(join(DIR, "..", "deploy", "netlify", "functions", "api.mjs")).href + `?uji=${tag}`);
  return mod.handler;
}
function resetRekam() { posts.length = 0; patchs.length = 0; deletes.length = 0; gets.length = 0; }
const postKe = (frag) => posts.filter((p) => p.url.includes(frag));
const patchKe = (frag) => patchs.filter((p) => p.url.includes(frag));

/* ================= 1. Kode barang otomatis per jenis ================= */
console.log("== 1. Kode barang otomatis per jenis ==");
{
  const handler = await muatApi("kode");
  canned.kodeRows = { ATK: [{ kode_barang: "ATK-001" }, { kode_barang: "ATK-002" }], AKB: [], OBT: [] };
  canned.namaDup = [];
  resetRekam();
  const r = await panggil(handler, "createStokBarang", { token: "x", kodeBarang: "ATK-999", jenisBarang: "ATK", namaBarang: "Bolpen Baru", satuan: "Pcs", hargaSatuan: 1000, stokAwal: 0, stokMinimum: 1 });
  cek("create ATK -> kode ATK-003", r.status === 200 && r.body.result?.kodeBarang === "ATK-003", JSON.stringify(r.body));
  const b = postKe("/rest/v1/stok_barang")[0]?.body;
  cek("kode kiriman client diabaikan", b?.kode_barang === "ATK-003", JSON.stringify(b));
  cek("jenis tersimpan", b?.jenis_barang === "ATK", JSON.stringify(b));

  resetRekam();
  const r2 = await panggil(handler, "createStokBarang", { token: "x", jenisBarang: "AKB", namaBarang: "Sapu Lantai", satuan: "Pcs" });
  cek("create AKB pertama -> AKB-001", r2.status === 200 && r2.body.result?.kodeBarang === "AKB-001", JSON.stringify(r2.body));

  resetRekam();
  const r3 = await panggil(handler, "createStokBarang", { token: "x", jenisBarang: "ATK", namaBarang: "PALLET KAYU", satuan: "pcs" });
  const b3 = postKe("/rest/v1/stok_barang")[0]?.body;
  cek("nama dinormalisasi Title Case saat simpan", b3?.nama_barang === "Pallet Kayu", JSON.stringify(b3));
  cek("satuan dinormalisasi Title Case", b3?.satuan === "Pcs", JSON.stringify(b3));

  canned.namaDup = [{ id: 5 }];
  const r4 = await panggil(handler, "createStokBarang", { token: "x", jenisBarang: "ATK", namaBarang: "Bolpen Baru" });
  cek("nama duplikat ditolak", r4.status === 400 && /sudah terdaftar/.test(r4.body.error?.message || ""), JSON.stringify(r4.body));
  canned.namaDup = [];
}

/* ============ 2. Jenis + kode dikunci setelah dibuat ============ */
console.log("== 2. Edit barang: jenis + kode dikunci ==");
{
  const handler = await muatApi("kunci");
  canned.namaDup = [];
  resetRekam();
  const r = await panggil(handler, "updateStokBarang", { token: "x", id: 7, kodeBarang: "AKB-999", jenisBarang: "AKB", namaBarang: "BOLPEN BARU", satuan: "Pcs", hargaSatuan: 2000, stokAwal: 0, stokMinimum: 1 });
  const b = patchKe("/rest/v1/stok_barang?id=eq.7")[0]?.body;
  cek("update 200", r.status === 200, JSON.stringify(r.body));
  cek("PATCH tanpa kode_barang", b && !("kode_barang" in b), JSON.stringify(b));
  cek("PATCH tanpa jenis_barang", b && !("jenis_barang" in b), JSON.stringify(b));
  cek("nama tetap dinormalisasi saat edit", b?.nama_barang === "Bolpen Baru", JSON.stringify(b));
}

/* ============ 3. Picker pengadaan: barang_id + manual ============ */
console.log("== 3. Picker pengadaan ==");
const PENGADAAN_DASAR = { token: "x", tanggalPengajuan: "2026-12-01", periodeKebutuhan: "Desember", divisi: "HRGA", pemohon: "Rifa Alya Yunizar" };
{
  const handler = await muatApi("picker");
  canned.masterByName = {};
  canned.kodeRows = { OBT: [] };
  resetRekam();
  const r = await panggil(handler, "createPengadaan", {
    ...PENGADAAN_DASAR,
    items: [
      { namaBarang: "Tolak Angin", barangId: 42, qty: 6, hargaSatuan: 45000 },
      { namaBarang: "Barang Ngarang", barangId: null, qty: 1, hargaSatuan: 10000 },
    ],
  });
  cek("create pengadaan 200", r.status === 200 && r.body.result?.id === 77, JSON.stringify(r.body));
  const items = postKe("/rest/v1/pengadaan_item")[0]?.body;
  cek("item picker: barang_id terisi 42", items?.[0]?.barang_id === 42, JSON.stringify(items));
  cek("item manual: barang_id NULL", items?.[1]?.barang_id === null, JSON.stringify(items));
  cek("item picker: nama tidak diubah (snapshot)", items?.[0]?.nama_barang === "Tolak Angin", JSON.stringify(items));

  // Manual + simpan ke master, nama belum ada -> master baru dibuat.
  resetRekam();
  canned.masterByName = {};
  const r2 = await panggil(handler, "createPengadaan", {
    ...PENGADAAN_DASAR,
    items: [{ namaBarang: "Obat Batuk Baru", simpanKeMaster: true, jenisBarang: "OBT", satuan: "Box", qty: 2, hargaSatuan: 15000 }],
  });
  const masterBaru = postKe("/rest/v1/stok_barang")[0]?.body;
  cek("simpan-ke-master: master baru dibuat kode OBT-001", masterBaru?.kode_barang === "OBT-001" && masterBaru?.jenis_barang === "OBT", JSON.stringify(masterBaru));
  cek("simpan-ke-master: nama dinormalisasi", masterBaru?.nama_barang === "Obat Batuk Baru", JSON.stringify(masterBaru));
  const items2 = postKe("/rest/v1/pengadaan_item")[0]?.body;
  cek("simpan-ke-master: item tertaut ke master baru", items2?.[0]?.barang_id === canned.lastStokId, JSON.stringify(items2));

  // Manual + simpan ke master, nama SUDAH ada -> pakai id yang ada, tanpa POST baru.
  resetRekam();
  canned.masterByName = { "tolak angin": { id: 77 } };
  const r3 = await panggil(handler, "createPengadaan", {
    ...PENGADAAN_DASAR,
    items: [{ namaBarang: "Tolak Angin", simpanKeMaster: true, jenisBarang: "OBT", qty: 1 }],
  });
  cek("nama sudah di master: tidak buat master baru", postKe("/rest/v1/stok_barang").length === 0, JSON.stringify(posts.map((p) => p.url)));
  const items3 = postKe("/rest/v1/pengadaan_item")[0]?.body;
  cek("nama sudah di master: barang_id = id lama (77)", items3?.[0]?.barang_id === 77, JSON.stringify(items3));

  // Simpan ke master tanpa jenis -> ditolak dengan pesan jelas.
  const r4 = await panggil(handler, "createPengadaan", {
    ...PENGADAAN_DASAR,
    items: [{ namaBarang: "Barang Tanpa Jenis", simpanKeMaster: true, qty: 1 }],
  });
  cek("simpan-ke-master tanpa jenis ditolak", r4.status === 400 && /Jenis barang wajib/.test(r4.body.error?.message || ""), JSON.stringify(r4.body));
}

/* ============ 4. Edit pengadaan pertahankan status ============ */
console.log("== 4. Edit pengadaan pertahankan status (regresi 30e9924) ==");
{
  const handler = await muatApi("edit-status");
  canned.pengadaan = { id: 1, status: "DISETUJUI", foto_ttd_key: null };
  canned.masterByName = {};
  resetRekam();
  const r = await panggil(handler, "updatePengadaan", {
    ...PENGADAAN_DASAR, id: 1,
    items: [{ namaBarang: "Tolak Angin", barangId: 42, qty: 3, hargaSatuan: 45000 }],
  });
  const b = patchKe("/rest/v1/pengadaan?id=eq.1")[0]?.body;
  cek("update 200", r.status === 200, JSON.stringify(r.body));
  cek("status tetap DISETUJUI", b?.status === "DISETUJUI", JSON.stringify(b));
  const items = postKe("/rest/v1/pengadaan_item")[0]?.body;
  cek("item edit tetap bawa barang_id", items?.[0]?.barang_id === 42, JSON.stringify(items));
}

/* ============ 5. getData memetakan jenisBarang ============ */
console.log("== 5. getData: jenisBarang terpeta ==");
{
  const handler = await muatApi("getdata");
  canned.barangRows = [{ id: 1, kode_barang: "ATK-001", jenis_barang: "ATK", nama_barang: "Bolpen", satuan: "Pcs", harga_satuan: 1000, stok_awal: 10, stok_minimum: 5, keterangan: "Seed" }];
  canned.assetRows = [
    { id: 1, kode: "PTRKPS00000001", grup: "General Affair", jenis: "Office Equipment", nama: "Meja Kerja", divisi: "FFI", lokasi: null, ruangan: "Ruang Admin", pengguna: "Gina", harga_beli: 100000, harga_pasar: null, tanggal_masuk: "2026-01-05", keterangan: "Baik", status: "DI LOKASI", catatan: null, foto_key: null, created_at: "2026-01-05T00:00:00.000Z" },
    { id: 2, kode: "PTRKPS00000002", grup: "General Affair", jenis: "Office Equipment", nama: "Kursi", divisi: "FFI", lokasi: null, ruangan: "Ruang Admin", pengguna: "Gina", harga_beli: 50000, harga_pasar: null, tanggal_masuk: "2026-01-05", keterangan: "Baik", status: "DI LOKASI", catatan: null, foto_key: null, created_at: "2026-01-05T00:00:00.000Z" },
    { id: 3, kode: "PTRKPS00000003", grup: "General Affair", jenis: "Office Equipment", nama: "Printer", divisi: "FFI", lokasi: null, ruangan: "Ruang Admin", pengguna: "Gina", harga_beli: 200000, harga_pasar: null, tanggal_masuk: "2026-01-05", keterangan: "Rusak Ringan", status: "DI LOKASI", catatan: null, foto_key: null, created_at: "2026-01-05T00:00:00.000Z" },
  ];
  const r = await panggil(handler, "getData", { token: "x" });
  const stok = r.body.result?.stokBarang;
  cek("getData 200", r.status === 200, JSON.stringify(r.body).slice(0, 200));
  cek("stokBarang[0].jenisBarang = ATK", stok?.[0]?.jenisBarang === "ATK", JSON.stringify(stok));
  const stats = r.body.result?.stats;
  cek("statistik kondisiBaik hitung 'Baik' (Title Case)", stats?.kondisiBaik === 2, JSON.stringify(stats));
  cek("statistik kondisiRusak hitung 'Rusak Ringan'", stats?.kondisiRusak === 1, JSON.stringify(stats));
  cek("statistik rusakSiapJual = 1", stats?.rusakSiapJual === 1, JSON.stringify(stats));
}

/* ============ 6. Title Case di kendaraan / servis / aset ============ */
console.log("== 6. Normalisasi Title Case di endpoint lain ==");
{
  const handler = await muatApi("titlecase");
  resetRekam();
  const rk = await panggil(handler, "createKendaraan", { token: "x", nomorPolisi: "B 9787 BXI", merk: "mitsubishi", jenisKendaraan: "BV GRANDMAX", kategori: "Pengiriman", divisi: "KINO MT", kondisi: "BAIK", noRangka: "MHMFE71P1DK045793", noMesin: "4D34TJ07762", noBpkb: "T00981486", noKir: "BD182145" });
  const bk = postKe("/rest/v1/kendaraan")[0]?.body;
  cek("kendaraan 200", rk.status === 200, JSON.stringify(rk.body));
  cek("merk mitsubishi -> Mitsubishi", bk?.merk === "Mitsubishi", JSON.stringify(bk));
  cek("jenis BV GRANDMAX -> BV Grand Max", bk?.jenis_kendaraan === "BV Grand Max", JSON.stringify(bk));
  cek("kondisi BAIK -> Baik", bk?.kondisi === "Baik", JSON.stringify(bk));
  cek("divisi KINO MT -> Kino MT", bk?.divisi === "Kino MT", JSON.stringify(bk));
  cek("plat TIDAK diubah", bk?.nomor_polisi === "B 9787 BXI", JSON.stringify(bk));
  cek("no rangka/mesin/BPKB/KIR TIDAK diubah", bk?.no_rangka === "MHMFE71P1DK045793" && bk?.no_mesin === "4D34TJ07762" && bk?.no_bpkb === "T00981486" && bk?.no_kir === "BD182145", JSON.stringify(bk));

  resetRekam();
  const rs = await panggil(handler, "createServis", { token: "x", nomorPolisi: "D 8154 DN", divisi: "FFI", jenisService: "service rem", item: "ganti oli mesin", satuan: "liter", pic: "Didin" });
  const bs = postKe("/rest/v1/servis_kendaraan")[0]?.body;
  cek("servis 200", rs.status === 200, JSON.stringify(rs.body));
  cek("item ganti oli mesin -> Ganti Oli Mesin", bs?.item === "Ganti Oli Mesin", JSON.stringify(bs));
  cek("jenis service rem -> Service Rem", bs?.jenis_service === "Service Rem", JSON.stringify(bs));
  cek("satuan liter -> Liter", bs?.satuan === "Liter", JSON.stringify(bs));
  cek("plat servis TIDAK diubah", bs?.nomor_polisi === "D 8154 DN", JSON.stringify(bs));

  resetRekam();
  const ra = await panggil(handler, "createAsset", { token: "x", grup: "General Affair", jenis: "Warehouse Equipment", nama: "PALLET KAYU", spesifikasi: "ukuran 120 x 100", divisi: "FFI HORECA - KOPO", ruangan: "Gudang", pengguna: "Pengirman", hargaBeli: 70000, tanggalMasuk: "2026-01-05", keterangan: "BAIK", status: "DI LOKASI", jumlah: 1 });
  const ba = postKe("/rest/v1/assets")[0]?.body;
  cek("aset 200", ra.status === 200, JSON.stringify(ra.body));
  cek("nama PALLET KAYU -> Pallet Kayu", ba?.nama === "Pallet Kayu", JSON.stringify(ba));
  cek("keterangan BAIK -> Baik", ba?.keterangan === "Baik", JSON.stringify(ba));
  cek("divisi FFI HORECA - KOPO -> FFI Horeca - Kopo", ba?.divisi === "FFI Horeca - Kopo", JSON.stringify(ba));
  cek("pengguna Pengirman -> Pengiriman (typo)", ba?.pengguna === "Pengiriman", JSON.stringify(ba));
  cek("spesifikasi ukuran 120 x 100 -> Ukuran 120 x 100", ba?.spesifikasi === "Ukuran 120 x 100", JSON.stringify(ba));
  cek("kode aset tetap format PTR+acak (bukan Title Case)", /^PTR[A-Z]{3}\d{8}$/.test(ba?.kode || ""), JSON.stringify(ba?.kode));
  cek("status DI LOKASI TIDAK diubah", ba?.status === "DI LOKASI", JSON.stringify(ba));
}

/* ============ 7. jualAsset: RUSAK case-insensitive ============ */
console.log("== 7. jualAsset menerima 'Rusak Ringan' (Title Case) ==");
{
  const handler = await muatApi("jual");
  canned.aset = { id: 5, status: "DI LOKASI", keterangan: "Rusak Ringan" };
  resetRekam();
  const r = await panggil(handler, "jualAsset", { token: "x", id: 5, hargaJual: 100000, tanggalJual: "2026-12-11" });
  cek("jual aset Rusak Ringan berhasil", r.status === 200, JSON.stringify(r.body));
  canned.aset = { id: 5, status: "DI LOKASI", keterangan: "Baik" };
  const r2 = await panggil(handler, "jualAsset", { token: "x", id: 5, hargaJual: 100000, tanggalJual: "2026-12-11" });
  cek("jual aset Baik ditolak", r2.status === 400 && /rusak/.test(r2.body.error?.message || ""), JSON.stringify(r2.body));
  canned.aset = { id: 5, status: "DI LOKASI", keterangan: "RUSAK BERAT" };
  const r3 = await panggil(handler, "jualAsset", { token: "x", id: 5, hargaJual: 100000, tanggalJual: "2026-12-11" });
  cek("jual aset RUSAK BERAT (data lama) tetap berhasil", r3.status === 200, JSON.stringify(r3.body));
}

/* ============ 8. Register ditutup / dibuka via env ============ */
console.log("== 8. Register: env false -> 403, env true -> bisa, login tetap jalan ==");
{
  // Env masih false dari awal file.
  const handlerTutup = await muatApi("reg-tutup");
  resetRekam();
  const r = await panggil(handlerTutup, "register", { nama: "Tes Baru", email: "baru@contoh.com", password: "Rahasia1!" });
  cek("register env=false -> 403", r.status === 403, JSON.stringify(r.body));
  cek("register env=false: TIDAK ada user dibuat", postKe("/rest/v1/users").length === 0, JSON.stringify(posts.map((p) => p.url)));

  // Env true -> register jalan (re-import modul supaya env dibaca ulang).
  process.env.ALLOW_REGISTRATION = "true";
  const handlerBuka = await muatApi("reg-buka");
  canned.user = null;
  resetRekam();
  const r2 = await panggil(handlerBuka, "register", { nama: "Tes Baru", email: "baru@contoh.com", password: "Rahasia1!" });
  cek("register env=true -> 200 ok", r2.status === 200 && r2.body.result?.ok === true, JSON.stringify(r2.body));
  cek("register env=true: user dibuat", postKe("/rest/v1/users").length === 1, JSON.stringify(posts.map((p) => p.url)));

  // Login akun yang sudah ada tetap berhasil (di handler env=true).
  const saltHex = "aabbccddeeff00112233445566778899";
  const hashHex = pbkdf2Sync("Password1!", Buffer.from(saltHex, "hex"), 100000, 32, "sha256").toString("hex");
  canned.user = { nama: "Fauzan Abdullah", email: "fauzan@contoh.com", password_hash: hashHex, salt: saltHex };
  const r3 = await panggil(handlerBuka, "login", { email: "fauzan@contoh.com", password: "Password1!" });
  cek("login akun lama berhasil", r3.status === 200 && r3.body.result?.ok === true && r3.body.result?.nama === "Fauzan Abdullah", JSON.stringify(r3.body));
  const r4 = await panggil(handlerBuka, "login", { email: "fauzan@contoh.com", password: "Salah123!" });
  cek("login password salah ditolak", r4.status === 200 && r4.body.result?.ok === false, JSON.stringify(r4.body));
  process.env.ALLOW_REGISTRATION = "false";
}

/* ============ 9. Paritas JS <-> Python (VECTORS) ============ */
console.log("== 9. Paritas titleCaseID (JS) vs title_case (Python) — VECTORS ==");
{
  const handler = await muatApi("paritas");
  const py = await readFile(join(DIR, "normalisasi_titlecase.py"), "utf-8");
  const blok = py.slice(py.indexOf("VECTORS = ["), py.indexOf("\n]\n", py.indexOf("VECTORS = [")));
  const re = /\(\s*"((?:[^"\\]|\\.)*)"\s*,\s*"((?:[^"\\]|\\.)*)"\s*\)/g;
  const vectors = [];
  let m;
  const unesc = (s) => s.replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  while ((m = re.exec(blok)) !== null) vectors.push([unesc(m[1]), unesc(m[2])]);
  console.log(`  ${vectors.length} vektor dari normalisasi_titlecase.py`);
  canned.kodeRows = { ATK: [] };
  canned.namaDup = [];
  let gagalVektor = 0;
  for (const [lama, harap] of vectors) {
    resetRekam();
    const r = await panggil(handler, "createStokBarang", { token: "x", jenisBarang: "ATK", namaBarang: lama, satuan: "Pcs" });
    const dapat = postKe("/rest/v1/stok_barang")[0]?.body?.nama_barang;
    if (r.status !== 200 || dapat !== harap) {
      gagalVektor++;
      console.log(`  FAIL vektor ${JSON.stringify(lama)} -> ${JSON.stringify(dapat)} (harap ${JSON.stringify(harap)}) status=${r.status}`);
    }
  }
  cek(`semua ${vectors.length} vektor paritas JS=Python`, gagalVektor === 0, `${gagalVektor} gagal`);
}

console.log(`\nRINGKASAN qa-kode-barang: lolos=${lolos} gagal=${gagal}`);
process.exit(gagal ? 1 : 0);

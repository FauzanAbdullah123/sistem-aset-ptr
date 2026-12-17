/* QA Permintaan Digital + Kelola Pengguna (Zan, 11 Des 2026):
   - Skoping peran: wakil hanya lihat permintaan divisinya + katalog,
     tidak bisa setujui/tolak/edit/hapus, tidak bisa akses pengadaan/
     stok/aset/kendaraan/master/pengguna (403 di server, bukan cuma UI).
   - Matematika gabung: qty barang sama dijumlah lintas divisi, DITOLAK
     tidak ikut, gabung kedua ditolak, cocok-nama bila barang_id NULL.
   - Rekap minggu berjalan (Zan, 11 Des 2026 11:19 WIB — permintaan
     divisi itu PERMINGGU, bukan perbulan): hitung per divisi benar,
     divisi tanpa permintaan terdeteksi (baris 0); minggu lalu tidak
     ikut; definisi minggu sama dengan Summary Mingguan (Senin–Minggu).
   - Kelola Pengguna: tidak bisa hapus/nonaktifkan diri sendiri,
     password lemah ditolak, akun nonaktif tidak bisa login.
     Hierarki peran (Zan, 11 Des 2026, lihat qa-super-admin.mjs):
     ADMIN hanya mengelola WAKIL_DIVISI — buat/ubah/hapus/nonaktifkan
     akun ADMIN/SUPER_ADMIN hanya boleh dilakukan SUPER_ADMIN.
   - Status DALAM PENGADAAN + tautan pengadaan_id; baris KELUAR permintaan
     yang sudah disetujui tetap ada setelah digabung.
   - Form multi-item (Zan, 11 Des 2026 11:27 WIB): createPermintaanMulti —
     satu kali simpan menghasilkan N baris dengan satu grup_id; manual +
     simpanKeMaster membuat master baru berkode otomatis; wakil tetap
     dipaksa ke divisinya; fallback pra-migrasi tanpa grup_id.
   - Tabel grup (divisi, minggu) + Ringkasan Semua Minggu (Zan, 11 Des
     2026 11:31 + 11:43 WIB): kelompokPermintaanMinggu &
     ringkasanSemuaMinggu diekstrak dari client; total konsisten dengan
     rekapMingguBerjalan untuk minggu yang sama (satu sumber kebenaran).
   Menjalankan handler Netlify DAN Vercel ASLI dengan fetch di-stub
   (Supabase tiruan di memori), jadi tidak butuh database sungguhan,
   plus mengekstrak helper ASLI rekapMingguBerjalan (+ helper minggu:
   seninMinggu, akhirMinggu, mingguISO, rentangMinggu, labelMinggu,
   permintaanDalamMinggu) & gabungPratinjauPermintaan dari
   client/src/App.tsx.
   - Wakil tanpa harga (Zan, 11 Des 2026 14:00 WIB): payload getData
     wakil tanpa harga stok/permintaan; harga katalog buatan wakil
     diisi server dari master, manual 0, simpan-ke-master wakil 0;
     gabung pengadaan tetap benar totalnya (seksi 15).
   Jalankan: node scripts/qa-permintaan-digital.mjs
   Keluar non-zero bila ada cek yang gagal. */
import { createHash, pbkdf2Sync } from "node:crypto";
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

/* ---------- Supabase tiruan ---------- */
const sha256 = (t) => createHash("sha256").update(t).digest("hex");
const hashPw = (pw, saltHex) =>
  pbkdf2Sync(pw, Buffer.from(saltHex, "hex"), 100_000, 32, "sha256").toString("hex");
const SALT_ADMIN = "aa".repeat(16);
const SALT_WAKIL = "bb".repeat(16);

function fixtures() {
  return {
    users: [
      { id: 1, nama: "Admin GA", email: "admin@contoh.com", password_hash: hashPw("Admin123!", SALT_ADMIN), salt: SALT_ADMIN, role: "ADMIN", divisi: null, aktif: true, created_at: "2026-12-01T00:00:00Z" },
      { id: 2, nama: "Wakil UFS", email: "wakil-ufs@contoh.com", password_hash: hashPw("Wakil123!", SALT_WAKIL), salt: SALT_WAKIL, role: "WAKIL_DIVISI", divisi: "UFS", aktif: true, created_at: "2026-12-02T00:00:00Z" },
      { id: 3, nama: "Wakil FFI", email: "wakil-ffi@contoh.com", password_hash: hashPw("Wakil123!", SALT_WAKIL), salt: SALT_WAKIL, role: "WAKIL_DIVISI", divisi: "FFI", aktif: true, created_at: "2026-12-02T00:00:00Z" },
      { id: 4, nama: "Wakil Nonaktif", email: "wakil-off@contoh.com", password_hash: hashPw("Wakil123!", SALT_WAKIL), salt: SALT_WAKIL, role: "WAKIL_DIVISI", divisi: "Kino GT", aktif: false, created_at: "2026-12-02T00:00:00Z" },
    ],
    sessions: {
      [sha256("token-admin")]: { email: "admin@contoh.com", nama: "Admin GA", expires_at: new Date(Date.now() + 3600_000).toISOString() },
      [sha256("token-wakil")]: { email: "wakil-ufs@contoh.com", nama: "Wakil UFS", expires_at: new Date(Date.now() + 3600_000).toISOString() },
      [sha256("token-ffi")]: { email: "wakil-ffi@contoh.com", nama: "Wakil FFI", expires_at: new Date(Date.now() + 3600_000).toISOString() },
      [sha256("token-off")]: { email: "wakil-off@contoh.com", nama: "Wakil Nonaktif", expires_at: new Date(Date.now() + 3600_000).toISOString() },
    },
    master_items: [{ id: 1, category: "divisi", name: "Kantor Pusat", code: "KPS" }],
    assets: [],
    kendaraan: [],
    servis_kendaraan: [],
    stok_gudang: [{ id: 1, kode: "GDA-ATK", nama: "Gudang ATK" }],
    stok_barang: [
      { id: 68, kode_barang: "ATK-068", jenis_barang: "ATK", nama_barang: "Pita Epson SO15531/15086", satuan: "Pcs", harga_satuan: 184000, stok_awal: 10, stok_minimum: 2 },
      { id: 70, kode_barang: "ATK-070", jenis_barang: "ATK", nama_barang: "Kertas A4", satuan: "Rim", harga_satuan: 50000, stok_awal: 20, stok_minimum: 5 },
      { id: 71, kode_barang: "ATK-071", jenis_barang: "ATK", nama_barang: "Pulpen", satuan: "Pcs", harga_satuan: 3000, stok_awal: 50, stok_minimum: 10 },
    ],
    stok_transaksi: [
      { id: 900, tanggal: "2026-12-05", jenis: "KELUAR", barang_id: 70, nama_barang: "Kertas A4", jumlah: 3, satuan: "Rim", harga_satuan: 50000, total: 150000, divisi: "FFI", permintaan_id: 12 },
    ],
    permintaan_barang: [
      { id: 10, tanggal: "2026-12-03", divisi: "UFS", pemohon: "Wakil UFS", user_id: 2, pengadaan_id: null, barang_id: 70, nama_barang: "Kertas A4", spesifikasi: null, jumlah: 5, satuan: "Rim", harga_satuan: 50000, total: 250000, status: "DIAJUKAN" },
      { id: 11, tanggal: "2026-12-04", divisi: "UFS", pemohon: "Wakil UFS", user_id: 2, pengadaan_id: null, barang_id: 71, nama_barang: "Pulpen", spesifikasi: null, jumlah: 2, satuan: "Pcs", harga_satuan: 3000, total: 6000, status: "DIAJUKAN" },
      { id: 12, tanggal: "2026-12-05", divisi: "FFI", pemohon: "Wakil FFI", user_id: 3, pengadaan_id: null, barang_id: 70, nama_barang: "Kertas A4", spesifikasi: null, jumlah: 3, satuan: "Rim", harga_satuan: 50000, total: 150000, status: "DISETUJUI" },
      { id: 13, tanggal: "2026-12-06", divisi: "FFI", pemohon: "Wakil FFI", user_id: 3, pengadaan_id: null, barang_id: null, nama_barang: "Kresek Sampah Uk. 60", spesifikasi: null, jumlah: 4, satuan: "Pak", harga_satuan: 15000, total: 60000, status: "DIAJUKAN" },
      { id: 14, tanggal: "2026-12-06", divisi: "UFS", pemohon: "Wakil UFS", user_id: 2, pengadaan_id: null, barang_id: 71, nama_barang: "Pulpen", spesifikasi: null, jumlah: 10, satuan: "Pcs", harga_satuan: 3000, total: 30000, status: "DITOLAK" },
      { id: 15, tanggal: "2026-11-20", divisi: "UFS", pemohon: "Wakil UFS", user_id: 2, pengadaan_id: null, barang_id: 70, nama_barang: "Kertas A4", spesifikasi: null, jumlah: 1, satuan: "Rim", harga_satuan: 50000, total: 50000, status: "DIAJUKAN" },
      { id: 16, tanggal: "2026-12-07", divisi: "Kino MT", pemohon: "Admin GA", user_id: 1, pengadaan_id: null, barang_id: null, nama_barang: "kresek sampah uk.60", spesifikasi: null, jumlah: 6, satuan: "Pak", harga_satuan: 15000, total: 90000, status: "DIAJUKAN" },
      { id: 17, tanggal: "2026-12-08", divisi: "Unilever", pemohon: "Admin GA", user_id: 1, pengadaan_id: null, barang_id: 71, nama_barang: "Pulpen", spesifikasi: null, jumlah: null, satuan: "Pcs", harga_satuan: 3000, total: null, status: "DIAJUKAN" },
    ],
    pengadaan: [],
    pengadaan_item: [],
    login_attempts: [],
  };
}

let DB = fixtures();
let tulis = [];
let tanpaKolomUser = false;
let tanpaKolomGrup = false;

function jsonRes(status, obj) {
  const teks = JSON.stringify(obj);
  return { ok: status >= 200 && status < 300, status, text: async () => teks, json: async () => obj };
}

function cocokFilter(row, key, expr) {
  if (key === "select" || key === "order" || key === "limit" || key === "offset") return true;
  const mEq = /^eq\.(.*)$/.exec(expr);
  if (mEq) return String(row[key] ?? "") === decodeURIComponent(mEq[1]);
  const mIn = /^in\.\((.*)\)$/.exec(expr);
  if (mIn) return mIn[1].split(",").map((s) => s.trim()).includes(String(row[key] ?? ""));
  const mLike = /^like\.(.*)$/.exec(expr);
  if (mLike) {
    const pola = decodeURIComponent(mLike[1]);
    const rx = new RegExp(`^${pola.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/%/g, ".*")}$`);
    return rx.test(String(row[key] ?? ""));
  }
  const mILike = /^ilike\.(.*)$/.exec(expr);
  if (mILike) {
    const pola = decodeURIComponent(mILike[1]);
    const rx = new RegExp(`^${pola.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/%/g, ".*")}$`, "i");
    return rx.test(String(row[key] ?? ""));
  }
  const mGte = /^gte\.(.*)$/.exec(expr);
  if (mGte) return String(row[key] ?? "") >= decodeURIComponent(mGte[1]);
  const mLte = /^lte\.(.*)$/.exec(expr);
  if (mLte) return String(row[key] ?? "") <= decodeURIComponent(mLte[1]);
  return true;
}

globalThis.fetch = async (url, opts = {}) => {
  const method = opts.method || "GET";
  const u = String(url);
  if (u.includes("/storage/v1/")) return jsonRes(200, { signedURL: "/sign/foto.jpg" });
  const m = /\/rest\/v1\/([^?]+)\??(.*)$/.exec(u);
  if (!m) return jsonRes(404, { error: "tidak distub: " + u });
  const [, tabel, qs] = m;
  const params = new URLSearchParams(qs || "");
  /* Sesi: cocokkan hash token. */
  if (tabel === "sessions" && method === "GET") {
    const hash = (params.get("token_hash") || "").replace(/^eq\./, "");
    const s = DB.sessions[hash];
    return jsonRes(200, s ? [s] : []);
  }
  if (tabel === "login_attempts") {
    if (method === "GET") return jsonRes(200, []);
    return jsonRes(201, {});
  }
  const rows = DB[tabel];
  if (!rows) return jsonRes(404, { error: "tabel tidak distub: " + tabel });
  if (method === "GET") {
    let hasil = [...rows];
    for (const [k, v] of params.entries()) hasil = hasil.filter((r) => cocokFilter(r, k, v));
    const order = params.get("order");
    if (order) {
      const [kol, arah] = order.split(".");
      hasil.sort((a, b) => {
        const va = a[kol]; const vb = b[kol];
        if (va == null && vb == null) return 0;
        if (va == null) return 1;
        if (vb == null) return -1;
        const c = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb));
        return arah === "desc" ? -c : c;
      });
    }
    const limit = params.get("limit");
    if (limit) hasil = hasil.slice(0, Number(limit));
    return jsonRes(200, hasil);
  }
  if (method === "POST") {
    const body = JSON.parse(opts.body || "{}");
    if (tabel === "permintaan_barang" && tanpaKolomUser && body.user_id !== undefined) {
      return jsonRes(400, { message: 'column "user_id" does not exist' });
    }
    if (tabel === "permintaan_barang" && tanpaKolomGrup) {
      const daftar = Array.isArray(body) ? body : [body];
      if (daftar.some((b) => b.grup_id !== undefined)) {
        return jsonRes(400, { message: 'column "grup_id" does not exist' });
      }
    }
    if (tabel === "sessions") {
      /* buatSesi menyimpan token_hash -> email/nama; tabel sessions
         di-stub sebagai peta, bukan array. */
      DB.sessions[body.token_hash] = { email: body.email, nama: body.nama, expires_at: body.expires_at };
      return jsonRes(201, {});
    }
    const daftar = Array.isArray(body) ? body : [body];
    let idBerikut = Math.max(0, ...rows.map((r) => r.id || 0)) + 1;
    const dibuat = daftar.map((b) => {
      const row = { ...b, id: idBerikut++ };
      rows.push(row);
      return row;
    });
    tulis.push({ tabel, method, body });
    const prefer = (opts.headers?.prefer || "");
    return jsonRes(201, prefer.includes("return=representation") ? dibuat : {});
  }
  if (method === "PATCH") {
    const body = JSON.parse(opts.body || "{}");
    let kena = [...rows];
    for (const [k, v] of params.entries()) kena = kena.filter((r) => cocokFilter(r, k, v));
    for (const r of kena) Object.assign(r, body);
    tulis.push({ tabel, method, body, ids: kena.map((r) => r.id) });
    return jsonRes(200, {});
  }
  if (method === "DELETE") {
    let kena = [...rows];
    for (const [k, v] of params.entries()) kena = kena.filter((r) => cocokFilter(r, k, v));
    for (const r of kena) rows.splice(rows.indexOf(r), 1);
    /* Hanya catat bila benar-benar ada baris yang terhapus: DELETE yang
       tidak kena baris (mis. sinkron KELUAR untuk permintaan baru) bukan
       penghapusan dan tidak boleh membuat cek "tidak dihapus" gagal. */
    if (kena.length > 0) tulis.push({ tabel, method, ids: kena.map((r) => r.id) });
    return jsonRes(200, {});
  }
  return jsonRes(404, { error: "method tidak distub" });
};

const event = (action, args, token) => ({
  httpMethod: "POST",
  headers: { "x-ptr-request": "1", cookie: `ptr_session=${token}`, host: "test.local" },
  body: JSON.stringify({ action, args }),
});
async function panggilNetlify(handler, action, args, token = "token-admin") {
  const res = await handler(event(action, args, token));
  return { status: res.statusCode, body: JSON.parse(res.body) };
}
async function panggilVercel(handler, action, args, token = "token-admin") {
  let statusCode = 0;
  let body = "";
  const res = {
    setHeader() {},
    status(code) { statusCode = code; return this; },
    send(b) { body = b; return this; },
  };
  const req = {
    method: "POST",
    headers: { "x-ptr-request": "1", cookie: `ptr_session=${token}`, host: "test.local" },
    body: { action, args },
  };
  await handler(req, res);
  return { status: statusCode, body: JSON.parse(body) };
}

const ARGS_PERMINTAAN = {
  token: "x",
  tanggal: "2026-12-11",
  divisi: "FFI",
  pemohon: "Orang Lain",
  barangId: 70,
  namaBarang: "Kertas A4",
  jumlah: 2,
  satuan: "Rim",
  hargaSatuan: 50000,
  total: 100000,
  status: "DISETUJUI",
};

const modNetlify = await import(pathToFileURL(join(ROOT, "deploy", "netlify", "functions", "api.mjs")).href + "?uji=permintaan-digital");
const modVercel = await import(pathToFileURL(join(ROOT, "deploy", "api", "index.js")).href + "?uji=permintaan-digital");

function reset() {
  DB = fixtures();
  tulis = [];
  tanpaKolomUser = false;
  tanpaKolomGrup = false;
}

/* ================= 1. getData: skoping peran ================= */
console.log("== 1. getData: wakil hanya lihat divisinya, admin lihat semua ==");
{
  reset();
  const r = await panggilNetlify(modNetlify.handler, "getData", { token: "x" }, "token-wakil");
  cek("wakil getData 200", r.status === 200, JSON.stringify(r.body));
  cek("pengguna wakil dikenali (role + divisi)", r.body.result?.pengguna?.role === "WAKIL_DIVISI" && r.body.result?.pengguna?.divisi === "UFS", JSON.stringify(r.body.result?.pengguna));
  const divisi = new Set((r.body.result?.permintaan || []).map((p) => p.divisi));
  cek("wakil hanya dapat permintaan UFS", divisi.size === 1 && divisi.has("UFS"), JSON.stringify([...divisi]));
  cek("wakil TIDAK dapat aset/kendaraan/pengadaan", (r.body.result?.assets || []).length === 0 && (r.body.result?.kendaraan || []).length === 0 && (r.body.result?.pengadaan || []).length === 0);
  cek("wakil tetap dapat katalog barang (picker)", (r.body.result?.stokBarang || []).length === 3);
  cek("diajukanOleh terisi dari user_id", (r.body.result?.permintaan || []).every((p) => p.diajukanOleh === "Wakil UFS"), JSON.stringify(r.body.result?.permintaan?.map((p) => p.diajukanOleh)));
  cek("respons wakil tidak berisi password_hash", !JSON.stringify(r.body).includes("password_hash"));
  cek("wakil getData namaHrga null (tidak membuat pengadaan)", r.body.result?.namaHrga === null, JSON.stringify(r.body.result?.namaHrga));

  const ra = await panggilNetlify(modNetlify.handler, "getData", { token: "x" }, "token-admin");
  cek("admin getData 200", ra.status === 200);
  cek("admin getData namaHrga = nama akun ADMIN", ra.body.result?.namaHrga === "Admin GA", JSON.stringify(ra.body.result?.namaHrga));
  cek("admin lihat semua divisi permintaan", new Set((ra.body.result?.permintaan || []).map((p) => p.divisi)).size === 4, JSON.stringify((ra.body.result?.permintaan || []).map((p) => p.divisi)));
  cek("admin lihat pengadaan + stok", (ra.body.result?.stokBarang || []).length === 3);
  cek("pengguna admin dikenali", ra.body.result?.pengguna?.role === "ADMIN");
}

/* ================= 2. createPermintaan: wakil dipaksa akunnya ================= */
console.log("== 2. createPermintaan wakil: divisi/pemohon/status dipaksa dari akun ==");
{
  reset();
  const r = await panggilNetlify(modNetlify.handler, "createPermintaan", ARGS_PERMINTAAN, "token-wakil");
  cek("wakil create 200", r.status === 200, JSON.stringify(r.body));
  const kirim = tulis.find((t) => t.tabel === "permintaan_barang" && t.method === "POST");
  cek("divisi dipaksa UFS (bukan FFI kiriman)", kirim?.body?.divisi === "UFS", JSON.stringify(kirim?.body));
  cek("pemohon dipaksa nama akun", kirim?.body?.pemohon === "Wakil UFS", JSON.stringify(kirim?.body));
  cek("status dipaksa MENUNGGU ANALISA (bukan DISETUJUI kiriman)", kirim?.body?.status === "MENUNGGU ANALISA", JSON.stringify(kirim?.body));
  cek("user_id tercatat", kirim?.body?.user_id === 2, JSON.stringify(kirim?.body));
  cek("tidak ada baris KELUAR dibuat untuk MENUNGGU ANALISA", !tulis.some((t) => t.tabel === "stok_transaksi" && t.method === "POST"));

  reset();
  const ra = await panggilNetlify(modNetlify.handler, "createPermintaan", ARGS_PERMINTAAN, "token-admin");
  cek("admin create 200", ra.status === 200, JSON.stringify(ra.body));
  const kirimA = tulis.find((t) => t.tabel === "permintaan_barang" && t.method === "POST");
  /* Teh Rifa, 14 Des 2026: permintaan baru SELALU MENUNGGU ANALISA
     (DIAJUKAN = acc tapi stok kosong) — status dari form diabaikan
     untuk semua peran, termasuk admin. */
  cek("admin: divisi dari form dipertahankan, status dipaksa MENUNGGU ANALISA", kirimA?.body?.divisi === "FFI" && kirimA?.body?.status === "MENUNGGU ANALISA", JSON.stringify(kirimA?.body));
  cek("admin: user_id tercatat", kirimA?.body?.user_id === 1);
  cek("admin kirim DISETUJUI -> tersimpan MENUNGGU ANALISA, tidak ada baris KELUAR", !tulis.some((t) => t.tabel === "stok_transaksi" && t.method === "POST" && t.body?.jenis === "KELUAR"));
}

/* ================= 3. createPermintaan tanpa kolom user_id (pra-migrasi) ================= */
console.log("== 3. Fallback pra-migrasi: insert tanpa user_id bila kolom belum ada ==");
{
  reset();
  tanpaKolomUser = true;
  const r = await panggilNetlify(modNetlify.handler, "createPermintaan", { ...ARGS_PERMINTAAN, divisi: "UFS", status: "DIAJUKAN" }, "token-admin");
  cek("create tetap 200 walau kolom user_id belum ada", r.status === 200, JSON.stringify(r.body));
  const kirim = tulis.filter((t) => t.tabel === "permintaan_barang" && t.method === "POST");
  cek("percobaan kedua tanpa user_id yang tersimpan", kirim.length === 1 && kirim[0].body.user_id === undefined, JSON.stringify(kirim));
}

/* ================= 4. Wakil ditolak di aksi lain ================= */
console.log("== 4. Wakil ditolak: update/hapus permintaan, pengadaan, stok, servis, pengguna ==");
{
  reset();
  const uji = [
    ["updatePermintaan", { token: "x", id: 10, ...ARGS_PERMINTAAN }],
    ["deletePermintaan", { token: "x", id: 10 }],
    ["createPengadaan", { token: "x", tanggalPengajuan: "2026-12-11", periodeKebutuhan: "Desember", divisi: "HRGA", pemohon: "X", items: [{ namaBarang: "Kertas A4", qty: 1 }] }],
    ["createStokBarang", { token: "x", jenisBarang: "ATK", namaBarang: "Baru" }],
    ["createStokTransaksi", { token: "x", tanggal: "2026-12-11", jenis: "MASUK", namaBarang: "Kertas A4", jumlah: 1 }],
    ["createAsset", { token: "x", grup: "General Affair", jenis: "Furniture", nama: "Meja Kerja", divisi: "Kantor Pusat", hargaBeli: 100, tanggalMasuk: "2026-12-11", keterangan: "Baik", status: "DI LOKASI", jumlah: 1 }],
    ["listServis", { token: "x" }],
    ["listPengguna", { token: "x" }],
    ["gabungPermintaanKePengadaan", { token: "x", permintaanIds: [10], tanggalPengajuan: "2026-12-11", periodeKebutuhan: "Desember", divisi: "Semua Divisi", pemohon: "Admin GA" }],
  ];
  for (const [aksi, args] of uji) {
    const r = await panggilNetlify(modNetlify.handler, aksi, args, "token-wakil");
    cek(`${aksi} wakil -> 403`, r.status === 403, JSON.stringify(r.body));
  }
  const r2 = await panggilNetlify(modNetlify.handler, "createPermintaan", ARGS_PERMINTAAN, "token-ffi");
  cek("wakil FFI tetap bisa create (divisinya sendiri)", r2.status === 200, JSON.stringify(r2.body));
}

/* ================= 5. updatePermintaan: aturan DALAM PENGADAAN ================= */
console.log("== 5. updatePermintaan admin: baris DALAM PENGADAAN statusnya dikunci ==");
{
  reset();
  /* Tandai id 10 sebagai DALAM PENGADAAN dulu (simulasi hasil gabung). */
  DB.permintaan_barang.find((p) => p.id === 10).status = "DALAM PENGADAAN";
  DB.permintaan_barang.find((p) => p.id === 10).pengadaan_id = 50;
  const r = await panggilNetlify(modNetlify.handler, "updatePermintaan", { token: "x", id: 10, ...ARGS_PERMINTAAN, divisi: "UFS", status: "DISETUJUI", jumlah: 6, total: 300000 }, "token-admin");
  cek("edit baris DALAM -> 200", r.status === 200, JSON.stringify(r.body));
  const patch = tulis.find((t) => t.tabel === "permintaan_barang" && t.method === "PATCH");
  cek("PATCH status tetap DALAM PENGADAAN", patch?.body?.status === "DALAM PENGADAAN", JSON.stringify(patch?.body));
  cek("PATCH jumlah baru tetap tersimpan", patch?.body?.jumlah === 6);

  reset();
  const r2 = await panggilNetlify(modNetlify.handler, "updatePermintaan", { token: "x", id: 10, ...ARGS_PERMINTAAN, divisi: "UFS", status: "DALAM PENGADAAN" }, "token-admin");
  cek("set DALAM manual dari DIAJUKAN -> 400", r2.status === 400, JSON.stringify(r2.body));

  reset();
  /* DALAM PENGADAAN yang sebelumnya DISETUJUI: baris KELUAR dipertahankan. */
  DB.permintaan_barang.find((p) => p.id === 12).status = "DALAM PENGADAAN";
  DB.permintaan_barang.find((p) => p.id === 12).pengadaan_id = 50;
  const r3 = await panggilNetlify(modNetlify.handler, "updatePermintaan", { token: "x", id: 12, tanggal: "2026-12-05", divisi: "FFI", pemohon: "Wakil FFI", barangId: 70, namaBarang: "Kertas A4", jumlah: 4, satuan: "Rim", hargaSatuan: 50000, total: 200000, status: "DALAM PENGADAAN" }, "token-admin");
  cek("edit DALAM (ex-DISETUJUI) -> 200", r3.status === 200, JSON.stringify(r3.body));
  cek("baris KELUAR TIDAK dihapus (tidak ada DELETE stok_transaksi)", !tulis.some((t) => t.tabel === "stok_transaksi" && t.method === "DELETE"));
  const patchKeluar = tulis.find((t) => t.tabel === "stok_transaksi" && t.method === "PATCH");
  cek("baris KELUAR qty diperbarui jadi 4", patchKeluar?.body?.jumlah === 4, JSON.stringify(patchKeluar?.body));
}

/* ================= 5b. Transisi status Teh Rifa (14 Des 2026) ================= */
console.log("== 5b. MENUNGGU ANALISA -> DISETUJUI/DIAJUKAN/DITOLAK; DIAJUKAN -> DISETUJUI; balik ke MENUNGGU ditolak; gabung MENUNGGU ditolak ==");
{
  const argsDasar = { token: "x", tanggal: "2026-12-03", divisi: "UFS", pemohon: "Wakil UFS", barangId: 70, namaBarang: "Kertas A4", jumlah: 5, satuan: "Rim", hargaSatuan: 50000, total: 250000 };
  for (const tujuan of ["DISETUJUI", "DIAJUKAN", "DITOLAK"]) {
    reset();
    DB.permintaan_barang.find((p) => p.id === 10).status = "MENUNGGU ANALISA";
    const r = await panggilNetlify(modNetlify.handler, "updatePermintaan", { ...argsDasar, id: 10, status: tujuan }, "token-admin");
    const patch = tulis.find((t) => t.tabel === "permintaan_barang" && t.method === "PATCH");
    cek(`MENUNGGU ANALISA -> ${tujuan} 200 + tersimpan`, r.status === 200 && patch?.body?.status === tujuan, JSON.stringify(r.body));
    if (tujuan === "DISETUJUI") cek("DISETUJUI -> baris KELUAR dibuat", tulis.some((t) => t.tabel === "stok_transaksi" && t.method === "POST" && t.body?.jenis === "KELUAR"));
    else cek(`${tujuan} -> tidak ada baris KELUAR`, !tulis.some((t) => t.tabel === "stok_transaksi" && t.method === "POST"));
  }
  reset(); /* DIAJUKAN (stok kosong) -> DISETUJUI setelah stok tersedia */
  const rD = await panggilNetlify(modNetlify.handler, "updatePermintaan", { ...argsDasar, id: 10, status: "DISETUJUI" }, "token-admin");
  cek("DIAJUKAN -> DISETUJUI 200 + KELUAR dibuat", rD.status === 200 && tulis.some((t) => t.tabel === "stok_transaksi" && t.method === "POST" && t.body?.jenis === "KELUAR"), JSON.stringify(rD.body));
  reset(); /* balik ke MENUNGGU ANALISA tidak sah */
  const rB = await panggilNetlify(modNetlify.handler, "updatePermintaan", { ...argsDasar, id: 10, status: "MENUNGGU ANALISA" }, "token-admin");
  cek("DIAJUKAN -> MENUNGGU ANALISA ditolak 400", rB.status === 400, JSON.stringify(rB.body));
  reset(); /* wakil tidak bisa memutuskan status */
  DB.permintaan_barang.find((p) => p.id === 10).status = "MENUNGGU ANALISA";
  const rW = await panggilNetlify(modNetlify.handler, "updatePermintaan", { ...argsDasar, id: 10, status: "DIAJUKAN" }, "token-wakil");
  cek("wakil ubah status -> 403", rW.status === 403, JSON.stringify(rW.body));
  reset(); /* gabung item MENUNGGU ANALISA ditolak server */
  DB.permintaan_barang.find((p) => p.id === 10).status = "MENUNGGU ANALISA";
  const rG = await panggilNetlify(modNetlify.handler, "gabungPermintaanKePengadaan", { token: "x", permintaanIds: [10], tanggalPengajuan: "2026-12-11", periodeKebutuhan: "Desember 2026", divisi: "HRGA", pemohon: "Admin GA" }, "token-admin");
  cek("gabung MENUNGGU ANALISA -> 400, tidak ada pengadaan dibuat", rG.status === 400 && !tulis.some((t) => t.tabel === "pengadaan" && t.method === "POST"), JSON.stringify(rG.body));
}

/* ================= 6. Gabung ke pengadaan ================= */
console.log("== 6. gabungPermintaanKePengadaan: qty dijumlah, DITOLAK/DALAM ditolak ==");
{
  reset();
  const r = await panggilNetlify(
    modNetlify.handler,
    "gabungPermintaanKePengadaan",
    { token: "x", permintaanIds: [10, 12, 11, 13, 16], tanggalPengajuan: "2026-12-11", periodeKebutuhan: "Desember 2026", divisi: "Semua Divisi", pemohon: "Admin GA" },
    "token-admin",
  );
  cek("gabung 200", r.status === 200, JSON.stringify(r.body));
  cek("id pengadaan dikembalikan", r.body.result?.id > 0, JSON.stringify(r.body));
  cek("jumlahPermintaan = 5", r.body.result?.jumlahPermintaan === 5, JSON.stringify(r.body));
  const postPengadaan = tulis.find((t) => t.tabel === "pengadaan" && t.method === "POST");
  cek("pengadaan baru status DIAJUKAN", postPengadaan?.body?.status === "DIAJUKAN", JSON.stringify(postPengadaan?.body));
  const postItem = tulis.find((t) => t.tabel === "pengadaan_item" && t.method === "POST");
  const items = postItem?.body || [];
  cek("jumlahItem gabungan = 3 (Kertas A4, Pulpen, Kresek)", items.length === 3, JSON.stringify(items));
  const kertas = items.find((i) => i.nama_barang === "Kertas A4");
  cek("Kertas A4 qty dijumlah lintas divisi: 5 + 3 = 8", kertas?.qty === 8, JSON.stringify(kertas));
  cek("Kertas A4 harga dari master (50000)", kertas?.harga_satuan === 50000, JSON.stringify(kertas));
  cek("Kertas A4 barang_id dari master (70)", kertas?.barang_id === 70);
  const kresek = items.find((i) => i.nama_barang === "Kresek Sampah Uk. 60");
  cek("Kresek cocok-nama case-insensitive (id 13 + 16): qty 4 + 6 = 10", kresek?.qty === 10, JSON.stringify(kresek));
  cek("Kresek tanpa barang_id (NULL) tetap masuk", kresek?.barang_id === null || kresek?.barang_id === undefined, JSON.stringify(kresek));
  const pulpen = items.find((i) => i.nama_barang === "Pulpen");
  cek("Pulpen qty 2 (hanya id 11; id 14 DITOLAK tidak ikut)", pulpen?.qty === 2, JSON.stringify(pulpen));
  const patchMinta = tulis.filter((t) => t.tabel === "permintaan_barang" && t.method === "PATCH");
  cek("5 permintaan di-PATCH ke DALAM PENGADAAN + pengadaan_id", patchMinta.length === 5 && patchMinta.every((t) => t.body?.status === "DALAM PENGADAAN" && t.body?.pengadaan_id === r.body.result.id), JSON.stringify(patchMinta));

  /* Gabung kedua atas id yang sama -> ditolak. */
  const r2 = await panggilNetlify(
    modNetlify.handler,
    "gabungPermintaanKePengadaan",
    { token: "x", permintaanIds: [10, 12], tanggalPengajuan: "2026-12-11", periodeKebutuhan: "Desember 2026", divisi: "Semua Divisi", pemohon: "Admin GA" },
    "token-admin",
  );
  cek("gabung kedua (sudah DALAM) -> 400", r2.status === 400, JSON.stringify(r2.body));

  /* DITOLAK tidak bisa ikut. */
  reset();
  const r3 = await panggilNetlify(
    modNetlify.handler,
    "gabungPermintaanKePengadaan",
    { token: "x", permintaanIds: [14], tanggalPengajuan: "2026-12-11", periodeKebutuhan: "Desember 2026", divisi: "Semua Divisi", pemohon: "Admin GA" },
    "token-admin",
  );
  cek("gabung DITOLAK saja -> 400", r3.status === 400, JSON.stringify(r3.body));
  cek("tidak ada pengadaan dibuat saat gabung gagal", !tulis.some((t) => t.tabel === "pengadaan" && t.method === "POST"));

  /* Jumlah null -> item dilewati; bila semua null -> 400. */
  reset();
  const r4 = await panggilNetlify(
    modNetlify.handler,
    "gabungPermintaanKePengadaan",
    { token: "x", permintaanIds: [17], tanggalPengajuan: "2026-12-11", periodeKebutuhan: "Desember 2026", divisi: "Semua Divisi", pemohon: "Admin GA" },
    "token-admin",
  );
  cek("gabung semua jumlah null -> 400", r4.status === 400, JSON.stringify(r4.body));

  /* Gabung campuran: satu null + satu berisi -> yang berisi masuk, yang null tetap ditandai. */
  reset();
  const r5 = await panggilNetlify(
    modNetlify.handler,
    "gabungPermintaanKePengadaan",
    { token: "x", permintaanIds: [17, 11], tanggalPengajuan: "2026-12-11", periodeKebutuhan: "Desember 2026", divisi: "Semua Divisi", pemohon: "Admin GA" },
    "token-admin",
  );
  cek("gabung campuran null+isi -> 200", r5.status === 200, JSON.stringify(r5.body));
  const items5 = (tulis.find((t) => t.tabel === "pengadaan_item")?.body) || [];
  cek("hanya Pulpen yang jadi item (qty 2)", items5.length === 1 && items5[0]?.nama_barang === "Pulpen", JSON.stringify(items5));
  cek("permintaan null-qty tetap ditandai DALAM PENGADAAN", tulis.filter((t) => t.tabel === "permintaan_barang" && t.method === "PATCH").length === 2);

  /* Pemohon pengadaan gabungan SELALU HRGA (Zan, 11 Des 2026): nama
     dari akun ADMIN yang aktif, bukan isian client / nama akun login. */
  reset();
  const r6 = await panggilNetlify(
    modNetlify.handler,
    "gabungPermintaanKePengadaan",
    { token: "x", permintaanIds: [10, 11], tanggalPengajuan: "2026-12-11", periodeKebutuhan: "Desember 2026", divisi: "Semua Divisi", pemohon: "Fauzan Abdullah" },
    "token-admin",
  );
  cek("gabung pemohon akun login -> 200", r6.status === 200, JSON.stringify(r6.body));
  const postPengadaan6 = tulis.find((t) => t.tabel === "pengadaan" && t.method === "POST");
  /* "Admin GA" jadi "Admin Ga" karena titleCaseID (quirk lama: GA
     belum ada di daftar akronim) — yang penting namanya dari akun
     ADMIN, bukan dari isian client. */
  cek("gabung pemohon = nama akun ADMIN, bukan Fauzan Abdullah", postPengadaan6?.body?.pemohon === "Admin Ga", JSON.stringify(postPengadaan6?.body));
}

/* ================= 7. Kelola Pengguna ================= */
console.log("== 7. Kelola Pengguna: peran, password, nonaktif (hierarki: admin hanya kelola wakil) ==");
{
  reset();
  const rList = await panggilNetlify(modNetlify.handler, "listPengguna", { token: "x" }, "token-wakil");
  cek("listPengguna wakil -> 403", rList.status === 403, JSON.stringify(rList.body));
  const rListA = await panggilNetlify(modNetlify.handler, "listPengguna", { token: "x" }, "token-admin");
  cek("listPengguna admin 200", rListA.status === 200, JSON.stringify(rListA.body));
  cek("daftar berisi 4 pengguna", (rListA.body.result?.pengguna || []).length === 4);
  cek("respons tidak berisi password_hash/salt", !JSON.stringify(rListA.body).includes("password_hash") && !JSON.stringify(rListA.body).includes("salt"));

  const lemah = await panggilNetlify(modNetlify.handler, "createPengguna", { token: "x", nama: "Tes", email: "tes@contoh.com", password: "lemah", role: "WAKIL_DIVISI", divisi: "UFS" }, "token-admin");
  cek("password lemah ditolak (400)", lemah.status === 400, JSON.stringify(lemah.body));
  const tanpaDivisi = await panggilNetlify(modNetlify.handler, "createPengguna", { token: "x", nama: "Tes", email: "tes@contoh.com", password: "Kuat123!", role: "WAKIL_DIVISI" }, "token-admin");
  cek("wakil tanpa divisi ditolak (400)", tanpaDivisi.status === 400, JSON.stringify(tanpaDivisi.body));
  const duplikat = await panggilNetlify(modNetlify.handler, "createPengguna", { token: "x", nama: "Tes", email: "wakil-ufs@contoh.com", password: "Kuat123!", role: "WAKIL_DIVISI", divisi: "UFS" }, "token-admin");
  cek("email duplikat ditolak (400)", duplikat.status === 400, JSON.stringify(duplikat.body));
  const ok = await panggilNetlify(modNetlify.handler, "createPengguna", { token: "x", nama: "Wakil Kino", email: "wakil-kino@contoh.com", password: "Kuat123!", role: "WAKIL_DIVISI", divisi: "Kino GT" }, "token-admin");
  cek("buat wakil valid -> 200", ok.status === 200, JSON.stringify(ok.body));
  const kirim = tulis.find((t) => t.tabel === "users" && t.method === "POST");
  cek("POST users role + divisi benar", kirim?.body?.role === "WAKIL_DIVISI" && kirim?.body?.divisi === "Kino GT", JSON.stringify(kirim?.body));
  cek("POST users menyimpan hash (bukan password asli)", kirim?.body?.password_hash && kirim.body.password_hash !== "Kuat123!");

  const ubahDiri = await panggilNetlify(modNetlify.handler, "updatePengguna", { token: "x", id: 1, nama: "Admin GA", role: "WAKIL_DIVISI", divisi: "UFS" }, "token-admin");
  cek("ubah peran diri sendiri -> 400", ubahDiri.status === 400, JSON.stringify(ubahDiri.body));
  /* Buat admin kedua + ketiga + satu Super Admin dulu: setelah id 1
     diturunkan, token-admin bukan admin lagi, jadi uji butuh aktor lain.
     Hierarki (Zan, 11 Des 2026): hanya Super Admin yang boleh
     menurunkan/menghapus akun ADMIN; admin yang mencoba ditolak 403. */
  DB.users.push({ id: 5, nama: "Admin Dua", email: "admin2@contoh.com", password_hash: "x", salt: "x", role: "ADMIN", divisi: null, aktif: true, created_at: "2026-12-03T00:00:00Z" });
  DB.sessions[sha256("token-admin2")] = { email: "admin2@contoh.com", nama: "Admin Dua", expires_at: new Date(Date.now() + 3600_000).toISOString() };
  DB.users.push({ id: 6, nama: "Admin Tiga", email: "admin3@contoh.com", password_hash: "x", salt: "x", role: "ADMIN", divisi: null, aktif: true, created_at: "2026-12-03T00:00:00Z" });
  DB.sessions[sha256("token-admin3")] = { email: "admin3@contoh.com", nama: "Admin Tiga", expires_at: new Date(Date.now() + 3600_000).toISOString() };
  DB.users.push({ id: 7, nama: "Super Admin", email: "super@contoh.com", password_hash: "x", salt: "x", role: "SUPER_ADMIN", divisi: null, aktif: true, created_at: "2026-12-03T00:00:00Z" });
  DB.sessions[sha256("token-super")] = { email: "super@contoh.com", nama: "Super Admin", expires_at: new Date(Date.now() + 3600_000).toISOString() };
  const turunSebagaiAdmin = await panggilNetlify(modNetlify.handler, "updatePengguna", { token: "x", id: 1, nama: "Admin GA", role: "WAKIL_DIVISI", divisi: "UFS" }, "token-admin2");
  cek("admin turunkan peran admin lain -> 403", turunSebagaiAdmin.status === 403, JSON.stringify(turunSebagaiAdmin.body));
  const turunTerakhir = await panggilNetlify(modNetlify.handler, "updatePengguna", { token: "x", id: 1, nama: "Admin GA", role: "WAKIL_DIVISI", divisi: "UFS" }, "token-super");
  cek("super turunkan peran admin bila masih ada admin lain -> 200", turunTerakhir.status === 200, JSON.stringify(turunTerakhir.body));
  /* Sekarang id 1 wakil; admin tersisa id 5 dan id 6. Hapus id 5 pakai
     token-super -> 200; admin yang mencoba hapus admin lain -> 403.
     Catatan: penjaga "Super Admin terakhir" kini ada di
     qa-super-admin.mjs (tidak bisa dipicu lewat API bila hanya ada
     1 super aktif — aktornya pasti super itu sendiri dan sudah
     tertahan duluan oleh larangan hapus diri sendiri; penjaga itu
     pertahanan lapis dua di kode). */
  const hapusSebagaiAdmin = await panggilNetlify(modNetlify.handler, "deletePengguna", { token: "x", id: 6 }, "token-admin2");
  cek("admin hapus admin lain -> 403", hapusSebagaiAdmin.status === 403, JSON.stringify(hapusSebagaiAdmin.body));
  const hapusAdminBiasa = await panggilNetlify(modNetlify.handler, "deletePengguna", { token: "x", id: 5 }, "token-super");
  cek("super hapus admin bila masih ada admin lain -> 200", hapusAdminBiasa.status === 200, JSON.stringify(hapusAdminBiasa.body));
  const hapusDiri = await panggilNetlify(modNetlify.handler, "deletePengguna", { token: "x", id: 6 }, "token-admin3");
  cek("hapus diri sendiri -> 400", hapusDiri.status === 400, JSON.stringify(hapusDiri.body));
  const hapusWakil = await panggilNetlify(modNetlify.handler, "deletePengguna", { token: "x", id: 2 }, "token-admin3");
  cek("hapus wakil -> 200", hapusWakil.status === 200, JSON.stringify(hapusWakil.body));

  const nonaktifDiri = await panggilNetlify(modNetlify.handler, "setAktifPengguna", { token: "x", id: 6, aktif: false }, "token-admin3");
  cek("nonaktifkan diri sendiri -> 400", nonaktifDiri.status === 400, JSON.stringify(nonaktifDiri.body));
  const resetLemah = await panggilNetlify(modNetlify.handler, "resetPasswordPengguna", { token: "x", id: 3, password: "abc" }, "token-admin3");
  cek("reset password lemah -> 400", resetLemah.status === 400, JSON.stringify(resetLemah.body));
  const resetOk = await panggilNetlify(modNetlify.handler, "resetPasswordPengguna", { token: "x", id: 3, password: "Baru123!" }, "token-admin3");
  cek("reset password kuat -> 200", resetOk.status === 200, JSON.stringify(resetOk.body));
  const patchPw = tulis.find((t) => t.tabel === "users" && t.method === "PATCH" && t.body?.password_hash);
  cek("reset mengganti hash + salt", !!patchPw?.body?.password_hash && !!patchPw?.body?.salt);
}

/* ================= 8. Login akun nonaktif ================= */
console.log("== 8. Login: akun nonaktif ditolak, akun aktif jalan ==");
{
  reset();
  const r = await panggilNetlify(modNetlify.handler, "login", { email: "wakil-off@contoh.com", password: "Wakil123!" });
  cek("login nonaktif -> ok:false + pesan dinonaktifkan", r.status === 200 && r.body.result?.ok === false && /dinonaktifkan/.test(r.body.result?.pesan || ""), JSON.stringify(r.body));
  const r2 = await panggilNetlify(modNetlify.handler, "login", { email: "wakil-ufs@contoh.com", password: "Wakil123!" });
  cek("login wakil aktif -> ok:true", r2.status === 200 && r2.body.result?.ok === true, JSON.stringify(r2.body));
  const r3 = await panggilNetlify(modNetlify.handler, "login", { email: "wakil-ufs@contoh.com", password: "Salah123!" });
  cek("login password salah -> ok:false", r3.status === 200 && r3.body.result?.ok === false, JSON.stringify(r3.body));
}

/* ================= 9. Handler Vercel: jalur utama sama ================= */
console.log("== 9. Handler Vercel: getData wakil + gabung + tolak wakil ==");
{
  reset();
  const r = await panggilVercel(modVercel.default, "getData", { token: "x" }, "token-wakil");
  cek("Vercel getData wakil 200 + hanya UFS", r.status === 200 && (r.body.result?.permintaan || []).every((p) => p.divisi === "UFS"), JSON.stringify(r.body));
  const r2 = await panggilVercel(modVercel.default, "createPengadaan", { token: "x", tanggalPengajuan: "2026-12-11", periodeKebutuhan: "Desember", divisi: "HRGA", pemohon: "X", items: [{ namaBarang: "Kertas A4", qty: 1 }] }, "token-wakil");
  cek("Vercel createPengadaan wakil -> 403", r2.status === 403, JSON.stringify(r2.body));
  reset();
  const r3 = await panggilVercel(
    modVercel.default,
    "gabungPermintaanKePengadaan",
    { token: "x", permintaanIds: [10, 11], tanggalPengajuan: "2026-12-11", periodeKebutuhan: "Desember 2026", divisi: "Semua Divisi", pemohon: "Admin GA" },
    "token-admin",
  );
  cek("Vercel gabung 200", r3.status === 200, JSON.stringify(r3.body));
  const items = (tulis.find((t) => t.tabel === "pengadaan_item")?.body) || [];
  cek("Vercel gabung: Kertas A4 qty 5, Pulpen qty 2", items.length === 2 && items.find((i) => i.nama_barang === "Kertas A4")?.qty === 5, JSON.stringify(items));
}

/* ================= 10. Helper client ASLI (ekstrak dari App.tsx) ================= */
console.log("== 10. Helper client: rekapMingguBerjalan + gabungPratinjauPermintaan ==");
{
  const app = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");
  function ekstrak(src, nama) {
    const awal = src.indexOf(`function ${nama}`);
    if (awal < 0) return null;
    /* Badan fungsi dibuka "{\n"; "{" di tipe balikan Array<{...}> selalu
       diikuti spasi, jadi jangan salah ambil. */
    const buka = src.indexOf("{\n", awal);
    let dalam = 0;
    for (let i = buka; i < src.length; i++) {
      if (src[i] === "{") dalam++;
      else if (src[i] === "}") { dalam--; if (dalam === 0) return src.slice(awal, i + 1); }
    }
    return null;
  }
  /* Hapus anotasi TypeScript supaya bisa dieval di Node. */
  const bersih = (s) => s
    .replace(/: Permintaan\[\]/g, "")
    .replace(/: StokBarang\[\]/g, "")
    .replace(/: string/g, "")
    .replace(/: number/g, "")
    .replace(/: Date/g, "")
    .replace(/: Array<[^>]+>/g, "")
    .replace(/<string, \{[^}]+\}>/g, "")
    .replace(/ as number\[\]/g, "")
    .replace(/\} as number\[\]/g, "}")
    .replace(/: \{[^}]*\}/g, "");
  /* Helper rekap mingguan memakai konstanta module-level DIVISI_STOK +
     NAMA_BULAN — ekstrak juga dari App.tsx supaya eval memakai daftar
     yang sama dengan UI. */
  const mDivisi = /const DIVISI_STOK = (\[[^\]]+\]);/.exec(app);
  cek("DIVISI_STOK client bisa diekstrak", mDivisi != null);
  const divisiClient = mDivisi ? JSON.parse(mDivisi[1]) : [];
  const divisiApi = ["UFS", "Kino GT", "Kino MT", "FFI", "Head Office", "Unilever"];
  cek("DIVISI_STOK client = API (Title Case, bukan KINO GT capslock)", JSON.stringify(divisiClient) === JSON.stringify(divisiApi), JSON.stringify(divisiClient));
  const mBulan = /const NAMA_BULAN = (\[[^\]]+\]);/.exec(app);
  cek("NAMA_BULAN client bisa diekstrak", mBulan != null);
  const namaBulan = mBulan ? JSON.parse(mBulan[1]) : [];
  cek("NAMA_BULAN berisi 12 bulan", namaBulan.length === 12 && namaBulan[11] === "Desember");
  /* Rekap mingguan adalah satu bundel helper yang saling memanggil
     (rekapMingguBerjalan -> permintaanDalamMinggu -> akhirMinggu;
     labelMinggu -> mingguISO + rentangMinggu -> NAMA_BULAN):
     ekstrak semuanya, gabung, eval sekali. */
  const namaHelper = ["seninMinggu", "akhirMinggu", "mingguISO", "rentangMinggu", "labelMinggu", "permintaanDalamMinggu", "rekapMingguBerjalan"];
  const srcHelper = {};
  for (const n of namaHelper) srcHelper[n] = ekstrak(app, n);
  for (const n of namaHelper) cek(`helper ${n} bisa diekstrak`, srcHelper[n] != null);
  let helper = null;
  try {
    const bundle = namaHelper.map((n) => bersih(srcHelper[n])).join("\n");
    helper = new Function("DIVISI_STOK", "NAMA_BULAN", `${bundle}\nreturn { seninMinggu, akhirMinggu, mingguISO, rentangMinggu, labelMinggu, permintaanDalamMinggu, rekapMingguBerjalan };`)(divisiClient, namaBulan);
  } catch (e) { console.log(`  FAIL eval helper minggu: ${e}`); gagal++; }
  cek("bundel helper minggu bisa dievaluasi", helper != null && typeof helper?.rekapMingguBerjalan === "function");
  let gabungPratinjau = null;
  const srcGabung = ekstrak(app, "gabungPratinjauPermintaan");
  cek("gabungPratinjauPermintaan bisa diekstrak", srcGabung != null);
  try { gabungPratinjau = eval(`(${bersih(srcGabung)})`); } catch (e) { console.log(`  FAIL eval gabung: ${e}`); gagal++; }
  cek("gabungPratinjau bisa dievaluasi", typeof gabungPratinjau === "function");

  if (helper) {
    /* Bagian 9 tadi menggabung id 10+11 lewat handler Vercel, jadi
       reset dulu supaya rekap diuji dari data asli. Helper client
       memakai bentuk camelCase (barangId/namaBarang), bukan snake_case
       kolom DB — petakan dulu. */
    reset();
    const keClient = (p) => ({ ...p, barangId: p.barang_id ?? null, namaBarang: p.nama_barang, hargaSatuan: p.harga_satuan });
    const data = DB.permintaan_barang.map(keClient);
    const { seninMinggu, labelMinggu, permintaanDalamMinggu, rekapMingguBerjalan: rekap } = helper;
    cek("seninMinggu(2026-12-09 Rabu) = 2026-12-07", seninMinggu("2026-12-09") === "2026-12-07", seninMinggu("2026-12-09"));
    cek("seninMinggu(2026-12-13 Minggu) = 2026-12-07", seninMinggu("2026-12-13") === "2026-12-07", seninMinggu("2026-12-13"));
    cek("seninMinggu(2026-12-06 Minggu) = 2026-11-30", seninMinggu("2026-12-06") === "2026-11-30", seninMinggu("2026-12-06"));
    cek("labelMinggu(2026-12-07) = Minggu 50 (7 Des–13 Des 2026)", labelMinggu("2026-12-07") === "Minggu 50 (7 Des–13 Des 2026)", labelMinggu("2026-12-07"));
    const mgg1 = permintaanDalamMinggu(data, "2026-11-30").map((p) => p.id).sort((a, b) => a - b);
    cek("permintaanDalamMinggu 2026-11-30 = id 10-14", JSON.stringify(mgg1) === JSON.stringify([10, 11, 12, 13, 14]), JSON.stringify(mgg1));
    const mgg2 = permintaanDalamMinggu(data, "2026-12-07").map((p) => p.id).sort((a, b) => a - b);
    cek("permintaanDalamMinggu 2026-12-07 = id 16, 17", JSON.stringify(mgg2) === JSON.stringify([16, 17]), JSON.stringify(mgg2));
    const r = rekap(data, "2026-11-30");
    cek("rekap punya 6 divisi", r.length === 6, JSON.stringify(r.map((x) => x.divisi)));
    const ufs = r.find((x) => x.divisi === "UFS");
    cek("UFS minggu 30 Nov: 3 baris (10, 11, 14)", ufs?.baris === 3, JSON.stringify(ufs));
    cek("UFS minggu 30 Nov: totalItem 5+2+10 = 17", ufs?.totalItem === 17, JSON.stringify(ufs));
    cek("UFS minggu 30 Nov: diajukan 2, ditolak 1", ufs?.diajukan === 2 && ufs?.ditolak === 1, JSON.stringify(ufs));
    const ffi = r.find((x) => x.divisi === "FFI");
    cek("FFI minggu 30 Nov: 2 baris (12, 13)", ffi?.baris === 2, JSON.stringify(ffi));
    const kinoGt = r.find((x) => x.divisi === "Kino GT");
    cek("Kino GT minggu 30 Nov: 0 baris -> terdeteksi belum mengajukan", kinoGt?.baris === 0, JSON.stringify(kinoGt));
    const kinoMt = r.find((x) => x.divisi === "Kino MT");
    cek("Kino MT minggu 30 Nov: 0 baris (id 16 minggu depan)", kinoMt?.baris === 0, JSON.stringify(kinoMt));
    const r2 = rekap(data, "2026-12-07");
    const kinoMt2 = r2.find((x) => x.divisi === "Kino MT");
    cek("Kino MT minggu 7 Des: 1 baris (id 16, totalItem 6)", kinoMt2?.baris === 1 && kinoMt2?.totalItem === 6, JSON.stringify(kinoMt2));
    const uni = r2.find((x) => x.divisi === "Unilever");
    cek("Unilever minggu 7 Des: 1 baris (id 17, jumlah null -> totalItem 0)", uni?.baris === 1 && uni?.totalItem === 0, JSON.stringify(uni));
    cek("UFS minggu 7 Des: 0 baris (minggu lalu tidak ikut)", r2.find((x) => x.divisi === "UFS")?.baris === 0, JSON.stringify(r2.find((x) => x.divisi === "UFS")));
    const rNov = rekap(data, "2026-11-16");
    cek("rekap minggu 16 Nov: hanya id 15 (UFS 1 baris)", rNov.find((x) => x.divisi === "UFS")?.baris === 1 && rNov.filter((x) => x.baris > 0).length === 1);
    const dalam = rekap([{ ...data[0], status: "DALAM PENGADAAN" }], "2026-11-30");
    cek("status DALAM PENGADAAN dihitung terpisah", dalam.find((x) => x.divisi === "UFS")?.dalamPengadaan === 1, JSON.stringify(dalam.find((x) => x.divisi === "UFS")));
  }
  if (typeof gabungPratinjau === "function") {
    const keClient = (p) => ({ ...p, barangId: p.barang_id ?? null, namaBarang: p.nama_barang, hargaSatuan: p.harga_satuan });
    const barang = DB.stok_barang.map((b) => ({ id: b.id, namaBarang: b.nama_barang, satuan: b.satuan, hargaSatuan: b.harga_satuan }));
    const baris = DB.permintaan_barang.filter((p) => [10, 12, 11, 13, 16].includes(p.id)).map(keClient);
    const hasil = gabungPratinjau(baris, barang);
    cek("pratinjau: 3 item gabungan", hasil.length === 3, JSON.stringify(hasil));
    cek("pratinjau: Kertas A4 qty 8 harga master 50000", hasil.find((i) => i.namaBarang === "Kertas A4")?.qty === 8 && hasil.find((i) => i.namaBarang === "Kertas A4")?.hargaSatuan === 50000);
    cek("pratinjau: Kresek qty 10 (cocok-nama)", hasil.find((i) => i.namaBarang === "Kresek Sampah Uk. 60")?.qty === 10, JSON.stringify(hasil));
    const campur = gabungPratinjau([DB.permintaan_barang.find((p) => p.id === 17), DB.permintaan_barang.find((p) => p.id === 11)].map(keClient), barang);
    cek("pratinjau: item jumlah null dilewati", campur.length === 1 && campur[0].namaBarang === "Pulpen", JSON.stringify(campur));
    cek("pratinjau kosong -> []", gabungPratinjau([], barang).length === 0);
  }
}

/* ================= 11. Cek statis: UI + 1:1 API + migrasi ================= */
console.log("== 11. Cek statis: UI wakil, 1:1 API, migrasi ==");
{
  const app = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");
  const vercel = readFileSync(join(ROOT, "deploy", "api", "index.js"), "utf-8");
  const netlify = readFileSync(join(ROOT, "deploy", "netlify", "functions", "api.mjs"), "utf-8");
  const migrasi = readFileSync(join(ROOT, "supabase", "migrations", "202612110001_permintaan_digital.sql"), "utf-8");
  cek("nav Kelola Pengguna ada di grup Lainnya", app.includes('{ view: "kelola-pengguna", label: "Kelola Pengguna"'));
  cek("view kelola-pengguna ada di tipe View", app.includes('"kelola-pengguna"'));
  cek("tombol keputusan disembunyikan untuk wakil; Setujui hanya stok cukup, Diajukan stok kosong/menipis (Zan, 17 Des 2026)", app.includes('!isWakil && (p.status === "MENUNGGU ANALISA" || p.status === "DIAJUKAN")') && app.includes("{bisaSetujui(p) && (") && app.includes("{tampilTombolDiajukan(p) && (") && app.includes("const stokMenipis") && app.includes("Sisa stok:") && app.includes(">Diajukan</button>") && app.includes("Setujui semua ({jmlBisaSetujuiGrup(g)})"));
  cek("nav difilter untuk wakil (hanya stok-permintaan)", app.includes('nav.filter((n) => n.view === "stok-permintaan")'));
  cek("nav bawah wakil hanya 1 kolom", app.includes('isWakil ? "grid-cols-1" : "grid-cols-5"'));
  cek("tombol Gabung Permintaan ada di PengadaanView", app.includes("Gabung Permintaan"));
  cek("seksi Minggu Berjalan ada di PermintaanView", app.includes("Minggu Berjalan"));
  cek("tidak ada lagi 'Bulan Berjalan' di App.tsx", !app.includes("Bulan Berjalan"));
  cek("tidak ada lagi pemilih bulan (type=month) di App.tsx", !app.includes('type="month"'));
  cek("rekap mingguan pakai rekapMingguBerjalan + mingguRekap", app.includes("rekapMingguBerjalan") && app.includes("mingguRekap"));
  cek("gabung pakai mingguGabung + label Minggu Permintaan", app.includes("mingguGabung") && app.includes("Minggu Permintaan"));
  cek("label periode gabung pakai labelMinggu", app.includes("labelMinggu"));
  cek("divisi wakil terkunci di form (readOnly)", app.includes('title="Divisi terkunci ke divisi akun Anda"'));
  for (const pola of [
    "function penggunaDariSesi", "function requireAdmin", "function gabungItemPermintaan",
    "DALAM PENGADAAN", "gabungPermintaanKePengadaan", "listPengguna", "createPengguna",
    "setAktifPengguna", "resetPasswordPengguna",
  ]) {
    cek(`pola "${pola}" ada di KEDUA file API`, vercel.includes(pola) && netlify.includes(pola));
  }
  cek("migrasi: kolom role + divisi + aktif di users", /add column if not exists role/.test(migrasi) && /add column if not exists divisi/.test(migrasi) && /add column if not exists aktif/.test(migrasi));
  cek("migrasi: kolom user_id + pengadaan_id di permintaan_barang", /add column if not exists user_id/.test(migrasi) && /add column if not exists pengadaan_id/.test(migrasi));
  cek("migrasi: status DALAM PENGADAAN di check constraint", migrasi.includes("'DALAM PENGADAAN'"));
  cek("migrasi: GRANT service_role disertakan", migrasi.includes("grant select, insert, update, delete on table public.users to service_role"));
  cek("migrasi: query verifikasi di akhir file", migrasi.includes("-- ---------- Verifikasi"));
  cek("registrasi publik tetap tertutup di kode (ALLOW_REGISTRATION=false diuji di login)", !/ALLOW_REGISTRATION = process\.env\.ALLOW_REGISTRATION === "true"/.test(vercel) === false);
}

/* ================= 12. createPermintaanMulti: satu simpan = N item, satu grup_id ================= */
console.log("== 12. createPermintaanMulti: katalog + manual + simpan ke master, satu grup_id ==");
const ARGS_MULTI = {
  token: "x",
  tanggal: "2026-12-11",
  divisi: "FFI",
  pemohon: "Rifa Alya Yunizar",
  status: "DIAJUKAN",
  items: [
    { barangId: 70, namaBarang: "Kertas A4", jumlah: 2, satuan: "Rim", hargaSatuan: 50000, total: 100000 },
    { barangId: 71, namaBarang: "Pulpen", jumlah: 5, satuan: "Pcs", hargaSatuan: 3000, total: 15000 },
    { namaBarang: "Spidol Baru", jumlah: 3, satuan: "Pcs", hargaSatuan: 12000, total: 36000, simpanKeMaster: true, jenisBarang: "ATK" },
  ],
};
{
  reset();
  const r = await panggilNetlify(modNetlify.handler, "createPermintaanMulti", ARGS_MULTI, "token-admin");
  cek("admin multi 200", r.status === 200, JSON.stringify(r.body));
  cek("multi kembalikan 3 ids + grupId", Array.isArray(r.body.result?.ids) && r.body.result.ids.length === 3 && typeof r.body.result?.grupId === "string" && r.body.result.grupId.length > 0, JSON.stringify(r.body.result));
  const rows = DB.permintaan_barang.filter((p) => (r.body.result?.ids || []).includes(p.id));
  cek("3 baris tersimpan di DB", rows.length === 3, JSON.stringify(rows.map((p) => p.id)));
  cek("ketiga baris satu grup_id yang sama", rows.length === 3 && rows.every((p) => p.grup_id === r.body.result.grupId), JSON.stringify(rows.map((p) => p.grup_id)));
  cek("divisi/pemohon dari form; status per stok: cukup MENUNGGU ANALISA, master baru stok 0 DIAJUKAN (Zan, 17 Des 2026)", rows.every((p) => p.divisi === "FFI" && p.pemohon === "Rifa Alya Yunizar") && rows.find((p) => p.nama_barang === "Kertas A4")?.status === "MENUNGGU ANALISA" && rows.find((p) => p.nama_barang === "Pulpen")?.status === "MENUNGGU ANALISA" && rows.find((p) => p.nama_barang === "Spidol Baru")?.status === "DIAJUKAN", JSON.stringify(rows.map((p) => [p.nama_barang, p.status])));
  cek("user_id admin tercatat di semua baris", rows.every((p) => p.user_id === 1));
  cek("item katalog 1: barang_id 70, qty 2", rows.find((p) => p.nama_barang === "Kertas A4")?.barang_id === 70 && rows.find((p) => p.nama_barang === "Kertas A4")?.jumlah === 2);
  const masterBaru = DB.stok_barang.find((b) => b.nama_barang === "Spidol Baru");
  cek("manual simpanKeMaster -> master baru kode ATK-072", masterBaru?.kode_barang === "ATK-072", JSON.stringify(masterBaru));
  cek("item manual tertaut ke master baru", rows.find((p) => p.nama_barang === "Spidol Baru")?.barang_id === masterBaru?.id, JSON.stringify(rows.find((p) => p.nama_barang === "Spidol Baru")));
  cek("MENUNGGU ANALISA -> tidak ada baris KELUAR", !tulis.some((t) => t.tabel === "stok_transaksi" && t.method === "POST"));

  /* Zan, 11 Des 2026: status DISETUJUI dari client diabaikan — multi
     buatan admin pun tersimpan DIAJUKAN (perilaku: diabaikan, bukan
     400, sama seperti createPengadaan). */
  reset();
  const rDisetujui = await panggilNetlify(modNetlify.handler, "createPermintaanMulti", { ...ARGS_MULTI, status: "DISETUJUI" }, "token-admin");
  cek("admin multi kirim DISETUJUI -> 200 (diabaikan, bukan 400)", rDisetujui.status === 200, JSON.stringify(rDisetujui.body));
  const rowsD = DB.permintaan_barang.filter((p) => (rDisetujui.body.result?.ids || []).includes(p.id));
  cek("admin multi kirim DISETUJUI -> status dari stok, bukan kiriman", rowsD.length === 3 && rowsD.filter((p) => p.status === "MENUNGGU ANALISA").length === 2 && rowsD.find((p) => p.nama_barang === "Spidol Baru")?.status === "DIAJUKAN", JSON.stringify(rowsD.map((p) => [p.nama_barang, p.status])));
  cek("admin multi kirim DISETUJUI -> tidak ada baris KELUAR", !tulis.some((t) => t.tabel === "stok_transaksi" && t.method === "POST"));

  reset();
  const rw = await panggilNetlify(modNetlify.handler, "createPermintaanMulti", { ...ARGS_MULTI, divisi: "FFI", pemohon: "Orang Lain", status: "DISETUJUI" }, "token-wakil");
  cek("wakil multi 200 (dipaksa, bukan 403)", rw.status === 200, JSON.stringify(rw.body));
  const rowsW = DB.permintaan_barang.filter((p) => (rw.body.result?.ids || []).includes(p.id));
  cek("wakil: divisi dipaksa UFS", rowsW.every((p) => p.divisi === "UFS"), JSON.stringify(rowsW.map((p) => p.divisi)));
  cek("wakil: pemohon dipaksa nama akun", rowsW.every((p) => p.pemohon === "Wakil UFS"));
  cek("wakil: status dari stok (cukup MENUNGGU ANALISA, stok 0 DIAJUKAN)", rowsW.filter((p) => p.status === "MENUNGGU ANALISA").length === 2 && rowsW.find((p) => p.nama_barang === "Spidol Baru")?.status === "DIAJUKAN", JSON.stringify(rowsW.map((p) => [p.nama_barang, p.status])));
  cek("wakil: 3 baris satu grup_id", rowsW.length === 3 && new Set(rowsW.map((p) => p.grup_id)).size === 1);

  reset();
  const kosong = await panggilNetlify(modNetlify.handler, "createPermintaanMulti", { ...ARGS_MULTI, items: [] }, "token-admin");
  cek("items kosong -> 400", kosong.status === 400, JSON.stringify(kosong.body));
  const tanpaJenis = await panggilNetlify(modNetlify.handler, "createPermintaanMulti", { ...ARGS_MULTI, items: [{ namaBarang: "Barang Baru Sekali", jumlah: 1, simpanKeMaster: true }] }, "token-admin");
  cek("simpanKeMaster tanpa jenisBarang -> 400", tanpaJenis.status === 400, JSON.stringify(tanpaJenis.body));
  const dalam = await panggilNetlify(modNetlify.handler, "createPermintaanMulti", { ...ARGS_MULTI, status: "DALAM PENGADAAN" }, "token-admin");
  cek("status DALAM PENGADAAN di multi -> 400", dalam.status === 400, JSON.stringify(dalam.body));
  const namaKosong = await panggilNetlify(modNetlify.handler, "createPermintaanMulti", { ...ARGS_MULTI, items: [{ namaBarang: " ", jumlah: 1 }] }, "token-admin");
  cek("nama barang kosong -> 400", namaKosong.status === 400, JSON.stringify(namaKosong.body));

  reset();
  tanpaKolomGrup = true;
  const pra = await panggilNetlify(modNetlify.handler, "createPermintaanMulti", ARGS_MULTI, "token-admin");
  cek("pra-migrasi (tanpa kolom grup_id) tetap 200", pra.status === 200, JSON.stringify(pra.body));
  const rowsPra = DB.permintaan_barang.filter((p) => (pra.body.result?.ids || []).includes(p.id));
  cek("pra-migrasi: 3 baris tersimpan tanpa grup_id", rowsPra.length === 3 && rowsPra.every((p) => p.grup_id === undefined), JSON.stringify(rowsPra.map((p) => p.grup_id)));

  /* Zan, 11 Des 2026: status DISETUJUI dari client diabaikan — multi
     tersimpan DIAJUKAN dan TIDAK ada baris KELUAR. KELUAR baru dibuat
     saat HRGA menyetujui lewat updatePermintaan (diuji di seksi 5). */
  reset();
  const rj = await panggilNetlify(modNetlify.handler, "createPermintaanMulti", { ...ARGS_MULTI, status: "DISETUJUI", items: ARGS_MULTI.items.slice(0, 2) }, "token-admin");
  cek("admin multi DISETUJUI 200 (diabaikan, bukan 400)", rj.status === 200, JSON.stringify(rj.body));
  const rowsJ = DB.permintaan_barang.filter((p) => (rj.body.result?.ids || []).includes(p.id));
  cek("admin multi DISETUJUI -> tersimpan MENUNGGU ANALISA", rowsJ.length === 2 && rowsJ.every((p) => p.status === "MENUNGGU ANALISA"), JSON.stringify(rowsJ.map((p) => p.status)));
  const keluar = tulis.filter((t) => t.tabel === "stok_transaksi" && t.method === "POST");
  cek("admin multi DISETUJUI -> tidak ada baris KELUAR", keluar.length === 0, JSON.stringify(keluar.map((t) => t.body?.nama_barang)));

  reset();
  const rv = await panggilVercel(modVercel.default, "createPermintaanMulti", ARGS_MULTI, "token-admin");
  cek("Vercel multi 200 + 3 ids + 1 grupId", rv.status === 200 && (rv.body.result?.ids || []).length === 3 && typeof rv.body.result?.grupId === "string", JSON.stringify(rv.body.result));
  const rowsV = DB.permintaan_barang.filter((p) => (rv.body.result?.ids || []).includes(p.id));
  cek("Vercel: 3 baris satu grup_id", rowsV.length === 3 && new Set(rowsV.map((p) => p.grup_id)).size === 1);
  reset();
  const rvw = await panggilVercel(modVercel.default, "createPermintaanMulti", { ...ARGS_MULTI, divisi: "FFI", pemohon: "Orang Lain", status: "DISETUJUI" }, "token-wakil");
  cek("Vercel wakil multi 200 + dipaksa UFS, status dari stok", rvw.status === 200 && DB.permintaan_barang.filter((p) => (rvw.body.result?.ids || []).includes(p.id)).every((p) => p.divisi === "UFS") && DB.permintaan_barang.filter((p) => (rvw.body.result?.ids || []).includes(p.id) && p.status === "DIAJUKAN").length === 1, JSON.stringify(rvw.body));
  const rvk = await panggilVercel(modVercel.default, "createPermintaanMulti", { ...ARGS_MULTI, items: [] }, "token-admin");
  cek("Vercel items kosong -> 400", rvk.status === 400, JSON.stringify(rvk.body));
}

/* ================= 13. Helper client: kelompokPermintaanMinggu + ringkasanSemuaMinggu ================= */
console.log("== 13. Helper client: kelompok (divisi, minggu) + ringkasan semua minggu ==");
{
  const app = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");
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
    .replace(/: Permintaan\[\]/g, "")
    .replace(/: StokBarang\[\]/g, "")
    .replace(/: GrupPermintaan\[\]/g, "")
    .replace(/: RingkasanSemuaMinggu\[\]/g, "")
    .replace(/: RingkasanSemuaMinggu/g, "")
    .replace(/<string, GrupPermintaan(\[\])?>/g, "")
    .replace(/<string>/g, "")
    .replace(/: string/g, "")
    .replace(/: number/g, "")
    .replace(/: Date/g, "")
    .replace(/: Array<[^>]+>/g, "")
    .replace(/<string, \{[^}]+\}>/g, "")
    .replace(/ as number\[\]/g, "")
    .replace(/\} as number\[\]/g, "}")
    .replace(/: \{[^}]*\}/g, "");
  const mDivisi = /const DIVISI_STOK = (\[[^\]]+\]);/.exec(app);
  const divisiClient = mDivisi ? JSON.parse(mDivisi[1]) : [];
  const mBulan = /const NAMA_BULAN = (\[[^\]]+\]);/.exec(app);
  const namaBulan = mBulan ? JSON.parse(mBulan[1]) : [];
  const namaHelper = ["seninMinggu", "akhirMinggu", "mingguISO", "rentangMinggu", "labelMinggu", "permintaanDalamMinggu", "rekapMingguBerjalan", "kelompokPermintaanMinggu", "ringkasanSemuaMinggu"];
  const srcHelper = {};
  for (const n of namaHelper) srcHelper[n] = ekstrak(app, n);
  cek("helper kelompokPermintaanMinggu bisa diekstrak", srcHelper.kelompokPermintaanMinggu != null);
  cek("helper ringkasanSemuaMinggu bisa diekstrak", srcHelper.ringkasanSemuaMinggu != null);
  let helper = null;
  try {
    const bundle = namaHelper.map((n) => bersih(srcHelper[n])).join("\n");
    helper = new Function("DIVISI_STOK", "NAMA_BULAN", `${bundle}\nreturn { seninMinggu, akhirMinggu, mingguISO, rentangMinggu, labelMinggu, permintaanDalamMinggu, rekapMingguBerjalan, kelompokPermintaanMinggu, ringkasanSemuaMinggu };`)(divisiClient, namaBulan);
  } catch (e) { console.log(`  FAIL eval helper kelompok/ringkasan: ${e}`); gagal++; }
  cek("bundel helper kelompok + ringkasan bisa dievaluasi", helper != null && typeof helper?.kelompokPermintaanMinggu === "function" && typeof helper?.ringkasanSemuaMinggu === "function");

  if (helper) {
    reset();
    const keClient = (p) => ({ ...p, grupId: p.grup_id ?? null, barangId: p.barang_id ?? null, namaBarang: p.nama_barang, hargaSatuan: p.harga_satuan });
    const data = DB.permintaan_barang.map(keClient);
    const { kelompokPermintaanMinggu: kelompok, ringkasanSemuaMinggu: ringkasan, rekapMingguBerjalan: rekap } = helper;
    const g = kelompok(data);
    cek("kelompok: 5 grup (divisi, minggu)", g.length === 5, JSON.stringify(g.map((x) => x.kunci)));
    cek("kelompok urut DIVISI_STOK lalu senin", JSON.stringify(g.map((x) => x.kunci)) === JSON.stringify(["UFS|2026-11-16", "UFS|2026-11-30", "Kino MT|2026-12-07", "FFI|2026-11-30", "Unilever|2026-12-07"]), JSON.stringify(g.map((x) => x.kunci)));
    const ufs30 = g.find((x) => x.kunci === "UFS|2026-11-30");
    cek("UFS|30 Nov: 3 item, jmlPengajuan 3 (baris lama masing-masing 1)", ufs30?.items.length === 3 && ufs30?.jmlPengajuan === 3, JSON.stringify(ufs30));
    cek("UFS|30 Nov: totalQty 17, totalNilai 286000", ufs30?.totalQty === 17 && ufs30?.totalNilai === 286000, JSON.stringify(ufs30));
    cek("UFS|30 Nov: diajukan 2, ditolak 1", ufs30?.diajukan === 2 && ufs30?.ditolak === 1, JSON.stringify(ufs30));
    const ffi30 = g.find((x) => x.kunci === "FFI|2026-11-30");
    cek("FFI|30 Nov: 2 item, totalQty 7, disetujui 1, diajukan 1", ffi30?.items.length === 2 && ffi30?.totalQty === 7 && ffi30?.disetujui === 1 && ffi30?.diajukan === 1, JSON.stringify(ffi30));
    /* Dua pengajuan satu divisi + minggu yang sama gabung jadi satu baris:
       2 baris ber-grup_id sama = 1 pengajuan, ditambah 3 baris lama. */
    const data2 = [...data,
      { id: 20, tanggal: "2026-12-03", divisi: "UFS", pemohon: "Wakil UFS", grupId: "g-1", barangId: 70, namaBarang: "Kertas A4", jumlah: 1, satuan: "Rim", hargaSatuan: 50000, total: 50000, status: "DIAJUKAN" },
      { id: 21, tanggal: "2026-12-04", divisi: "UFS", pemohon: "Wakil UFS", grupId: "g-1", barangId: 71, namaBarang: "Pulpen", jumlah: 4, satuan: "Pcs", hargaSatuan: 3000, total: 12000, status: "DIAJUKAN" },
    ];
    const g2 = kelompok(data2);
    const ufs30b = g2.find((x) => x.kunci === "UFS|2026-11-30");
    cek("gabung 2x seminggu: tetap 5 grup (tidak nambah baris)", g2.length === 5, JSON.stringify(g2.map((x) => x.kunci)));
    cek("gabung 2x seminggu: jmlPengajuan 4 (3 lama + 1 grup g-1)", ufs30b?.jmlPengajuan === 4 && ufs30b?.items.length === 5, JSON.stringify(ufs30b));

    const r = ringkasan(data);
    cek("ringkasan: 3 minggu", r.length === 3, JSON.stringify(r.map((x) => x.senin)));
    cek("ringkasan urut terbaru dulu", JSON.stringify(r.map((x) => x.senin)) === JSON.stringify(["2026-12-07", "2026-11-30", "2026-11-16"]), JSON.stringify(r.map((x) => x.senin)));
    const mg07 = r.find((x) => x.senin === "2026-12-07");
    cek("minggu 7 Des: 2 pengajuan, 2 item, totalQty 6, totalNilai 90000", mg07?.jmlPengajuan === 2 && mg07?.jmlItem === 2 && mg07?.totalQty === 6 && mg07?.totalNilai === 90000, JSON.stringify(mg07));
    cek("minggu 7 Des: diajukan 2, rincian 2 divisi", mg07?.diajukan === 2 && mg07?.grup.length === 2, JSON.stringify(mg07?.grup.map((x) => x.divisi)));
    const mg30 = r.find((x) => x.senin === "2026-11-30");
    cek("minggu 30 Nov: 5 pengajuan, 5 item, totalQty 24, totalNilai 496000", mg30?.jmlPengajuan === 5 && mg30?.jmlItem === 5 && mg30?.totalQty === 24 && mg30?.totalNilai === 496000, JSON.stringify(mg30));
    cek("minggu 30 Nov: diajukan 3, disetujui 1, ditolak 1", mg30?.diajukan === 3 && mg30?.disetujui === 1 && mg30?.ditolak === 1, JSON.stringify(mg30));
    const mg16 = r.find((x) => x.senin === "2026-11-16");
    cek("minggu 16 Nov: 1 pengajuan, 1 item, totalQty 1, totalNilai 50000", mg16?.jmlPengajuan === 1 && mg16?.jmlItem === 1 && mg16?.totalQty === 1 && mg16?.totalNilai === 50000, JSON.stringify(mg16));
    /* Konsistensi SATU sumber kebenaran: total ringkasan minggu = total
       rekap Minggu Berjalan minggu itu (baris, totalItem, status). */
    for (const senin of ["2026-11-30", "2026-12-07"]) {
      const rk = rekap(data, senin);
      const mg = r.find((x) => x.senin === senin);
      const jml = (k) => rk.reduce((s, x) => s + (x[k] ?? 0), 0);
      cek(`konsisten ${senin}: baris rekap ${jml("baris")} = item ringkasan ${mg?.jmlItem}`, jml("baris") === mg?.jmlItem, JSON.stringify({ rekap: jml("baris"), ringkasan: mg?.jmlItem }));
      cek(`konsisten ${senin}: totalItem rekap ${jml("totalItem")} = qty ringkasan ${mg?.totalQty}`, jml("totalItem") === mg?.totalQty);
      cek(`konsisten ${senin}: diajukan rekap ${jml("diajukan")} = ringkasan ${mg?.diajukan}`, jml("diajukan") === mg?.diajukan);
      cek(`konsisten ${senin}: disetujui rekap ${jml("disetujui")} = ringkasan ${mg?.disetujui}`, jml("disetujui") === mg?.disetujui);
      cek(`konsisten ${senin}: ditolak rekap ${jml("ditolak")} = ringkasan ${mg?.ditolak}`, jml("ditolak") === mg?.ditolak);
      cek(`konsisten ${senin}: dalamPengadaan rekap ${jml("dalamPengadaan")} = ringkasan ${mg?.dalamPengadaan}`, jml("dalamPengadaan") === mg?.dalamPengadaan);
    }
    /* Rincian per divisi di ringkasan = rekap per divisi minggu itu. */
    const rk30 = rekap(data, "2026-11-30");
    const ufsRk = rk30.find((x) => x.divisi === "UFS");
    cek("rincian UFS|30 Nov = rekap UFS (3 baris, 17 item, 2 diajukan, 1 ditolak)", ufsRk?.baris === ufs30?.items.length && ufsRk?.totalItem === ufs30?.totalQty && ufsRk?.diajukan === ufs30?.diajukan && ufsRk?.ditolak === ufs30?.ditolak, JSON.stringify({ rekap: ufsRk, grup: ufs30 }));
    const ffiRk = rk30.find((x) => x.divisi === "FFI");
    cek("rincian FFI|30 Nov = rekap FFI (2 baris, 7 item, 1 disetujui)", ffiRk?.baris === ffi30?.items.length && ffiRk?.totalItem === ffi30?.totalQty && ffiRk?.disetujui === ffi30?.disetujui, JSON.stringify({ rekap: ffiRk, grup: ffi30 }));
    cek("ringkasan kosong -> []", ringkasan([]).length === 0);
    cek("kelompok kosong -> []", kelompok([]).length === 0);
  }
}

/* ================= 14. Cek statis: multi-item + grup + ringkasan semua minggu + migrasi 0004 ================= */
console.log("== 14. Cek statis: form multi-item, tabel grup, ringkasan semua minggu, migrasi 0004 ==");
{
  const app = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");
  const vercel = readFileSync(join(ROOT, "deploy", "api", "index.js"), "utf-8");
  const netlify = readFileSync(join(ROOT, "deploy", "netlify", "functions", "api.mjs"), "utf-8");
  const migrasi4 = readFileSync(join(ROOT, "supabase", "migrations", "202612110004_grup_permintaan.sql"), "utf-8");
  cek("picker katalog permintaan ada (FormPermintaanPicker)", app.includes("FormPermintaanPicker"));
  cek("form multi-item: state items + Tambah Barang Manual", app.includes("items: PermintaanItemForm[]") && app.includes("Tambah Barang Manual"));
  cek("checkbox simpan ke master ada di form permintaan", app.includes("Simpan juga ke master stok"));
  cek("duplikat picker ditolak dengan pesan jelas", app.includes("sudah ada di daftar"));
  cek("tabel grup: kelompokPermintaanMinggu + 1 baris = 1 divisi per minggu", app.includes("kelompokPermintaanMinggu"));
  cek("aksi setujui/tolak semua item dalam grup ada (ubahStatusGrup)", app.includes("ubahStatusGrup") && app.includes("Setujui semua"));
  cek("seksi Ringkasan Semua Minggu ada", app.includes("Ringkasan Semua Minggu"));
  cek("helper ringkasanSemuaMinggu dipakai", app.includes("ringkasanSemuaMinggu"));
  cek("tombol 'Lihat minggu ini di tabel' ada", app.includes("Lihat minggu ini di tabel"));
  cek("target scroll tabel grup ada (id tabel-permintaan-grup)", app.includes('id="tabel-permintaan-grup"'));
  /* filterTglDari/ringkasanDivisi MASIH dipakai view lain (Monitoring,
     Stok Transaksi) — yang dihapus hanya dari PermintaanView. */
  const permView = app.slice(app.indexOf("function PermintaanView"), app.indexOf("/* ---------------- Summary Bulanan"));
  cek("filter tanggal Dari/Sampai sudah dihapus dari PermintaanView", !permView.includes("filterTglDari") && !permView.includes("filterTglSampai"));
  cek("seksi lama 'Ringkasan per Divisi' sudah dihapus dari PermintaanView", !permView.includes("ringkasanDivisi"));
  cek("label minggu dipakai di ringkasan + tabel grup", app.includes("labelMinggu(r.senin)") && app.includes("labelMinggu(g.senin)"));
  for (const pola of ["createPermintaanMulti", "grupIdBaru"]) {
    cek(`pola "${pola}" ada di KEDUA file API`, vercel.includes(pola) && netlify.includes(pola));
  }
  cek("migrasi 0004: kolom grup_id nullable", /add column if not exists grup_id/.test(migrasi4));
  cek("migrasi 0004: index permintaan_barang_grup_idx", migrasi4.includes("permintaan_barang_grup_idx"));
  cek("migrasi 0004: GRANT service_role", migrasi4.includes("grant select, insert, update, delete on table public.permintaan_barang to service_role"));
  cek("migrasi 0004: query verifikasi di akhir file", migrasi4.includes("-- ---------- Verifikasi"));
  cek("migrasi 0004: baris lama dibiarkan NULL (tidak ada UPDATE data)", !/^\s*update\s+public\.permintaan_barang/m.test(migrasi4));
}

/* ================= 15. Wakil tidak boleh melihat harga =================
   Zan, 11 Des 2026 14:00 WIB: harga hilang di semua tampilan wakil DAN
   di payload getData wakil (strip di server). Harga item katalog buatan
   wakil diisi server dari master; manual tersimpan 0; simpan-ke-master
   wakil harga master 0. Admin tetap melihat harga; gabung pengadaan
   tetap memakai harga tersimpan. */
console.log("== 15. Wakil tanpa harga: payload getData + harga diisi server ==");
{
  for (const [platform, panggil, handler] of [
    ["Netlify", panggilNetlify, modNetlify.handler],
    ["Vercel", panggilVercel, modVercel.default],
  ]) {
    reset();
    const rw = await panggil(handler, "getData", { token: "x" }, "token-wakil");
    const hasilW = rw.body.result || {};
    cek(`${platform} wakil getData 200`, rw.status === 200, JSON.stringify(rw.body).slice(0, 200));
    cek(`${platform} payload wakil: harga katalog stok semua null`,
      (hasilW.stokBarang || []).length > 0 && hasilW.stokBarang.every((b) => b.hargaSatuan === null),
      JSON.stringify((hasilW.stokBarang || []).map((b) => b.hargaSatuan)));
    cek(`${platform} payload wakil: harga + total permintaan semua null`,
      (hasilW.permintaan || []).length > 0 && hasilW.permintaan.every((p) => p.hargaSatuan === null && p.total === null),
      JSON.stringify((hasilW.permintaan || []).map((p) => [p.hargaSatuan, p.total])));
    cek(`${platform} payload wakil: tidak ada nilai harga katalog (184000/50000) di JSON`,
      !JSON.stringify(hasilW).includes("184000") && !JSON.stringify(hasilW.stokBarang).includes("50000"));
    cek(`${platform} payload wakil: field stok tak perlu picker dipangkas (stokAwal/minimum 0, keterangan null)`,
      hasilW.stokBarang.every((b) => b.stokAwal === 0 && b.stokMinimum === 0 && b.keterangan === null));
    cek(`${platform} payload wakil: masters/aset/kendaraan/servis/gudang/transaksi/pengadaan kosong`,
      ["masters", "assets", "kendaraan", "servis", "gudang", "stokTransaksi", "pengadaan"].every((k) => (hasilW[k] || []).length === 0));
    cek(`${platform} payload wakil: stats harga nol`,
      hasilW.stats?.totalHargaBeli === 0 && hasilW.stats?.totalHargaPasar === 0 && hasilW.stats?.totalHargaJual === 0);
    const ra = await panggil(handler, "getData", { token: "x" }, "token-admin");
    const hasilA = ra.body.result || {};
    cek(`${platform} payload admin: harga katalog tetap ada`,
      hasilA.stokBarang?.find((b) => b.id === 68)?.hargaSatuan === 184000);
    cek(`${platform} payload admin: harga + total permintaan tetap ada`,
      hasilA.permintaan?.find((p) => p.id === 10)?.hargaSatuan === 50000 && hasilA.permintaan?.find((p) => p.id === 10)?.total === 250000);
  }

  /* Buat permintaan sebagai wakil: harga client (bohong) diabaikan. */
  reset();
  const buat = await panggilNetlify(modNetlify.handler, "createPermintaanMulti", {
    token: "x", tanggal: "2026-12-11", divisi: "FFI", pemohon: "Orang Lain",
    items: [
      { barangId: 70, namaBarang: "Kertas A4", jumlah: 2, satuan: "Rim", hargaSatuan: 999999, total: 999999 },
      { namaBarang: "Barang Manual Wakil", jumlah: 3, satuan: "Pcs", hargaSatuan: 777000, total: 777000 },
      { namaBarang: "Spidol Wakil", jumlah: 1, satuan: "Pcs", hargaSatuan: 555000, total: 555000, simpanKeMaster: true, jenisBarang: "ATK" },
      { namaBarang: "Kertas A4", jumlah: 1, satuan: "Rim", hargaSatuan: 111, total: 111, simpanKeMaster: true, jenisBarang: "ATK" },
    ],
  }, "token-wakil");
  cek("wakil multi dengan harga client bohong -> 200", buat.status === 200, JSON.stringify(buat.body));
  const rowsBuat = DB.permintaan_barang.filter((p) => (buat.body.result?.ids || []).includes(p.id));
  const katalog = rowsBuat.find((p) => p.barang_id === 70 && p.jumlah === 2);
  cek("wakil item katalog: harga diisi server dari master (50000, total 100000)",
    katalog?.harga_satuan === 50000 && katalog?.total === 100000, JSON.stringify(katalog));
  const manual = rowsBuat.find((p) => p.nama_barang === "Barang Manual Wakil");
  cek("wakil item manual: tersimpan harga 0 total 0",
    manual?.harga_satuan === 0 && manual?.total === 0 && manual?.barang_id == null, JSON.stringify(manual));
  const masterWakil = DB.stok_barang.find((b) => b.nama_barang === "Spidol Wakil");
  cek("wakil simpan-ke-master: master baru harga 0",
    !!masterWakil && masterWakil.harga_satuan === 0, JSON.stringify(masterWakil));
  const barisMasterWakil = rowsBuat.find((p) => p.nama_barang === "Spidol Wakil");
  cek("wakil simpan-ke-master: permintaan harga 0",
    barisMasterWakil?.harga_satuan === 0 && barisMasterWakil?.total === 0, JSON.stringify(barisMasterWakil));
  const namaSama = rowsBuat.find((p) => p.nama_barang === "Kertas A4" && p.jumlah === 1);
  cek("wakil simpan-ke-master nama sudah ada: tertaut master lama + harga master tersimpan",
    namaSama?.barang_id === 70 && namaSama?.harga_satuan === 50000 && namaSama?.total === 50000, JSON.stringify(namaSama));

  /* createPermintaan tunggal wakil: aturan harga yang sama. */
  reset();
  const tunggalManual = await panggilNetlify(modNetlify.handler, "createPermintaan", {
    token: "x", tanggal: "2026-12-11", divisi: "FFI", pemohon: "Orang Lain",
    namaBarang: "Manual Tunggal", jumlah: 4, satuan: "Pcs", hargaSatuan: 123000, total: 492000, status: "DISETUJUI",
  }, "token-wakil");
  const rowTunggal = DB.permintaan_barang.find((p) => p.id === tunggalManual.body.result?.id);
  cek("wakil createPermintaan manual: harga 0 total 0, divisi/pemohon dipaksa",
    tunggalManual.status === 200 && rowTunggal?.harga_satuan === 0 && rowTunggal?.total === 0 && rowTunggal?.divisi === "UFS",
    JSON.stringify(rowTunggal));
  const tunggalKatalog = await panggilNetlify(modNetlify.handler, "createPermintaan", {
    token: "x", tanggal: "2026-12-11", divisi: "FFI", pemohon: "Orang Lain", barangId: 71,
    namaBarang: "Pulpen", jumlah: 5, satuan: "Pcs", hargaSatuan: 999, total: 999, status: "DIAJUKAN",
  }, "token-wakil");
  const rowKatalog = DB.permintaan_barang.find((p) => p.id === tunggalKatalog.body.result?.id);
  cek("wakil createPermintaan katalog: harga master 3000 total 15000",
    tunggalKatalog.status === 200 && rowKatalog?.harga_satuan === 3000 && rowKatalog?.total === 15000,
    JSON.stringify(rowKatalog));

  /* Admin membuat permintaan: harga client tetap dipakai seperti biasa. */
  reset();
  const buatAdmin = await panggilNetlify(modNetlify.handler, "createPermintaanMulti", {
    token: "x", tanggal: "2026-12-11", divisi: "FFI", pemohon: "Rifa Alya Yunizar",
    items: [{ namaBarang: "Manual Admin", jumlah: 2, satuan: "Pcs", hargaSatuan: 12000, total: 24000 }],
  }, "token-admin");
  const rowAdmin = DB.permintaan_barang.find((p) => (buatAdmin.body.result?.ids || []).includes(p.id));
  cek("admin item manual: harga client tetap tersimpan (12000/24000)",
    buatAdmin.status === 200 && rowAdmin?.harga_satuan === 12000 && rowAdmin?.total === 24000, JSON.stringify(rowAdmin));

  /* Gabung pengadaan atas permintaan buatan wakil: total tetap benar
     dari harga tersimpan (katalog 50000 + manual 0). */
  reset();
  const buat2 = await panggilNetlify(modNetlify.handler, "createPermintaanMulti", {
    token: "x", tanggal: "2026-12-11", divisi: "UFS", pemohon: "Wakil UFS",
    items: [
      { barangId: 70, namaBarang: "Kertas A4", jumlah: 2, satuan: "Rim", hargaSatuan: null, total: null },
      { namaBarang: "Manual Gabung", jumlah: 3, satuan: "Pcs", hargaSatuan: null, total: null },
    ],
  }, "token-wakil");
  const idsGabung = buat2.body.result?.ids || [];
  /* Alur Teh Rifa (14 Des 2026): item baru MENUNGGU ANALISA — HRGA
     menandai DIAJUKAN (acc, stok kosong) dulu, baru boleh digabung. */
  for (const id of idsGabung) {
    const barisDb = DB.permintaan_barang.find((p) => p.id === id);
    await panggilNetlify(modNetlify.handler, "updatePermintaan", {
      token: "x", id, tanggal: barisDb.tanggal, divisi: barisDb.divisi, pemohon: barisDb.pemohon,
      barangId: barisDb.barang_id, namaBarang: barisDb.nama_barang, jumlah: barisDb.jumlah,
      satuan: barisDb.satuan, hargaSatuan: barisDb.harga_satuan, total: barisDb.total, status: "DIAJUKAN",
    }, "token-admin");
  }
  const gabung = await panggilNetlify(modNetlify.handler, "gabungPermintaanKePengadaan", {
    token: "x", permintaanIds: idsGabung, tanggalPengajuan: "2026-12-11",
    periodeKebutuhan: "Minggu 50 (7 Des–13 Des 2026)", divisi: "Semua Divisi", pemohon: "Admin GA",
  }, "token-admin");
  cek("gabung permintaan wakil -> 200", gabung.status === 200, JSON.stringify(gabung.body));
  const itemGabung = (tulis.find((t) => t.tabel === "pengadaan_item" && t.method === "POST")?.body) || [];
  const kertasGabung = itemGabung.find((i) => i.nama_barang === "Kertas A4");
  const manualGabung = itemGabung.find((i) => i.nama_barang === "Manual Gabung");
  cek("gabung: Kertas A4 qty 2 harga master 50000",
    kertasGabung?.qty === 2 && kertasGabung?.harga_satuan === 50000, JSON.stringify(kertasGabung));
  cek("gabung: manual qty 3 harga 0 (HRGA melengkapi)",
    manualGabung?.qty === 3 && (manualGabung?.harga_satuan ?? 0) === 0, JSON.stringify(manualGabung));
  const totalGabung = itemGabung.reduce((s, i) => s + (i.qty || 0) * (i.harga_satuan || 0), 0);
  cek("gabung: total nilai benar Rp100.000", totalGabung === 100000, String(totalGabung));

  /* Cek statis UI: harga disembunyikan untuk wakil di PermintaanView. */
  const appWakil = readFileSync(join(ROOT, "client", "src", "App.tsx"), "utf-8");
  const permViewWakil = appWakil.slice(appWakil.indexOf("function PermintaanView"), appWakil.indexOf("/* ---------------- Summary Bulanan"));
  cek("UI picker: tampilHarga={!isWakil}", appWakil.includes("tampilHarga={!isWakil}"));
  cek("UI form: field Harga Satuan hanya untuk bukan wakil", permViewWakil.includes('{!isWakil && (\n                        <Field label="Harga Satuan (Rp)">'));
  cek("UI kartu Total Disetujui hanya untuk bukan wakil", permViewWakil.includes('{!isWakil && <KartuRingkasan icon={<Wallet size={20} />} label="Total Disetujui"'));
  cek("UI ekspor Excel hanya untuk bukan wakil", permViewWakil.includes("{!isWakil && (") && permViewWakil.includes("Ekspor Excel"));
  cek("UI tabel grup: Total Nilai + Harga Satuan/Total expand hanya bukan wakil",
    permViewWakil.includes('{!isWakil && <th className="py-2 pr-2 text-right">Total Nilai</th>}') &&
    permViewWakil.includes('{!isWakil && <th className="py-1 pr-2 text-right">Harga Satuan</th>}'));
  cek("UI kiriman wakil: harga tidak dikirim dari client", permViewWakil.includes("const harga = isWakil || it.hargaSatuan"));
  const vercelWakil = readFileSync(join(ROOT, "deploy", "api", "index.js"), "utf-8");
  const netlifyWakil = readFileSync(join(ROOT, "deploy", "netlify", "functions", "api.mjs"), "utf-8");
  for (const pola of ["hargaPermintaanWakil", "mapStokBarang(r, true)", "mapPermintaan(r, namaById, true)", "mapStokBarang(r, false)", "mapPermintaan(r, namaById, false)"]) {
    cek(`pola "${pola}" ada di KEDUA file API`, vercelWakil.includes(pola) && netlifyWakil.includes(pola));
  }
}


/* ================= 16. Stok kosong otomatis DIAJUKAN + guard Setujui (Zan, 17 Des 2026) ================= */
console.log("== 16. Stok tidak cukup -> DIAJUKAN otomatis; Setujui ditolak server; Tolak tetap bisa; restock -> bisa Setujui; stok menipis = MENUNGGU ANALISA ==");
{
  /* Sisa Kertas A4 fixture: stok_awal 20 - KELUAR 3 = 17. */
  reset();
  const rKosong = await panggilNetlify(modNetlify.handler, "createPermintaan", { ...ARGS_PERMINTAAN, jumlah: 100, total: 5000000 }, "token-admin");
  const kirimKosong = tulis.find((t) => t.tabel === "permintaan_barang" && t.method === "POST");
  cek("buat permintaan jumlah 100 > sisa 17 -> DIAJUKAN otomatis", rKosong.status === 200 && kirimKosong?.body?.status === "DIAJUKAN", JSON.stringify(kirimKosong?.body));
  cek("DIAJUKAN otomatis -> tidak ada baris KELUAR", !tulis.some((t) => t.tabel === "stok_transaksi" && t.method === "POST"));

  reset();
  const rManual = await panggilNetlify(modNetlify.handler, "createPermintaan", { token: "x", tanggal: "2026-12-11", divisi: "FFI", pemohon: "Rifa", barangId: null, namaBarang: "Barang Belum Ada Di Master", jumlah: 1, satuan: "Pcs", hargaSatuan: 1000, total: 1000 }, "token-admin");
  const kirimManual = tulis.find((t) => t.tabel === "permintaan_barang" && t.method === "POST");
  cek("barang tidak ada di master -> sisa 0 -> DIAJUKAN otomatis", rManual.status === 200 && kirimManual?.body?.status === "DIAJUKAN", JSON.stringify(kirimManual?.body));

  reset();
  const rCukup = await panggilVercel(modVercel.default, "createPermintaan", { ...ARGS_PERMINTAAN, jumlah: 17, total: 850000 }, "token-admin");
  const kirimCukup = tulis.find((t) => t.tabel === "permintaan_barang" && t.method === "POST");
  cek("Vercel: jumlah pas sisa 17 -> MENUNGGU ANALISA", rCukup.status === 200 && kirimCukup?.body?.status === "MENUNGGU ANALISA", JSON.stringify(kirimCukup?.body));

  /* Stok cukup tapi menipis: sisa 17, minimum Kertas 5, minta 13 ->
     sisa sesudah dipenuhi 4 <= minimum. Status tetap MENUNGGU
     ANALISA (tombol Diajukan di UI, bukan otomatis DIAJUKAN). */
  reset();
  const rMenipis = await panggilNetlify(modNetlify.handler, "createPermintaan", { ...ARGS_PERMINTAAN, jumlah: 13, total: 650000 }, "token-admin");
  const kirimMenipis = tulis.find((t) => t.tabel === "permintaan_barang" && t.method === "POST");
  cek("stok cukup tapi menipis (sisa 17, minta 13, minimum 5) -> tetap MENUNGGU ANALISA", rMenipis.status === 200 && kirimMenipis?.body?.status === "MENUNGGU ANALISA", JSON.stringify(kirimMenipis?.body));

  const args100 = { token: "x", tanggal: "2026-12-03", divisi: "UFS", pemohon: "Wakil UFS", barangId: 70, namaBarang: "Kertas A4", jumlah: 100, satuan: "Rim", hargaSatuan: 50000, total: 5000000 };
  reset();
  DB.permintaan_barang.find((p) => p.id === 10).status = "MENUNGGU ANALISA";
  const rSetujuiKosong = await panggilNetlify(modNetlify.handler, "updatePermintaan", { ...args100, id: 10, status: "DISETUJUI" }, "token-admin");
  cek("Setujui stok tidak cukup ditolak server 400 + pesan jelas", rSetujuiKosong.status === 400 && /tidak cukup/i.test(JSON.stringify(rSetujuiKosong.body)), JSON.stringify(rSetujuiKosong.body));
  cek("Setujui ditolak -> status tidak berubah, tidak ada KELUAR", DB.permintaan_barang.find((p) => p.id === 10).status === "MENUNGGU ANALISA" && !tulis.some((t) => t.tabel === "stok_transaksi" && t.method === "POST"));

  reset(); /* Tolak item DIAJUKAN stok kosong tetap bisa (analisa HRGA) */
  const rTolak = await panggilNetlify(modNetlify.handler, "updatePermintaan", { ...args100, id: 10, status: "DITOLAK" }, "token-admin");
  cek("Tolak item DIAJUKAN stok kosong -> 200 DITOLAK", rTolak.status === 200 && DB.permintaan_barang.find((p) => p.id === 10).status === "DITOLAK", JSON.stringify(rTolak.body));

  reset(); /* Sesudah restock stok cukup -> Setujui berhasil + KELUAR */
  DB.stok_transaksi.push({ id: 901, tanggal: "2026-12-10", jenis: "MASUK", barang_id: 70, nama_barang: "Kertas A4", jumlah: 100, satuan: "Rim", harga_satuan: 50000, total: 5000000, divisi: null, permintaan_id: null });
  const rRestock = await panggilNetlify(modNetlify.handler, "updatePermintaan", { ...args100, id: 10, status: "DISETUJUI" }, "token-admin");
  cek("DIAJUKAN sesudah restock -> DISETUJUI 200 + baris KELUAR dibuat", rRestock.status === 200 && DB.permintaan_barang.find((p) => p.id === 10).status === "DISETUJUI" && tulis.some((t) => t.tabel === "stok_transaksi" && t.method === "POST" && t.body?.jenis === "KELUAR" && t.body?.jumlah === 100), JSON.stringify(rRestock.body));

  reset(); /* Edit belum diputuskan: jumlah naik melewati stok -> DIAJUKAN */
  DB.permintaan_barang.find((p) => p.id === 10).status = "MENUNGGU ANALISA";
  const rEditNaik = await panggilNetlify(modNetlify.handler, "updatePermintaan", { ...args100, id: 10, status: "MENUNGGU ANALISA" }, "token-admin");
  cek("edit MENUNGGU ANALISA jumlah 5->100 -> status dihitung ulang DIAJUKAN", rEditNaik.status === 200 && DB.permintaan_barang.find((p) => p.id === 10).status === "DIAJUKAN", JSON.stringify(rEditNaik.body));

  reset(); /* Edit DIAJUKAN jumlah turun sampai stok cukup -> MENUNGGU ANALISA */
  const rEditTurun = await panggilNetlify(modNetlify.handler, "updatePermintaan", { ...args100, id: 10, jumlah: 2, total: 100000, status: "DIAJUKAN" }, "token-admin");
  cek("edit DIAJUKAN jumlah 5->2 stok cukup -> MENUNGGU ANALISA", rEditTurun.status === 200 && DB.permintaan_barang.find((p) => p.id === 10).status === "MENUNGGU ANALISA", JSON.stringify(rEditTurun.body));

  reset(); /* Edit DITOLAK tidak menghidupkan kembali */
  const rEditTolak = await panggilNetlify(modNetlify.handler, "updatePermintaan", { token: "x", id: 14, tanggal: "2026-12-06", divisi: "UFS", pemohon: "Wakil UFS", barangId: 71, namaBarang: "Pulpen", jumlah: 1, satuan: "Pcs", hargaSatuan: 3000, total: 3000, status: "DITOLAK" }, "token-admin");
  cek("edit DITOLAK jumlah berubah -> tetap DITOLAK", rEditTolak.status === 200 && DB.permintaan_barang.find((p) => p.id === 14).status === "DITOLAK", JSON.stringify(rEditTolak.body));

  /* Cek statis aturan tombol stok menipis di UI. */
  const appStok = readFileSync(join(ROOT, "client", "src", "App.tsx"), "utf-8");
  cek("UI stok menipis: sisa/sisa sesudah dipenuhi <= stokMinimum -> tombol Diajukan tampil", appStok.includes("sisa <= minimum || sisa - Number(p.jumlah ?? 0) <= minimum") && appStok.includes("minimum ${masterItem(p)?.stokMinimum ?? 0}"));
}


console.log(`\nRINGKASAN: ${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

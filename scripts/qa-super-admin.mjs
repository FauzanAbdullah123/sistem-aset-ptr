/* QA Super Admin + perbaikan hapus pengadaan + update optimis
   (Zan, 11 Des 2026):
   - Hierarki peran: SUPER_ADMIN (Zan) > ADMIN (hanya kelola Wakil
     Divisi) > WAKIL_DIVISI. Admin tidak bisa buat/ubah/hapus/
     nonaktifkan/reset-password akun ADMIN/SUPER_ADMIN; Super Admin bisa.
     Penjaga Super Admin terakhir (tidak bisa dihapus/dinonaktifkan/
     diturunkan bila tinggal satu yang aktif).
   - Hapus pengadaan gabungan mengembalikan permintaan tertaut ke status
     sebelum digabung (via status_sebelum_gabung); gabung menyimpan
     status itu.
   - Helper optimis client (labelPeran, optimisPermintaan,
     optimisPengadaan, optimisPengguna) diekstrak ASLI dari App.tsx
     (esbuild strip-types) dan diuji fungsional.
   - Statis: migrasi 202612110002, kedua file API 1:1 di wilayah logika
     bisnis, client menampilkan Super Admin + indikator refresh.
   Menjalankan handler Netlify DAN Vercel ASLI dengan fetch di-stub
   (Supabase tiruan di memori), jadi tidak butuh database sungguhan.
   Jalankan: node scripts/qa-super-admin.mjs
   Keluar non-zero bila ada cek yang gagal. */
import { createHash, pbkdf2Sync } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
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

/* ---------- Supabase tiruan (pola sama dengan qa-permintaan-digital) ---------- */
const sha256 = (t) => createHash("sha256").update(t).digest("hex");
const hashPw = (pw, saltHex) =>
  pbkdf2Sync(pw, Buffer.from(saltHex, "hex"), 100_000, 32, "sha256").toString("hex");
const SALT_SUPER = "cc".repeat(16);
const SALT_ADMIN = "aa".repeat(16);
const SALT_WAKIL = "bb".repeat(16);

let DB;
let tulis = [];

function fixtures() {
  return {
    users: [
      { id: 1, nama: "Fauzan Abdullah", email: "uzhantheforev@gmail.com", password_hash: hashPw("Super123!", SALT_SUPER), salt: SALT_SUPER, role: "SUPER_ADMIN", divisi: null, aktif: true, created_at: "2026-12-01T00:00:00Z" },
      { id: 2, nama: "Admin GA", email: "admin@contoh.com", password_hash: hashPw("Admin123!", SALT_ADMIN), salt: SALT_ADMIN, role: "ADMIN", divisi: null, aktif: true, created_at: "2026-12-01T00:00:00Z" },
      { id: 3, nama: "Admin Dua", email: "admin2@contoh.com", password_hash: hashPw("Admin123!", SALT_ADMIN), salt: SALT_ADMIN, role: "ADMIN", divisi: null, aktif: true, created_at: "2026-12-03T00:00:00Z" },
      { id: 4, nama: "Wakil UFS", email: "wakil-ufs@contoh.com", password_hash: hashPw("Wakil123!", SALT_WAKIL), salt: SALT_WAKIL, role: "WAKIL_DIVISI", divisi: "UFS", aktif: true, created_at: "2026-12-02T00:00:00Z" },
      { id: 5, nama: "Wakil FFI", email: "wakil-ffi@contoh.com", password_hash: hashPw("Wakil123!", SALT_WAKIL), salt: SALT_WAKIL, role: "WAKIL_DIVISI", divisi: "FFI", aktif: true, created_at: "2026-12-02T00:00:00Z" },
      { id: 6, nama: "Wakil Nonaktif", email: "wakil-off@contoh.com", password_hash: hashPw("Wakil123!", SALT_WAKIL), salt: SALT_WAKIL, role: "WAKIL_DIVISI", divisi: "Kino GT", aktif: false, created_at: "2026-12-02T00:00:00Z" },
    ],
    sessions: {
      [sha256("token-super")]: { email: "uzhantheforev@gmail.com", nama: "Fauzan Abdullah", expires_at: new Date(Date.now() + 3600_000).toISOString() },
      [sha256("token-admin")]: { email: "admin@contoh.com", nama: "Admin GA", expires_at: new Date(Date.now() + 3600_000).toISOString() },
      [sha256("token-admin2")]: { email: "admin2@contoh.com", nama: "Admin Dua", expires_at: new Date(Date.now() + 3600_000).toISOString() },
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
    stok_transaksi: [],
    permintaan_barang: [
      { id: 10, tanggal: "2026-12-03", divisi: "UFS", pemohon: "Wakil UFS", user_id: 4, pengadaan_id: null, status_sebelum_gabung: null, barang_id: 70, nama_barang: "Kertas A4", spesifikasi: null, jumlah: 5, satuan: "Rim", harga_satuan: 50000, total: 250000, status: "DIAJUKAN" },
      { id: 11, tanggal: "2026-12-04", divisi: "UFS", pemohon: "Wakil UFS", user_id: 4, pengadaan_id: null, status_sebelum_gabung: null, barang_id: 71, nama_barang: "Pulpen", spesifikasi: null, jumlah: 2, satuan: "Pcs", harga_satuan: 3000, total: 6000, status: "DIAJUKAN" },
      { id: 12, tanggal: "2026-12-05", divisi: "FFI", pemohon: "Wakil FFI", user_id: 5, pengadaan_id: null, status_sebelum_gabung: null, barang_id: 70, nama_barang: "Kertas A4", spesifikasi: null, jumlah: 3, satuan: "Rim", harga_satuan: 50000, total: 150000, status: "DISETUJUI" },
      { id: 14, tanggal: "2026-12-06", divisi: "UFS", pemohon: "Wakil UFS", user_id: 4, pengadaan_id: null, status_sebelum_gabung: null, barang_id: 71, nama_barang: "Pulpen", spesifikasi: null, jumlah: 10, satuan: "Pcs", harga_satuan: 3000, total: 30000, status: "DITOLAK" },
      { id: 20, tanggal: "2026-12-07", divisi: "UFS", pemohon: "Wakil UFS", user_id: 4, pengadaan_id: 3, status_sebelum_gabung: "DIAJUKAN", barang_id: 70, nama_barang: "Kertas A4", spesifikasi: null, jumlah: 2, satuan: "Rim", harga_satuan: 50000, total: 100000, status: "DALAM PENGADAAN" },
      { id: 21, tanggal: "2026-12-07", divisi: "FFI", pemohon: "Wakil FFI", user_id: 5, pengadaan_id: 3, status_sebelum_gabung: "DISETUJUI", barang_id: 71, nama_barang: "Pulpen", spesifikasi: null, jumlah: 4, satuan: "Pcs", harga_satuan: 3000, total: 12000, status: "DALAM PENGADAAN" },
      { id: 22, tanggal: "2026-12-08", divisi: "UFS", pemohon: "Wakil UFS", user_id: 4, pengadaan_id: null, status_sebelum_gabung: null, barang_id: 71, nama_barang: "Pulpen", spesifikasi: null, jumlah: 1, satuan: "Pcs", harga_satuan: 3000, total: 3000, status: "DIAJUKAN" },
    ],
    pengadaan: [
      { id: 3, tanggal_pengajuan: "2026-12-11", periode_kebutuhan: "Desember 2026", divisi: "Semua Divisi", pemohon: "Admin GA", status: "DIAJUKAN", keterangan: "Gabungan 2 permintaan divisi", foto_ttd_key: null, verifikasi_foto: null, alasan_verifikasi: null },
      { id: 4, tanggal_pengajuan: "2026-12-10", periode_kebutuhan: "Desember 2026", divisi: "FFI", pemohon: "Admin GA", status: "DIAJUKAN", keterangan: "Manual", foto_ttd_key: null, verifikasi_foto: null, alasan_verifikasi: null },
    ],
    pengadaan_item: [
      { id: 1, pengadaan_id: 3, barang_id: 70, nama_barang: "Kertas A4", merk_spesifikasi: null, satuan: "Rim", qty: 2, harga_satuan: 50000, keterangan: null },
      { id: 2, pengadaan_id: 3, barang_id: 71, nama_barang: "Pulpen", merk_spesifikasi: null, satuan: "Pcs", qty: 4, harga_satuan: 3000, keterangan: null },
    ],
  };
}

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
    const pola = decodeURIComponent(mLike[1]).replace(/%/g, "");
    return String(row[key] ?? "").includes(pola);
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
    if (tabel === "sessions") {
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
async function panggilNetlify(handler, action, args, token = "token-super") {
  const res = await handler(event(action, args, token));
  return { status: res.statusCode, body: JSON.parse(res.body) };
}
async function panggilVercel(handler, action, args, token = "token-super") {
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

const modNetlify = await import(pathToFileURL(join(ROOT, "deploy", "netlify", "functions", "api.mjs")).href + "?uji=super-admin");
const modVercel = await import(pathToFileURL(join(ROOT, "deploy", "api", "index.js")).href + "?uji=super-admin");

function reset() {
  DB = fixtures();
  tulis = [];
}

/* ================= 1. getData: Super Admin akses penuh ================= */
console.log("== 1. getData: Super Admin akses penuh, wakil tetap dibatasi ==");
{
  reset();
  const r = await panggilNetlify(modNetlify.handler, "getData", { token: "x" }, "token-super");
  cek("super getData 200", r.status === 200, JSON.stringify(r.body));
  cek("pengguna super dikenali (SUPER_ADMIN)", r.body.result?.pengguna?.role === "SUPER_ADMIN" && r.body.result?.pengguna?.email === "uzhantheforev@gmail.com", JSON.stringify(r.body.result?.pengguna));
  cek("super lihat pengadaan + stok + permintaan semua divisi", (r.body.result?.pengadaan || []).length === 2 && (r.body.result?.stokBarang || []).length === 3 && new Set((r.body.result?.permintaan || []).map((p) => p.divisi)).size === 2);

  const rw = await panggilNetlify(modNetlify.handler, "getData", { token: "x" }, "token-wakil");
  cek("wakil tetap hanya UFS + tanpa pengadaan", new Set((rw.body.result?.permintaan || []).map((p) => p.divisi)).size === 1 && (rw.body.result?.pengadaan || []).length === 0);

  const ra = await panggilNetlify(modNetlify.handler, "getData", { token: "x" }, "token-admin");
  cek("admin tetap ADMIN + akses penuh", ra.body.result?.pengguna?.role === "ADMIN" && (ra.body.result?.pengadaan || []).length === 2);
}

/* ================= 2. Hierarki createPengguna ================= */
console.log("== 2. Hierarki createPengguna ==");
for (const [namaHandler, handler, panggil] of [["Netlify", modNetlify.handler, panggilNetlify], ["Vercel", modVercel.default, panggilVercel]]) {
  reset();
  const buat = (role, token, email) => panggil(handler, "createPengguna", { token: "x", nama: "Tes Baru", email, password: "Kuat123!", role, divisi: role === "WAKIL_DIVISI" ? "UFS" : undefined }, token);
  const r1 = await buat("ADMIN", "token-admin", "admin-baru@contoh.com");
  cek(`[${namaHandler}] admin buat ADMIN -> 403`, r1.status === 403, JSON.stringify(r1.body));
  const r2 = await buat("SUPER_ADMIN", "token-admin", "super-baru@contoh.com");
  cek(`[${namaHandler}] admin buat SUPER_ADMIN -> 403`, r2.status === 403, JSON.stringify(r2.body));
  const r3 = await buat("WAKIL_DIVISI", "token-admin", "wakil-baru@contoh.com");
  cek(`[${namaHandler}] admin buat WAKIL_DIVISI -> 200`, r3.status === 200, JSON.stringify(r3.body));
  const r4 = await buat("ADMIN", "token-super", "admin-baru2@contoh.com");
  cek(`[${namaHandler}] super buat ADMIN -> 200`, r4.status === 200, JSON.stringify(r4.body));
  const r5 = await buat("SUPER_ADMIN", "token-super", "super-baru2@contoh.com");
  cek(`[${namaHandler}] super buat SUPER_ADMIN -> 200`, r5.status === 200, JSON.stringify(r5.body));
  const r6 = await buat("WAKIL_DIVISI", "token-wakil", "wakil-baru2@contoh.com");
  cek(`[${namaHandler}] wakil buat pengguna -> 403`, r6.status === 403, JSON.stringify(r6.body));
  const r7 = await buat("SUPER_ADMIN", "token-super", "super-ketiga@contoh.com");
  cek(`[${namaHandler}] super buat SUPER_ADMIN kedua -> 200`, r7.status === 200, JSON.stringify(r7.body));
}

/* ================= 3. Hierarki kelola akun + penjaga terakhir ================= */
console.log("== 3. Hierarki update/delete/setAktif/reset + penjaga Super Admin terakhir ==");
{
  reset();
  const upd = (token, id, role, divisi) => panggilNetlify(modNetlify.handler, "updatePengguna", { token: "x", id, nama: "Nama Baru", role, divisi }, token);
  const del = (token, id) => panggilNetlify(modNetlify.handler, "deletePengguna", { token: "x", id }, token);
  const aktif = (token, id, a) => panggilNetlify(modNetlify.handler, "setAktifPengguna", { token: "x", id, aktif: a }, token);
  const resetPw = (token, id) => panggilNetlify(modNetlify.handler, "resetPasswordPengguna", { token: "x", id, password: "Baru123!" }, token);

  cek("admin ubah ADMIN lain -> 403", (await upd("token-admin", 3, "WAKIL_DIVISI", "UFS")).status === 403);
  cek("admin ubah WAKIL_DIVISI -> 200", (await upd("token-admin", 4, "WAKIL_DIVISI", "FFI")).status === 200);
  cek("super ubah ADMIN lain -> 200", (await upd("token-super", 2, "WAKIL_DIVISI", "UFS")).status === 200);
  reset();
  cek("admin promosikan wakil jadi ADMIN -> 403", (await upd("token-admin", 4, "ADMIN")).status === 403);
  cek("super promosikan wakil jadi ADMIN -> 200", (await upd("token-super", 4, "ADMIN")).status === 200);
  reset();
  cek("admin hapus ADMIN lain -> 403", (await del("token-admin", 3)).status === 403);
  cek("admin hapus WAKIL -> 200", (await del("token-admin", 4)).status === 200);
  reset();
  cek("super hapus ADMIN lain -> 200", (await del("token-super", 3)).status === 200);
  reset();
  cek("admin nonaktifkan ADMIN lain -> 403", (await aktif("token-admin", 3, false)).status === 403);
  cek("admin nonaktifkan WAKIL -> 200", (await aktif("token-admin", 4, false)).status === 200);
  reset();
  cek("admin reset password ADMIN lain -> 403", (await resetPw("token-admin", 3)).status === 403);
  cek("super reset password ADMIN lain -> 200", (await resetPw("token-super", 3)).status === 200);
  cek("super reset password WAKIL -> 200", (await resetPw("token-super", 4)).status === 200);
  reset();
  cek("ubah peran diri sendiri -> 400", (await upd("token-super", 1, "WAKIL_DIVISI", "UFS")).status === 400);
  cek("hapus diri sendiri -> 400", (await del("token-super", 1)).status === 400);
  cek("nonaktifkan diri sendiri -> 400", (await aktif("token-super", 1, false)).status === 400);

  /* Penjaga Super Admin terakhir: buat super kedua, nonaktifkan dia
     (boleh — masih ada 1 super aktif), lalu coba hapus/nonaktifkan/
     turunkan dia lagi — harus ditolak karena tinggal 1 super aktif.
     (Penjaga memang tidak bisa dipicu aktor-bukan-diri bila hanya ada
     1 super aktif; ini pertahanan lapis dua, seperti "admin terakhir"
     di QA sebelumnya.) */
  reset();
  const buat2 = await panggilNetlify(modNetlify.handler, "createPengguna", { token: "x", nama: "Super Dua", email: "super2@contoh.com", password: "Kuat123!", role: "SUPER_ADMIN" }, "token-super");
  cek("super buat super kedua -> 200", buat2.status === 200, JSON.stringify(buat2.body));
  const idSuper2 = buat2.body.result?.id;
  cek("super kedua dapat id", typeof idSuper2 === "number" && idSuper2 > 0, JSON.stringify(buat2.body));
  cek("nonaktifkan super kedua (masih ada 1 super aktif) -> 200", (await aktif("token-super", idSuper2, false)).status === 200);
  cek("hapus super kedua yang sudah nonaktif (tinggal 1 super aktif) -> 400", (await del("token-super", idSuper2)).status === 400);
  cek("nonaktifkan lagi super kedua -> 400", (await aktif("token-super", idSuper2, false)).status === 400);
  cek("turunkan peran super kedua -> 400", (await upd("token-super", idSuper2, "ADMIN")).status === 400);
  reset();
  const buat3 = await panggilNetlify(modNetlify.handler, "createPengguna", { token: "x", nama: "Super Tiga", email: "super3@contoh.com", password: "Kuat123!", role: "SUPER_ADMIN" }, "token-super");
  const idSuper3 = buat3.body.result?.id;
  cek("turunkan super ketiga saat ada 2 super aktif -> 200", (await upd("token-super", idSuper3, "ADMIN")).status === 200);

  /* Vercel: spot-check hierarki. */
  reset();
  const vBuat = await panggilVercel(modVercel.default, "createPengguna", { token: "x", nama: "Tes Admin", email: "a@contoh.com", password: "Kuat123!", role: "ADMIN" }, "token-admin");
  cek("[Vercel] admin buat ADMIN -> 403", vBuat.status === 403, JSON.stringify(vBuat.body));
  const vHapus = await panggilVercel(modVercel.default, "deletePengguna", { token: "x", id: 3 }, "token-admin");
  cek("[Vercel] admin hapus ADMIN lain -> 403", vHapus.status === 403, JSON.stringify(vHapus.body));
  const vHapusSuper = await panggilVercel(modVercel.default, "deletePengguna", { token: "x", id: 3 }, "token-super");
  cek("[Vercel] super hapus ADMIN lain -> 200", vHapusSuper.status === 200, JSON.stringify(vHapusSuper.body));
}

/* ================= 4. Hapus pengadaan gabungan mengembalikan status ================= */
console.log("== 4. Gabung simpan status_sebelum_gabung; hapus kembalikan status ==");
for (const [namaHandler, handler, panggil] of [["Netlify", modNetlify.handler, panggilNetlify], ["Vercel", modVercel.default, panggilVercel]]) {
  reset();
  const gabung = await panggil(handler, "gabungPermintaanKePengadaan", { token: "x", permintaanIds: [10, 12], tanggalPengajuan: "2026-12-11", periodeKebutuhan: "Desember 2026", divisi: "Semua Divisi", pemohon: "Super Admin" }, "token-super");
  cek(`[${namaHandler}] gabung [10,12] sebagai super -> 200`, gabung.status === 200, JSON.stringify(gabung.body));
  const patch10 = tulis.find((t) => t.tabel === "permintaan_barang" && t.method === "PATCH" && t.ids?.includes(10));
  const patch12 = tulis.find((t) => t.tabel === "permintaan_barang" && t.method === "PATCH" && t.ids?.includes(12));
  cek(`[${namaHandler}] gabung simpan status_sebelum_gabung DIAJUKAN (id 10)`, patch10?.body?.status_sebelum_gabung === "DIAJUKAN", JSON.stringify(patch10?.body));
  cek(`[${namaHandler}] gabung simpan status_sebelum_gabung DISETUJUI (id 12)`, patch12?.body?.status_sebelum_gabung === "DISETUJUI", JSON.stringify(patch12?.body));
  const idGabung = gabung.body.result?.id;
  const hapusGabung = await panggil(handler, "deletePengadaan", { token: "x", id: idGabung }, "token-super");
  cek(`[${namaHandler}] hapus pengadaan gabungan -> 200`, hapusGabung.status === 200, JSON.stringify(hapusGabung.body));
  const p10 = DB.permintaan_barang.find((p) => p.id === 10);
  const p12 = DB.permintaan_barang.find((p) => p.id === 12);
  cek(`[${namaHandler}] id 10 kembali DIAJUKAN + tautan bersih`, p10?.status === "DIAJUKAN" && p10?.pengadaan_id == null && p10?.status_sebelum_gabung == null, JSON.stringify(p10));
  cek(`[${namaHandler}] id 12 kembali DISETUJUI + tautan bersih`, p12?.status === "DISETUJUI" && p12?.pengadaan_id == null && p12?.status_sebelum_gabung == null, JSON.stringify(p12));

  reset();
  const hapus3 = await panggil(handler, "deletePengadaan", { token: "x", id: 3 }, "token-super");
  cek(`[${namaHandler}] hapus pengadaan fixture (id 3) -> 200`, hapus3.status === 200, JSON.stringify(hapus3.body));
  const p20 = DB.permintaan_barang.find((p) => p.id === 20);
  const p21 = DB.permintaan_barang.find((p) => p.id === 21);
  const p22 = DB.permintaan_barang.find((p) => p.id === 22);
  cek(`[${namaHandler}] id 20 kembali DIAJUKAN`, p20?.status === "DIAJUKAN" && p20?.pengadaan_id == null, JSON.stringify(p20));
  cek(`[${namaHandler}] id 21 kembali DISETUJUI`, p21?.status === "DISETUJUI" && p21?.pengadaan_id == null, JSON.stringify(p21));
  cek(`[${namaHandler}] id 22 (tidak tertaut) tetap DIAJUKAN`, p22?.status === "DIAJUKAN", JSON.stringify(p22));
  cek(`[${namaHandler}] pengadaan 3 benar-benar terhapus`, !DB.pengadaan.some((g) => g.id === 3));

  reset();
  const hapus4 = await panggil(handler, "deletePengadaan", { token: "x", id: 4 }, "token-super");
  cek(`[${namaHandler}] hapus pengadaan tanpa tautan -> 200`, hapus4.status === 200, JSON.stringify(hapus4.body));
  cek(`[${namaHandler}] tidak ada permintaan berubah`, DB.permintaan_barang.every((p) => p.status !== "DALAM PENGADAAN" || p.pengadaan_id === 3));
}

/* ================= 5. Helper optimis client (ASLI dari App.tsx) ================= */
console.log("== 5. Helper optimis client: labelPeran + optimis* ==");
{
  const app = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");
  const requireDeploy = createRequire(join(ROOT, "deploy", "package.json"));
  const esbuild = requireDeploy("esbuild");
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
  function muat(nama) {
    const src = ekstrak(app, nama);
    if (!src) { console.log(`  FAIL ekstrak ${nama}: tidak ditemukan`); gagal++; return null; }
    try {
      const js = esbuild.transformSync(src, { loader: "ts" }).code;
      return eval(`(${js})`);
    } catch (e) { console.log(`  FAIL eval ${nama}: ${e}`); gagal++; return null; }
  }
  const labelPeran = muat("labelPeran");
  const optimisPermintaan = muat("optimisPermintaan");
  const optimisPengadaan = muat("optimisPengadaan");
  const optimisPengguna = muat("optimisPengguna");
  cek("keempat helper bisa diekstrak + dievaluasi", typeof labelPeran === "function" && typeof optimisPermintaan === "function" && typeof optimisPengadaan === "function" && typeof optimisPengguna === "function");

  if (labelPeran) {
    cek("labelPeran SUPER_ADMIN", labelPeran("SUPER_ADMIN", null) === "Super Admin");
    cek("labelPeran ADMIN", labelPeran("ADMIN", null) === "HRGA");
    cek("labelPeran WAKIL_DIVISI", labelPeran("WAKIL_DIVISI", "UFS") === "Wakil Divisi · UFS");
  }

  const dataAwal = {
    pengguna: { id: 1, nama: "Fauzan Abdullah", email: "uzhantheforev@gmail.com", role: "SUPER_ADMIN", divisi: null },
    permintaan: [
      { id: 10, tanggal: "2026-12-03", divisi: "UFS", pemohon: "Wakil UFS", diajukanOleh: "Wakil UFS", userId: 4, pengadaanId: null, statusSebelumGabung: null, barangId: 70, namaBarang: "Kertas A4", spesifikasi: null, jumlah: 5, satuan: "Rim", hargaSatuan: 50000, total: 250000, status: "DIAJUKAN" },
      { id: 12, tanggal: "2026-12-05", divisi: "FFI", pemohon: "Wakil FFI", diajukanOleh: "Wakil FFI", userId: 5, pengadaanId: null, statusSebelumGabung: null, barangId: 70, namaBarang: "Kertas A4", spesifikasi: null, jumlah: 3, satuan: "Rim", hargaSatuan: 50000, total: 150000, status: "DISETUJUI" },
    ],
    pengadaan: [],
  };
  if (optimisPermintaan && optimisPengadaan && optimisPengguna) {
    const tambah = optimisPermintaan(dataAwal, { jenis: "tambah", baris: { id: -1, tanggal: "2026-12-11", divisi: "UFS", pemohon: "Wakil UFS", diajukanOleh: "Wakil UFS", userId: 4, pengadaanId: null, statusSebelumGabung: null, barangId: 71, namaBarang: "Pulpen", spesifikasi: null, jumlah: 2, satuan: "Pcs", hargaSatuan: 3000, total: 6000, status: "DIAJUKAN" } });
    cek("optimis tambah permintaan: baris baru di depan", tambah.permintaan.length === 3 && tambah.permintaan[0].id === -1 && tambah.permintaan[0].namaBarang === "Pulpen");
    cek("data awal tidak berubah (immutabel)", dataAwal.permintaan.length === 2);
    const ubah = optimisPermintaan(dataAwal, { jenis: "ubah", id: 10, patch: { status: "DISETUJUI" } });
    cek("optimis ubah status permintaan", ubah.permintaan.find((p) => p.id === 10)?.status === "DISETUJUI" && ubah.permintaan.find((p) => p.id === 12)?.status === "DISETUJUI");
    const hapus = optimisPermintaan(dataAwal, { jenis: "hapus", id: 12 });
    cek("optimis hapus permintaan", hapus.permintaan.length === 1 && hapus.permintaan[0].id === 10);

    const barisGabung = { id: -999, tanggalPengajuan: "2026-12-11", periodeKebutuhan: "Desember 2026", divisi: "Semua Divisi", pemohon: "Super Admin", status: "DIAJUKAN", keterangan: "Gabungan 2 permintaan divisi", items: [{ id: -1000, barangId: 70, namaBarang: "Kertas A4", merkSpesifikasi: null, satuan: "Rim", qty: 8, hargaSatuan: 50000, keterangan: null }], subtotal: 400000, grandTotal: 400000, fotoTtdUrl: null, verifikasiFoto: null, alasanVerifikasi: null };
    const gabung = optimisPengadaan(dataAwal, { jenis: "gabung", baris: barisGabung, permintaanIds: [10, 12] });
    cek("optimis gabung: pengadaan baru di depan", gabung.pengadaan.length === 1 && gabung.pengadaan[0].id === -999);
    const g10 = gabung.permintaan.find((p) => p.id === 10);
    const g12 = gabung.permintaan.find((p) => p.id === 12);
    cek("optimis gabung: id 10 DALAM PENGADAAN + status lama tersimpan", g10?.status === "DALAM PENGADAAN" && g10?.pengadaanId === -999 && g10?.statusSebelumGabung === "DIAJUKAN", JSON.stringify(g10));
    cek("optimis gabung: id 12 DALAM PENGADAAN + status lama DISETUJUI", g12?.status === "DALAM PENGADAAN" && g12?.statusSebelumGabung === "DISETUJUI", JSON.stringify(g12));
    const ganti = optimisPengadaan(gabung, { jenis: "gantiId", lama: -999, baru: 42 });
    cek("optimis gantiId: pengadaan -999 -> 42", ganti.pengadaan[0].id === 42 && ganti.permintaan.every((p) => p.pengadaanId === 42), JSON.stringify(ganti.permintaan.map((p) => p.pengadaanId)));
    const hapusG = optimisPengadaan(ganti, { jenis: "hapus", id: 42 });
    cek("optimis hapus pengadaan: daftar kosong", hapusG.pengadaan.length === 0);
    cek("optimis hapus pengadaan: id 10 kembali DIAJUKAN", hapusG.permintaan.find((p) => p.id === 10)?.status === "DIAJUKAN" && hapusG.permintaan.find((p) => p.id === 10)?.pengadaanId === null, JSON.stringify(hapusG.permintaan.find((p) => p.id === 10)));
    cek("optimis hapus pengadaan: id 12 kembali DISETUJUI", hapusG.permintaan.find((p) => p.id === 12)?.status === "DISETUJUI", JSON.stringify(hapusG.permintaan.find((p) => p.id === 12)));

    const daftar = [
      { id: 1, nama: "Fauzan Abdullah", email: "uzhantheforev@gmail.com", role: "SUPER_ADMIN", divisi: null, aktif: true, dibuat: "2026-12-01" },
      { id: 2, nama: "Admin GA", email: "admin@contoh.com", role: "ADMIN", divisi: null, aktif: true, dibuat: "2026-12-01" },
    ];
    const tUser = optimisPengguna(daftar, { jenis: "tambah", baris: { id: -1, nama: "Wakil Baru", email: "w@contoh.com", role: "WAKIL_DIVISI", divisi: "UFS", aktif: true, dibuat: "2026-12-11" } });
    cek("optimis tambah pengguna", tUser.length === 3 && tUser[0].id === -1);
    const uUser = optimisPengguna(daftar, { jenis: "ubah", id: 2, patch: { aktif: false } });
    cek("optimis ubah aktif pengguna", uUser.find((u) => u.id === 2)?.aktif === false && uUser.find((u) => u.id === 1)?.aktif === true);
    const hUser = optimisPengguna(daftar, { jenis: "hapus", id: 2 });
    cek("optimis hapus pengguna", hUser.length === 1 && hUser[0].id === 1);
  }
}

/* ================= 6. Cek statis: migrasi, 1:1 API, client ================= */
console.log("== 6. Cek statis: migrasi 0002, 1:1 API, client ==");
{
  const app = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");
  const vercel = readFileSync(join(ROOT, "deploy", "api", "index.js"), "utf-8");
  const netlify = readFileSync(join(ROOT, "deploy", "netlify", "functions", "api.mjs"), "utf-8");
  const migrasi = readFileSync(join(ROOT, "supabase", "migrations", "202612110002_super_admin.sql"), "utf-8");
  cek("migrasi 0002: peran 3 nilai", /check \(role in \('SUPER_ADMIN', 'ADMIN', 'WAKIL_DIVISI'\)\)/.test(migrasi));
  cek("migrasi 0002: Zan jadi SUPER_ADMIN", /update public\.users set role = 'SUPER_ADMIN'/.test(migrasi) && migrasi.includes("uzhantheforev@gmail.com"));
  cek("migrasi 0002: kolom status_sebelum_gabung", /add column if not exists status_sebelum_gabung/.test(migrasi));
  cek("migrasi 0002: verifikasi peran + kolom", migrasi.includes("pengguna_super_admin") && migrasi.includes("super_admin_zan") && migrasi.includes("kolom_status_sebelum_gabung"));
  cek("migrasi 0002: idempoten (DO block + if not exists)", migrasi.includes("do $$") && migrasi.includes("if not exists"));
  for (const pola of [
    "function requireSuperAdmin", "function jumlahAktifPeran", "status_sebelum_gabung",
    "Super Admin terakhir", "Hanya Super Admin/Owner yang bisa membuat akun Owner/Admin/Super Admin",
    "Hanya Super Admin/Owner yang bisa menghapus akun Owner/Admin/Super Admin",
  ]) {
    cek(`pola "${pola}" ada di KEDUA file API`, vercel.includes(pola) && netlify.includes(pola));
  }
  /* Wilayah logika bisnis harus identik (di luar header/adaptor/IP/
     origin yang memang beda): potong dari "Pengguna dari sesi" sampai
     handler, buang baris adaptor yang sudah dikenal, lalu bandingkan. */
  const wilayah = (src, akhir) => {
    const mulai = src.indexOf("/* ---------------- Pengguna dari sesi");
    const stop = src.indexOf(akhir);
    return src.slice(mulai, stop).split("\n").filter((b) => !/x-real-ip|x-nf-client-connection-ip|Vercel memasang|supaya file ini tetap bisa|Logika inti — identik dengan handler Netlify|supaya adaptor Vercel di bawah bisa memakainya/.test(b)).join("\n").replace(/\n+$/, "");
  };
  const wVercel = wilayah(vercel, "async function tangani(event)");
  const wNetlify = wilayah(netlify, "export async function handler(event)");
  cek("wilayah logika bisnis Vercel = Netlify (1:1)", wVercel.length > 1000 && wVercel === wNetlify, `panjang Vercel ${wVercel.length} vs Netlify ${wNetlify.length}`);
  cek("client: labelPeran + helper optimis ada", app.includes("function labelPeran") && app.includes("function optimisPermintaan") && app.includes("function optimisPengadaan") && app.includes("function optimisPengguna"));
  /* Chip sidebar/drawer memakai labelPeran dari profil server; pola lama
     `... ? "Super Admin" : "HRGA"` adalah flicker peran salah sebelum
     profil termuat (diperbaiki 11 Des 2026, lihat qa-ganti-akun.mjs). */
  cek("client: sidebar tampilkan Super Admin", app.includes("labelPeran(pengguna.role, pengguna.divisi)") && !app.includes('"Super Admin" : "HRGA"'));
  cek("client: indikator Memuat ulang data ada", app.includes("Memuat ulang data…"));
  cek("client: Kelola Pengguna batasi aksi akun ADMIN/SUPER_ADMIN", app.includes("bolehKelolaAkun") && app.includes("Hanya Super Admin/Owner yang bisa mengubah akun Owner/Admin/Super Admin"));
  cek("client: opsi Super Admin hanya untuk Super Admin/Owner", app.includes('{sayaSuper && <option value="SUPER_ADMIN">Super Admin</option>}'));
  cek("client: onMutate/onSettled optimis di 3 view", (app.match(/onMutate:/g) || []).length >= 10 && (app.match(/onSettled:/g) || []).length >= 10);
  cek("registrasi publik tetap tertutup di kode", vercel.includes("if (!ALLOW_REGISTRATION)") && netlify.includes("if (!ALLOW_REGISTRATION)"));
  /* Registrasi publik tertutup secara perilaku (env ALLOW_REGISTRATION=false
     di skrip ini, seperti di live). */
  reset();
  const regN = await panggilNetlify(modNetlify.handler, "register", { nama: "Penyerang", email: "x@contoh.com", password: "Kuat123!" });
  cek("register publik ditolak -> 403 (Netlify)", regN.status === 403, JSON.stringify(regN.body));
  const regV = await panggilVercel(modVercel.default, "register", { nama: "Penyerang", email: "x@contoh.com", password: "Kuat123!" });
  cek("register publik ditolak -> 403 (Vercel)", regV.status === 403, JSON.stringify(regV.body));
}

console.log(`\n${lolos} lolos, ${gagal} gagal`);
process.exit(gagal > 0 ? 1 : 0);

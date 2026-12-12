/* QA Role OWNER + registrasi dibuka lagi sementara (Zan, 11 Des 2026
   20:08 WIB): Pak Yudha (owner) daftar sendiri, Zan mempromosikan
   akunnya jadi Owner di Kelola Pengguna, lalu registrasi ditutup lagi.
   - OWNER haknya SAMA seperti SUPER_ADMIN (Zan, 12 Des 2026):
     getData penuh + harga terlihat, Kelola Pengguna semua peran,
     KECUALI tidak melihat akun Super Admin + status online.
     (Catatan lama:) hanya SUPER_ADMIN yang
     boleh membuat/mengubah/menghapus/menonaktifkan/reset akun
     OWNER/ADMIN/SUPER_ADMIN; Owner + HRGA hanya mengelola Wakil.
   - Registrasi (env ALLOW_REGISTRATION=true): akun baru SELALU
     WAKIL_DIVISI divisi kosong (input role dari client diabaikan),
     payload getData kosong total, tidak bisa membuat permintaan,
     sampai Super Admin mengaktifkan. Env mati -> 403.
   - namaHrga tetap akun ADMIN (Rifa): Owner tidak jadi pemohon
     pengadaan walau dia yang membuat pengadaannya.
   Menjalankan handler Netlify DAN Vercel ASLI dengan fetch di-stub
   (Supabase tiruan di memori, pola qa-super-admin).
   Jalankan: node scripts/qa-owner.mjs
   Keluar non-zero bila ada cek yang gagal. */
import { createHash, pbkdf2Sync } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(DIR, "..");
process.env.SUPABASE_URL = "https://test.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";

let lolos = 0;
let gagal = 0;
function cek(nama, ok, info = "") {
  if (ok) { lolos++; console.log(`  OK   ${nama}`); }
  else { gagal++; console.log(`  FAIL ${nama} ${info}`); }
}

/* ---------- Supabase tiruan (pola qa-super-admin) ---------- */
const sha256 = (t) => createHash("sha256").update(t).digest("hex");
const hashPw = (pw, saltHex) =>
  pbkdf2Sync(pw, Buffer.from(saltHex, "hex"), 100_000, 32, "sha256").toString("hex");
const SALT = "dd".repeat(16);

let DB;
let tulis = [];

function fixtures() {
  return {
    users: [
      { id: 1, nama: "Fauzan Abdullah", email: "uzhantheforev@gmail.com", password_hash: hashPw("Super123!", SALT), salt: SALT, role: "SUPER_ADMIN", divisi: null, aktif: true, created_at: "2026-12-01T00:00:00Z" },
      { id: 2, nama: "Rifa Alya Yunizar", email: "rifa@contoh.com", password_hash: hashPw("Admin123!", SALT), salt: SALT, role: "ADMIN", divisi: null, aktif: true, created_at: "2026-12-01T00:00:00Z" },
      { id: 3, nama: "Yudha", email: "yudha@contoh.com", password_hash: hashPw("Owner123!", SALT), salt: SALT, role: "OWNER", divisi: null, aktif: true, created_at: "2026-12-11T00:00:00Z" },
      { id: 4, nama: "Wakil UFS", email: "wakil-ufs@contoh.com", password_hash: hashPw("Wakil123!", SALT), salt: SALT, role: "WAKIL_DIVISI", divisi: "UFS", aktif: true, created_at: "2026-12-02T00:00:00Z" },
      { id: 5, nama: "Baru Daftar", email: "baru@contoh.com", password_hash: hashPw("Baru123!", SALT), salt: SALT, role: "WAKIL_DIVISI", divisi: null, aktif: true, created_at: "2026-12-11T00:00:00Z" },
    ],
    sessions: {
      [sha256("token-super")]: { email: "uzhantheforev@gmail.com", nama: "Fauzan Abdullah", expires_at: new Date(Date.now() + 3600_000).toISOString() },
      [sha256("token-admin")]: { email: "rifa@contoh.com", nama: "Rifa Alya Yunizar", expires_at: new Date(Date.now() + 3600_000).toISOString() },
      [sha256("token-owner")]: { email: "yudha@contoh.com", nama: "Yudha", expires_at: new Date(Date.now() + 3600_000).toISOString() },
      [sha256("token-wakil")]: { email: "wakil-ufs@contoh.com", nama: "Wakil UFS", expires_at: new Date(Date.now() + 3600_000).toISOString() },
      [sha256("token-baru")]: { email: "baru@contoh.com", nama: "Baru Daftar", expires_at: new Date(Date.now() + 3600_000).toISOString() },
    },
    master_items: [{ id: 1, category: "divisi", name: "Kantor Pusat", code: "KPS" }],
    assets: [],
    kendaraan: [],
    servis_kendaraan: [],
    stok_gudang: [{ id: 1, kode: "GDA-ATK", nama: "Gudang ATK" }],
    stok_barang: [
      { id: 70, kode_barang: "ATK-070", jenis_barang: "ATK", nama_barang: "Kertas A4", satuan: "Rim", harga_satuan: 50000, stok_awal: 20, stok_minimum: 5 },
    ],
    stok_transaksi: [],
    permintaan_barang: [
      { id: 10, tanggal: "2026-12-03", divisi: "UFS", pemohon: "Wakil UFS", user_id: 4, pengadaan_id: null, status_sebelum_gabung: null, barang_id: 70, nama_barang: "Kertas A4", spesifikasi: null, jumlah: 5, satuan: "Rim", harga_satuan: 50000, total: 250000, status: "DIAJUKAN" },
    ],
    pengadaan: [
      { id: 3, tanggal_pengajuan: "2026-12-01", periode_kebutuhan: "Desember 2026", divisi: "HRGA", pemohon: "Rifa Alya Yunizar", status: "DIAJUKAN", keterangan: null, foto_ttd_key: null, verifikasi_foto: null, alasan_verifikasi: null },
    ],
    pengadaan_item: [
      { id: 1, pengadaan_id: 3, barang_id: 70, nama_barang: "Kertas A4", merk_spesifikasi: null, satuan: "Rim", qty: 2, harga_satuan: 50000, keterangan: null },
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

/* Registrasi dibuka: modul diimpor dengan env true. */
process.env.ALLOW_REGISTRATION = "true";
const modNetlify = await import(pathToFileURL(join(ROOT, "deploy", "netlify", "functions", "api.mjs")).href + "?uji=owner-on");
const modVercel = await import(pathToFileURL(join(ROOT, "deploy", "api", "index.js")).href + "?uji=owner-on");
/* Registrasi ditutup: impor ulang (cache-bust) dengan env false. */
process.env.ALLOW_REGISTRATION = "false";
const modNetlifyOff = await import(pathToFileURL(join(ROOT, "deploy", "netlify", "functions", "api.mjs")).href + "?uji=owner-off");
const modVercelOff = await import(pathToFileURL(join(ROOT, "deploy", "api", "index.js")).href + "?uji=owner-off");

function reset() {
  DB = fixtures();
  tulis = [];
}

const HANDLERS = [["Netlify", modNetlify.handler, panggilNetlify], ["Vercel", modVercel.default, panggilVercel]];

/* ================= 1. Owner operasional penuh ================= */
console.log("== 1. getData Owner: penuh + harga terlihat + namaHrga tetap Rifa ==");
for (const [namaHandler, handler, panggil] of HANDLERS) {
  reset();
  const r = await panggil(handler, "getData", { token: "x" }, "token-owner");
  cek(`[${namaHandler}] owner getData 200`, r.status === 200, JSON.stringify(r.body));
  cek(`[${namaHandler}] pengguna owner dikenali (OWNER)`, r.body.result?.pengguna?.role === "OWNER", JSON.stringify(r.body.result?.pengguna));
  cek(`[${namaHandler}] owner lihat pengadaan + permintaan + stok`, (r.body.result?.pengadaan || []).length === 1 && (r.body.result?.permintaan || []).length === 1 && (r.body.result?.stokBarang || []).length === 1);
  cek(`[${namaHandler}] harga terlihat untuk owner`, r.body.result?.stokBarang?.[0]?.hargaSatuan === 50000, JSON.stringify(r.body.result?.stokBarang?.[0]));
  cek(`[${namaHandler}] namaHrga tetap Rifa (bukan Owner)`, r.body.result?.namaHrga === "Rifa Alya Yunizar", JSON.stringify(r.body.result?.namaHrga));

  const lp = await panggil(handler, "listPengguna", { token: "x" }, "token-owner");
  cek(`[${namaHandler}] owner listPengguna 200 + role OWNER terbaca`, lp.status === 200 && (lp.body.result?.pengguna || []).some((u) => u.role === "OWNER"), JSON.stringify(lp.body));
}

/* ================= 2. Hierarki Kelola Pengguna ================= */
console.log("== 2. Hierarki: Owner setara Super Admin; HRGA hanya Wakil ==");
for (const [namaHandler, handler, panggil] of HANDLERS) {
  reset();
  const buat = (role, token, email) => panggil(handler, "createPengguna", { token: "x", nama: "Tes Baru", email, password: "Kuat123!", role, divisi: role === "WAKIL_DIVISI" ? "UFS" : undefined }, token);
  cek(`[${namaHandler}] owner buat WAKIL -> 200`, (await buat("WAKIL_DIVISI", "token-owner", "w1@contoh.com")).status === 200);
  cek(`[${namaHandler}] owner buat OWNER -> 200`, (await buat("OWNER", "token-owner", "o1@contoh.com")).status === 200);
  cek(`[${namaHandler}] owner buat ADMIN -> 200`, (await buat("ADMIN", "token-owner", "a1@contoh.com")).status === 200);
  cek(`[${namaHandler}] owner buat SUPER_ADMIN -> 200`, (await buat("SUPER_ADMIN", "token-owner", "s1@contoh.com")).status === 200);
  cek(`[${namaHandler}] HRGA buat OWNER -> 403`, (await buat("OWNER", "token-admin", "o2@contoh.com")).status === 403);
  cek(`[${namaHandler}] super buat OWNER -> 200`, (await buat("OWNER", "token-super", "o3@contoh.com")).status === 200);

  reset();
  const upd = (token, id, role, divisi) => panggil(handler, "updatePengguna", { token: "x", id, nama: "Nama Baru", role, divisi }, token);
  const del = (token, id) => panggil(handler, "deletePengguna", { token: "x", id }, token);
  const aktif = (token, id, a) => panggil(handler, "setAktifPengguna", { token: "x", id, aktif: a }, token);
  const resetPw = (token, id) => panggil(handler, "resetPasswordPengguna", { token: "x", id, password: "Baru123!" }, token);

  cek(`[${namaHandler}] owner ubah WAKIL -> 200`, (await upd("token-owner", 4, "WAKIL_DIVISI", "FFI")).status === 200);
  reset();
  cek(`[${namaHandler}] owner promosikan wakil jadi OWNER -> 200`, (await upd("token-owner", 4, "OWNER")).status === 200);
  reset();
  const daftarOwner = (await panggil(handler, "listPengguna", { token: "x" }, "token-owner")).body.result?.pengguna || [];
  cek(`[${namaHandler}] owner TIDAK lihat akun SUPER_ADMIN di daftar`, !daftarOwner.some((u) => u.role === "SUPER_ADMIN"));
  cek(`[${namaHandler}] owner TIDAK terima field online/last_seen_at`, daftarOwner.every((u) => !("online" in u) && !("last_seen_at" in u)));
  cek(`[${namaHandler}] owner hapus SUPER_ADMIN terakhir -> 400`, (await del("token-owner", 1)).status === 400);
  cek(`[${namaHandler}] owner nonaktifkan SUPER_ADMIN terakhir -> 400`, (await aktif("token-owner", 1, false)).status === 400);
  cek(`[${namaHandler}] owner turunkan SUPER_ADMIN terakhir -> 400`, (await upd("token-owner", 1, "ADMIN")).status === 400);
  cek(`[${namaHandler}] HRGA ubah akun OWNER -> 403`, (await upd("token-admin", 3, "WAKIL_DIVISI", "UFS")).status === 403);
  cek(`[${namaHandler}] HRGA hapus akun OWNER -> 403`, (await del("token-admin", 3)).status === 403);
  cek(`[${namaHandler}] HRGA nonaktifkan akun OWNER -> 403`, (await aktif("token-admin", 3, false)).status === 403);
  cek(`[${namaHandler}] HRGA reset password OWNER -> 403`, (await resetPw("token-admin", 3)).status === 403);
  cek(`[${namaHandler}] owner reset password ADMIN -> 200`, (await resetPw("token-owner", 2)).status === 200);
  cek(`[${namaHandler}] owner hapus ADMIN -> 200`, (await del("token-owner", 2)).status === 200);
  cek(`[${namaHandler}] owner hapus diri sendiri -> 400`, (await del("token-owner", 3)).status === 400);
  cek(`[${namaHandler}] owner nonaktifkan diri sendiri -> 400`, (await aktif("token-owner", 3, false)).status === 400);
  cek(`[${namaHandler}] owner ubah peran diri sendiri -> 400`, (await upd("token-owner", 3, "WAKIL_DIVISI", "UFS")).status === 400);

  reset();
  cek(`[${namaHandler}] super promosikan akun baru daftar jadi OWNER -> 200`, (await upd("token-super", 5, "OWNER")).status === 200);
  cek(`[${namaHandler}] role tersimpan OWNER + divisi kosong`, DB.users.find((u) => u.id === 5)?.role === "OWNER" && DB.users.find((u) => u.id === 5)?.divisi == null);
  reset();
  cek(`[${namaHandler}] super turunkan OWNER jadi WAKIL -> 200`, (await upd("token-super", 3, "WAKIL_DIVISI", "UFS")).status === 200);
  reset();
  cek(`[${namaHandler}] super hapus OWNER -> 200`, (await del("token-super", 3)).status === 200);
  reset();
  cek(`[${namaHandler}] super reset password OWNER -> 200`, (await resetPw("token-super", 3)).status === 200);
}

/* ================= 3. Owner buat pengadaan: pemohon tetap Rifa ================= */
console.log("== 3. createPengadaan oleh Owner: pemohon tetap HRGA ==");
for (const [namaHandler, handler, panggil] of HANDLERS) {
  reset();
  const r = await panggil(handler, "createPengadaan", {
    token: "x", tanggalPengajuan: "2026-12-11", periodeKebutuhan: "Desember 2026",
    divisi: "HRGA", pemohon: "Yudha",
    items: [{ namaBarang: "Kertas A4", barangId: 70, satuan: "Rim", qty: 1, hargaSatuan: 50000 }],
  }, "token-owner");
  cek(`[${namaHandler}] owner buat pengadaan -> 200`, r.status === 200, JSON.stringify(r.body));
  const baru = DB.pengadaan.find((g) => g.id === r.body.result?.id);
  cek(`[${namaHandler}] pemohon tersimpan Rifa Alya Yunizar`, baru?.pemohon === "Rifa Alya Yunizar", JSON.stringify(baru));
}

/* ================= 4. Registrasi dibuka: akun baru belum diaktifkan ================= */
console.log("== 4. Registrasi env=true: WAKIL_DIVISI divisi kosong, payload kosong ==");
for (const [namaHandler, handler, panggil] of HANDLERS) {
  reset();
  /* Client nakal mengirim role OWNER — harus diabaikan server. */
  const r = await panggil(handler, "register", { nama: "Yudha Tes", email: "yudha-tes@contoh.com", password: "Kuat123!", role: "OWNER" }, "token-apa-saja");
  cek(`[${namaHandler}] register -> 200 ok`, r.status === 200 && r.body.result?.ok === true, JSON.stringify(r.body));
  const row = DB.users.find((u) => u.email === "yudha-tes@contoh.com");
  cek(`[${namaHandler}] akun baru WAKIL_DIVISI + divisi kosong (bukan OWNER/ADMIN)`, row?.role === "WAKIL_DIVISI" && row?.divisi == null, JSON.stringify(row && { role: row.role, divisi: row.divisi }));

  /* Sesi manual untuk akun baru -> getData harus kosong total. */
  DB.sessions[sha256("token-yudha-tes")] = { email: "yudha-tes@contoh.com", nama: "Yudha Tes", expires_at: new Date(Date.now() + 3600_000).toISOString() };
  const g = await panggil(handler, "getData", { token: "x" }, "token-yudha-tes");
  const hasil = g.body.result || {};
  cek(`[${namaHandler}] getData akun baru: tanpa katalog/permintaan/pengadaan/aset/master`,
    (hasil.stokBarang || []).length === 0 && (hasil.permintaan || []).length === 0 &&
    (hasil.pengadaan || []).length === 0 && (hasil.assets || []).length === 0 &&
    (hasil.masters || []).length === 0 && hasil.namaHrga === null, JSON.stringify(hasil.pengguna));
  cek(`[${namaHandler}] pengguna akun baru WAKIL_DIVISI divisi null`, hasil.pengguna?.role === "WAKIL_DIVISI" && hasil.pengguna?.divisi == null);

  const cp = await panggil(handler, "createPermintaan", {
    token: "x", tanggal: "2026-12-11", divisi: "UFS", pemohon: "Yudha Tes",
    namaBarang: "Kertas A4", jumlah: 1, satuan: "Rim",
  }, "token-yudha-tes");
  cek(`[${namaHandler}] akun belum diaktifkan buat permintaan -> 403`, cp.status === 403, JSON.stringify(cp.body));
  const cpm = await panggil(handler, "createPermintaanMulti", {
    token: "x", tanggal: "2026-12-11", divisi: "UFS", pemohon: "Yudha Tes",
    items: [{ namaBarang: "Kertas A4", jumlah: 1, satuan: "Rim" }],
  }, "token-yudha-tes");
  cek(`[${namaHandler}] akun belum diaktifkan buat permintaan multi -> 403`, cpm.status === 403, JSON.stringify(cpm.body));

  const dup = await panggil(handler, "register", { nama: "Yudha Tes", email: "yudha-tes@contoh.com", password: "Kuat123!" }, "token-apa-saja");
  cek(`[${namaHandler}] register email sama -> ok:false`, dup.status === 200 && dup.body.result?.ok === false, JSON.stringify(dup.body));
}

/* Akun pending fixture (id 5) juga payload kosong + tidak bisa create. */
{
  reset();
  const g = await panggilNetlify(modNetlify.handler, "getData", { token: "x" }, "token-baru");
  cek("fixture pending getData kosong", (g.body.result?.stokBarang || []).length === 0 && (g.body.result?.permintaan || []).length === 0);
}

/* ================= 5. Registrasi ditutup: 403 ================= */
console.log("== 5. Registrasi env=false -> 403 ==");
for (const [namaHandler, handler, panggil] of [["Netlify", modNetlifyOff.handler, panggilNetlify], ["Vercel", modVercelOff.default, panggilVercel]]) {
  reset();
  const r = await panggil(handler, "register", { nama: "Tes Tutup", email: "tutup@contoh.com", password: "Kuat123!" }, "token-apa-saja");
  cek(`[${namaHandler}] register saat ditutup -> 403`, r.status === 403, JSON.stringify(r.body));
  cek(`[${namaHandler}] tidak ada akun tercipta`, !DB.users.some((u) => u.email === "tutup@contoh.com"));
  const login = await panggil(handler, "login", { email: "yudha@contoh.com", password: "Owner123!" }, "token-apa-saja");
  cek(`[${namaHandler}] login owner tetap jalan saat registrasi ditutup`, login.status === 200 && login.body.result?.ok === true, JSON.stringify(login.body));
}

/* ================= 6. Statis: migrasi + client + API ================= */
console.log("== 6. Statis: migrasi 202612110007 + client + kedua API ==");
{
  const migrasi = readFileSync(join(ROOT, "supabase", "migrations", "202612110007_role_owner.sql"), "utf8");
  cek("migrasi: constraint role memuat OWNER", migrasi.includes("check (role in ('SUPER_ADMIN', 'OWNER', 'ADMIN', 'WAKIL_DIVISI'))"));
  cek("migrasi: constraint wakil-wajib-divisi dihapus", migrasi.includes("drop constraint if exists users_divisi_wakil_check"));
  cek("migrasi: default role WAKIL_DIVISI", migrasi.includes("alter column role set default 'WAKIL_DIVISI'"));
  cek("migrasi: verifikasi satu query UNION ALL", (migrasi.match(/union all/g) || []).length >= 7);

  const app = readFileSync(join(ROOT, "client", "src", "App.tsx"), "utf8");
  cek("client: labelPeran OWNER = Owner", app.includes('if (role === "OWNER") return "Owner";'));
  cek("client: opsi Owner hanya untuk Super Admin/Owner (buat + edit)", (app.match(/\{sayaSuper && <option value="OWNER">Owner<\/option>\}/g) || []).length === 2);
  cek("client: tautan Daftar akun di login", app.includes("Daftar akun") && app.includes("api.register("));
  cek("client: form daftar nama + konfirmasi password", app.includes("Nama Lengkap") && app.includes("Konfirmasi Password"));
  cek("client: teks 'Belum punya akun?' tidak kembali", !app.includes("Belum punya akun"));
  cek("client: layar akun belum diaktifkan", app.includes("Akun Anda belum diaktifkan"));

  for (const berkas of ["deploy/api/index.js", "deploy/netlify/functions/api.mjs"]) {
    const api = readFileSync(join(ROOT, berkas), "utf8");
    cek(`${berkas}: register paksa WAKIL_DIVISI divisi null`, api.includes('role: "WAKIL_DIVISI", divisi: null'));
    cek(`${berkas}: enum peran memuat OWNER (2x)`, (api.match(/z\.enum\(\["SUPER_ADMIN", "OWNER", "ADMIN", "WAKIL_DIVISI"\]\)/g) || []).length === 2);
    cek(`${berkas}: normalisasi OWNER lolos`, api.includes('u.role === "OWNER"'));
  }
}

console.log(`\nRINGKASAN: ${lolos} lolos, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);

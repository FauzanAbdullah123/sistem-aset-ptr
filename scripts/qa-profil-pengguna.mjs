/* QA Pengaturan Profil (Zan, 17 Des 2026): informasi profil + foto,
   ganti email/password wajib password saat ini, perangkat login +
   keluar sesi lain. Handler Netlify DAN Vercel asli, stub Supabase.
   Jalankan: node scripts/qa-profil-pengguna.mjs */
import { pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, pbkdf2Sync } from "node:crypto";

const DIR = dirname(fileURLToPath(import.meta.url));
process.env.SUPABASE_URL = "https://test.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
process.env.ALLOW_REGISTRATION = "false";

let lolos = 0, gagal = 0;
function cek(nama, ok, info = "") {
  if (ok) { lolos++; console.log(`  OK   ${nama}`); }
  else { gagal++; console.log(`  FAIL ${nama} ${info}`); }
}

const SALT = "ab".repeat(16);
const hashPw = (pw, salt = SALT) => pbkdf2Sync(pw, Buffer.from(salt, "hex"), 100_000, 32, "sha256").toString("hex");
const sha256 = (t) => createHash("sha256").update(t).digest("hex");
const TOKEN = "token-sesi-saat-ini";

let DB;
function resetDB() {
  DB = {
    users: [
      { id: 1, nama: "Fauzan Abdullah", email: "zan@contoh.com", password_hash: hashPw("Password1!"), salt: SALT, role: "SUPER_ADMIN", divisi: null, aktif: true, foto_key: null },
      { id: 2, nama: "Rifa Alya Yunizar", email: "rifa@contoh.com", password_hash: hashPw("Password2!"), salt: SALT, role: "ADMIN", divisi: null, aktif: true, foto_key: null },
      { id: 3, nama: "Wakil Kino", email: "wakil@contoh.com", password_hash: hashPw("Password3!"), salt: SALT, role: "WAKIL_DIVISI", divisi: "Kino GT", aktif: true, foto_key: null },
    ],
    login_attempts: [],
    sessions: [
      { id: 10, token_hash: sha256(TOKEN), email: "zan@contoh.com", nama: "Fauzan Abdullah", expires_at: new Date(Date.now() + 86400_000).toISOString(), created_at: "2026-12-17T01:00:00Z", last_seen_at: new Date().toISOString(), ip_address: "103.1.2.3", user_agent: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36" },
      { id: 11, token_hash: sha256("token-laptop"), email: "zan@contoh.com", nama: "Fauzan Abdullah", expires_at: new Date(Date.now() + 86400_000).toISOString(), created_at: "2026-12-16T01:00:00Z", last_seen_at: "2026-12-16T05:00:00Z", ip_address: "103.1.2.4", user_agent: "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/120 Safari/537.36" },
      { id: 12, token_hash: sha256("token-rifa"), email: "rifa@contoh.com", nama: "Rifa Alya Yunizar", expires_at: new Date(Date.now() + 86400_000).toISOString(), created_at: "2026-12-16T01:00:00Z", last_seen_at: null, ip_address: null, user_agent: null },
      { id: 13, token_hash: sha256("token-wakil"), email: "wakil@contoh.com", nama: "Wakil Kino", expires_at: new Date(Date.now() + 86400_000).toISOString(), created_at: "2026-12-16T01:00:00Z", last_seen_at: null, ip_address: null, user_agent: null },
    ],
  };
}
resetDB();
const storage = new Map();

function jsonRes(status, obj) {
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(obj), json: async () => obj };
}
function saring(rows, params) {
  let hasil = [...rows];
  for (const [kunci, nilai] of params.entries()) {
    if (["select", "order", "limit"].includes(kunci)) continue;
    const m = /^(eq|neq|ilike|like)\.(.*)$/.exec(nilai);
    if (!m) continue;
    const [, op, mentah] = m;
    const v = mentah.replace(/^"|"$/g, "");
    hasil = hasil.filter((r) => {
      const sel = r[kunci];
      if (op === "eq") return String(sel) === v;
      if (op === "neq") return String(sel) !== v;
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
  if (u.pathname.startsWith("/storage/v1/object/sign/")) {
    const key = u.pathname.replace("/storage/v1/object/sign/foto-aset/", "");
    return jsonRes(200, { signedURL: `/object/sign/foto-aset/${key}?token=tes` });
  }
  if (u.pathname.startsWith("/storage/v1/object/foto-aset/")) {
    const key = u.pathname.replace("/storage/v1/object/foto-aset/", "");
    if (method === "POST") { storage.set(key, opts.body); return jsonRes(200, { Key: key }); }
    if (method === "DELETE") { storage.delete(key); return jsonRes(200, {}); }
  }
  const tabel = u.pathname.replace("/rest/v1/", "");
  if (!(tabel in DB)) return jsonRes(404, { error: "tabel tidak distub: " + tabel });
  const body = opts.body ? JSON.parse(opts.body) : null;
  if (method === "GET") return jsonRes(200, saring(DB[tabel], u.searchParams));
  if (method === "POST") {
    const baris = Array.isArray(body) ? body : [body];
    const dibuat = baris.map((b, i) => ({ id: 1000 + DB[tabel].length + i, ...b }));
    DB[tabel].push(...dibuat);
    return jsonRes(201, dibuat);
  }
  if (method === "PATCH") {
    for (const r of saring(DB[tabel], u.searchParams)) Object.assign(r, body);
    return jsonRes(200, {});
  }
  if (method === "DELETE") {
    const target = saring(DB[tabel], u.searchParams);
    const ids = new Set(target.map((r) => r.id));
    DB[tabel] = DB[tabel].filter((r) => !ids.has(r.id));
    return jsonRes(200, target);
  }
  return jsonRes(405, {});
};

const headers = { "x-ptr-request": "1", cookie: `ptr_session=${TOKEN}`, host: "test.local", "user-agent": "Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile", "x-real-ip": "103.1.2.3" };
const headersToken = (token) => ({ ...headers, cookie: `ptr_session=${token}` });
async function panggilNetlify(handler, action, args, token = TOKEN) {
  const res = await handler({ httpMethod: "POST", headers: headersToken(token), body: JSON.stringify({ action, args }) });
  return { status: res.statusCode, body: JSON.parse(res.body) };
}
async function panggilVercel(handler, action, args, token = TOKEN) {
  let statusCode = 0, body = "";
  const res = { setHeader() {}, status(c) { statusCode = c; return this; }, send(b) { body = b; return this; } };
  await handler({ method: "POST", headers: headersToken(token), body: { action, args } }, res);
  return { status: statusCode, body: JSON.parse(body) };
}

const PNG_KECIL = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(100)]).toString("base64");
const PNG_BESAR = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(2 * 1024 * 1024 + 10)]).toString("base64");

async function skenario(label, panggil, handler) {
  console.log(`== ${label} ==`);
  resetDB();
  storage.clear();
  const call = (action, args = {}) => panggil(handler, action, { token: "x", ...args });

  // getProfil: hanya sesi sendiri, sesi saat ini ditandai + perangkat/IP
  let r = await call("getProfil");
  cek("getProfil 200", r.status === 200, JSON.stringify(r.body));
  cek("profil akun sendiri", r.body.result?.profil?.email === "zan@contoh.com");
  cek("sesi hanya milik sendiri (2)", r.body.result?.sesi?.length === 2, JSON.stringify(r.body.result?.sesi));
  const saatIni = r.body.result?.sesi?.find((s) => s.saatIni);
  cek("sesi saat ini Android + IP", saatIni?.perangkat?.includes("Android") && saatIni?.ip === "103.1.2.3", JSON.stringify(saatIni));

  // ganti nama + foto png kecil
  r = await call("updateProfil", { nama: "Fauzan A", foto: { dataBase64: PNG_KECIL, mimeType: "image/png" } });
  cek("updateProfil nama+foto 200", r.status === 200 && r.body.result?.nama === "Fauzan A", JSON.stringify(r.body));
  cek("foto_key tersimpan + fotoUrl ada", !!DB.users[0].foto_key && !!r.body.result?.fotoUrl);
  cek("nama sesi ikut berubah", DB.sessions.filter((s) => s.email === "zan@contoh.com").every((s) => s.nama === "Fauzan A"));
  cek("akun orang lain tidak berubah", DB.users[1].nama === "Rifa Alya Yunizar" && DB.users[1].foto_key === null);

  // foto >2MB ditolak, tipe salah ditolak
  r = await call("updateProfil", { nama: "Fauzan A", foto: { dataBase64: PNG_BESAR, mimeType: "image/png" } });
  cek("foto >2MB ditolak", r.status === 400 && /2 MB/.test(r.body.error?.message ?? ""), JSON.stringify(r.body));
  r = await call("updateProfil", { nama: "Fauzan A", foto: { dataBase64: PNG_KECIL, mimeType: "image/gif" } });
  cek("foto gif ditolak", r.status === 400, JSON.stringify(r.body));

  // hapus foto
  const keyLama = DB.users[0].foto_key;
  r = await call("updateProfil", { nama: "Fauzan A", hapusFoto: true });
  cek("hapus foto 200 + foto_key null", r.status === 200 && DB.users[0].foto_key === null);
  cek("file foto lama terhapus storage", !storage.has(keyLama));

  // ganti email: password salah ditolak, duplikat ditolak, benar berhasil + sesi tetap
  r = await call("gantiEmail", { emailBaru: "zan.baru@contoh.com", password: "Salah1!" });
  cek("ganti email password salah ditolak", r.status === 400, JSON.stringify(r.body));
  r = await call("gantiEmail", { emailBaru: "rifa@contoh.com", password: "Password1!" });
  cek("ganti email duplikat ditolak", r.status === 409, JSON.stringify(r.body));
  r = await call("gantiEmail", { emailBaru: "zan.baru@contoh.com", password: "Password1!" });
  cek("ganti email 200", r.status === 200, JSON.stringify(r.body));
  cek("sesi mengikuti email baru", DB.sessions.filter((s) => s.token_hash === sha256(TOKEN))[0]?.email === "zan.baru@contoh.com");
  r = await call("getProfil");
  cek("sesi tetap aman sesudah ganti email", r.status === 200 && r.body.result?.profil?.email === "zan.baru@contoh.com", JSON.stringify(r.body));

  // ganti password: lama salah ditolak, lemah ditolak, benar -> sesi lain keluar
  r = await call("gantiPassword", { passwordLama: "Salah1!", passwordBaru: "Baru123!" });
  cek("ganti password lama salah ditolak", r.status === 400, JSON.stringify(r.body));
  r = await call("gantiPassword", { passwordLama: "Password1!", passwordBaru: "lemah" });
  cek("password baru lemah ditolak", r.status === 400, JSON.stringify(r.body));
  r = await call("gantiPassword", { passwordLama: "Password1!", passwordBaru: "Baru123!" });
  cek("ganti password 200", r.status === 200, JSON.stringify(r.body));
  cek("sesi lain keluar, sesi ini tetap", DB.sessions.filter((s) => s.email === "zan.baru@contoh.com").length === 1
    && DB.sessions[0].token_hash === sha256(TOKEN), JSON.stringify(DB.sessions));
  cek("sesi orang lain utuh", DB.sessions.some((s) => s.email === "rifa@contoh.com"));
  r = await call("getProfil");
  cek("sesi ini tetap bisa akses", r.status === 200, JSON.stringify(r.body));

  // login mencatat perangkat/IP sesi baru
  r = await panggil(handler, "login", { email: "zan.baru@contoh.com", password: "Baru123!" });
  cek("login password baru 200", r.status === 200 && r.body.result?.ok === true, JSON.stringify(r.body));
  const sesiBaru = DB.sessions.find((s) => s.email === "zan.baru@contoh.com" && s.token_hash !== sha256(TOKEN));
  cek("sesi baru mencatat IP + user-agent", sesiBaru?.ip_address === "103.1.2.3" && /Android/.test(sesiBaru?.user_agent ?? ""), JSON.stringify(sesiBaru));

  // logout semua sesi lain: sesi ini tetap
  r = await call("logoutSemuaSesiLain");
  cek("logout sesi lain 200 keluar=1", r.status === 200 && r.body.result?.keluar === 1, JSON.stringify(r.body));
  cek("tinggal sesi saat ini + orang lain", DB.sessions.length >= 2 && DB.sessions.some((s) => s.token_hash === sha256(TOKEN)));

  // Wakil Divisi juga boleh Pengaturan Profil (Zan, 17 Des 2026):
  // hanya akun sendiri, peran/divisi tidak berubah.
  const callWakil = (action, args = {}) => panggil(handler, action, { token: "x", ...args }, "token-wakil");
  r = await callWakil("getProfil");
  cek("wakil getProfil 200 akun sendiri", r.status === 200 && r.body.result?.profil?.email === "wakil@contoh.com" && r.body.result?.profil?.role === "WAKIL_DIVISI", JSON.stringify(r.body));
  cek("wakil sesi hanya milik sendiri", r.body.result?.sesi?.length === 1 && r.body.result.sesi[0].saatIni === true, JSON.stringify(r.body.result?.sesi));
  r = await callWakil("updateProfil", { nama: "Wakil Kino GT" });
  cek("wakil ganti nama 200", r.status === 200 && DB.users[2].nama === "Wakil Kino GT" && DB.users[2].role === "WAKIL_DIVISI" && DB.users[2].divisi === "Kino GT", JSON.stringify(r.body));
  r = await callWakil("gantiPassword", { passwordLama: "Salah3!", passwordBaru: "Baru123!" });
  cek("wakil ganti password lama salah ditolak", r.status === 400, JSON.stringify(r.body));
  r = await callWakil("gantiPassword", { passwordLama: "Password3!", passwordBaru: "Baru123!" });
  cek("wakil ganti password 200 sesi tetap", r.status === 200 && DB.sessions.some((s) => s.token_hash === sha256("token-wakil")), JSON.stringify(r.body));
}

const modNetlify = await import(pathToFileURL(join(DIR, "..", "deploy", "netlify", "functions", "api.mjs")).href + "?uji=profil1");
await skenario("Netlify", panggilNetlify, modNetlify.handler);
const modVercel = await import(pathToFileURL(join(DIR, "..", "deploy", "api", "index.js")).href + "?uji=profil2");
await skenario("Vercel", panggilVercel, modVercel.default);

console.log(`\nHasil: ${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

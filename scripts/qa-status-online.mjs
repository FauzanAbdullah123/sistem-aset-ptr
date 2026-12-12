/* QA status online + terakhir aktif (Zan, 12 Des 2026):
   - listPengguna: field last_seen_at + online HANYA Super Admin (Owner dikecualikan, keputusan final 12 Des 2026);
     HRGA/Owner tidak menerima field-nya sama sekali.
   - Online = aktivitas terakhir <= 5 menit.
   - Request terautentikasi memperbarui users.last_seen_at ter-throttle
     60 detik (bersamaan sessions.last_seen_at).
   Handler Netlify asli + Supabase tiruan. Jalankan:
   node scripts/qa-status-online.mjs */
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
process.env.SUPABASE_URL = "https://test.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";

let lolos = 0, gagal = 0;
const cek = (nama, ok, info = "") => {
  if (ok) { lolos++; console.log(`  OK   ${nama}`); }
  else { gagal++; console.log(`  FAIL ${nama} ${info}`); }
};
const sha256 = (t) => createHash("sha256").update(t).digest("hex");
const menitLalu = (m) => new Date(Date.now() - m * 60_000).toISOString();

let DB, tulis;
function fixtures() {
  tulis = [];
  return {
    users: [
      { id: 1, nama: "Super", email: "super@contoh.com", role: "SUPER_ADMIN", divisi: null, aktif: true, created_at: "2026-12-01T00:00:00Z", last_seen_at: menitLalu(1) },
      { id: 2, nama: "HRGA", email: "hrga@contoh.com", role: "ADMIN", divisi: null, aktif: true, created_at: "2026-12-01T00:00:00Z", last_seen_at: menitLalu(30) },
      { id: 3, nama: "Owner", email: "owner@contoh.com", role: "OWNER", divisi: null, aktif: true, created_at: "2026-12-01T00:00:00Z", last_seen_at: null },
      { id: 4, nama: "Wakil", email: "wakil@contoh.com", role: "WAKIL_DIVISI", divisi: "UFS", aktif: true, created_at: "2026-12-01T00:00:00Z", last_seen_at: menitLalu(4) },
    ],
    sessions: {
      [sha256("token-super")]: { email: "super@contoh.com", nama: "Super", expires_at: menitLalu(-60), last_seen_at: menitLalu(0.1) },
      [sha256("token-hrga")]: { email: "hrga@contoh.com", nama: "HRGA", expires_at: menitLalu(-60), last_seen_at: menitLalu(2) },
      [sha256("token-owner")]: { email: "owner@contoh.com", nama: "Owner", expires_at: menitLalu(-60), last_seen_at: menitLalu(0.1) },
    },
  };
}
const jsonRes = (status, obj) => ({ ok: status < 300, status, text: async () => JSON.stringify(obj), json: async () => obj });
globalThis.fetch = async (url, opts = {}) => {
  const method = opts.method || "GET";
  const m = /\/rest\/v1\/([^?]+)\??(.*)$/.exec(String(url));
  if (!m) return jsonRes(404, {});
  const [, tabel, qs] = m;
  const params = new URLSearchParams(qs || "");
  if (tabel === "sessions" && method === "GET") {
    const s = DB.sessions[(params.get("token_hash") || "").replace(/^eq\./, "")];
    return jsonRes(200, s ? [s] : []);
  }
  if (tabel === "sessions" && method === "PATCH") {
    const s = DB.sessions[(params.get("token_hash") || "").replace(/^eq\./, "")];
    if (s) Object.assign(s, JSON.parse(opts.body || "{}"));
    tulis.push({ tabel, method });
    return jsonRes(200, {});
  }
  const rows = DB[tabel];
  if (!rows) return jsonRes(404, {});
  if (method === "GET") {
    let hasil = [...rows];
    const email = params.get("email");
    if (email) hasil = hasil.filter((r) => r.email === email.replace(/^eq\./, ""));
    return jsonRes(200, hasil);
  }
  if (method === "PATCH") {
    const body = JSON.parse(opts.body || "{}");
    const email = (params.get("email") || "").replace(/^eq\./, "");
    for (const r of rows) if (!email || r.email === email) Object.assign(r, body);
    tulis.push({ tabel, method, body });
    return jsonRes(200, {});
  }
  return jsonRes(404, {});
};

const { handler } = await import(pathToFileURL(join(DIR, "../deploy/netlify/functions/api.mjs")).href);
async function listPengguna(token) {
  const out = await handler({
    httpMethod: "POST",
    headers: { "x-ptr-request": "1", cookie: `ptr_session=${token}`, host: "test.local" },
    body: JSON.stringify({ action: "listPengguna", args: { token: "x" } }),
  });
  return JSON.parse(out.body);
}

DB = fixtures();
const sSuper = await listPengguna("token-super");
const daftarSuper = sSuper.result?.pengguna ?? [];
cek("Super Admin menerima last_seen_at + online di semua baris",
  daftarSuper.length === 4 && daftarSuper.every((u) => "last_seen_at" in u && "online" in u));
cek("Online <=5 menit: Super(1m) & Wakil(4m) online, HRGA(30m) tidak, Owner(null) tidak",
  daftarSuper.find((u) => u.id === 1)?.online === true &&
  daftarSuper.find((u) => u.id === 4)?.online === true &&
  daftarSuper.find((u) => u.id === 2)?.online === false &&
  daftarSuper.find((u) => u.id === 3)?.online === false &&
  daftarSuper.find((u) => u.id === 3)?.last_seen_at === null);
cek("Throttle: sesi baru disentuh (<60 dtk) tidak menulis users.last_seen_at",
  !tulis.some((t) => t.tabel === "users"));

DB = fixtures();
const sHrga = await listPengguna("token-hrga");
const daftarHrga = sHrga.result?.pengguna ?? [];
cek("HRGA tidak menerima field last_seen_at/online sama sekali",
  daftarHrga.length > 0 && daftarHrga.every((u) => !("last_seen_at" in u) && !("online" in u)));
cek("HRGA tetap tidak melihat akun Super Admin",
  !daftarHrga.some((u) => u.role === "SUPER_ADMIN"));
cek("Aktivitas >60 dtk memperbarui users.last_seen_at (throttle lewat)",
  tulis.some((t) => t.tabel === "users" && t.body?.last_seen_at) &&
  Date.now() - new Date(DB.users.find((u) => u.id === 2).last_seen_at).getTime() < 10_000);

DB = fixtures();
const sOwner = await listPengguna("token-owner");
const daftarOwner = sOwner.result?.pengguna ?? [];
cek("Owner TIDAK menerima last_seen_at/online (pengecualian)",
  daftarOwner.length > 0 && daftarOwner.every((u) => !("last_seen_at" in u) && !("online" in u)));
cek("Owner TIDAK melihat akun Super Admin di daftar (pengecualian)",
  !daftarOwner.some((u) => u.role === "SUPER_ADMIN"));

console.log(`\nQA status online: ${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

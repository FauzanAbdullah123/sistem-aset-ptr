/* QA sesi idle timeout 20 menit (Zan, 11 Des 2026 14:54 WIB):
   akun yang lebih dari 20 menit tidak dipakai logout sendiri.
   - Server (kedua handler ASLI, fetch di-stub): sesi idle >20 menit
     ditolak 401 + dihapus; idle 19 menit lolos dan last_seen_at
     digeser; request beruntun tidak menulis DB tiap kali (throttle);
     pra-migrasi (tanpa kolom last_seen_at) tetap jalan.
   - Client (headless bundle hasil build, batas diperkecil ke 6 detik
     lewat override localStorage yang hanya boleh memperpendek):
     aktivitas mereset timer + ping sentuhSesi terkirim; peringatan
     muncul sebelum batas dan "Tetap masuk" membatalkan logout;
     idle melewati batas -> logout + pesan di layar login + cache
     epoch/token bersih.
   Butuh `npm run build` di deploy/ lebih dulu.
   Jalankan: node scripts/qa-sesi-idle.mjs
   Keluar non-zero bila ada cek yang gagal. */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(DIR, "..");
const DIST = join(ROOT, "deploy", "dist");
const CHROME = "/home/hatch/.cache/ms-playwright/chromium_headless_shell-1148/chrome-linux/headless_shell";
process.env.SUPABASE_URL = "https://test.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
process.env.ALLOW_REGISTRATION = "false";

let lolos = 0;
let gagal = 0;
function cek(nama, ok, info = "") {
  if (ok) { lolos++; console.log(`  OK   ${nama}`); }
  else { gagal++; console.log(`  FAIL ${nama} ${info}`); }
}

/* ---------- 1. Cek statis ---------- */
console.log("== 1. Statis: konstanta 20 menit client + server + migrasi ==");
const app = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");
const apiVercel = readFileSync(join(ROOT, "deploy/api/index.js"), "utf8");
const apiNetlify = readFileSync(join(ROOT, "deploy/netlify/functions/api.mjs"), "utf8");
const migrasi = readFileSync(join(ROOT, "supabase/migrations/202612110005_sesi_idle.sql"), "utf8");
cek("client: batas idle 20 menit", app.includes("const SESI_IDLE_MAKS_MS = 20 * 60 * 1000;"));
cek("server Vercel: batas idle 20 menit", apiVercel.includes("const SESI_IDLE_MAKS_MS = 20 * 60 * 1000;"));
cek("server Netlify: batas idle 20 menit", apiNetlify.includes("const SESI_IDLE_MAKS_MS = 20 * 60 * 1000;"));
cek("pesan idle sama client + kedua server",
  [app, apiVercel, apiNetlify].every((t) =>
    t.includes("Sesi berakhir karena tidak ada aktivitas selama lebih dari 20 menit. Silakan masuk lagi.")));
cek("override QA hanya boleh memperpendek batas",
  app.includes("uji > 0 && uji < SESI_IDLE_MAKS_MS"));
cek("peringatan + tombol Tetap masuk ada",
  app.includes("Sesi akan berakhir") && app.includes("Tetap masuk"));
cek("action sentuhSesi ada di kedua API",
  apiVercel.includes("async sentuhSesi(ctx)") && apiNetlify.includes("async sentuhSesi(ctx)"));
cek("migrasi last_seen_at default now() + idempoten",
  migrasi.includes("add column if not exists last_seen_at timestamptz not null default now()"));

/* ---------- 2. Server: handler asli + Supabase tiruan ---------- */
console.log("== 2. Server: idle >20 menit ditolak, aktif digeser, pra-migrasi aman ==");
const sha256 = (t) => createHash("sha256").update(t).digest("hex");
let DB;
let patchSesi = 0;
function resetServer() {
  patchSesi = 0;
  DB = {
    users: [{ id: 1, nama: "Admin GA", email: "admin@contoh.com", role: "ADMIN", divisi: null, aktif: true }],
    sessions: {},
  };
}
function sesiBaru(token, { idleMenit = null, tanpaKolom = false, kedaluwarsa = false } = {}) {
  const row = {
    email: "admin@contoh.com",
    nama: "Admin GA",
    expires_at: new Date(Date.now() + (kedaluwarsa ? -3600_000 : 30 * 24 * 3600_000)).toISOString(),
    created_at: new Date(Date.now() - 3600_000).toISOString(),
  };
  if (!tanpaKolom) row.last_seen_at = new Date(Date.now() - (idleMenit ?? 0) * 60_000).toISOString();
  DB.sessions[sha256(token)] = row;
  return row;
}
function jsonRes(status, obj) {
  const teks = JSON.stringify(obj);
  return { ok: status >= 200 && status < 300, status, text: async () => teks, json: async () => obj };
}
const fetchAsli = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  const method = opts.method || "GET";
  const m = /\/rest\/v1\/([^?]+)\??(.*)$/.exec(String(url));
  if (!m) return jsonRes(404, { error: "tidak distub: " + url });
  const [, tabel, qs] = m;
  const params = new URLSearchParams(qs || "");
  if (tabel === "sessions") {
    const hash = (params.get("token_hash") || "").replace(/^eq\./, "");
    if (method === "GET") return jsonRes(200, DB.sessions[hash] ? [DB.sessions[hash]] : []);
    if (method === "PATCH") {
      patchSesi++;
      if (DB.sessions[hash]) Object.assign(DB.sessions[hash], JSON.parse(opts.body || "{}"));
      return jsonRes(200, {});
    }
    if (method === "DELETE") { delete DB.sessions[hash]; return jsonRes(200, {}); }
    if (method === "POST") {
      const body = JSON.parse(opts.body || "{}");
      DB.sessions[body.token_hash] = { ...body };
      return jsonRes(201, {});
    }
  }
  if (tabel === "users" && method === "GET") return jsonRes(200, DB.users);
  return jsonRes(404, { error: "tabel tidak distub: " + tabel });
};
const event = (action, args, token) => ({
  httpMethod: "POST",
  headers: { "x-ptr-request": "1", cookie: `ptr_session=${token}`, host: "test.local" },
  body: JSON.stringify({ action, args }),
});
async function panggilNetlify(handler, action, token) {
  const res = await handler(event(action, { token: "x" }, token));
  return { status: res.statusCode, body: JSON.parse(res.body) };
}
async function panggilVercel(handler, action, token) {
  let statusCode = 0;
  let body = "";
  const res = { setHeader() {}, status(c) { statusCode = c; return this; }, send(b) { body = b; return this; } };
  const req = { method: "POST", headers: { "x-ptr-request": "1", cookie: `ptr_session=${token}`, host: "test.local" }, body: { action, args: { token: "x" } } };
  await handler(req, res);
  return { status: statusCode, body: JSON.parse(body) };
}
const modNetlify = await import(pathToFileURL(join(ROOT, "deploy/netlify/functions/api.mjs")).href + "?uji=sesi-idle");
const modVercel = await import(pathToFileURL(join(ROOT, "deploy/api/index.js")).href + "?uji=sesi-idle");

for (const [nama, panggil, handler] of [
  ["Netlify", panggilNetlify, modNetlify.handler],
  ["Vercel", panggilVercel, modVercel.default],
]) {
  resetServer();
  sesiBaru("token-idle", { idleMenit: 21 });
  let r = await panggil(handler, "sentuhSesi", "token-idle");
  cek(`${nama}: sesi idle 21 menit ditolak 401 pesan idle`,
    r.status === 401 && String(r.body?.error?.message || "").includes("tidak ada aktivitas selama lebih dari 20 menit"),
    JSON.stringify(r.body));
  cek(`${nama}: sesi idle dihapus dari DB`, !DB.sessions[sha256("token-idle")]);

  resetServer();
  const row19 = sesiBaru("token-19", { idleMenit: 19 });
  const sebelum = row19.last_seen_at;
  r = await panggil(handler, "sentuhSesi", "token-19");
  cek(`${nama}: sesi idle 19 menit masih lolos`, r.status === 200, JSON.stringify(r.body));
  cek(`${nama}: last_seen_at digeser ke sekarang`,
    DB.sessions[sha256("token-19")].last_seen_at > sebelum && patchSesi === 1);

  resetServer();
  sesiBaru("token-baru", { idleMenit: 0.5 });
  r = await panggil(handler, "sentuhSesi", "token-baru");
  cek(`${nama}: sesi baru aktif lolos tanpa tulis DB (throttle)`,
    r.status === 200 && patchSesi === 0, `patch=${patchSesi}`);

  resetServer();
  sesiBaru("token-lama", { tanpaKolom: true });
  r = await panggil(handler, "sentuhSesi", "token-lama");
  cek(`${nama}: pra-migrasi (tanpa last_seen_at) tetap lolos, tidak dihapus`,
    r.status === 200 && !!DB.sessions[sha256("token-lama")] && patchSesi === 0,
    JSON.stringify(r.body));

  resetServer();
  sesiBaru("token-exp", { idleMenit: 1, kedaluwarsa: true });
  r = await panggil(handler, "sentuhSesi", "token-exp");
  cek(`${nama}: sesi kedaluwarsa absolut tetap ditolak 401`, r.status === 401);
}

/* ---------- 3. Client headless: timer + peringatan + auto-logout ---------- */
console.log("== 3. Client headless: aktivitas reset, peringatan, auto-logout ==");
if (!existsSync(join(DIST, "index.html"))) {
  cek("deploy/dist ada (jalankan npm run build di deploy/ dulu)", false);
  console.log(`\nRINGKASAN: ${lolos} lolos, ${gagal} gagal`);
  process.exit(1);
}
const STATS_NOL = { totalUnit: 0, totalHargaBeli: 0, totalHargaPasar: 0, jumlahDivisi: 0, kondisiBaik: 0, kondisiRusak: 0, berfoto: 0, terjual: 0, totalHargaJual: 0, rusakSiapJual: 0, jumlahKendaraan: 0 };
const DATA_ADMIN = {
  pengguna: { id: 1, nama: "Fauzan Abdullah", email: "admin@contoh.com", role: "SUPER_ADMIN", divisi: null },
  namaHrga: "Rifa Alya Yunizar", masters: [], assets: [], kendaraan: [], servis: [],
  gudang: [], stokBarang: [], stokTransaksi: [], permintaan: [], pengadaan: [], stats: STATS_NOL,
};
let ping = 0;
let logoutDipanggil = 0;
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };
const server = createServer((req, res) => {
  if (req.url === "/api" && req.method === "POST") {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      const { action, args } = JSON.parse(body || "{}");
      const kirim = (result, headers = {}) => {
        res.writeHead(200, { "content-type": "application/json", ...headers });
        res.end(JSON.stringify({ result }));
      };
      if (action === "login") {
        kirim({ ok: true, nama: "Fauzan Abdullah", pesan: "Login berhasil", token: "cookie-session" },
          { "set-cookie": "ptr-sesi-qa=admin; Path=/; HttpOnly" });
      } else if (action === "logout") {
        logoutDipanggil++;
        kirim({ ok: true }, { "set-cookie": "ptr-sesi-qa=; Path=/; Max-Age=0; HttpOnly" });
      } else if (action === "sentuhSesi") {
        ping++;
        kirim({ ok: true });
      } else if (action === "getData") {
        kirim(DATA_ADMIN);
      } else {
        kirim({ ok: true });
      }
    });
    return;
  }
  const path = req.url === "/" ? "/index.html" : req.url.split("?")[0];
  try {
    const isi = readFileSync(join(DIST, path));
    res.writeHead(200, { "content-type": MIME[extname(path)] || "application/octet-stream" });
    res.end(isi);
  } catch {
    res.writeHead(404); res.end("tidak ada");
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const asal = `http://127.0.0.1:${server.address().port}`;

const chrome = spawn(CHROME, [
  "--headless", "--disable-gpu", "--no-sandbox",
  "--remote-debugging-port=0", "--window-size=1280,900", "about:blank",
], { stdio: ["ignore", "ignore", "pipe"] });
const wsUrl = await new Promise((resolve, reject) => {
  let buf = "";
  chrome.stderr.on("data", (c) => {
    buf += c;
    const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
    if (m) resolve(m[1]);
  });
  chrome.on("exit", () => reject(new Error("chrome berhenti sebelum siap")));
  setTimeout(() => reject(new Error("timeout menunggu chrome")), 15000);
});
const port = new URL(wsUrl).port;
const targets = await (await fetchAsli(`http://127.0.0.1:${port}/json/list`)).json();
const page = targets.find((t) => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let idBerikut = 0;
const menunggu = new Map();
ws.addEventListener("message", (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && menunggu.has(msg.id)) {
    menunggu.get(msg.id)(msg);
    menunggu.delete(msg.id);
  }
});
const cdp = (method, params = {}) => new Promise((resolve) => {
  const id = ++idBerikut;
  menunggu.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params }));
});
async function evaluasi(expr) {
  const r = await cdp("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) {
    throw new Error("evaluate gagal: " + JSON.stringify(r.result.exceptionDetails).slice(0, 300));
  }
  return r.result?.result?.value;
}
async function tunggu(expr, label, batasMs = 15000) {
  const mulai = Date.now();
  while (Date.now() - mulai < batasMs) {
    if (await evaluasi(expr)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`timeout menunggu: ${label}`);
}
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
const teksHalaman = () => evaluasi("document.body.innerText");
const aktivitas = () => evaluasi(`window.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))`);

try {
  await cdp("Page.enable");
  await cdp("Runtime.enable");
  await cdp("Page.navigate", { url: asal + "/" });
  await tunggu(`!!document.querySelector("#email")`, "form login");
  /* Batas idle diperkecil ke 6 detik untuk QA (peringatan di 3 detik). */
  await evaluasi(`localStorage.setItem("ptr-idle-timeout-ms", "6000")`);
  await evaluasi(`(() => {
    const set = (el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    };
    set(document.querySelector("#email"), "admin@contoh.com");
    set(document.querySelector("#password"), "Rahasia123!");
    [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Masuk").click();
    return true;
  })()`);
  await tunggu(`document.body.innerText.includes("Super Admin")`, "dashboard admin");
  cek("login masuk dashboard", (await teksHalaman()).includes("Dashboard Aset"));

  /* Aktivitas berkala melewati total batas (6 dtk) tanpa idle >3 dtk:
     tidak boleh ada peringatan apalagi logout; ping harus terkirim. */
  for (let i = 0; i < 4; i++) {
    await tidur(2000);
    await aktivitas();
  }
  let teks = await teksHalaman();
  cek("aktivitas mereset timer: tetap masuk melewati total batas",
    teks.includes("Dashboard Aset") && !teks.includes("Sesi akan berakhir"));
  cek("ping sentuhSesi terkirim saat aktif", ping >= 1, `ping=${ping}`);

  /* Diam: peringatan muncul sebelum batas, Tetap masuk membatalkan. */
  await tunggu(`document.body.innerText.includes("Sesi akan berakhir")`, "peringatan idle", 8000);
  teks = await teksHalaman();
  cek("peringatan idle tampil sebelum logout", teks.includes("Tetap masuk"));
  const pingSebelum = ping;
  await evaluasi(`[...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Tetap masuk").click()`);
  await tidur(500);
  teks = await teksHalaman();
  cek("Tetap masuk: peringatan hilang, tetap di dashboard",
    !teks.includes("Sesi akan berakhir") && teks.includes("Dashboard Aset"));
  cek("Tetap masuk: ping paksa terkirim ke server", ping > pingSebelum, `ping ${pingSebelum} -> ${ping}`);

  /* Diam melewati batas: auto-logout + pesan + cache bersih. */
  await tunggu(`!!document.querySelector("#email")`, "auto-logout ke form login", 12000);
  teks = await teksHalaman();
  cek("idle melewati batas: logout sendiri ke layar login", teks.includes("Masuk"));
  cek("pesan sesi idle tampil di layar login",
    teks.includes("Sesi berakhir karena tidak ada aktivitas selama lebih dari 20 menit"));
  cek("epoch + token terhapus setelah auto-logout",
    await evaluasi(`!localStorage.getItem("ptr-sesi-epoch") && !localStorage.getItem("ptr-token")`));
  cek("logout API dipanggil saat auto-logout", logoutDipanggil >= 1, `logout=${logoutDipanggil}`);
} catch (e) {
  cek("uji headless selesai tanpa error", false, String(e?.message || e));
} finally {
  ws.close();
  chrome.kill();
  server.close();
}

console.log(`\nRINGKASAN: ${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

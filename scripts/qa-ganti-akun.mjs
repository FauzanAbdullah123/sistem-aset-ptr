/* QA ganti akun tanpa bocor tampilan (Zan, 11 Des 2026 14:25 WIB):
   - Setelah logout admin lalu login Wakil Divisi di browser yang sama,
     tidak ada satu frame pun yang menampilkan menu/data/harga admin
     (temuan verifikasi live: dashboard admin sempat terlihat sekilas
     dari cache React Query pengguna sebelumnya).
   - Chip peran tidak pernah menampilkan peran salah/default ("HRGA")
     sebelum profil termuat (flicker HRGA -> Super Admin).
   Cara: cek statis App.tsx + uji headless bundle hasil build
   (deploy/dist) dengan stub /api (login admin SUPER_ADMIN berharga,
   login wakil tanpa harga; getData sengaja diperlambat supaya jendela
   transisi lebar) yang merekam teks halaman tiap 20 ms selama ganti
   akun. Butuh `npm run build` di deploy/ lebih dulu.
   Jalankan: node scripts/qa-ganti-akun.mjs
   Keluar non-zero bila ada cek yang gagal. */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(DIR, "..");
const DIST = join(ROOT, "deploy", "dist");
const CHROME = "/home/hatch/.cache/ms-playwright/chromium_headless_shell-1148/chrome-linux/headless_shell";

let lolos = 0;
let gagal = 0;
function cek(nama, ok, info = "") {
  if (ok) { lolos++; console.log(`  OK   ${nama}`); }
  else { gagal++; console.log(`  FAIL ${nama} ${info}`); }
}

/* ---------- 1. Cek statis ---------- */
console.log("== 1. Statis: epoch sesi + purge cache + gerbang identitas ==");
const app = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");
cek("kunci query data memakai epoch sesi", app.includes('queryKey: ["data", sesiEpoch()]'));
cek("kunci query pengguna memakai epoch sesi", app.includes('queryKey: ["pengguna", sesiEpoch()]'));
cek("tidak ada kunci query data/pengguna tanpa epoch (selain prefix purge)",
  (app.match(/queryKey: \["data"\]/g) || []).length === 2 &&
  (app.match(/queryKey: \["pengguna"\]/g) || []).length === 2);
cek("epoch baru dibuat saat login", app.includes('localStorage.setItem("ptr-sesi-epoch", epochBaru())'));
cek("epoch dihapus saat logout", app.includes('localStorage.removeItem("ptr-sesi-epoch")'));
cek("cache dibuang (cancel+remove prefix data & pengguna)",
  app.includes('cancelQueries({ queryKey: ["data"] })') &&
  app.includes('removeQueries({ queryKey: ["data"] })') &&
  app.includes('removeQueries({ queryKey: ["pengguna"] })'));
cek("purge dipanggil di onLogin dan keluar",
  (app.match(/bersihkanCachePengguna\(\);/g) || []).length >= 2);
cek("gerbang identitas: shell tidak dirender sebelum pengguna pasti",
  app.includes("if (!pengguna) {") && app.includes("Memuat data…"));
cek("chip peran dari labelPeran, tanpa default HRGA",
  (app.match(/labelPeran\(pengguna\.role, pengguna\.divisi\)/g) || []).length === 2 &&
  !app.includes(': "HRGA"}'));

/* ---------- 2. Headless: ganti akun admin -> wakil -> admin ---------- */
console.log("== 2. Headless: tidak ada kilasan harga/menu admin untuk wakil ==");
if (!existsSync(join(DIST, "index.html"))) {
  cek("deploy/dist ada (jalankan npm run build di deploy/ dulu)", false);
  console.log(`\nRINGKASAN: ${lolos} lolos, ${gagal} gagal`);
  process.exit(1);
}

const STATS_NOL = { totalUnit: 0, totalHargaBeli: 0, totalHargaPasar: 0, jumlahDivisi: 0, kondisiBaik: 0, kondisiRusak: 0, berfoto: 0, terjual: 0, totalHargaJual: 0, rusakSiapJual: 0, jumlahKendaraan: 0 };
const DATA_ADMIN = {
  pengguna: { id: 1, nama: "Fauzan Abdullah", email: "admin@contoh.com", role: "SUPER_ADMIN", divisi: null },
  namaHrga: "Rifa Alya Yunizar",
  masters: [],
  assets: [{ id: 1, kode: "PTRKPS12345678", grup: "General Affair", jenis: "Furniture", nama: "Lemari Arsip", spesifikasi: null, divisi: "Kantor Pusat", lokasi: null, ruangan: null, pengguna: null, hargaBeli: 1800000, hargaPasar: null, tanggalMasuk: "2026-12-11", tahunPerolehan: 2026, keterangan: "Baik", status: "DI LOKASI", catatan: null, fotoUrl: null, hargaJual: null, tanggalJual: null, pembeli: null }],
  kendaraan: [], servis: [], gudang: [], stokBarang: [], stokTransaksi: [], permintaan: [], pengadaan: [],
  stats: { ...STATS_NOL, totalUnit: 1, totalHargaBeli: 1800000, jumlahDivisi: 1, kondisiBaik: 1 },
};
const DATA_WAKIL = {
  pengguna: { id: 2, nama: "Wakil UFS", email: "wakil@contoh.com", role: "WAKIL_DIVISI", divisi: "UFS" },
  namaHrga: null,
  masters: [], assets: [], kendaraan: [], servis: [], gudang: [], stokBarang: [],
  stokTransaksi: [], permintaan: [], pengadaan: [], stats: STATS_NOL,
};

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };
const server = createServer((req, res) => {
  if (req.url === "/api" && req.method === "POST") {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      const { action, args } = JSON.parse(body || "{}");
      const cookie = req.headers.cookie || "";
      const kirim = (result, headers = {}) => {
        res.writeHead(200, { "content-type": "application/json", ...headers });
        res.end(JSON.stringify({ result }));
      };
      if (action === "login") {
        const admin = String(args?.email || "").startsWith("admin@");
        kirim(
          { ok: true, nama: admin ? "Fauzan Abdullah" : "Wakil UFS", pesan: "Login berhasil", token: "cookie-session" },
          { "set-cookie": `ptr-sesi-qa=${admin ? "admin" : "wakil"}; Path=/; HttpOnly` },
        );
      } else if (action === "logout") {
        kirim({ ok: true }, { "set-cookie": "ptr-sesi-qa=; Path=/; Max-Age=0; HttpOnly" });
      } else if (action === "getData") {
        /* Diperlambat: jendela transisi ganti akun jadi lebar, kilasan
           data lama (kalau ada) pasti tertangkap perekam. */
        const admin = cookie.includes("ptr-sesi-qa=admin");
        setTimeout(() => kirim(admin ? DATA_ADMIN : DATA_WAKIL), admin ? 500 : 900);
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
/* wsUrl dari stderr adalah endpoint browser; ambil target halaman. */
const port = new URL(wsUrl).port;
const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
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
const teksHalaman = () => evaluasi("document.body.innerText");
const isiLogin = (email) => evaluasi(`(() => {
  const set = (el, v) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };
  set(document.querySelector("#email"), ${JSON.stringify(email)});
  set(document.querySelector("#password"), "Rahasia123!");
  return true;
})()`);
/* Perekam frame: simpan teks halaman tiap 20 ms (hanya yang berubah). */
const mulaiRekam = () => evaluasi(`(() => {
  window.__sampel = [];
  clearInterval(window.__rekam);
  window.__rekam = setInterval(() => {
    const t = document.body.innerText;
    if (window.__sampel[window.__sampel.length - 1] !== t) window.__sampel.push(t);
  }, 20);
  return true;
})()`);
const ambilSampel = () => evaluasi("window.__sampel || []");
const klikTombol = (label) => evaluasi(`(() => {
  const b = [...document.querySelectorAll("button")].find((x) => x.innerText.trim() === ${JSON.stringify(label)});
  if (!b) return false;
  b.click();
  return true;
})()`);

try {
  await cdp("Page.enable");
  await cdp("Runtime.enable");
  await cdp("Page.navigate", { url: asal + "/" });
  await tunggu(`!!document.querySelector("#email")`, "form login");

  /* Login admin: harga + chip Super Admin harus tampil setelah termuat,
     dan selama memuat tidak boleh ada chip "HRGA". */
  await mulaiRekam();
  await isiLogin("admin@contoh.com");
  await evaluasi(`window.__sampel = []; [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Masuk").click()`);
  await tunggu(`document.body.innerText.includes("Super Admin")`, "dashboard admin");
  let sampel = await ambilSampel();
  cek("login admin: chip tidak pernah \"HRGA\" selama memuat",
    sampel.every((t) => !t.includes("HRGA")), JSON.stringify(sampel.filter((t) => t.includes("HRGA"))).slice(0, 200));
  cek("login admin: gerbang loading tampil sebelum data",
    sampel.some((t) => t.includes("Memuat data…")));
  let teks = await teksHalaman();
  cek("dashboard admin menampilkan harga (Rp) + menu admin",
    teks.includes("Rp") && teks.includes("Dashboard Aset") && teks.includes("Super Admin"));
  const epochAdmin = await evaluasi(`localStorage.getItem("ptr-sesi-epoch")`);
  cek("epoch sesi tersimpan setelah login admin", !!epochAdmin);

  /* Logout: epoch + token dibuang, kembali ke form login. */
  cek("tombol Keluar admin ditemukan", await klikTombol("Keluar"));
  await tunggu(`!!document.querySelector("#email")`, "form login setelah logout");
  cek("epoch + token terhapus setelah logout",
    await evaluasi(`!localStorage.getItem("ptr-sesi-epoch") && !localStorage.getItem("ptr-token")`));

  /* Login wakil: sejak klik Masuk, tidak ada frame berisi Rp / menu
     admin / chip peran admin. */
  await isiLogin("wakil@contoh.com");
  await evaluasi(`window.__sampel = []; [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Masuk").click()`);
  await tunggu(`document.body.innerText.includes("Wakil Divisi · UFS")`, "tampilan wakil");
  sampel = await ambilSampel();
  /* "HRGA" tidak dilarang di sini: teks deskripsi permintaan wakil
     memang menyebut HRGA ("diteruskan ke HRGA") — yang dilarang harga,
     menu admin, chip/data admin. */
  const terlarang = ["Rp", "Dashboard Aset", "Daftar Aset", "Pengadaan Barang", "Kelola Pengguna", "Stok Gudang", "Data Master", "Super Admin", "Lemari Arsip"];
  const bocor = sampel.filter((t) => terlarang.some((k) => t.includes(k)));
  cek("login wakil: tidak ada frame berisi harga/menu admin/data admin",
    bocor.length === 0, JSON.stringify(bocor).slice(0, 300));
  cek("login wakil: gerbang loading tampil sebelum data wakil",
    sampel.some((t) => t.includes("Memuat data…")));
  teks = await teksHalaman();
  cek("tampilan wakil hanya Permintaan Divisi tanpa Rp",
    teks.includes("Permintaan Divisi") && !teks.includes("Rp"));
  const epochWakil = await evaluasi(`localStorage.getItem("ptr-sesi-epoch")`);
  cek("epoch wakil berbeda dari epoch admin", !!epochWakil && epochWakil !== epochAdmin);

  /* Logout wakil -> login admin lagi: chip tidak boleh flicker HRGA. */
  cek("tombol Keluar wakil ditemukan", await klikTombol("Keluar"));
  await tunggu(`!!document.querySelector("#email")`, "form login setelah logout wakil");
  await isiLogin("admin@contoh.com");
  await evaluasi(`window.__sampel = []; [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Masuk").click()`);
  await tunggu(`document.body.innerText.includes("Super Admin")`, "dashboard admin lagi");
  sampel = await ambilSampel();
  cek("login admin lagi: chip tidak pernah \"HRGA\"/wakil selama memuat",
    sampel.every((t) => !t.includes("HRGA") && !t.includes("Wakil Divisi")),
    JSON.stringify(sampel.filter((t) => t.includes("HRGA") || t.includes("Wakil Divisi"))).slice(0, 200));
  teks = await teksHalaman();
  cek("dashboard admin lagi menampilkan harga", teks.includes("Rp1.800.000"));
} catch (e) {
  cek("uji headless selesai tanpa error", false, String(e?.message || e));
} finally {
  ws.close();
  chrome.kill();
  server.close();
}

console.log(`\nRINGKASAN: ${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

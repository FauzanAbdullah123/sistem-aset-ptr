/* QA animasi transisi halus (Zan, 11 Des 2026 15:40 WIB): pop-up/modal
   muncul + tutup halus, drawer HP geser, perpindahan menu, toast,
   expand grup + panel filter — hanya transform + opacity, 150–260 ms,
   mati total saat prefers-reduced-motion.
   - Statis: kelas animasi di theme.css + pemakaiannya di App.tsx.
   - Headless bundle hasil build (API di-stub): modal bisa dibuka,
     animasi panel/backdrop jalan, tutup via X beranimasi keluar lalu
     benar-benar hilang, Escape menutup, simpan master memunculkan
     toast beranimasi, panel filter + expand grup beranimasi, drawer
     HP buka/tutup, ganti menu memakai animasi konten, tidak ada error
     console; dengan prefers-reduced-motion animasi tidak jalan dan
     modal langsung tertutup. Screenshot frame pembuka modal disimpan
     ke hidden_files goal PTR sebagai bukti visual.
   Butuh `npm run build` di deploy/ lebih dulu.
   Jalankan: node scripts/qa-animasi.mjs
   Keluar non-zero bila ada cek yang gagal. */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(DIR, "..");
const DIST = join(ROOT, "deploy", "dist");
const CHROME = "/home/hatch/.cache/ms-playwright/chromium_headless_shell-1148/chrome-linux/headless_shell";
const BUKTI = join(ROOT, "..", "goals", "sistem-aset-pt-pintu-tiga-raharja", "hidden_files");

let lolos = 0;
let gagal = 0;
function cek(nama, ok, info = "") {
  if (ok) { lolos++; console.log(`  OK   ${nama}`); }
  else { gagal++; console.log(`  FAIL ${nama} ${info}`); }
}

/* ---------- 1. Statis ---------- */
console.log("== 1. Statis: kelas animasi + pemakaian ==");
const app = readFileSync(join(ROOT, "client/src/App.tsx"), "utf8");
const css = readFileSync(join(ROOT, "client/src/theme.css"), "utf8");
for (const kelas of ["animasi-backdrop", "animasi-backdrop-keluar", "animasi-panel-modal",
  "animasi-panel-keluar", "animasi-drawer", "animasi-drawer-keluar", "animasi-konten",
  "animasi-toast", "animasi-toast-keluar", "animasi-buka"]) {
  cek(`theme.css: .${kelas} terdefinisi`, css.includes(`.${kelas} {`));
  cek(`App.tsx: ${kelas} dipakai`, app.includes(kelas));
}
cek("reduced motion mematikan semua animasi",
  /@media \(prefers-reduced-motion: reduce\) \{[^}]*\.animasi-backdrop/.test(css) &&
  css.includes("animation: none;"));
cek("keyframes hanya transform + opacity (tanpa width/height/top/left)",
  !/@keyframes animasi-[^{]+\{[^}]*\b(width|height|top|left|margin|padding)\s*:/.test(css));
cek("ModalForm: tutup halus 150 ms + reduced motion langsung tutup",
  app.includes("timerKeluar.current = window.setTimeout(onClose, 150)") &&
  app.includes('matchMedia("(prefers-reduced-motion: reduce)")'));
cek("drawer: tutup halus 200 ms", app.includes("setDrawerKeluar(false); }, 200)"));
cek("panel filter beranimasi di 7 tempat",
  (app.match(/animasi-buka mt-2 rounded-xl border/g) || []).length === 7);
cek("modal konfirmasi/detail/idle beranimasi masuk",
  (app.match(/animasi-backdrop fixed inset-0/g) || []).length >= 7 &&
  (app.match(/animasi-panel-modal/g) || []).length >= 8);

/* ---------- 2. Headless ---------- */
console.log("== 2. Headless: modal, toast, filter, expand, drawer, view, reduced motion ==");
if (!existsSync(join(DIST, "index.html"))) {
  cek("deploy/dist ada (jalankan npm run build di deploy/ dulu)", false);
  console.log(`\nRINGKASAN: ${lolos} lolos, ${gagal} gagal`);
  process.exit(1);
}
const STATS = { totalUnit: 2, totalHargaBeli: 3600000, totalHargaPasar: 0, jumlahDivisi: 1, kondisiBaik: 2, kondisiRusak: 0, berfoto: 0, terjual: 0, totalHargaJual: 0, rusakSiapJual: 0, jumlahKendaraan: 0 };
const aset = (id, kode) => ({
  id, kode, grup: "General Affair", jenis: "Furniture", nama: "Lemari Arsip", spesifikasi: null,
  divisi: "FFI Horeca - Kopo", lokasi: null, ruangan: "Office", pengguna: "Aurin",
  hargaBeli: 1800000, hargaPasar: null, tanggalMasuk: "2026-12-01", tahunPerolehan: 2026,
  keterangan: "Baik", status: "DI LOKASI", catatan: null, fotoUrl: null,
  pembeli: null, tanggalJual: null, hargaJual: null,
});
const DATA = {
  pengguna: { id: 1, nama: "Fauzan Abdullah", email: "admin@contoh.com", role: "SUPER_ADMIN", divisi: null },
  namaHrga: "Rifa Alya Yunizar",
  masters: [
    { id: 1, category: "jenis", name: "Furniture", code: null, extra: null, harga: null },
    { id: 2, category: "nama_aset", name: "Lemari Arsip", code: null, extra: "Furniture", harga: 1800000 },
    { id: 3, category: "divisi", name: "FFI Horeca - Kopo", code: "FFI", extra: null, harga: null },
    { id: 4, category: "ruangan", name: "Office", code: null, extra: null, harga: null },
    { id: 5, category: "pengguna", name: "Aurin", code: null, extra: null, harga: null },
  ],
  assets: [aset(1, "PTRFFI10000001"), aset(2, "PTRFFI10000002")],
  kendaraan: [], servis: [], gudang: [], stokBarang: [], stokTransaksi: [],
  permintaan: [], pengadaan: [], stats: STATS,
};
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };
const server = createServer((req, res) => {
  if (req.url === "/api" && req.method === "POST") {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      const { action } = JSON.parse(body || "{}");
      const kirim = (result, headers = {}) => {
        res.writeHead(200, { "content-type": "application/json", ...headers });
        res.end(JSON.stringify({ result }));
      };
      if (action === "login") {
        kirim({ ok: true, nama: "Fauzan Abdullah", pesan: "Login berhasil", token: "cookie-session" },
          { "set-cookie": "ptr-sesi-qa=admin; Path=/; HttpOnly" });
      } else if (action === "getData") kirim(DATA);
      else kirim({ ok: true });
    });
    return;
  }
  const path = req.url === "/" ? "/index.html" : req.url.split("?")[0];
  try {
    const isi = readFileSync(join(DIST, path));
    res.writeHead(200, { "content-type": MIME[extname(path)] || "application/octet-stream" });
    res.end(isi);
  } catch { res.writeHead(404); res.end("tidak ada"); }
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
const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = targets.find((t) => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let idBerikut = 0;
const menunggu = new Map();
const errorConsole = [];
ws.addEventListener("message", (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && menunggu.has(msg.id)) {
    menunggu.get(msg.id)(msg);
    menunggu.delete(msg.id);
  } else if (msg.method === "Runtime.exceptionThrown") {
    errorConsole.push(msg.params?.exceptionDetails?.text || "exception");
  } else if (msg.method === "Runtime.consoleAPICalled" && msg.params?.type === "error") {
    errorConsole.push((msg.params.args || []).map((a) => a.value || a.description || "").join(" "));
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
    try { if (await evaluasi(expr)) return true; } catch { /* halaman sedang reload */ }
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error(`timeout menunggu: ${label}`);
}
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
const klikTeks = (teks) => evaluasi(`(() => {
  const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().startsWith(${JSON.stringify(teks)}) && x.offsetParent !== null);
  if (!b) return false; b.click(); return true;
})()`);
/* Klik item menu sidebar; buka grupnya dulu bila tertutup. */
async function klikMenu(label, grup) {
  if (await klikTeks(label)) return true;
  await evaluasi(`document.querySelector('[aria-label="Buka grup ${grup}"]')?.click()`);
  await tidur(120);
  return klikTeks(label);
}
async function screenshot(nama) {
  const r = await cdp("Page.captureScreenshot", { format: "png" });
  mkdirSync(BUKTI, { recursive: true });
  writeFileSync(join(BUKTI, nama), Buffer.from(r.result.data, "base64"));
}

try {
  await cdp("Page.enable");
  await cdp("Runtime.enable");
  await cdp("Page.navigate", { url: asal + "/" });
  await tunggu(`!!document.querySelector("#email")`, "form login");
  await evaluasi(`(() => {
    const set = (el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    };
    set(document.querySelector("#email"), "admin@contoh.com");
    set(document.querySelector("#password"), "Rahasia123!");
    document.querySelector("form").requestSubmit();
  })()`);
  await tunggu(`document.body.innerText.includes("Halo, Fauzan Abdullah")`, "dashboard");

  /* Ganti menu: konten beranimasi. */
  cek("konten view memakai animasi-konten",
    await evaluasi(`!!document.querySelector("main .animasi-konten")`));

  /* Ke Data Master, buka modal tambah nama aset + bukti frame. */
  cek("klik menu Data Master", await klikMenu("Data Master", "Lainnya"));
  await tunggu(`document.body.innerText.includes("Tambah Nama Aset")`, "data master");
  cek("klik Tambah Nama Aset", await klikTeks("Tambah Nama Aset"));
  await screenshot("qa-animasi-modal-1-awal.png");
  await tidur(90);
  await screenshot("qa-animasi-modal-2-tengah.png");
  const animasiModal = await evaluasi(`(() => {
    const dialog = document.querySelector('[role="dialog"]');
    const panel = dialog?.firstElementChild;
    return {
      backdrop: dialog ? getComputedStyle(dialog).animationName : null,
      panel: panel ? getComputedStyle(panel).animationName : null,
      durasiPanel: panel ? getComputedStyle(panel).animationDuration : null,
    };
  })()`);
  cek("modal: backdrop fade + panel masuk beranimasi",
    animasiModal.backdrop === "animasi-fade-masuk" && animasiModal.panel === "animasi-panel-masuk",
    JSON.stringify(animasiModal));
  cek("modal: durasi panel 240 ms", animasiModal.durasiPanel === "0.24s", animasiModal.durasiPanel);
  await tidur(220);
  await screenshot("qa-animasi-modal-3-selesai.png");

  /* Tutup via X: animasi keluar dulu, lalu benar-benar hilang. */
  await evaluasi(`document.querySelector('[aria-label="Tutup"]').click()`);
  await tidur(40);
  const saatKeluar = await evaluasi(`(() => {
    const dialog = document.querySelector('[role="dialog"]');
    return dialog ? getComputedStyle(dialog.firstElementChild).animationName : null;
  })()`);
  cek("modal: tutup via X memutar animasi keluar", saatKeluar === "animasi-panel-keluar", String(saatKeluar));
  await tunggu(`!document.querySelector('[role="dialog"]')`, "modal hilang sesudah animasi keluar", 3000);
  cek("modal: benar-benar tertutup sesudah animasi keluar", true);

  /* Buka lagi, isi + simpan: toast muncul beranimasi. */
  await klikTeks("Tambah Nama Aset");
  await tunggu(`!!document.querySelector('[role="dialog"]')`, "modal buka lagi");
  await evaluasi(`(() => {
    const input = document.querySelector('[role="dialog"] input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "Meja Tes Animasi");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  cek("klik Tambah (simpan master)", await evaluasi(`(() => {
    const b = [...document.querySelectorAll('[role="dialog"] button')].find((x) => x.textContent.trim() === "Tambah");
    if (!b) return false; b.click(); return true;
  })()`));
  await tunggu(`!!document.querySelector('[role="status"].animasi-toast')`, "toast beranimasi", 5000);
  cek("toast: muncul dengan animasi-toast", true);
  await tunggu(`!document.querySelector('[role="dialog"]')`, "modal tertutup sesudah simpan", 3000);
  cek("modal: tertutup sesudah simpan", true);

  /* Escape menutup modal. */
  await klikTeks("Tambah Nama Aset");
  await tunggu(`!!document.querySelector('[role="dialog"]')`, "modal untuk Escape");
  await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape" });
  await tunggu(`!document.querySelector('[role="dialog"]')`, "modal tertutup via Escape", 3000);
  cek("modal: Escape menutup", true);

  /* Daftar Aset: panel filter + expand grup beranimasi. */
  cek("klik menu Daftar Aset", await klikMenu("Daftar Aset", "Aset"));
  await tunggu(`document.body.innerText.includes("Lemari Arsip")`, "daftar aset");
  await evaluasi(`document.querySelector('[aria-label*="panel filter"]').click()`);
  await tunggu(`!!document.querySelector(".animasi-buka")`, "panel filter beranimasi", 3000);
  cek("panel filter: muncul dengan animasi-buka", true);
  await evaluasi(`document.querySelector('[aria-label*="panel filter"]').click()`);
  await evaluasi(`(() => {
    const tr = [...document.querySelectorAll("tbody tr")].find((x) => x.textContent.includes("Lemari Arsip"));
    tr?.click();
  })()`);
  await tunggu(`!!document.querySelector("table.animasi-buka")`, "expand grup beranimasi", 3000);
  cek("expand grup Daftar Aset: detail beranimasi-buka", true);

  /* Drawer HP 390px: geser masuk + keluar. */
  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await tidur(150);
  await evaluasi(`document.querySelector('[aria-label="Buka menu"]').click()`);
  await tunggu(`!!document.querySelector(".animasi-drawer")`, "drawer beranimasi", 3000);
  const animasiDrawer = await evaluasi(
    `getComputedStyle(document.querySelector(".animasi-drawer")).animationName`);
  cek("drawer HP: geser masuk beranimasi", animasiDrawer === "animasi-drawer-masuk", String(animasiDrawer));
  await tidur(300);
  await screenshot("qa-animasi-drawer-hp.png");
  await evaluasi(`document.querySelector('[aria-label="Tutup menu"]').click()`);
  await tidur(40);
  cek("drawer HP: tutup memutar animasi keluar",
    await evaluasi(`!!document.querySelector(".animasi-drawer-keluar")`));
  await tunggu(`!document.querySelector('[aria-label="Menu utama"][role="dialog"]')`, "drawer hilang", 3000);
  cek("drawer HP: benar-benar tertutup sesudah animasi", true);
  const overflow = await evaluasi(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
  cek("HP 390px: tidak ada overflow-x", overflow <= 0, `overflow ${overflow}px`);

  /* Reduced motion: animasi mati, modal langsung tertutup. */
  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await cdp("Page.reload");
  await tunggu(`document.body.innerText.includes("Halo, Fauzan Abdullah")`, "dashboard reduced motion");
  await evaluasi(`document.querySelector('[aria-label="Buka menu"]')?.click()`);
  await tidur(120);
  cek("reduced motion: drawer tanpa animasi geser",
    await evaluasi(`(() => { const d = document.querySelector(".animasi-drawer"); return !d || getComputedStyle(d).animationName === "none"; })()`));
  await evaluasi(`document.querySelector('[aria-label="Tutup menu"]')?.click()`);
  await tidur(60);
  cek("reduced motion: drawer langsung tertutup",
    await evaluasi(`!document.querySelector('[aria-label="Menu utama"][role="dialog"]')`));
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await tidur(150);
  await klikMenu("Data Master", "Lainnya");
  await tunggu(`document.body.innerText.includes("Tambah Nama Aset")`, "data master reduced motion");
  await klikTeks("Tambah Nama Aset");
  await tunggu(`!!document.querySelector('[role="dialog"]')`, "modal reduced motion");
  const animasiRM = await evaluasi(
    `getComputedStyle(document.querySelector('[role="dialog"]').firstElementChild).animationName`);
  cek("reduced motion: panel modal tanpa animasi", animasiRM === "none", String(animasiRM));
  await evaluasi(`document.querySelector('[aria-label="Tutup"]').click()`);
  await tidur(60);
  cek("reduced motion: modal langsung tertutup (tanpa menunggu animasi)",
    await evaluasi(`!document.querySelector('[role="dialog"]')`));

  cek("tidak ada error console selama uji", errorConsole.length === 0, errorConsole.join(" | ").slice(0, 300));
} catch (e) {
  cek("uji headless selesai tanpa error", false, String(e?.message || e));
} finally {
  try { ws.close(); } catch { /* abaikan */ }
  chrome.kill();
  server.close();
}

console.log(`\nRINGKASAN: ${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

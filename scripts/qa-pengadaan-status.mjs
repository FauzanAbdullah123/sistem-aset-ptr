/* QA pengerasan status pengadaan (Zan, 11 Des 2026 09:17 WIB; alur
   disederhanakan jadi 2 langkah, Zan 11 Des 2026 11:16 WIB — langkah
   "Diperiksa" dihapus, alur baru DIAJUKAN -> DISETUJUI/DITOLAK):
   - createPengadaan harus MENGABAIKAN status dari client dan selalu
     menyimpan DIAJUKAN (celah yang sama polanya dengan bug edit 30e9924).
   - updatePengadaan tetap mempertahankan status lama (regresi 30e9924).
   - updateStatusPengadaan manual hanya DITOLAK; DIPERIKSA dan DISETUJUI
     manual ditolak (400).
   Menjalankan handler Netlify DAN Vercel ASLI dengan fetch di-stub
   (pura-pura Supabase), jadi tidak butuh database sungguhan.
   Jalankan: node scripts/qa-pengadaan-status.mjs
   Keluar non-zero bila ada cek yang gagal. */
import { pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
process.env.SUPABASE_URL = "https://test.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
process.env.ALLOW_REGISTRATION = "false";

let lolos = 0;
let gagal = 0;
function cek(nama, ok, info = "") {
  if (ok) { lolos++; console.log(`  OK   ${nama}`); }
  else { gagal++; console.log(`  FAIL ${nama} ${info}`); }
}

let cannedPengadaan = { id: 1, status: "DIAJUKAN", foto_ttd_key: null };
const postPengadaan = [];
const patchPengadaan = [];
const postItem = [];

function jsonRes(status, obj) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(obj),
    json: async () => obj,
  };
}

/* Akun tiruan: sesi tes memakai email tes@contoh.com (Super Admin
   Fauzan Abdullah); akun ADMIN yang aktif adalah Rifa Alya Yunizar —
   nama inilah yang harus jadi pemohon pengadaan (Zan, 11 Des 2026).
   `let` supaya tes fallback bisa menyembunyikan akun ADMIN. */
let USERS_STUB = [
  { id: 1, nama: "Fauzan Abdullah", email: "tes@contoh.com", role: "SUPER_ADMIN", divisi: null, aktif: true },
  { id: 2, nama: "Rifa Alya Yunizar", email: "yunizarrifa@gmail.com", role: "ADMIN", divisi: null, aktif: true },
];

globalThis.fetch = async (url, opts = {}) => {
  const method = opts.method || "GET";
  const u = String(url);
  if (u.includes("/rest/v1/sessions?")) {
    return jsonRes(200, [{ email: "tes@contoh.com", nama: "Tes", expires_at: new Date(Date.now() + 3600_000).toISOString() }]);
  }
  /* Sejak Permintaan Digital (11 Des 2026), penggunaDariSesi memuat baris
     user lengkap (select=*) untuk memeriksa peran/aktif — stub harus
     menjawab lookup ini supaya aksi admin bisa jalan. Lookup by email
     disaring; query tanpa email (namaHrga) mengembalikan semua akun. */
  if (u.includes("/rest/v1/users?")) {
    const m = /email=eq\.([^&]*)/.exec(u);
    if (m) {
      const email = decodeURIComponent(m[1]).replace(/^"|"$/g, "");
      return jsonRes(200, USERS_STUB.filter((x) => x.email === email));
    }
    return jsonRes(200, USERS_STUB);
  }
  /* Perhatian: "/rest/v1/pengadaan_item" mengandung "/rest/v1/pengadaan",
     jadi cek item DULU. POST create/update tidak membawa query string
     (tanpa "?"), tidak seperti PATCH/GET yang memakai "?id=eq.…". */
  if (u.includes("/rest/v1/pengadaan_item")) {
    if (method === "POST") postItem.push(JSON.parse(opts.body || "{}"));
    return jsonRes(200, {});
  }
  if (u.includes("/rest/v1/pengadaan")) {
    if (method === "GET") {
      if (u.includes("select=id,status,foto_ttd_key")) return jsonRes(200, [cannedPengadaan]);
      return jsonRes(200, []);
    }
    if (method === "POST") {
      postPengadaan.push(JSON.parse(opts.body || "{}"));
      return jsonRes(201, [{ id: 99 }]);
    }
    if (method === "PATCH") {
      patchPengadaan.push(JSON.parse(opts.body || "{}"));
      return jsonRes(200, {});
    }
  }
  return jsonRes(404, { error: "tidak distub: " + u });
};

const event = (action, args) => ({
  httpMethod: "POST",
  headers: { "x-ptr-request": "1", cookie: "ptr_session=token-tes", host: "test.local" },
  body: JSON.stringify({ action, args }),
});
async function panggilNetlify(handler, action, args) {
  const res = await handler(event(action, args));
  return { status: res.statusCode, body: JSON.parse(res.body) };
}
/* Handler Vercel: default export (req, res) Node — adaptornya hanya
   mengubah req/res ke bentuk event yang sama. */
async function panggilVercel(handler, action, args) {
  let statusCode = 0;
  let body = "";
  const res = {
    setHeader() {},
    status(code) { statusCode = code; return this; },
    send(b) { body = b; return this; },
  };
  const req = {
    method: "POST",
    headers: { "x-ptr-request": "1", cookie: "ptr_session=token-tes", host: "test.local" },
    body: { action, args },
  };
  await handler(req, res);
  return { status: statusCode, body: JSON.parse(body) };
}

const ARGS_DASAR = {
  token: "token-tes",
  tanggalPengajuan: "2026-12-11",
  periodeKebutuhan: "Desember",
  divisi: "HRGA",
  pemohon: "Rifa Alya Yunizar",
  items: [{ namaBarang: "Kertas A4", qty: 2, hargaSatuan: 50000 }],
};
const ARGS_UPDATE = { ...ARGS_DASAR, id: 1 };

console.log("== 1. createPengadaan + status DISETUJUI dari client (Netlify) ==");
{
  const mod = await import(pathToFileURL(join(DIR, "..", "deploy", "netlify", "functions", "api.mjs")).href + "?uji=status1");
  postPengadaan.length = 0;
  const r = await panggilNetlify(mod.handler, "createPengadaan", { ...ARGS_DASAR, status: "DISETUJUI" });
  cek("status 200", r.status === 200, JSON.stringify(r.body));
  cek("id pengajuan dikembalikan", r.body.result?.id === 99);
  cek("POST pengadaan status DIAJUKAN (bukan DISETUJUI)", postPengadaan[0]?.status === "DIAJUKAN", JSON.stringify(postPengadaan[0]));
  cek("POST pengadaan tanpa ppn_persen (PPN dihapus)", postPengadaan[0]?.ppn_persen === undefined, JSON.stringify(postPengadaan[0]));
}

console.log("== 2. createPengadaan tanpa status + dengan DITOLAK (Netlify) ==");
{
  const mod = await import(pathToFileURL(join(DIR, "..", "deploy", "netlify", "functions", "api.mjs")).href + "?uji=status2");
  postPengadaan.length = 0;
  const r1 = await panggilNetlify(mod.handler, "createPengadaan", { ...ARGS_DASAR });
  cek("tanpa status -> 200", r1.status === 200, JSON.stringify(r1.body));
  cek("tanpa status -> DIAJUKAN", postPengadaan[0]?.status === "DIAJUKAN", JSON.stringify(postPengadaan[0]));
  postPengadaan.length = 0;
  const r2 = await panggilNetlify(mod.handler, "createPengadaan", { ...ARGS_DASAR, status: "DITOLAK" });
  cek("status DITOLAK -> 200", r2.status === 200, JSON.stringify(r2.body));
  cek("status DITOLAK -> tetap DIAJUKAN", postPengadaan[0]?.status === "DIAJUKAN", JSON.stringify(postPengadaan[0]));
}

console.log("== 3. updatePengadaan mempertahankan status lama (regresi 30e9924) ==");
{
  const mod = await import(pathToFileURL(join(DIR, "..", "deploy", "netlify", "functions", "api.mjs")).href + "?uji=status3");
  patchPengadaan.length = 0;
  cannedPengadaan = { id: 1, status: "DISETUJUI", foto_ttd_key: null };
  const r1 = await panggilNetlify(mod.handler, "updatePengadaan", { ...ARGS_UPDATE, status: "DIAJUKAN" });
  cek("edit DISETUJUI -> 200", r1.status === 200, JSON.stringify(r1.body));
  cek("PATCH status tetap DISETUJUI", patchPengadaan[0]?.status === "DISETUJUI", JSON.stringify(patchPengadaan[0]));
  patchPengadaan.length = 0;
  cannedPengadaan = { id: 1, status: "DIAJUKAN", foto_ttd_key: null };
  const r2 = await panggilNetlify(mod.handler, "updatePengadaan", { ...ARGS_UPDATE, status: "DISETUJUI" });
  cek("edit DIAJUKAN + status DISETUJUI dikirim -> 200", r2.status === 200, JSON.stringify(r2.body));
  cek("PATCH status tetap DIAJUKAN", patchPengadaan[0]?.status === "DIAJUKAN", JSON.stringify(patchPengadaan[0]));
}

console.log("== 4. updateStatusPengadaan manual: hanya DITOLAK yang jalan ==");
{
  const mod = await import(pathToFileURL(join(DIR, "..", "deploy", "netlify", "functions", "api.mjs")).href + "?uji=status4");
  const r1 = await panggilNetlify(mod.handler, "updateStatusPengadaan", { token: "token-tes", id: 1, status: "DIPERIKSA" });
  cek("DIPERIKSA manual ditolak (400)", r1.status === 400, JSON.stringify(r1.body));
  const r2 = await panggilNetlify(mod.handler, "updateStatusPengadaan", { token: "token-tes", id: 1, status: "DITOLAK" });
  cek("DITOLAK manual tetap jalan", r2.status === 200, JSON.stringify(r2.body));
  const r3 = await panggilNetlify(mod.handler, "updateStatusPengadaan", { token: "token-tes", id: 1, status: "DISETUJUI" });
  cek("DISETUJUI manual tetap ditolak (400)", r3.status === 400, JSON.stringify(r3.body));
}

console.log("== 6. Status DIPERIKSA ditolak di create/update pengadaan ==");
{
  const mod = await import(pathToFileURL(join(DIR, "..", "deploy", "netlify", "functions", "api.mjs")).href + "?uji=status6");
  postPengadaan.length = 0;
  const r1 = await panggilNetlify(mod.handler, "createPengadaan", { ...ARGS_DASAR, status: "DIPERIKSA" });
  cek("create kirim DIPERIKSA -> 400", r1.status === 400, JSON.stringify(r1.body));
  cek("create DIPERIKSA -> tidak ada POST pengadaan", postPengadaan.length === 0);
  patchPengadaan.length = 0;
  const r2 = await panggilNetlify(mod.handler, "updatePengadaan", { ...ARGS_UPDATE, status: "DIPERIKSA" });
  cek("update kirim DIPERIKSA -> 400", r2.status === 400, JSON.stringify(r2.body));
  cek("update DIPERIKSA -> tidak ada PATCH", patchPengadaan.length === 0);
}

console.log("== 5. Handler Vercel: create + status DISETUJUI ==");
{
  const mod = await import(pathToFileURL(join(DIR, "..", "deploy", "api", "index.js")).href + "?uji=status-vercel");
  cek("default export handler berupa function", typeof mod.default === "function");
  postPengadaan.length = 0;
  const r = await panggilVercel(mod.default, "createPengadaan", { ...ARGS_DASAR, status: "DISETUJUI" });
  cek("status 200", r.status === 200, JSON.stringify(r.body));
  cek("POST pengadaan status DIAJUKAN (bukan DISETUJUI)", postPengadaan[0]?.status === "DIAJUKAN", JSON.stringify(postPengadaan[0]));
  // Kedua file API harus tetap 1:1 pada baris pengerasan ini.
  const { readFileSync } = await import("node:fs");
  const vercel = readFileSync(join(DIR, "..", "deploy", "api", "index.js"), "utf-8");
  const netlify = readFileSync(join(DIR, "..", "deploy", "netlify", "functions", "api.mjs"), "utf-8");
  const pola = /body: \{ \.\.\.pengadaanRow\(args\), pemohon: titleCaseID\(pemohon\), status: "DIAJUKAN" \}/;
  cek("baris paksa DIAJUKAN + pemohon HRGA ada di deploy/api/index.js", pola.test(vercel));
  cek("baris paksa DIAJUKAN + pemohon HRGA ada di deploy/netlify/functions/api.mjs", pola.test(netlify));
}

console.log("== 7. Pemohon pengadaan SELALU HRGA (Zan, 11 Des 2026) ==");
{
  const mod = await import(pathToFileURL(join(DIR, "..", "deploy", "netlify", "functions", "api.mjs")).href + "?uji=status7");
  postPengadaan.length = 0;
  const r1 = await panggilNetlify(mod.handler, "createPengadaan", { ...ARGS_DASAR, pemohon: "Fauzan Abdullah" });
  cek("create pemohon akun login -> 200", r1.status === 200, JSON.stringify(r1.body));
  cek("POST pengadaan pemohon = Rifa Alya Yunizar (HRGA, bukan akun login)", postPengadaan[0]?.pemohon === "Rifa Alya Yunizar", JSON.stringify(postPengadaan[0]));
  postPengadaan.length = 0;
  const r2 = await panggilNetlify(mod.handler, "createPengadaan", { ...ARGS_DASAR, pemohon: "Orang Lain" });
  cek("create pemohon 'Orang Lain' -> 200", r2.status === 200, JSON.stringify(r2.body));
  cek("POST pengadaan pemohon tetap Rifa Alya Yunizar", postPengadaan[0]?.pemohon === "Rifa Alya Yunizar", JSON.stringify(postPengadaan[0]));
  /* Fallback: tidak ada akun ADMIN aktif -> isian client dipakai. */
  const simpanUsers = USERS_STUB;
  USERS_STUB = [USERS_STUB[0]];
  postPengadaan.length = 0;
  const r3 = await panggilNetlify(mod.handler, "createPengadaan", { ...ARGS_DASAR, pemohon: "Orang Lain" });
  cek("tanpa ADMIN aktif -> 200", r3.status === 200, JSON.stringify(r3.body));
  cek("tanpa ADMIN aktif -> pemohon = isian client", postPengadaan[0]?.pemohon === "Orang Lain", JSON.stringify(postPengadaan[0]));
  USERS_STUB = simpanUsers;
}

console.log("== 8. Handler Vercel: pemohon pengadaan = HRGA ==");
{
  const mod = await import(pathToFileURL(join(DIR, "..", "deploy", "api", "index.js")).href + "?uji=status-vercel2");
  postPengadaan.length = 0;
  const r = await panggilVercel(mod.default, "createPengadaan", { ...ARGS_DASAR, pemohon: "Fauzan Abdullah" });
  cek("Vercel create 200", r.status === 200, JSON.stringify(r.body));
  cek("Vercel POST pengadaan pemohon = Rifa Alya Yunizar", postPengadaan[0]?.pemohon === "Rifa Alya Yunizar", JSON.stringify(postPengadaan[0]));
}

console.log(`\nRINGKASAN: ${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

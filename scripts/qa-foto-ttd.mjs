/* QA endpoint foto form bertanda tangan pengadaan (uploadFotoTtdPengadaan,
   hapusFotoTtdPengadaan, updateStatusPengadaan, getData).
   Menjalankan handler Netlify ASLI dengan fetch di-stub (pura-pura Supabase
   + Gemini), jadi tidak butuh database/API key sungguhan.
   Gemini nyata TIDAK dipanggil di sini: verdict vision diganti jawaban
   kalengan per skenario, karena GEMINI_API_KEY tidak ada di environment.
   Jalankan: node scripts/qa-foto-ttd.mjs
   Keluar non-zero bila ada cek yang gagal. */
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
process.env.SUPABASE_URL = "https://test.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
process.env.ALLOW_REGISTRATION = "false";

const b64 = async (f) => (await readFile(join(DIR, f))).toString("base64");
const FOTO_TTD = await b64("qa-foto-form-ttd.png");
const FOTO_TANPA_TTD = await b64("qa-foto-form-tanpa-ttd.png");
const FOTO_BUKAN_FORM = await b64("qa-foto-bukan-form.png");
const BUKAN_GAMBAR = Buffer.from("halo ini bukan gambar").toString("base64");

let geminiMode = "valid";
let cannedPengadaan = { id: 1, status: "DIAJUKAN", foto_ttd_key: null };
let cannedPengadaanList = [];
let cannedItemList = [];
const geminiCalls = [];
const patchCalls = [];
const uploadCalls = [];
const deleteCalls = [];

function jsonRes(status, obj) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(obj),
    json: async () => obj,
  };
}

globalThis.fetch = async (url, opts = {}) => {
  const method = opts.method || "GET";
  const u = String(url);
  if (u.includes("generativelanguage.googleapis.com")) {
    let body = {};
    try { body = JSON.parse(opts.body || "{}"); } catch { /* abaikan */ }
    geminiCalls.push({ url: u, body });
    if (geminiMode === "error500") return jsonRes(500, { error: { message: "boom" } });
    const teks =
      geminiMode === "valid"
        ? '{"isForm": true, "hasFinanceSignature": true, "alasan": "Form ATK terlihat jelas dan ada tanda tangan di kotak Manager/Finance."}'
        : geminiMode === "valid-pagar"
          ? '```json\n{"isForm": true, "hasFinanceSignature": true, "alasan": "Ada tanda tangan."}\n```'
          : geminiMode === "bukan-form"
            ? '{"isForm": false, "hasFinanceSignature": false, "alasan": "Foto menunjukkan kotak kardus, bukan formulir."}'
            : geminiMode === "tanpa-ttd"
              ? '{"isForm": true, "hasFinanceSignature": false, "alasan": "Kotak Manager/Finance masih kosong."}'
              : "maaf, saya tidak bisa membaca gambar ini";
    return jsonRes(200, { candidates: [{ content: { parts: [{ text: teks }] } }] });
  }
  if (u.includes("/rest/v1/sessions?")) {
    return jsonRes(200, [{ email: "tes@contoh.com", nama: "Tes", expires_at: new Date(Date.now() + 3600_000).toISOString() }]);
  }
  if (u.includes("/rest/v1/users?")) {
    return jsonRes(200, [{ id: 1, nama: "Tes", email: "tes@contoh.com", role: "ADMIN", divisi: null, aktif: true }]);
  }
  if (u.includes("/rest/v1/pengadaan?") && method === "GET") {
    if (u.includes("select=id,status,foto_ttd_key")) return jsonRes(200, [cannedPengadaan]);
    return jsonRes(200, cannedPengadaanList);
  }
  if (u.includes("/rest/v1/pengadaan_item?")) return jsonRes(200, cannedItemList);
  if (u.includes("/rest/v1/pengadaan?") && method === "PATCH") {
    patchCalls.push({ url: u, body: JSON.parse(opts.body || "{}") });
    return jsonRes(200, {});
  }
  if (u.includes("/rest/v1/pengadaan?") && method === "DELETE") return jsonRes(200, {});
  if (u.includes("/storage/v1/object/foto-aset/") && method === "POST" && !u.includes("/sign/")) {
    uploadCalls.push(u);
    return jsonRes(200, {});
  }
  if (u.includes("/storage/v1/object/sign/foto-aset/")) {
    const key = u.split("/sign/foto-aset/")[1];
    return jsonRes(200, { signedURL: `/object/sign/foto-aset/${key}?token=tes` });
  }
  if (u.includes("/storage/v1/object/foto-aset/") && method === "DELETE") {
    deleteCalls.push(u);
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
async function muatApi(denganKey, tag) {
  if (denganKey) process.env.GEMINI_API_KEY = "kunci-palsu-untuk-uji";
  else delete process.env.GEMINI_API_KEY;
  const mod = await import(pathToFileURL(join(DIR, "..", "deploy", "netlify", "functions", "api.mjs")).href + `?uji=${tag}`);
  return mod.handler;
}

console.log("== 1. Upload foto form bertanda tangan (Gemini: valid) ==");
{
  const handler = await muatApi(true, "kunci");
  cannedPengadaan = { id: 1, status: "DIAJUKAN", foto_ttd_key: null };
  geminiCalls.length = 0; patchCalls.length = 0; uploadCalls.length = 0;
  const r = await panggil(handler, "uploadFotoTtdPengadaan", { token: "token-tes", id: 1, foto: { dataBase64: FOTO_TTD, mimeType: "image/png" } });
  cek("status 200", r.status === 200, JSON.stringify(r.body));
  cek("hasil status DISETUJUI", r.body.result?.status === "DISETUJUI", JSON.stringify(r.body.result));
  cek("verifikasi VALID", r.body.result?.verifikasiFoto === "VALID");
  cek("fotoTtdUrl signed URL", typeof r.body.result?.fotoTtdUrl === "string" && r.body.result.fotoTtdUrl.includes("/storage/v1/object/sign/foto-aset/"));
  cek("Gemini dipanggil 1x", geminiCalls.length === 1);
  cek("payload Gemini bawa gambar", geminiCalls[0]?.body?.contents?.[0]?.parts?.[1]?.inlineData?.data === FOTO_TTD);
  cek("payload Gemini sebut Manager/Finance", (JSON.stringify(geminiCalls[0]?.body) || "").includes("Manager/Finance"));
  cek("prompt Gemini sebut dua kotak tanda tangan", (JSON.stringify(geminiCalls[0]?.body) || "").includes("dua kotak tanda tangan"));
  cek("prompt Gemini tidak sebut Diperiksa", !(JSON.stringify(geminiCalls[0]?.body) || "").includes("Diperiksa oleh"));
  cek("PATCH simpan status DISETUJUI", patchCalls[0]?.body?.status === "DISETUJUI" && patchCalls[0]?.body?.verifikasi_foto === "VALID");
  cek("file terunggah ke bucket foto-aset", uploadCalls.length === 1);
}

console.log("== 2. Upload foto BUKAN form (Gemini: bukan form) ==");
{
  const handler = await muatApi(true, "kunci2");
  geminiMode = "bukan-form";
  cannedPengadaan = { id: 2, status: "DIAJUKAN", foto_ttd_key: null };
  patchCalls.length = 0;
  const r = await panggil(handler, "uploadFotoTtdPengadaan", { token: "token-tes", id: 2, foto: { dataBase64: FOTO_BUKAN_FORM, mimeType: "image/png" } });
  cek("status 200", r.status === 200, JSON.stringify(r.body));
  cek("status TETAP DIAJUKAN", r.body.result?.status === "DIAJUKAN");
  cek("verifikasi TIDAK_VALID", r.body.result?.verifikasiFoto === "TIDAK_VALID");
  cek("alasan menyebut bukan form", (r.body.result?.alasanVerifikasi || "").includes("Foto bukan form pengajuan"));
  cek("PATCH tanpa status", patchCalls[0]?.body?.status === undefined && patchCalls[0]?.body?.verifikasi_foto === "TIDAK_VALID");
  geminiMode = "valid";
}

console.log("== 3. Upload foto form TANPA tanda tangan finance ==");
{
  const handler = await muatApi(true, "kunci3");
  geminiMode = "tanpa-ttd";
  cannedPengadaan = { id: 3, status: "DIAJUKAN", foto_ttd_key: null };
  patchCalls.length = 0;
  const r = await panggil(handler, "uploadFotoTtdPengadaan", { token: "token-tes", id: 3, foto: { dataBase64: FOTO_TANPA_TTD, mimeType: "image/png" } });
  cek("status 200", r.status === 200, JSON.stringify(r.body));
  cek("status TETAP DIAJUKAN", r.body.result?.status === "DIAJUKAN");
  cek("verifikasi TIDAK_VALID", r.body.result?.verifikasiFoto === "TIDAK_VALID");
  cek("alasan menyebut Manager/Finance", (r.body.result?.alasanVerifikasi || "").includes("Manager/Finance"));
  geminiMode = "valid";
}

console.log("== 4. Tanpa key Gemini (fallback aman) ==");
{
  const handler = await muatApi(false, "tanpakunci");
  cannedPengadaan = { id: 4, status: "DIAJUKAN", foto_ttd_key: null };
  geminiCalls.length = 0; patchCalls.length = 0;
  const r = await panggil(handler, "uploadFotoTtdPengadaan", { token: "token-tes", id: 4, foto: { dataBase64: FOTO_TTD, mimeType: "image/png" } });
  cek("status 200", r.status === 200, JSON.stringify(r.body));
  cek("status TETAP DIAJUKAN", r.body.result?.status === "DIAJUKAN");
  cek("verifikasi MENUNGGU", r.body.result?.verifikasiFoto === "MENUNGGU");
  cek("alasan menyebut belum dikonfigurasi", (r.body.result?.alasanVerifikasi || "").includes("belum dikonfigurasi"));
  cek("Gemini TIDAK dipanggil", geminiCalls.length === 0);
  cek("PATCH verifikasi MENUNGGU tanpa status", patchCalls[0]?.body?.verifikasi_foto === "MENUNGGU" && patchCalls[0]?.body?.status === undefined);
}

console.log("== 5. Gemini error 500 / jawaban sampah -> MENUNGGU ==");
{
  const handler = await muatApi(true, "kunci5");
  for (const mode of ["error500", "sampah"]) {
    geminiMode = mode;
    cannedPengadaan = { id: 5, status: "DIAJUKAN", foto_ttd_key: null };
    const r = await panggil(handler, "uploadFotoTtdPengadaan", { token: "token-tes", id: 5, foto: { dataBase64: FOTO_TTD, mimeType: "image/png" } });
    cek(`mode ${mode}: verifikasi MENUNGGU`, r.body.result?.verifikasiFoto === "MENUNGGU", JSON.stringify(r.body.result));
    cek(`mode ${mode}: status tetap`, r.body.result?.status === "DIAJUKAN");
  }
  geminiMode = "valid-pagar";
  cannedPengadaan = { id: 5, status: "DIAJUKAN", foto_ttd_key: null };
  const r = await panggil(handler, "uploadFotoTtdPengadaan", { token: "token-tes", id: 5, foto: { dataBase64: FOTO_TTD, mimeType: "image/png" } });
  cek("JSON berpagar markdown tetap terbaca (VALID)", r.body.result?.verifikasiFoto === "VALID" && r.body.result?.status === "DISETUJUI");
  geminiMode = "valid";
}

console.log("== 6. Ganti foto pada pengajuan yang SUDAH DISETUJUI (foto baru tidak valid) ==");
{
  const handler = await muatApi(true, "kunci6");
  geminiMode = "tanpa-ttd";
  cannedPengadaan = { id: 6, status: "DISETUJUI", foto_ttd_key: "lama-123.png" };
  deleteCalls.length = 0;
  const r = await panggil(handler, "uploadFotoTtdPengadaan", { token: "token-tes", id: 6, foto: { dataBase64: FOTO_TANPA_TTD, mimeType: "image/png" } });
  cek("status TETAP DISETUJUI (tidak mundur)", r.body.result?.status === "DISETUJUI");
  cek("verifikasi baru TIDAK_VALID", r.body.result?.verifikasiFoto === "TIDAK_VALID");
  cek("foto lama dihapus dari storage", deleteCalls.some((u) => u.includes("lama-123.png")));
  geminiMode = "valid";
}

console.log("== 7. Hapus foto TTD (status tidak berubah) ==");
{
  const handler = await muatApi(true, "kunci7");
  cannedPengadaan = { id: 7, status: "DISETUJUI", foto_ttd_key: "lama-456.png" };
  patchCalls.length = 0; deleteCalls.length = 0;
  const r = await panggil(handler, "hapusFotoTtdPengadaan", { token: "token-tes", id: 7 });
  cek("status 200", r.status === 200, JSON.stringify(r.body));
  cek("status dikembalikan DISETUJUI", r.body.result?.status === "DISETUJUI");
  cek("PATCH kosongkan foto+verifikasi, tanpa status", patchCalls[0]?.body?.foto_ttd_key === null && patchCalls[0]?.body?.verifikasi_foto === null && patchCalls[0]?.body?.status === undefined);
  cek("file lama dihapus dari storage", deleteCalls.some((u) => u.includes("lama-456.png")));
}

console.log("== 8. updateStatusPengadaan manual: hanya DITOLAK yang jalan ==");
{
  const handler = await muatApi(true, "kunci8");
  const r1 = await panggil(handler, "updateStatusPengadaan", { token: "token-tes", id: 1, status: "DISETUJUI" });
  cek("DISETUJUI manual -> 400", r1.status === 400, JSON.stringify(r1.body));
  const r2 = await panggil(handler, "updateStatusPengadaan", { token: "token-tes", id: 1, status: "DIPERIKSA" });
  cek("DIPERIKSA manual -> 400", r2.status === 400, JSON.stringify(r2.body));
  const r3 = await panggil(handler, "updateStatusPengadaan", { token: "token-tes", id: 1, status: "DITOLAK" });
  cek("DITOLAK manual tetap jalan", r3.status === 200, JSON.stringify(r3.body));
}

console.log("== 9. Upload pada pengajuan DITOLAK / file bukan gambar ==");
{
  const handler = await muatApi(true, "kunci9");
  cannedPengadaan = { id: 9, status: "DITOLAK", foto_ttd_key: null };
  const r1 = await panggil(handler, "uploadFotoTtdPengadaan", { token: "token-tes", id: 9, foto: { dataBase64: FOTO_TTD, mimeType: "image/png" } });
  cek("DITOLAK -> 400", r1.status === 400, JSON.stringify(r1.body));
  cannedPengadaan = { id: 9, status: "DIAJUKAN", foto_ttd_key: null };
  const r2 = await panggil(handler, "uploadFotoTtdPengadaan", { token: "token-tes", id: 9, foto: { dataBase64: BUKAN_GAMBAR, mimeType: "image/jpeg" } });
  cek("file bukan gambar -> 400", r2.status === 400, JSON.stringify(r2.body));
}

console.log("== 10. getData memetakan foto + verifikasi pengadaan ==");
{
  const handler = await muatApi(true, "kunci10");
  cannedPengadaanList = [
    { id: 1, tanggal_pengajuan: "2026-11-05", periode_kebutuhan: "November", divisi: "UFS", pemohon: "Syifa", ppn_persen: 11, status: "DISETUJUI", keterangan: null, foto_ttd_key: "ttd-1.png", verifikasi_foto: "VALID", alasan_verifikasi: "Form terverifikasi — tanda tangan Manager/Finance ada." },
    { id: 2, tanggal_pengajuan: "2026-12-01", periode_kebutuhan: "Desember", divisi: "HRGA", pemohon: "Rifa", ppn_persen: 11, status: "DIAJUKAN", keterangan: null, foto_ttd_key: null, verifikasi_foto: null, alasan_verifikasi: null },
  ];
  cannedItemList = [{ id: 1, pengadaan_id: 1, nama_barang: "Pulpen", merk_spesifikasi: null, satuan: "pcs", qty: 2, harga_satuan: 1500, keterangan: null }];
  const r = await panggil(handler, "getData", { token: "token-tes" });
  const p1 = r.body.result?.pengadaan?.find((p) => p.id === 1);
  const p2 = r.body.result?.pengadaan?.find((p) => p.id === 2);
  cek("getData 200", r.status === 200, JSON.stringify(r.body).slice(0, 200));
  cek("fotoTtdUrl signed URL", typeof p1?.fotoTtdUrl === "string" && p1.fotoTtdUrl.includes("ttd-1.png"));
  cek("verifikasiFoto VALID", p1?.verifikasiFoto === "VALID");
  cek("alasanVerifikasi terbawa", (p1?.alasanVerifikasi || "").includes("Manager/Finance"));
  cek("tanpa foto -> null", p2?.fotoTtdUrl === null && p2?.verifikasiFoto === null);
}

console.log("== 11. Import modul Vercel (module-import test) ==");
{
  const mod = await import(pathToFileURL(join(DIR, "..", "deploy", "api", "index.js")).href + "?uji=vercel");
  cek("default export handler berupa function", typeof mod.default === "function");
}

console.log("== 12. updatePengadaan (edit) harus MEMPERTAHANKAN status ==");
{
  const handler = await muatApi(true, "kunci12");
  const argsEdit = (id, extra = {}) => ({
    token: "token-tes", id,
    tanggalPengajuan: "2026-12-01", periodeKebutuhan: "Desember",
    divisi: "HRGA", pemohon: "Rifa Alya Yunizar", ppnPersen: 11,
    keterangan: "keterangan diubah lewat edit",
    items: [{ namaBarang: "Pulpen", qty: 2, hargaSatuan: 1500 }],
    ...extra,
  });
  for (const statusAwal of ["DISETUJUI", "DIAJUKAN"]) {
    cannedPengadaan = { id: 1, status: statusAwal, foto_ttd_key: statusAwal === "DISETUJUI" ? "ttd-1.png" : null };
    patchCalls.length = 0;
    const r = await panggil(handler, "updatePengadaan", argsEdit(1));
    cek(`edit ${statusAwal}: status 200`, r.status === 200, JSON.stringify(r.body));
    cek(`edit ${statusAwal}: status TETAP ${statusAwal}`, patchCalls[0]?.body?.status === statusAwal, JSON.stringify(patchCalls[0]?.body));
    cek(`edit ${statusAwal}: field lain ikut berubah`, patchCalls[0]?.body?.keterangan === "keterangan diubah lewat edit");
    cek(`edit ${statusAwal}: foto_ttd_key tidak disentuh`, patchCalls[0]?.body?.foto_ttd_key === undefined);
  }
  /* Client nakal/stale yang mengirim status lain tetap tidak bisa
     mengubah status lewat edit — status hanya lewat jalur resmi. */
  cannedPengadaan = { id: 1, status: "DISETUJUI", foto_ttd_key: "ttd-1.png" };
  patchCalls.length = 0;
  const rNakal = await panggil(handler, "updatePengadaan", argsEdit(1, { status: "DITOLAK" }));
  cek("edit kirim status DITOLAK: tetap DISETUJUI", rNakal.status === 200 && patchCalls[0]?.body?.status === "DISETUJUI", JSON.stringify(patchCalls[0]?.body));
  /* Pengajuan tidak ada -> 404, tidak ada PATCH. */
  cannedPengadaan = null;
  patchCalls.length = 0;
  const r404 = await panggil(handler, "updatePengadaan", argsEdit(99));
  cek("edit id tidak ada -> 404", r404.status === 404, JSON.stringify(r404.body));
  cek("edit id tidak ada -> tidak ada PATCH", patchCalls.length === 0);
  cannedPengadaan = { id: 1, status: "DIAJUKAN", foto_ttd_key: null };
}

console.log(`\nRINGKASAN: ${lolos} lolos, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);

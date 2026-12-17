/* QA fitur Barang Diterima pengadaan (Zan, 17 Des 2026).
   Menjalankan handler Netlify DAN Vercel asli dengan stub Supabase
   stateful di memori: terima sebagian -> sisa -> lengkap, stok
   bertambah persis qty lewat transaksi MASUK, dobel submit kunci
   sama tidak menggandakan, qty melebihi sisa ditolak, wakil 403,
   pengadaan belum DISETUJUI ditolak, dan jalur pra-migrasi (tabel
   pengadaan_penerimaan belum ada) tetap persisten lewat tanda di
   transaksi MASUK.
   Jalankan: node scripts/qa-barang-diterima.mjs */
import { pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
process.env.SUPABASE_URL = "https://test.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
process.env.ALLOW_REGISTRATION = "false";

let lolos = 0, gagal = 0;
function cek(nama, ok, info = "") {
  if (ok) { lolos++; console.log(`  OK   ${nama}`); }
  else { gagal++; console.log(`  FAIL ${nama} ${info}`); }
}

let sesiEmail = "rifa@contoh.com";
let tabelPenerimaanAda = true;
let DB;
function resetDB() {
  DB = {
    users: [
      { id: 1, nama: "Fauzan Abdullah", email: "zan@contoh.com", role: "SUPER_ADMIN", divisi: null, aktif: true },
      { id: 2, nama: "Rifa Alya Yunizar", email: "rifa@contoh.com", role: "ADMIN", divisi: null, aktif: true },
      { id: 3, nama: "Wakil Kino", email: "wakil@contoh.com", role: "WAKIL_DIVISI", divisi: "Kino GT", aktif: true },
    ],
    pengadaan: [
      { id: 10, tanggal_pengajuan: "2026-12-15", periode_kebutuhan: "Desember", divisi: "HRGA", pemohon: "Rifa Alya Yunizar", status: "DISETUJUI", keterangan: null, foto_ttd_key: null, verifikasi_foto: "VALID", alasan_verifikasi: null },
      { id: 11, tanggal_pengajuan: "2026-12-16", periode_kebutuhan: "Desember", divisi: "HRGA", pemohon: "Rifa Alya Yunizar", status: "DIAJUKAN", keterangan: null, foto_ttd_key: null, verifikasi_foto: null, alasan_verifikasi: null },
    ],
    pengadaan_item: [
      { id: 100, pengadaan_id: 10, barang_id: 1, nama_barang: "Kertas A4", merk_spesifikasi: null, satuan: "Rim", qty: 10, harga_satuan: 50000, keterangan: null },
      { id: 101, pengadaan_id: 10, barang_id: null, nama_barang: "Spidol Baru", merk_spesifikasi: null, satuan: "Pcs", qty: 4, harga_satuan: 8000, keterangan: null },
      { id: 110, pengadaan_id: 11, barang_id: 1, nama_barang: "Kertas A4", merk_spesifikasi: null, satuan: "Rim", qty: 2, harga_satuan: 50000, keterangan: null },
    ],
    pengadaan_penerimaan: [],
    stok_barang: [
      { id: 1, kode_barang: "ATK-001", jenis_barang: "ATK", nama_barang: "Kertas A4", satuan: "Rim", harga_satuan: 50000, stok_awal: 0, stok_minimum: 5, keterangan: null },
    ],
    stok_transaksi: [
      { id: 1, tanggal: "2026-12-01", jenis: "MASUK", barang_id: 1, nama_barang: "Kertas A4", jumlah: 3, satuan: "Rim", harga_satuan: 49000, total: 147000, supplier: "Toko ATK Jaya", gudang_id: 1, divisi: "HRGA", dicatat_oleh: "Rifa Alya Yunizar", permintaan_id: null, keterangan: "Pembelian" },
    ],
    stok_gudang: [{ id: 1, kode: "GDA-ATK", nama: "Gudang ATK" }],
    master_items: [], assets: [], kendaraan: [], servis_kendaraan: [], permintaan_barang: [],
  };
}
resetDB();
let idBerikut = 1000;

function jsonRes(status, obj) {
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(obj), json: async () => obj };
}

function saring(rows, params) {
  let hasil = [...rows];
  for (const [kunci, nilai] of params.entries()) {
    if (["select", "order", "limit"].includes(kunci)) continue;
    const m = /^(eq|ilike|like)\.(.*)$/.exec(nilai);
    if (!m) continue;
    const [, op, mentah] = m;
    const v = mentah.replace(/^"|"$/g, "");
    hasil = hasil.filter((r) => {
      const sel = r[kunci];
      if (op === "eq") return String(sel) === v;
      if (op === "ilike") return String(sel ?? "").toLowerCase() === v.toLowerCase();
      if (op === "like") return String(sel ?? "").startsWith(v.replace(/%$/, ""));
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
  const tabel = u.pathname.replace("/rest/v1/", "");
  if (tabel === "sessions") {
    if (method === "GET") return jsonRes(200, [{ email: sesiEmail, nama: "Tes", expires_at: new Date(Date.now() + 3600_000).toISOString() }]);
    return jsonRes(200, {});
  }
  if (tabel === "pengadaan_penerimaan" && !tabelPenerimaanAda) {
    return jsonRes(404, { code: "PGRST205", message: "table not found" });
  }
  if (!(tabel in DB)) return jsonRes(404, { error: "tabel tidak distub: " + tabel });
  const body = opts.body ? JSON.parse(opts.body) : null;
  if (method === "GET") return jsonRes(200, saring(DB[tabel], u.searchParams));
  if (method === "POST") {
    const baris = Array.isArray(body) ? body : [body];
    if (tabel === "pengadaan_penerimaan") {
      for (const b of baris) {
        if (DB[tabel].some((r) => r.kunci_idempoten === b.kunci_idempoten && r.pengadaan_item_id === b.pengadaan_item_id)) {
          return jsonRes(409, { code: "23505", message: "duplicate key" });
        }
      }
    }
    const dibuat = baris.map((b) => ({ id: idBerikut++, ...b }));
    DB[tabel].push(...dibuat);
    return jsonRes(201, dibuat);
  }
  if (method === "PATCH") {
    for (const r of saring(DB[tabel], u.searchParams)) Object.assign(r, body);
    return jsonRes(200, {});
  }
  if (method === "DELETE") {
    const target = new Set(saring(DB[tabel], u.searchParams).map((r) => r.id));
    DB[tabel] = DB[tabel].filter((r) => !target.has(r.id));
    return jsonRes(200, {});
  }
  return jsonRes(405, {});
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
async function panggilVercel(handler, action, args) {
  let statusCode = 0, body = "";
  const res = { setHeader() {}, status(c) { statusCode = c; return this; }, send(b) { body = b; return this; } };
  await handler({ method: "POST", headers: { "x-ptr-request": "1", cookie: "ptr_session=token-tes", host: "test.local" }, body: { action, args } }, res);
  return { status: statusCode, body: JSON.parse(body) };
}

const masukKertas = () => DB.stok_transaksi.filter((t) => t.jenis === "MASUK" && t.nama_barang === "Kertas A4").reduce((s, t) => s + t.jumlah, 0);

async function skenario(label, panggil, handler, praMigrasi) {
  console.log(`== ${label} ==`);
  resetDB();
  tabelPenerimaanAda = !praMigrasi;
  sesiEmail = "rifa@contoh.com";
  const terima = (args) => panggil(handler, "terimaBarangPengadaan", { token: "x", ...args });

  // belum DISETUJUI ditolak
  let r = await terima({ id: 11, tanggalTerima: "2026-12-17", kunciIdempoten: "kunci-awal-1", items: [{ pengadaanItemId: 110, qtyDiterima: 2 }] });
  cek("pengadaan DIAJUKAN ditolak", r.status === 400, JSON.stringify(r.body));

  // wakil ditolak
  sesiEmail = "wakil@contoh.com";
  r = await terima({ id: 10, tanggalTerima: "2026-12-17", kunciIdempoten: "kunci-wakil-1", items: [{ pengadaanItemId: 100, qtyDiterima: 1 }] });
  cek("wakil divisi 403", r.status === 403, JSON.stringify(r.body));
  sesiEmail = "rifa@contoh.com";

  // qty melebihi sisa ditolak
  r = await terima({ id: 10, tanggalTerima: "2026-12-17", kunciIdempoten: "kunci-lebih-1", items: [{ pengadaanItemId: 100, qtyDiterima: 11 }] });
  cek("qty > sisa ditolak", r.status === 400, JSON.stringify(r.body));
  cek("tidak ada MASUK dari penolakan", masukKertas() === 3);

  // terima sebagian: kertas 6 dari 10, spidol 0
  r = await terima({ id: 10, tanggalTerima: "2026-12-17", catatan: "Nota 123", kunciIdempoten: "kunci-terima-1", items: [{ pengadaanItemId: 100, qtyDiterima: 6 }, { pengadaanItemId: 101, qtyDiterima: 0 }] });
  cek("terima sebagian 200", r.status === 200, JSON.stringify(r.body));
  cek("status SEBAGIAN", r.body.result?.statusPenerimaan === "SEBAGIAN", JSON.stringify(r.body));
  cek("stok MASUK kertas 3+6=9", masukKertas() === 9, String(masukKertas()));
  const trx = DB.stok_transaksi.find((t) => (t.keterangan || "").includes("kunci-terima-1"));
  cek("transaksi MASUK harga dari item", trx?.harga_satuan === 50000 && trx?.total === 300000, JSON.stringify(trx));
  cek("supplier ikut transaksi terakhir", trx?.supplier === "Toko ATK Jaya", JSON.stringify(trx));
  cek("dicatat oleh HRGA", trx?.dicatat_oleh === "Rifa Alya Yunizar");

  // dobel submit kunci sama tidak menggandakan
  r = await terima({ id: 10, tanggalTerima: "2026-12-17", catatan: "Nota 123", kunciIdempoten: "kunci-terima-1", items: [{ pengadaanItemId: 100, qtyDiterima: 6 }, { pengadaanItemId: 101, qtyDiterima: 0 }] });
  cek("dobel submit duplikat=true", r.status === 200 && r.body.result?.duplikat === true, JSON.stringify(r.body));
  cek("stok tidak dobel", masukKertas() === 9, String(masukKertas()));

  // terima sisa: kertas 4 + spidol 4 (manual, master dibuatkan)
  r = await terima({ id: 10, tanggalTerima: "2026-12-18", kunciIdempoten: "kunci-terima-2", items: [{ pengadaanItemId: 100, qtyDiterima: 4 }, { pengadaanItemId: 101, qtyDiterima: 4 }] });
  cek("terima sisa 200", r.status === 200, JSON.stringify(r.body));
  cek("status LENGKAP", r.body.result?.statusPenerimaan === "LENGKAP", JSON.stringify(r.body));
  cek("stok MASUK kertas total 13", masukKertas() === 13, String(masukKertas()));
  const masterSpidol = DB.stok_barang.find((b) => b.nama_barang === "Spidol Baru");
  cek("master barang manual dibuatkan", !!masterSpidol);
  cek("MASUK spidol tertaut master", DB.stok_transaksi.some((t) => t.nama_barang === "Spidol Baru" && t.barang_id === masterSpidol?.id && t.jumlah === 4));

  // sudah lengkap: terima lagi ditolak (sisa 0)
  r = await terima({ id: 10, tanggalTerima: "2026-12-19", kunciIdempoten: "kunci-terima-3", items: [{ pengadaanItemId: 100, qtyDiterima: 1 }] });
  cek("terima sesudah lengkap ditolak", r.status === 400, JSON.stringify(r.body));

  // getData: status + riwayat + qty per item
  r = await panggil(handler, "getData", { token: "x" });
  const pgd = r.body.result?.pengadaan?.find((p) => p.id === 10);
  cek("getData statusPenerimaan LENGKAP", pgd?.statusPenerimaan === "LENGKAP", JSON.stringify(pgd?.statusPenerimaan));
  cek("getData riwayat 3 baris", pgd?.penerimaan?.length === 3, JSON.stringify(pgd?.penerimaan));
  cek("getData qtyDiterima per item", pgd?.items?.[0]?.qtyDiterima === 10 && pgd?.items?.[1]?.qtyDiterima === 4, JSON.stringify(pgd?.items));
  cek("getData sisa 0", pgd?.items?.every((it) => it.sisaBelumDiterima === 0));

  // edit/hapus sesudah diterima ditolak
  r = await panggil(handler, "deletePengadaan", { token: "x", id: 10 });
  cek("hapus sesudah diterima ditolak", r.status === 400, JSON.stringify(r.body));
}

const modNetlify = await import(pathToFileURL(join(DIR, "..", "deploy", "netlify", "functions", "api.mjs")).href + "?uji=terima1");
await skenario("Netlify, tabel penerimaan ada (pasca-migrasi)", panggilNetlify, modNetlify.handler, false);
const modVercel = await import(pathToFileURL(join(DIR, "..", "deploy", "api", "index.js")).href + "?uji=terima2");
await skenario("Vercel, tabel penerimaan ada (pasca-migrasi)", panggilVercel, modVercel.default, false);
await skenario("Vercel, pra-migrasi (tanda transaksi MASUK)", panggilVercel, modVercel.default, true);

console.log(`\nHasil: ${lolos} lolos, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);

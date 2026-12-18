/* API Sistem Aset PT Pintu Tiga Raharja untuk Vercel Serverless Functions.
 *
 * Port 1:1 dari Netlify Function (deploy/netlify/functions/api.mjs) —
 * seluruh logika bisnis, validasi zod, auth PBKDF2, sesi cookie, dan
 * rate-limit dipertahankan. Yang berubah hanya adaptor request/response
 * (Vercel memakai req/res Node, Netlify memakai objek event), sumber IP
 * client, dan origin check (lihat bawah).
 *
 * Keamanan (sama seperti versi Netlify):
 * - SUPABASE_SERVICE_ROLE_KEY hanya dibaca di sini (server), tidak pernah
 *   dikirim ke client. Client tidak memakai kunci Supabase apa pun.
 * - Semua tabel Supabase memakai Row Level Security tanpa policy anon,
 *   jadi akses langsung dari browser ditolak; jalur satu-satunya lewat
 *   function ini setelah login.
 * - Password di-hash PBKDF2-SHA256 + salt acak per pengguna.
 * - Sesi memakai cookie HttpOnly + Secure + SameSite=Lax; yang disimpan
 *   di database hanya hash tokennya.
 * - Pendaftaran akun tertutup kecuali ALLOW_REGISTRATION=true.
 * - Login/daftar dibatasi (rate limit) untuk menahan brute-force.
 * - Semua input divalidasi zod; error internal tidak ditampilkan ke client.
 */
import { z } from "zod";

const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const ALLOW_REGISTRATION = process.env.ALLOW_REGISTRATION === "true";
const BUCKET_FOTO = "foto-aset";
/* Validasi foto form pengadaan (Zan, 11 Des 2026): vision model Google Gemini.
   Key dari env GEMINI_API_KEY (gratis dari Google AI Studio) — JANGAN pernah
   hardcode key di repo/kode. Tanpa key, foto TIDAK BOLEH menyetujui apa pun:
   pengajuan hanya ditandai MENUNGGU (fallback aman). Model bisa diganti
   lewat GEMINI_VISION_MODEL. */
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const GEMINI_VISION_MODEL = process.env.GEMINI_VISION_MODEL || "gemini-2.0-flash";
const COOKIE_SESI = "ptr_session";
/* Sesi idle timeout (Zan, 11 Des 2026 14:54 WIB): akun yang lebih dari
   20 menit tidak dipakai logout sendiri — semua peran. Ditegakkan di
   server lewat sessions.last_seen_at (migrasi 202612110005): request
   terautentikasi yang sah memperbarui last_seen_at (ter-throttle
   SESI_SENTUH_MIN_MS supaya tidak menulis DB di tiap request), dan
   sesi yang idle melewati batas ditolak + dihapus. Client punya timer
   idle sendiri (peringatan menit ke-19 + auto-logout + ping
   sentuhSesi saat ada aktivitas) — server adalah penegak akhirnya:
   menutup lalu membuka tab lagi setelah >20 menit tidak menghidupkan
   sesi lama. Pra-migrasi (kolom belum ada) select=* tidak
   mengembalikan last_seen_at dan penegakan idle dilewati, supaya
   deploy kode sebelum migrasi tidak me-logout siapa pun mendadak;
   setelah migrasi kolom terisi now() untuk sesi yang sudah ada. */
const SESI_IDLE_MAKS_MS = 20 * 60 * 1000;
const SESI_SENTUH_MIN_MS = 60 * 1000;
const PESAN_SESI_IDLE =
  "Sesi berakhir karena tidak ada aktivitas selama lebih dari 20 menit. Silakan masuk lagi.";

class UserError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function jsonResponse(status, body, extraHeaders = {}) {
  return {
    statusCode: status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  };
}

/* ---------------- Supabase (PostgREST + Storage) ---------------- */

async function supabaseFetch(path, { method = "GET", body, headers = {}, raw = false } = {}) {
  const res = await fetch(`${SUPABASE_URL}${path}`, {
    method,
    headers: {
      apikey: SERVICE_KEY,
      authorization: `Bearer ${SERVICE_KEY}`,
      ...(body !== undefined && !raw ? { "content-type": "application/json" } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const err = new Error(`Supabase ${method} ${path.split("?")[0]} -> ${res.status}`);
    err.status = res.status;
    err.detail = text.slice(0, 300);
    throw err;
  }
  return data;
}

const db = (path, options) => supabaseFetch(`/rest/v1/${path}`, options);
const q = (value) => encodeURIComponent(String(value));

/* Query yang toleran gagal (dipakai tabel Stok): tabel baru dibuat lewat
   migrasi yang dijalankan SETELAH deploy — sebelum migrasi jalan, query
   gagal (tabel belum ada) dan getData harus tetap mengembalikan data lama,
   bukan 500. */
async function dbAman(path) {
  try {
    return (await db(path)) || [];
  } catch {
    return [];
  }
}

/* ---------------- Normalisasi Title Case (Zan, 11 Des 2026 07:47 WIB) ----
   Port JavaScript dari scripts/normalisasi_titlecase.py (sumber kebenaran).
   Dipakai server saat create/update supaya data dari jalur mana pun tetap
   Title Case. Kode/plat/nomor model/akronim TIDAK diubah — lihat tabel.
   Paritas Python <-> JS diuji di scripts/qa-kode-barang.mjs (VECTORS). */

const TITLECASE_AKRONIM = new Set([
  "ffi", "ufs", "pt", "gt", "hpc", "mt", "kir", "bpkb", "stnk", "km",
  "lan", "ac", "cpu", "ssd", "ram", "hdmi", "po", "bv", "ss", "gs",
  "ns", "gmb", "jp", "dss", "pd", "spc", "zrm", "utp", "prs", "wd", "xp",
  "ptr", "hrga",
  "hr", "ha", // HR = Human Resources; HA = kode pemohon "(HR)"/"(HA)"
]);

const TITLECASE_PERTAHANKAN = {
  "tp-link": "TP-Link",
  "babr": "BABR",
  "wpc": "WPC",
  "pring": "Pring",
  "cring": "Cring",
  "kawat": "Kawat",
  "kas": "Kas",
  "pala": "Pala",
  "termostarter": "Termostarter",
  "pirodo": "Pirodo",
  "kleman": "Kleman",
  "dekrup": "Dekrup",
  "howel": "Howel",
  "aacbh": "AACBH",
  "lrldsx": "LRLDSX",
  "aa": "AA",
  "aaa": "AAA",
  "wifi": "WiFi",
};

const TITLECASE_PERTAHANKAN_KECIL = new Set(["i3", "i5", "i7", "i9"]);
const TITLECASE_KECIL = new Set(["x"]);

const TITLECASE_PERBAIKAN_TOKEN = {
  "bolben": "Bolpen",
  "bussines": "Business",
  "nominall": "Nominal",
  "pengirman": "Pengiriman",
  "routher": "Router",
  "custome": "Custom",
  "troley": "Trolley",
  "scnd": "Second",
  "da;am": "Dalam",
  "kamoas": "Kampas",
  "tutp": "Tutup",
  "alumunium": "Aluminium",
  "governoor": "Governor",
  "rilley": "Relay",
  "hydrolik": "Hidrolik",
  "lobang": "Lubang",
  "mesinbelakang": "Mesin Belakang",
  "pc": "Pcs",
  "wi_fi6": "Wi-Fi 6",
  "shockbraker": "Shock Braker",
  "bracker": "Braker",
  "braker": "Braker",
  "grandmax": "Grand Max",
  "60hz": "60Hz",
  "4k": "4K",
  "1000ml": "1000 ml",
  "24volt": "24 Volt",
  "24volt ": "24 Volt",
  "uk": "Uk.",
  "kobe": "Kobe",
};

const TITLECASE_PERBAIKAN_FRASA = [
  ["sneil hecter", "Snelhecter"],
  ["tie road", "Tie Rod"],
  ["ganti oli mesin", "Ganti Oli Mesin"],
];

const PLY_RE = /^(\d+)\s*ply$/i;
const WATT_RE = /^(\d+)watt$/i;
const VOLT_RE = /^(\d+)volt$/i;

function judulInti(tok) {
  const rendah = tok.toLowerCase();
  if (TITLECASE_AKRONIM.has(rendah)) return rendah.toUpperCase();
  if (Object.prototype.hasOwnProperty.call(TITLECASE_PERTAHANKAN, rendah)) {
    return TITLECASE_PERTAHANKAN[rendah];
  }
  if (TITLECASE_PERTAHANKAN_KECIL.has(rendah)) return rendah;
  if (TITLECASE_KECIL.has(rendah)) return rendah;
  if (Object.prototype.hasOwnProperty.call(TITLECASE_PERBAIKAN_TOKEN, rendah)) {
    return TITLECASE_PERBAIKAN_TOKEN[rendah];
  }
  let m = PLY_RE.exec(tok);
  if (m) return `${m[1]} Ply`;
  m = WATT_RE.exec(tok);
  if (m) return `${m[1]} Watt`;
  m = VOLT_RE.exec(tok);
  if (m) return `${m[1]} Volt`;
  if (tok.includes("-")) {
    return tok.split("-").map((p) => {
      if (/^[A-Z]+$/.test(p) && p.length <= 3) return p;
      return p ? judulInti(p) : p;
    }).join("-");
  }
  if (tok.includes(".") && !/^\d/.test(tok)) {
    const bagian = tok.split(".").filter((p) => p !== "");
    const hasil = bagian.map((p) => judulInti(p).replace(/\.+$/, "")).join(". ");
    return hasil + (tok.endsWith(".") ? "." : "");
  }
  if (/\d/.test(tok)) {
    // Token berisi angka (model/kode/nomor): biarkan apa adanya, kecuali
    // satu huruf awal + angka ("l300" -> "L300", "t490" -> "T490").
    m = /^([a-z])(\d.*)$/.exec(tok);
    if (m && tok === tok.toLowerCase()) return m[1].toUpperCase() + m[2];
    return tok;
  }
  if (tok.length === 1) return tok.toUpperCase();
  return tok[0].toUpperCase() + tok.slice(1).toLowerCase();
}

function judulToken(tok) {
  let awal = "";
  let akhir = "";
  while (tok && "([{\"'".includes(tok[0])) {
    awal += tok[0];
    tok = tok.slice(1);
  }
  while (tok && ")]}'\"".includes(tok[tok.length - 1])) {
    akhir = tok[tok.length - 1] + akhir;
    tok = tok.slice(0, -1);
  }
  if (!tok) return awal + akhir;
  return awal + judulInti(tok) + akhir;
}

function judulBagian(bagian) {
  return bagian.split(" ").filter((k) => k !== "").map(judulToken).join(" ");
}

/* Normalisasi satu nilai teks ke Title Case. null/undefined/"" dikembalikan
   apa adanya. */
function titleCaseID(nilai) {
  if (nilai == null) return nilai;
  let s = String(nilai).trim();
  if (!s) return s;
  // Perbaikan frasa dulu (tanpa peduli huruf, kemunculan pertama saja).
  let rendah = s.toLowerCase();
  for (const [lama, baru] of TITLECASE_PERBAIKAN_FRASA) {
    const i = rendah.indexOf(lama);
    if (i !== -1) {
      s = s.slice(0, i) + baru + s.slice(i + lama.length);
      rendah = s.toLowerCase();
    }
  }
  // Rapikan spasi di sekitar koma dan garis miring.
  s = s.replace(/\s*,\s*/g, ", ");
  s = s.replace(/\s*\/\s*/g, "/");
  s = s.replace(/\s+/g, " ").trim();
  // Tiap segmen '/' diproses terpisah, lalu digabung tanpa spasi.
  return s.split("/").map(judulBagian).join("/");
}

/* ---------------- Jenis barang stok + kode otomatis (Zan, 11 Des 2026) ----
   ATK Alat Tulis Kantor, AKB Alat Kebersihan, OBT Obat & P3K,
   ELK Elektronik & Komputer, KMN Kemasan & Plastik, AUL Alat Umum & Lainnya.
   Kode = PREFIX + nomor urut 3 digit per jenis (ATK-001, AKB-001, ...).
   Jenis + kode DIKUNCI setelah barang dibuat (data sudah punya transaksi)
   — admin yang salah kategorikan bisa hapus lalu tambah ulang bila belum
   ada transaksi. */

const JENIS_BARANG = {
  ATK: "Alat Tulis Kantor",
  AKB: "Alat Kebersihan",
  OBT: "Obat & P3K",
  ELK: "Elektronik & Komputer",
  KMN: "Kemasan & Plastik",
  AUL: "Alat Umum & Lainnya",
};

/* Kode berikutnya untuk satu jenis: prefix + (suffix numerik terbesar + 1). */
async function kodeBarangBerikutnya(prefix) {
  const rows = await db(`stok_barang?kode_barang=like.${prefix}-*&select=kode_barang`);
  let maks = 0;
  for (const r of rows || []) {
    const m = /^[A-Z]+-(\d+)$/.exec(r.kode_barang || "");
    if (m) maks = Math.max(maks, Number(m[1]));
  }
  return `${prefix}-${String(maks + 1).padStart(3, "0")}`;
}

/* Item pengadaan manual yang dicentang "Simpan ke master stok": cari master
   berdasarkan nama (case-insensitive); bila ada pakai id-nya, bila belum
   ada buat master baru dengan kode otomatis dari jenisnya. */
async function masterIdUntukItem(it) {
  const nama = titleCaseID(it.namaBarang);
  const ada = await db(`stok_barang?nama_barang=ilike.${q(nama)}&select=id&limit=1`);
  if (ada && ada.length > 0) return ada[0].id;
  if (!it.jenisBarang) {
    throw new UserError("Jenis barang wajib dipilih untuk menyimpan ke master stok");
  }
  const kode = await kodeBarangBerikutnya(it.jenisBarang);
  const inserted = await db("stok_barang", {
    method: "POST",
    body: {
      kode_barang: kode,
      jenis_barang: it.jenisBarang,
      nama_barang: nama,
      satuan: it.satuan ? titleCaseID(it.satuan) : null,
      harga_satuan: it.hargaSatuan ?? null,
      stok_awal: 0,
      stok_minimum: 1,
      keterangan: "Dari pengadaan",
    },
    headers: { prefer: "return=representation" },
  });
  return inserted?.[0]?.id ?? null;
}


/* Transaksi manual wajib barang katalog (Zan, 17 Des 2026): barang
   baru diinput lewat Stok Gudang/Data Master, BUKAN dibuat otomatis
   dari form transaksi. Dulu nama bebas tersimpan barang_id NULL
   sehingga tidak muncul di Stok Gudang (kasus tes "bawang").
   Sekarang server menolak nama yang tidak dikenal; nama sama
   persis (case-insensitive) dengan katalog memakai master itu. */
async function validasiMasterTransaksi(args) {
  const nama = titleCaseID(args.namaBarang);
  if (args.barangId != null) {
    const rows = await db(`stok_barang?id=eq.${args.barangId}&select=id,nama_barang&limit=1`);
    if (rows && rows.length > 0) return { id: rows[0].id, nama: rows[0].nama_barang };
  }
  const ada = await db(`stok_barang?nama_barang=ilike.${q(nama)}&select=id,nama_barang&limit=1`);
  if (ada && ada.length > 0) return { id: ada[0].id, nama: ada[0].nama_barang };
  throw new UserError("Barang belum ada di katalog. Tambahkan dulu lewat Stok Gudang/Data Master, lalu catat transaksinya.", 400);
}

/* ---------------- Kripto: password & sesi ---------------- */

const toHex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
const fromHex = (hex) => {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
};

async function hashPassword(password, saltHex) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: fromHex(saltHex), iterations: 100_000 },
    key,
    256,
  );
  return toHex(new Uint8Array(bits));
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return toHex(new Uint8Array(digest));
}

/* Bandingkan hash dengan waktu konstan (anti timing attack). */
function samaKonstan(a, b) {
  if (a.length !== b.length) return false;
  let beda = 0;
  for (let i = 0; i < a.length; i++) beda |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return beda === 0;
}

function parseCookies(event) {
  const header = event.headers.cookie || event.headers.Cookie || "";
  const out = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
  }
  return out;
}

function ipDari(event) {
  return (
    event?.headers?.["x-real-ip"] ||
    (event?.headers?.["x-forwarded-for"] || "").split(",")[0]?.trim() ||
    event?.headers?.["x-nf-client-connection-ip"] ||
    null
  );
}

async function buatSesi(email, nama, event) {
  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const dasar = {
    token_hash: await sha256Hex(token),
    email,
    nama,
    expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
  };
  /* Perangkat Login (Zan, 17 Des 2026): IP + user-agent dicatat mulai
     sekarang (migrasi 202612170003). Pra-migrasi kolomnya belum ada:
     jatuh ke insert dasar supaya login tidak pernah gagal. */
  try {
    await db("sessions", {
      method: "POST",
      body: { ...dasar, ip_address: ipDari(event), user_agent: (event?.headers?.["user-agent"] || "").slice(0, 300) || null },
      headers: { prefer: "return=minimal" },
    });
  } catch {
    await db("sessions", { method: "POST", body: dasar, headers: { prefer: "return=minimal" } });
  }
  /* Login = aktivitas: catat terakhir aktif pengguna (abaikan gagal,
     mis. pra-migrasi 202612120001). */
  await db(`users?email=eq.${q(email)}`, {
    method: "PATCH",
    body: { last_seen_at: new Date().toISOString() },
    headers: { prefer: "return=minimal" },
  }).catch(() => {});
  return `${COOKIE_SESI}=${token}; Path=/; Max-Age=${30 * 24 * 60 * 60}; HttpOnly; Secure; SameSite=Lax`;
}

async function requireSession(event) {
  const token = parseCookies(event)[COOKIE_SESI];
  if (!token) throw new UserError("Sesi berakhir, silakan masuk lagi", 401);
  const hash = await sha256Hex(token);
  /* select=* supaya kolom last_seen_at ikut bila migrasi 202612110005
     sudah jalan, dan tetap jalan bila belum (kolom tidak ada di hasil
     = mode lama, idle tidak ditegakkan sampai migrasi jalan). */
  const rows = await db(`sessions?token_hash=eq.${q(hash)}&select=*&limit=1`);
  const sesi = rows?.[0];
  const sekarang = Date.now();
  if (!sesi || new Date(sesi.expires_at).getTime() < sekarang) {
    if (sesi) {
      await db(`sessions?token_hash=eq.${q(hash)}`, { method: "DELETE" }).catch(() => {});
    }
    throw new UserError("Sesi berakhir, silakan masuk lagi", 401);
  }
  if ("last_seen_at" in sesi && sesi.last_seen_at) {
    const terakhir = new Date(sesi.last_seen_at).getTime();
    if (Number.isFinite(terakhir) && sekarang - terakhir > SESI_IDLE_MAKS_MS) {
      await db(`sessions?token_hash=eq.${q(hash)}`, { method: "DELETE" }).catch(() => {});
      throw new UserError(PESAN_SESI_IDLE, 401);
    }
    /* Request sah = aktivitas: geser last_seen_at (ter-throttle).
       Gagal menulis tidak boleh menggagalkan request pengguna. */
    if (!Number.isFinite(terakhir) || sekarang - terakhir >= SESI_SENTUH_MIN_MS) {
      const isoSekarang = new Date(sekarang).toISOString();
      await db(`sessions?token_hash=eq.${q(hash)}`, {
        method: "PATCH",
        body: { last_seen_at: isoSekarang },
        headers: { prefer: "return=minimal" },
      }).catch(() => {});
      /* Terakhir aktif pengguna (Zan, 12 Des 2026): dicatat di
         users.last_seen_at (migrasi 202612120001) dengan throttle yang
         sama, supaya status online/terakhir aktif tetap ada walau sesi
         sudah terhapus (idle/logout). Pra-migrasi PATCH ini gagal dan
         diabaikan. Hanya Super Admin yang boleh melihatnya (lihat
         listPengguna). */
      await db(`users?email=eq.${q(sesi.email)}`, {
        method: "PATCH",
        body: { last_seen_at: isoSekarang },
        headers: { prefer: "return=minimal" },
      }).catch(() => {});
    }
  }
  return sesi;
}

/* ---------------- Pengguna dari sesi + penegakan peran ----------------
   Permintaan Digital (Zan, 11 Des 2026): peran disimpan di users.role
   ('SUPER_ADMIN' | 'OWNER' | 'ADMIN' | 'WAKIL_DIVISI') + divisi.
   OWNER (Pak Yudha) sejak 12 Des 2026 haknya SAMA seperti SUPER_ADMIN
   (akses penuh + Kelola Pengguna semua peran); bedanya hanya label.
   select=* supaya tetap
   jalan bila kolom role/divisi/aktif belum ada (migrasi belum
   dijalankan): nilai yang belum ada dianggap ADMIN + aktif. */
async function penggunaDariSesi(event) {
  const sesi = await requireSession(event);
  const rows = await db(`users?email=eq.${q(sesi.email)}&select=*&limit=1`);
  const u = rows?.[0];
  if (!u) throw new UserError("Sesi berakhir, silakan masuk lagi", 401);
  if (u.aktif === false) throw new UserError("Akun ini sudah dinonaktifkan, hubungi GA", 401);
  return {
    id: u.id,
    nama: u.nama,
    email: u.email,
    role:
      u.role === "SUPER_ADMIN" || u.role === "OWNER" || u.role === "WAKIL_DIVISI" ? u.role : "ADMIN",
    divisi: u.divisi ?? null,
    fotoKey: u.foto_key ?? null,
    aktif: u.aktif !== false,
  };
}

/* ADMIN + OWNER + SUPER_ADMIN (akses operasional penuh). Wakil
   divisi yang memanggil aksi admin mendapat 403. */
async function requireAdmin(event) {
  const me = await penggunaDariSesi(event);
  if (me.role === "WAKIL_DIVISI") throw new UserError("Akses ini hanya untuk GA", 403);
  return me;
}

/* Hak penuh setara Super Admin (keputusan final Zan, 12 Des 2026):
   OWNER haknya sama seperti SUPER_ADMIN — mengelola akun semua peran
   termasuk mengangkat Owner. DUA PENGECUALIAN: Owner tidak melihat
   akun Super Admin di daftar pengguna dan tidak menerima status
   online/terakhir aktif (keduanya hanya Super Admin, ditegakkan di
   listPengguna). HRGA hanya mengelola Wakil Divisi. Penjaga Super
   Admin terakhir tetap berlaku untuk akun SUPER_ADMIN. */
function setaraSuperAdmin(me) {
  return me.role === "SUPER_ADMIN" || me.role === "OWNER";
}

async function requireSuperAdmin(event) {
  const me = await penggunaDariSesi(event);
  if (!setaraSuperAdmin(me)) throw new UserError("Akses ini hanya untuk Super Admin/Owner", 403);
  return me;
}

/* Jumlah pengguna aktif dengan peran tertentu (penjaga Super Admin
   terakhir: tidak boleh dihapus/dinonaktifkan/diturunkan bila
   tinggal satu). */
async function jumlahAktifPeran(role) {
  const semua = await db("users?select=id,role,aktif");
  return (semua || []).filter((u) => (u.role ?? "ADMIN") === role && u.aktif !== false).length;
}

/* Nama HRGA (Zan, 11 Des 2026): pemohon pengadaan adalah HRGA — nama
   diambil dari akun ADMIN yang aktif (id terkecil bila ada lebih dari
   satu), BUKAN hardcode dan BUKAN nama akun yang login — akun OWNER
   pun tidak pernah jadi pemohon. Dipakai
   createPengadaan, gabungPermintaanKePengadaan, dan getData (default
   kolom pemohon pengadaan di client). null bila tidak ada akun ADMIN
   aktif — pemanggil memakai fallback (isian client / nama sesi). */
async function namaHrga() {
  const semua = await db("users?select=id,nama,role,aktif&order=id.asc");
  const hrga = (semua || []).find((u) => (u.role ?? "ADMIN") === "ADMIN" && u.aktif !== false);
  return hrga?.nama ?? null;
}

/* ---------------- Rate limit login / daftar ---------------- */

/* IP client: Vercel memasang x-real-ip (dan x-forwarded-for); header
   Netlify (x-nf-client-connection-ip) dipertahankan sebagai fallback
   supaya file ini tetap bisa dipakai di Netlify bila diperlukan. */
async function ipHashDari(event) {
  const ip = ipDari(event) || "unknown";
  return sha256Hex(ip);
}

async function cekRateLimit(email, ipHash) {
  const sejak = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const params = new URLSearchParams({
    select: "id",
    success: "eq.false",
    created_at: `gte.${sejak}`,
    or: `(email.eq."${email}",ip_hash.eq."${ipHash}")`,
    limit: "11",
  });
  const rows = await db(`login_attempts?${params.toString()}`);
  if ((rows?.length ?? 0) >= 10) {
    throw new UserError("Terlalu banyak percobaan gagal. Tunggu 15 menit lalu coba lagi.", 429);
  }
}

async function catatPercobaan(email, ipHash, success) {
  /* Catat + bersihkan catatan lama paralel (latency, Zan 11 Des 2026):
     DELETE hanya menyentuh baris >7 hari, tidak bisa menghapus baris
     yang baru dicatat. */
  const batas = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  await Promise.all([
    db("login_attempts", {
      method: "POST",
      body: { email, ip_hash: ipHash, success },
      headers: { prefer: "return=minimal" },
    }).catch(() => {}),
    db(`login_attempts?created_at=lt.${q(batas)}`, { method: "DELETE" }).catch(() => {}),
  ]);
}

/* ---------------- Validasi input (sama dengan aplikasi) ---------------- */

/* Grup aset tetap "General Affair" (Zan, 9 Des 2026) — satu grup untuk
   semua aset, tidak bisa diisi lain. Dipaksa di server (assetRow) supaya
   data lama maupun kiriman manual tidak bisa menyimpang. */
const GRUP_TETAP = "General Affair";

const categoryEnum = z.enum(["jenis", "nama_aset", "divisi", "lokasi", "ruangan", "pengguna"]);
const assetFields = {
  grup: z.string().trim().min(1, "Group wajib diisi").max(80),
  jenis: z.string().trim().min(1, "Jenis wajib dipilih").max(80),
  nama: z.string().trim().min(1, "Nama aset wajib dipilih").max(120),
  spesifikasi: z.string().trim().max(500).optional(),
  divisi: z.string().trim().min(1, "Divisi wajib dipilih").max(120),
  lokasi: z.string().trim().max(80).optional(),
  ruangan: z.string().trim().max(80).optional(),
  pengguna: z.string().trim().max(80).optional(),
  hargaBeli: z.number().int().min(0).max(999999999999),
  hargaPasar: z.number().int().min(0).max(999999999999).nullable().optional(),
  tanggalMasuk: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal masuk tidak valid"),
  tahunPerolehan: z.number().int().min(1950).max(2100).nullable().optional(),
  keterangan: z.string().trim().min(1).max(40),
  status: z.string().trim().min(1).max(40),
  catatan: z.string().trim().max(500).optional(),
};
const fotoInput = z
  .object({ dataBase64: z.string().min(1).max(12_000_000), mimeType: z.string().min(1).max(60) })
  .optional();
/* Versi wajib (untuk upload foto TTD): fotoInput di atas opsional. */
const fotoWajib = z.object({
  dataBase64: z.string().min(1).max(12_000_000),
  mimeType: z.string().min(1).max(60),
});

/* Validasi kendaraan (port dari demo artifact; batas sama dengan kolom
   tabel kendaraan di migrasi 202612100001). */
const tanggalOpsional = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tidak valid")
  .nullable()
  .optional();
const kendaraanFields = {
  pic: z.string().trim().max(80).optional(),
  nomorPolisi: z.string().trim().min(1, "Nomor polisi wajib diisi").max(20),
  merk: z.string().trim().min(1, "Merk wajib diisi").max(80),
  jenisKendaraan: z.string().trim().min(1, "Jenis kendaraan wajib diisi").max(80),
  kategori: z.enum(["Pengiriman", "Operasional"]).optional(),
  divisi: z.string().trim().max(80).optional(),
  tahun: z.number().int().min(1950).max(2100).nullable().optional(),
  noRangka: z.string().trim().max(40).optional(),
  noMesin: z.string().trim().max(40).optional(),
  noBpkb: z.string().trim().max(40).optional(),
  tglPerpanjangStnk: tanggalOpsional,
  tglPajak: tanggalOpsional,
  noKir: z.string().trim().max(40).optional(),
  tglKir: tanggalOpsional,
  kondisi: z.string().trim().min(1, "Kondisi wajib diisi").max(80),
  tanggalBeli: tanggalOpsional,
  harga: z.number().int().min(0).max(999999999999).nullable().optional(),
  catatan: z.string().trim().max(500).optional(),
};
/* Token di argumen hanya penanda dari client; sesi asli dari cookie. */
const tokenField = z.string().max(200).optional();

/* Aturan password (Zan, 9 Des 2026): minimal 8 karakter, wajib ada
   huruf besar, angka, dan simbol. Berlaku untuk pendaftaran akun baru. */
const PESAN_PASSWORD =
  "Password minimal 8 karakter dan harus mengandung huruf besar, angka, dan simbol";
const passwordKuat = z
  .string()
  .min(8, PESAN_PASSWORD)
  .max(100)
  .regex(/^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9\s])/, PESAN_PASSWORD);

/* Validasi servis kendaraan (tabel servis_kendaraan, migrasi
   202612100002). km/qty boleh desimal; harga/total bilangan bulat. */
const servisFields = {
  kendaraanId: z.number().int().positive().nullable().optional(),
  nomorPolisi: z.string().trim().min(1, "Nomor polisi wajib diisi").max(20),
  divisi: z.string().trim().max(80).optional(),
  tanggal: tanggalOpsional,
  kmAwal: z.number().min(0).max(99999999).nullable().optional(),
  kmAkhir: z.number().min(0).max(99999999).nullable().optional(),
  jenisService: z.string().trim().max(120).optional(),
  item: z.string().trim().max(200).optional(),
  qty: z.number().min(0).max(999999).nullable().optional(),
  satuan: z.string().trim().max(20).optional(),
  hargaSatuan: z.number().int().min(0).max(999999999999).nullable().optional(),
  total: z.number().int().min(0).max(999999999999).nullable().optional(),
  pic: z.string().trim().max(80).optional(),
  remark: z.string().trim().max(500).optional(),
};

/* ---------------- Manajemen Stok: validasi input (zod) ----------------
   Divisi modul Stok (dari file Excel HRGA): UFS, KINO GT, KINO MT,
   FFI, Head Office, Unilever — BUKAN divisi kendaraan (mis. "Kino GT
   HPC"). Pengadaan memakai divisi bebas (form Excel memakai HRGA). */

/* Divisi stok dalam bentuk Title Case (sama dengan hasil titleCaseID) —
   dipakai validasi peran wakil + daftar divisi Kelola Pengguna. */
const DIVISI_STOK = ["UFS", "Kino GT", "Kino MT", "FFI", "Head Office", "Unilever"];
const tanggalWajib = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tidak valid");
const stokGudangFields = {
  kode: z.string().trim().min(1, "Kode gudang wajib diisi").max(20),
  nama: z.string().trim().min(1, "Nama gudang wajib diisi").max(120),
  lokasi: z.string().trim().max(120).optional(),
  penanggungJawab: z.string().trim().max(120).optional(),
  keterangan: z.string().trim().max(500).optional(),
};
const stokBarangFields = {
  /* Kode di-generate server dari jenis (Zan, 11 Des 2026); client tidak
     boleh menentukan kode. Field ini opsional supaya update lama yang
     masih mengirim kode tidak ditolak — nilainya diabaikan server. */
  kodeBarang: z.string().trim().max(20).optional(),
  jenisBarang: z.enum(["ATK", "AKB", "OBT", "ELK", "KMN", "AUL"]),
  namaBarang: z.string().trim().min(1, "Nama barang wajib diisi").max(200),
  satuan: z.string().trim().max(20).optional(),
  hargaSatuan: z.number().int().min(0).max(999999999999).nullable().optional(),
  stokAwal: z.number().min(0).max(999999999).optional(),
  stokMinimum: z.number().min(0).max(999999999).optional(),
  keterangan: z.string().trim().max(500).optional(),
};
const stokTransaksiFields = {
  tanggal: tanggalWajib,
  jenis: z.enum(["MASUK", "KELUAR"]),
  barangId: z.number().int().positive().nullable().optional(),
  namaBarang: z.string().trim().min(1, "Nama barang wajib diisi").max(200),
  noNota: z.string().trim().max(40).optional(),
  jumlah: z.number().min(0.0001).max(999999999),
  satuan: z.string().trim().max(20).optional(),
  hargaSatuan: z.number().int().min(0).max(999999999999).nullable().optional(),
  total: z.number().int().min(0).max(999999999999).nullable().optional(),
  supplier: z.string().trim().max(120).optional(),
  gudangId: z.number().int().positive().nullable().optional(),
  divisi: z.string().trim().max(80).optional(),
  dicatatOleh: z.string().trim().max(120).optional(),
  keterangan: z.string().trim().max(500).optional(),
};
const permintaanFields = {
  tanggal: tanggalWajib,
  divisi: z.string().trim().min(1, "Divisi wajib diisi").max(80),
  pemohon: z.string().trim().max(120).optional(),
  barangId: z.number().int().positive().nullable().optional(),
  namaBarang: z.string().trim().min(1, "Nama barang wajib diisi").max(200),
  spesifikasi: z.string().trim().max(500).optional(),
  jumlah: z.number().min(0).max(999999999).nullable().optional(),
  satuan: z.string().trim().max(20).optional(),
  hargaSatuan: z.number().int().min(0).max(999999999999).nullable().optional(),
  total: z.number().int().min(0).max(999999999999).nullable().optional(),
  /* "DALAM PENGADAAN" hanya boleh diatur server lewat
     gabungPermintaanKePengadaan (Zan, 11 Des 2026) — client tidak boleh
     memakainya untuk membuat permintaan baru, tapi updatePermintaan
     admin harus bisa mengirimnya kembali saat mengedit baris yang
     sudah digabung (server memaksa status tetap). */
  status: z.enum(["MENUNGGU ANALISA", "DIAJUKAN", "DISETUJUI", "DITOLAK", "DALAM PENGADAAN"]).optional(),
};
const pengadaanItemFields = z.object({
  namaBarang: z.string().trim().min(1, "Nama barang wajib diisi").max(200),
  barangId: z.number().int().positive().nullable().optional(),
  simpanKeMaster: z.boolean().optional(),
  jenisBarang: z.enum(["ATK", "AKB", "OBT", "ELK", "KMN", "AUL"]).optional(),
  merkSpesifikasi: z.string().trim().max(200).optional(),
  satuan: z.string().trim().max(20).optional(),
  qty: z.number().min(0.0001).max(999999999),
  hargaSatuan: z.number().int().min(0).max(999999999999).nullable().optional(),
  keterangan: z.string().trim().max(300).optional(),
});
const pengadaanFields = {
  tanggalPengajuan: tanggalWajib,
  periodeKebutuhan: z.string().trim().min(1, "Periode kebutuhan wajib diisi").max(80),
  divisi: z.string().trim().min(1, "Divisi wajib diisi").max(80),
  pemohon: z.string().trim().min(1, "Nama pemohon wajib diisi").max(120),
  status: z.enum(["DIAJUKAN", "DISETUJUI", "DITOLAK"]).optional(),
  keterangan: z.string().trim().max(500).optional(),
  items: z.array(pengadaanItemFields).min(1, "Minimal satu item").max(100),
};

const schemas = {
  register: z.object({
    nama: z.string().trim().min(2, "Nama lengkap wajib diisi").max(80),
    email: z.string().trim().toLowerCase().email("Email tidak valid").max(100),
    password: passwordKuat,
  }),
  login: z.object({
    email: z.string().trim().toLowerCase().email("Email tidak valid").max(100),
    password: z.string().min(1, "Password wajib diisi").max(100),
  }),
  logout: z.object({ token: tokenField }),
  /* Ping aktivitas client (idle timeout): memperbarui last_seen_at
     sesi lewat requireSession, tanpa memuat data apa pun. */
  sentuhSesi: z.object({ token: tokenField }),
  /* Pengaturan Profil (Zan, 17 Des 2026): hanya akun sendiri,
     identitas diambil dari sesi — client tidak mengirim id target. */
  getProfil: z.object({ token: tokenField }),
  updateProfil: z.object({
    token: tokenField,
    nama: z.string().trim().min(2, "Nama lengkap wajib diisi").max(80),
    foto: fotoInput,
    hapusFoto: z.boolean().optional(),
  }),
  gantiEmail: z.object({
    token: tokenField,
    emailBaru: z.string().trim().toLowerCase().email("Email tidak valid").max(100),
    password: z.string().min(1, "Password saat ini wajib diisi").max(100),
  }),
  gantiPassword: z.object({
    token: tokenField,
    passwordLama: z.string().min(1, "Password lama wajib diisi").max(100),
    passwordBaru: passwordKuat,
  }),
  logoutSemuaSesiLain: z.object({ token: tokenField }),
  getData: z.object({ token: tokenField }),
  createAsset: z.object({
    token: tokenField,
    ...assetFields,
    jumlah: z.number().int().min(1).max(100),
    foto: fotoInput,
  }),
  updateAsset: z.object({
    token: tokenField,
    id: z.number().int().positive(),
    ...assetFields,
    foto: fotoInput,
    hapusFoto: z.boolean().optional(),
  }),
  jualAsset: z.object({
    token: tokenField,
    id: z.number().int().positive(),
    hargaJual: z.number().int().min(1, "Harga jual wajib diisi").max(999999999999),
    tanggalJual: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal jual tidak valid"),
    pembeli: z.string().trim().max(120).optional(),
  }),
  batalJualAsset: z.object({ token: tokenField, id: z.number().int().positive() }),
  deleteAsset: z.object({ token: tokenField, id: z.number().int().positive() }),
  deleteAssets: z.object({
    token: tokenField,
    ids: z.array(z.number().int().positive()).min(1, "Pilih minimal satu aset").max(500),
  }),
  createKendaraan: z.object({ token: tokenField, ...kendaraanFields }),
  updateKendaraan: z.object({
    token: tokenField,
    id: z.number().int().positive(),
    ...kendaraanFields,
  }),
  deleteKendaraan: z.object({ token: tokenField, id: z.number().int().positive() }),
  listServis: z.object({
    token: tokenField,
    divisi: z.string().trim().max(80).optional(),
    nomorPolisi: z.string().trim().max(20).optional(),
    dari: tanggalOpsional,
    sampai: tanggalOpsional,
    cari: z.string().trim().max(120).optional(),
  }),
  createServis: z.object({ token: tokenField, ...servisFields }),
  updateServis: z.object({
    token: tokenField,
    id: z.number().int().positive(),
    ...servisFields,
  }),
  deleteServis: z.object({ token: tokenField, id: z.number().int().positive() }),
  createStokGudang: z.object({ token: tokenField, ...stokGudangFields }),
  updateStokGudang: z.object({
    token: tokenField,
    id: z.number().int().positive(),
    ...stokGudangFields,
  }),
  deleteStokGudang: z.object({ token: tokenField, id: z.number().int().positive() }),
  createStokBarang: z.object({ token: tokenField, ...stokBarangFields }),
  updateStokBarang: z.object({
    token: tokenField,
    id: z.number().int().positive(),
    ...stokBarangFields,
    /* Jenis + kode dikunci setelah dibuat — bila client mengirimnya,
       skema menerima tapi aksi mengabaikannya (lihat updateStokBarang). */
    jenisBarang: z.enum(["ATK", "AKB", "OBT", "ELK", "KMN", "AUL"]).optional(),
    kodeBarang: z.string().trim().max(20).optional(),
  }),
  deleteStokBarang: z.object({ token: tokenField, id: z.number().int().positive() }),
  createStokTransaksi: z.object({ token: tokenField, ...stokTransaksiFields }),
  updateStokTransaksi: z.object({
    token: tokenField,
    id: z.number().int().positive(),
    ...stokTransaksiFields,
  }),
  deleteStokTransaksi: z.object({ token: tokenField, id: z.number().int().positive() }),
  createPermintaan: z.object({ token: tokenField, ...permintaanFields }),
  /* Satu pengajuan berisi N item dalam satu kali simpan (form
     multi-item, Zan 11 Des 2026): item manual boleh dicentang
     "Simpan ke master" seperti item pengadaan. Status DALAM PENGADAAN
     tidak bisa dipilih saat membuat (hanya lewat Gabung ke Pengadaan). */
  createPermintaanMulti: z.object({
    token: tokenField,
    tanggal: tanggalWajib,
    divisi: z.string().trim().min(1, "Divisi wajib diisi").max(80),
    pemohon: z.string().trim().max(120).optional(),
    status: z.enum(["MENUNGGU ANALISA", "DIAJUKAN", "DISETUJUI", "DITOLAK"]).optional(),
    items: z.array(z.object({
      barangId: z.number().int().positive().nullable().optional(),
      namaBarang: z.string().trim().min(1, "Nama barang wajib diisi").max(200),
      spesifikasi: z.string().trim().max(500).optional(),
      jumlah: z.number().min(0).max(999999999).nullable().optional(),
      satuan: z.string().trim().max(20).optional(),
      hargaSatuan: z.number().int().min(0).max(999999999999).nullable().optional(),
      total: z.number().int().min(0).max(999999999999).nullable().optional(),
      simpanKeMaster: z.boolean().optional(),
      jenisBarang: z.enum(["ATK", "AKB", "OBT", "ELK", "KMN", "AUL"]).optional(),
    })).min(1, "Minimal satu item").max(100),
  }),
  updatePermintaan: z.object({
    token: tokenField,
    id: z.number().int().positive(),
    ...permintaanFields,
  }),
  deletePermintaan: z.object({ token: tokenField, id: z.number().int().positive() }),
  createPengadaan: z.object({ token: tokenField, ...pengadaanFields }),
  updatePengadaan: z.object({
    token: tokenField,
    id: z.number().int().positive(),
    ...pengadaanFields,
  }),
  /* DISETUJUI sengaja TIDAK ada di sini: status itu hanya boleh diatur
     server lewat uploadFotoTtdPengadaan setelah foto lolos validasi vision
     (Zan, 11 Des 2026). */
  updateStatusPengadaan: z.object({
    token: tokenField,
    id: z.number().int().positive(),
    status: z.enum(["DIAJUKAN", "DITOLAK"]),
  }),
  deletePengadaan: z.object({ token: tokenField, id: z.number().int().positive() }),
  uploadFotoTtdPengadaan: z.object({
    token: tokenField,
    id: z.number().int().positive(),
    foto: fotoWajib,
  }),
  hapusFotoTtdPengadaan: z.object({ token: tokenField, id: z.number().int().positive() }),
  /* Penerimaan barang pengadaan (Zan, 17 Des 2026): semi-otomatis —
     HRGA konfirmasi qty yang benar-benar tiba per item, server membuat
     transaksi MASUK. kunciIdempoten dibuat client sekali per modal
     dibuka; submit ulang/retry dengan kunci sama tidak menggandakan. */
  terimaBarangPengadaan: z.object({
    token: tokenField,
    id: z.number().int().positive(),
    tanggalTerima: tanggalWajib,
    catatan: z.string().trim().max(500).optional(),
    kunciIdempoten: z.string().trim().min(8).max(80).regex(/^[A-Za-z0-9-]+$/, "Kunci penerimaan tidak valid"),
    items: z.array(z.object({
      pengadaanItemId: z.number().int().positive(),
      qtyDiterima: z.number().min(0).max(999999999),
    })).min(1, "Minimal satu item").max(100),
  }),
  addMaster: z.object({
    token: tokenField,
    category: categoryEnum,
    name: z.string().trim().min(1, "Nama wajib diisi").max(120),
    code: z.string().trim().max(6).optional(),
    extra: z.string().trim().max(80).optional(),
    harga: z.number().int().min(0).max(999999999999).nullable().optional(),
  }),
  updateMaster: z.object({
    token: tokenField,
    id: z.number().int().positive(),
    name: z.string().trim().min(1, "Nama wajib diisi").max(120),
    code: z.string().trim().max(6).optional(),
    extra: z.string().trim().max(80).optional(),
    harga: z.number().int().min(0).max(999999999999).nullable().optional(),
  }),
  deleteMaster: z.object({ token: tokenField, id: z.number().int().positive() }),
  /* Kelola Pengguna (HRGA saja — penegakan peran di aksi). */
  listPengguna: z.object({ token: tokenField }),
  listAuditLog: z.object({
    token: tokenField,
    tanggalDari: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    tanggalSampai: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    pengguna: z.string().trim().max(120).optional(),
    entitas: z.string().trim().max(60).optional(),
  }),
  createPengguna: z.object({
    token: tokenField,
    nama: z.string().trim().min(2, "Nama lengkap wajib diisi").max(80),
    email: z.string().trim().toLowerCase().email("Email tidak valid").max(100),
    password: passwordKuat,
    role: z.enum(["SUPER_ADMIN", "OWNER", "ADMIN", "WAKIL_DIVISI"]),
    divisi: z.enum(["UFS", "Kino GT", "Kino MT", "FFI", "Head Office", "Unilever"]).nullable().optional(),
  }),
  updatePengguna: z.object({
    token: tokenField,
    id: z.number().int().positive(),
    nama: z.string().trim().min(2, "Nama lengkap wajib diisi").max(80),
    role: z.enum(["SUPER_ADMIN", "OWNER", "ADMIN", "WAKIL_DIVISI"]),
    divisi: z.enum(["UFS", "Kino GT", "Kino MT", "FFI", "Head Office", "Unilever"]).nullable().optional(),
  }),
  resetPasswordPengguna: z.object({
    token: tokenField,
    id: z.number().int().positive(),
    password: passwordKuat,
  }),
  setAktifPengguna: z.object({
    token: tokenField,
    id: z.number().int().positive(),
    aktif: z.boolean(),
  }),
  deletePengguna: z.object({ token: tokenField, id: z.number().int().positive() }),
  /* Gabung permintaan ke pengadaan (HRGA saja). */
  gabungPermintaanKePengadaan: z.object({
    token: tokenField,
    permintaanIds: z.array(z.number().int().positive()).min(1, "Pilih minimal satu permintaan").max(200),
    tanggalPengajuan: tanggalWajib,
    periodeKebutuhan: z.string().trim().min(1, "Periode kebutuhan wajib diisi").max(80),
    divisi: z.string().trim().min(1, "Divisi wajib diisi").max(80),
    pemohon: z.string().trim().min(1, "Nama pemohon wajib diisi").max(120),
    keterangan: z.string().trim().max(500).optional(),
  }),
  /* Publik (tanpa login): dipakai halaman /scan/<id> yang dibuka dari QR
     label lewat kamera HP biasa. */
  getAsetPublik: z.object({ id: z.number().int().positive() }),
};

/* ---------------- Data master & kode aset ---------------- */

const DEFAULT_MASTER = [
  { category: "jenis", name: "Furniture" },
  { category: "jenis", name: "Elektronik" },
  { category: "jenis", name: "Peralatan Kantor" },
  { category: "jenis", name: "Peralatan Gudang" },
  { category: "jenis", name: "Kendaraan" },
  { category: "jenis", name: "Lainnya" },
  { category: "nama_aset", name: "Meja Kerja", extra: "Furniture", harga: 450000 },
  { category: "nama_aset", name: "Kursi Kerja", extra: "Furniture", harga: 650000 },
  { category: "nama_aset", name: "Lemari Arsip", extra: "Furniture", harga: 1800000 },
  { category: "nama_aset", name: "Rak Besi", extra: "Furniture", harga: 1200000 },
  { category: "nama_aset", name: "Laptop", extra: "Elektronik", harga: 8500000 },
  { category: "nama_aset", name: "Printer", extra: "Elektronik", harga: 2500000 },
  { category: "nama_aset", name: "AC Split", extra: "Elektronik", harga: 4200000 },
  { category: "nama_aset", name: "Kipas Angin", extra: "Elektronik", harga: 350000 },
  { category: "nama_aset", name: "Dispenser", extra: "Peralatan Kantor", harga: 900000 },
  { category: "nama_aset", name: "Whiteboard", extra: "Peralatan Kantor", harga: 750000 },
  { category: "divisi", name: "Kantor Pusat", code: "KPS" },
  { category: "divisi", name: "Gudang", code: "GDG" },
  { category: "lokasi", name: "Lantai 1" },
  { category: "lokasi", name: "Lantai 2" },
  { category: "ruangan", name: "Office" },
  { category: "ruangan", name: "Ruang Meeting" },
  { category: "ruangan", name: "Gudang" },
  { category: "ruangan", name: "Mess" },
];

/* Cache per-instance: ensureMaster dipanggil di getData/createAsset,
   padahal isinya hanya memastikan seed awal ada. Cek ulang maksimal
   sekali per 60 detik per instance hangat (latency, Zan 11 Des 2026);
   master yang dikosongkan manual akan ter-seed lagi sesudah jendela
   itu / instance baru. */
let masterTerakhirDicek = 0;
async function ensureMaster() {
  if (Date.now() - masterTerakhirDicek < 60_000) return;
  const existing = await db("master_items?select=id&limit=1");
  if (!existing || existing.length === 0) {
    await db("master_items?on_conflict=category,name", {
      method: "POST",
      body: DEFAULT_MASTER.map((m) => ({
        category: m.category,
        name: m.name,
        code: m.code ?? null,
        extra: m.extra ?? null,
        harga: m.harga ?? null,
      })),
      headers: { prefer: "resolution=ignore-duplicates,return=minimal" },
    });
  }
  masterTerakhirDicek = Date.now();
}

/* Cascade edit Data Master (Zan, 11 Des 2026 15:34–15:38 WIB): nilai
   master yang dipakai data sekarang ikut berubah, termasuk harga beli
   bawaan nama aset. Snapshot riwayat stok (nama/harga transaksi,
   permintaan, item pengadaan) sengaja TIDAK ditulis ulang.
   Pencocokan nilai lama persis sesudah trim + tidak peka huruf, bukan
   substring. ID dicari dulu lalu di-PATCH per potongan supaya hitungan
   baris yang berubah persis dan pola wildcard nama tidak ikut cocok. */
const kunciCascadeMaster = (nilai) => String(nilai ?? "").trim().toLowerCase();

async function cascadeMasterPatch(tabel, kolomCocok, nilaiLama, patch, filter = "") {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const halaman = await db(
      `${tabel}?select=id,${kolomCocok}${filter}&order=id.asc&limit=1000&offset=${offset}`,
    );
    rows.push(...(halaman || []));
    if (!halaman || halaman.length < 1000) break;
  }
  const ids = rows
    .filter((r) => kunciCascadeMaster(r[kolomCocok]) === kunciCascadeMaster(nilaiLama))
    .map((r) => r.id);
  let jumlah = 0;
  for (let i = 0; i < ids.length; i += 200) {
    const potongan = ids.slice(i, i + 200);
    const updated = await db(`${tabel}?id=in.(${potongan.join(",")})&select=id`, {
      method: "PATCH",
      body: patch,
      headers: { prefer: "return=representation" },
    });
    jumlah += Array.isArray(updated) ? updated.length : potongan.length;
  }
  return jumlah;
}

function ringkasCascadeMaster(cascade) {
  const label = {
    assets: "aset",
    master_items: "standar nama aset",
    kendaraan: "kendaraan",
    servis_kendaraan: "data servis",
  };
  const bagian = Object.entries(cascade)
    .filter(([, jumlah]) => jumlah > 0)
    .map(([tabel, jumlah]) => `${jumlah} ${label[tabel] || tabel}`);
  return bagian.length ? bagian.join(", ") : "belum ada data lain";
}

async function kodeDivisiDari(divisi) {
  const rows = await db("master_items?category=eq.divisi&select=name,code");
  const found = (rows || []).find((r) => r.name === divisi);
  if (found?.code) return found.code.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  const letters = divisi.replace(/[^A-Za-z]/g, "").toUpperCase();
  return (letters.slice(0, 3) || "PTR").padEnd(3, "X");
}

function buatKodeAcak(kodeDivisi) {
  const acak = crypto.getRandomValues(new Uint32Array(1))[0] % 90_000_000;
  return `PTR${kodeDivisi}${10_000_000 + acak}`;
}

/* ---------------- Foto (bucket privat + signed URL) ---------------- */

const MIME_FOTO = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

function cekMagicBytes(bytes, mimeType) {
  const b = bytes;
  switch (mimeType) {
    case "image/jpeg":
      return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    case "image/png":
      return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
    case "image/gif":
      return b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46;
    case "image/webp":
      return (
        b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
        b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
      );
    default:
      return false;
  }
}

async function saveFoto(foto) {
  if (!foto) return null;
  const ext = MIME_FOTO[foto.mimeType];
  if (!ext) throw new UserError("Foto harus berupa gambar JPG, PNG, WebP, atau GIF");
  const bytes = Buffer.from(foto.dataBase64, "base64");
  if (bytes.length === 0 || bytes.length > 8 * 1024 * 1024) {
    throw new UserError("Ukuran foto maksimal 8 MB");
  }
  if (!cekMagicBytes(bytes, foto.mimeType)) {
    throw new UserError("File foto tidak valid");
  }
  const key = `${Date.now()}-${toHex(crypto.getRandomValues(new Uint8Array(6)))}.${ext}`;
  await supabaseFetch(`/storage/v1/object/${BUCKET_FOTO}/${key}`, {
    method: "POST",
    body: bytes,
    raw: true,
    headers: { "content-type": foto.mimeType, "x-upsert": "false" },
  });
  return key;
}

async function hapusFotoStorage(key) {
  if (!key) return;
  await supabaseFetch(`/storage/v1/object/${BUCKET_FOTO}/${key}`, { method: "DELETE" }).catch(() => {});
}

async function fotoSignedUrl(key) {
  if (!key) return null;
  try {
    const data = await supabaseFetch(`/storage/v1/object/sign/${BUCKET_FOTO}/${key}`, {
      method: "POST",
      body: { expiresIn: 3600 },
    });
    return data?.signedURL ? `${SUPABASE_URL}/storage/v1${data.signedURL}` : null;
  } catch {
    return null;
  }
}

/* Signed URL banyak foto dalam SATU request (endpoint batch Storage),
   bukan satu request per foto (latency, Zan 11 Des 2026). Bila batch
   gagal, fallback per foto supaya perilaku tetap sama. */
async function fotoSignedUrls(keys) {
  const unik = [...new Set((keys || []).filter(Boolean))];
  const hasil = new Map();
  if (unik.length === 0) return hasil;
  try {
    const data = await supabaseFetch(`/storage/v1/object/sign/${BUCKET_FOTO}`, {
      method: "POST",
      body: { expiresIn: 3600, paths: unik },
    });
    for (const item of data || []) {
      if (item?.path && item?.signedURL) {
        hasil.set(item.path, `${SUPABASE_URL}/storage/v1${item.signedURL}`);
      }
    }
  } catch {
    /* lanjut fallback di bawah */
  }
  const sisa = unik.filter((k) => !hasil.has(k));
  if (sisa.length > 0) {
    const urls = await Promise.all(sisa.map((k) => fotoSignedUrl(k)));
    sisa.forEach((k, i) => { if (urls[i]) hasil.set(k, urls[i]); });
  }
  return hasil;
}

/* ---------------- Validasi foto form bertanda tangan (Gemini Vision) ---------------- */

/* Prompt mengacu pada layout form cetak aplikasi (FormCetakPengadaan):
   kop "FORMULIR PENGADAAN BARANG" (judul lama "FORMULIR PENGAJUAN &
   BELANJA ATK" tetap diterima — form cetakan lama bisa saja yang
   ditandatangani), tabel item, lalu dua kotak tanda tangan di bawah:
   "Diajukan oleh (GA)" (cetakan lama "HRGA" juga diterima) dan "Disetujui oleh (Manager/Finance)" di
   kanan bawah. */
const PROMPT_VALIDASI_TTD = `Kamu memeriksa foto sebuah formulir pengadaan barang.

Formulir yang benar berjudul "FORMULIR PENGADAAN BARANG" (cetakan lama bisa berjudul "FORMULIR PENGAJUAN & BELANJA ATK" — keduanya diterima), dengan kop berisi Tanggal Pengajuan, Periode Kebutuhan, Divisi / Departemen, dan Nama Pemohon, lalu tabel item barang (No, Nama Barang, Merk/Spesifikasi, Satuan, Qty, Harga Satuan, Total Harga), lalu di bagian bawah ada dua kotak tanda tangan: "Diajukan oleh (GA)" (cetakan lama "HRGA" juga diterima) dan "Disetujui oleh (Manager/Finance)" di kanan bawah.

Periksa dua hal:
1. isForm: apakah foto ini menampilkan formulir pengadaan barang tersebut? Foto barang, foto orang, atau gambar lain BUKAN form.
2. hasFinanceSignature: kalau memang form, apakah di dalam kotak "Disetujui oleh (Manager/Finance)" ada tanda tangan tangan (coretan tinta tulisan tangan)? Nama yang tercetak atau kotak yang kosong berarti TIDAK ada tanda tangan.

Jawab HANYA dengan JSON persis seperti contoh ini, tanpa teks lain:
{"isForm": true, "hasFinanceSignature": false, "alasan": "penjelasan singkat dalam Bahasa Indonesia"}`;

/* Ambil objek JSON pertama dari teks jawaban model (toleran terhadap
   pagar kode markdown atau teks pengiring). */
function ekstrakJsonValidasi(teks) {
  if (!teks) return null;
  const mulai = teks.indexOf("{");
  const akhir = teks.lastIndexOf("}");
  if (mulai < 0 || akhir <= mulai) return null;
  try {
    return JSON.parse(teks.slice(mulai, akhir + 1));
  } catch {
    return null;
  }
}

/* Validasi satu foto form. Kembalikan { keputusan, alasan }:
   - VALID: benar form + ada tanda tangan Finance -> status DISETUJUI.
   - TIDAK_VALID: bukan form, atau form tanpa tanda tangan Finance.
   - MENUNGGU: vision belum dikonfigurasi / layanan gagal dihubungi /
     jawaban tidak bisa dibaca — status TIDAK berubah (fallback aman). */
async function validasiFotoTtd(dataBase64, mimeType) {
  if (!GEMINI_API_KEY) {
    return {
      keputusan: "MENUNGGU",
      alasan: "Layanan validasi foto belum dikonfigurasi — foto menunggu verifikasi.",
    };
  }
  let data;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25_000);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_VISION_MODEL)}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: PROMPT_VALIDASI_TTD },
                  { inlineData: { mimeType, data: dataBase64 } },
                ],
              },
            ],
            generationConfig: { temperature: 0, responseMimeType: "application/json" },
          }),
        },
      );
      if (!res.ok) {
        console.error("Gemini validasi foto gagal:", res.status);
        return {
          keputusan: "MENUNGGU",
          alasan: "Validasi otomatis tidak dapat dihubungi — coba unggah ulang fotonya.",
        };
      }
      data = await res.json();
    } finally {
      clearTimeout(timer);
    }
  } catch (e) {
    console.error("Gemini validasi foto error:", e?.message || e);
    return {
      keputusan: "MENUNGGU",
      alasan: "Validasi otomatis tidak dapat dihubungi — coba unggah ulang fotonya.",
    };
  }
  const teks =
    data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  const hasil = ekstrakJsonValidasi(teks);
  if (!hasil || typeof hasil.isForm !== "boolean" || typeof hasil.hasFinanceSignature !== "boolean") {
    return {
      keputusan: "MENUNGGU",
      alasan: "Hasil validasi tidak dapat dibaca — coba unggah ulang fotonya.",
    };
  }
  const tambahan =
    typeof hasil.alasan === "string" && hasil.alasan.trim()
      ? ` (${hasil.alasan.trim().slice(0, 200)})`
      : "";
  if (!hasil.isForm) {
    return { keputusan: "TIDAK_VALID", alasan: `Foto bukan form pengajuan${tambahan}` };
  }
  if (!hasil.hasFinanceSignature) {
    return { keputusan: "TIDAK_VALID", alasan: `Belum ada tanda tangan di kolom Manager/Finance${tambahan}` };
  }
  return { keputusan: "VALID", alasan: "Form terverifikasi — tanda tangan Manager/Finance ada." };
}

/* ---------------- Pemetaan baris aset ---------------- */

function mapAsset(r, fotoUrl = null) {
  return {
    id: r.id,
    kode: r.kode,
    grup: r.grup,
    jenis: r.jenis,
    nama: r.nama,
    spesifikasi: r.spesifikasi,
    divisi: r.divisi,
    lokasi: r.lokasi,
    ruangan: r.ruangan,
    pengguna: r.pengguna,
    hargaBeli: Number(r.harga_beli),
    hargaPasar: r.harga_pasar == null ? null : Number(r.harga_pasar),
    tanggalMasuk: r.tanggal_masuk,
    tahunPerolehan: r.tahun_perolehan == null ? null : Number(r.tahun_perolehan),
    keterangan: r.keterangan,
    status: r.status,
    catatan: r.catatan,
    fotoUrl,
    hargaJual: r.harga_jual == null ? null : Number(r.harga_jual),
    tanggalJual: r.tanggal_jual,
    pembeli: r.pembeli,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

/* Pemetaan baris kendaraan (snake_case DB -> camelCase client). */
function mapKendaraan(r) {
  return {
    id: r.id,
    pic: r.pic,
    nomorPolisi: r.nomor_polisi,
    merk: r.merk,
    jenisKendaraan: r.jenis_kendaraan,
    kategori: r.kategori,
    divisi: r.divisi,
    tahun: r.tahun == null ? null : Number(r.tahun),
    noRangka: r.no_rangka,
    noMesin: r.no_mesin,
    noBpkb: r.no_bpkb,
    tglPerpanjangStnk: r.tgl_perpanjang_stnk,
    tglPajak: r.tgl_pajak,
    noKir: r.no_kir,
    tglKir: r.tgl_kir,
    kondisi: r.kondisi,
    tanggalBeli: r.tanggal_beli,
    harga: r.harga == null ? null : Number(r.harga),
    catatan: r.catatan,
  };
}

function kendaraanRow(args) {
  return {
    pic: args.pic || null,
    nomor_polisi: args.nomorPolisi,
    merk: titleCaseID(args.merk),
    jenis_kendaraan: titleCaseID(args.jenisKendaraan),
    kategori: args.kategori ? titleCaseID(args.kategori) : null,
    divisi: args.divisi ? titleCaseID(args.divisi) : null,
    tahun: args.tahun ?? null,
    no_rangka: args.noRangka || null,
    no_mesin: args.noMesin || null,
    no_bpkb: args.noBpkb || null,
    tgl_perpanjang_stnk: args.tglPerpanjangStnk || null,
    tgl_pajak: args.tglPajak || null,
    no_kir: args.noKir || null,
    tgl_kir: args.tglKir || null,
    kondisi: titleCaseID(args.kondisi),
    tanggal_beli: args.tanggalBeli || null,
    harga: args.harga ?? null,
    catatan: args.catatan ? titleCaseID(args.catatan) : null,
  };
}

/* Pemetaan baris servis (snake_case DB -> camelCase client). */
function mapServis(r) {
  return {
    id: r.id,
    kendaraanId: r.kendaraan_id,
    nomorPolisi: r.nomor_polisi,
    divisi: r.divisi,
    tanggal: r.tanggal,
    kmAwal: r.km_awal == null ? null : Number(r.km_awal),
    kmAkhir: r.km_akhir == null ? null : Number(r.km_akhir),
    jenisService: r.jenis_service,
    item: r.item,
    qty: r.qty == null ? null : Number(r.qty),
    satuan: r.satuan,
    hargaSatuan: r.harga_satuan == null ? null : Number(r.harga_satuan),
    total: r.total == null ? null : Number(r.total),
    pic: r.pic,
    remark: r.remark,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : null,
  };
}

function servisRow(args) {
  return {
    kendaraan_id: args.kendaraanId ?? null,
    nomor_polisi: args.nomorPolisi,
    divisi: args.divisi ? titleCaseID(args.divisi) : null,
    tanggal: args.tanggal || null,
    km_awal: args.kmAwal ?? null,
    km_akhir: args.kmAkhir ?? null,
    jenis_service: args.jenisService ? titleCaseID(args.jenisService) : null,
    item: args.item ? titleCaseID(args.item) : null,
    qty: args.qty ?? null,
    satuan: args.satuan ? titleCaseID(args.satuan) : null,
    harga_satuan: args.hargaSatuan ?? null,
    total: args.total ?? null,
    pic: args.pic ? titleCaseID(args.pic) : null,
    remark: args.remark ? titleCaseID(args.remark) : null,
  };
}

/* ---------------- Manajemen Stok: pemetaan DB <-> client ---------------- */

function mapStokGudang(r) {
  return {
    id: r.id,
    kode: r.kode,
    nama: r.nama,
    lokasi: r.lokasi,
    penanggungJawab: r.penanggung_jawab,
    keterangan: r.keterangan,
  };
}

function stokGudangRow(args) {
  return {
    kode: args.kode,
    nama: args.nama,
    lokasi: args.lokasi || null,
    penanggung_jawab: args.penanggungJawab || null,
    keterangan: args.keterangan || null,
  };
}

/* Wakil divisi TIDAK BOLEH melihat harga (Zan, 11 Des 2026 14:00 WIB):
   untuk wakil, harga katalog dikosongkan di server (bukan cuma
   disembunyikan di UI) dan field stok yang tidak dibutuhkan picker
   ikut dipangkas. Data tersimpan tidak diubah. */
function mapStokBarang(r, untukWakil = false) {
  return {
    id: r.id,
    kodeBarang: r.kode_barang,
    jenisBarang: r.jenis_barang ?? null,
    namaBarang: r.nama_barang,
    satuan: r.satuan,
    hargaSatuan: untukWakil || r.harga_satuan == null ? null : Number(r.harga_satuan),
    stokAwal: untukWakil ? 0 : Number(r.stok_awal ?? 0),
    stokMinimum: untukWakil ? 0 : Number(r.stok_minimum ?? 0),
    keterangan: untukWakil ? null : r.keterangan,
  };
}

function stokBarangRow(args) {
  return {
    kode_barang: args.kodeBarang,
    jenis_barang: args.jenisBarang || null,
    nama_barang: titleCaseID(args.namaBarang),
    satuan: args.satuan ? titleCaseID(args.satuan) : null,
    harga_satuan: args.hargaSatuan ?? null,
    stok_awal: args.stokAwal ?? 0,
    stok_minimum: args.stokMinimum ?? 0,
    keterangan: args.keterangan || null,
  };
}

function mapStokTransaksi(r) {
  return {
    id: r.id,
    tanggal: r.tanggal,
    jenis: r.jenis,
    barangId: r.barang_id,
    namaBarang: r.nama_barang,
    noNota: r.no_nota,
    jumlah: Number(r.jumlah ?? 0),
    satuan: r.satuan,
    hargaSatuan: r.harga_satuan == null ? null : Number(r.harga_satuan),
    total: r.total == null ? null : Number(r.total),
    supplier: r.supplier,
    gudangId: r.gudang_id,
    divisi: r.divisi,
    dicatatOleh: r.dicatat_oleh,
    permintaanId: r.permintaan_id,
    keterangan: r.keterangan,
  };
}

function stokTransaksiRow(args) {
  return {
    tanggal: args.tanggal,
    jenis: args.jenis,
    barang_id: args.barangId ?? null,
    nama_barang: args.namaBarang,
    no_nota: args.noNota || null,
    jumlah: args.jumlah,
    satuan: args.satuan || null,
    harga_satuan: args.hargaSatuan ?? null,
    total: args.total ?? null,
    supplier: args.supplier || null,
    gudang_id: args.gudangId ?? null,
    /* Divisi hanya untuk KELUAR (Zan, 17 Des 2026): barang MASUK
       tidak punya divisi tujuan, nilai apa pun dari client dibuang. */
    divisi: args.jenis === "KELUAR" && args.divisi ? titleCaseID(args.divisi) : null,
    dicatat_oleh: args.dicatatOleh ? titleCaseID(args.dicatatOleh) : null,
    keterangan: args.keterangan || null,
  };
}

function mapPermintaan(r, namaById, untukWakil = false) {
  return {
    id: r.id,
    tanggal: r.tanggal,
    divisi: r.divisi,
    pemohon: r.pemohon,
    /* Nama akun yang mengajukan (dari users via user_id; null untuk
       baris lama yang belum tertaut akun). */
    diajukanOleh: r.user_id != null ? (namaById?.get(r.user_id) ?? null) : null,
    userId: r.user_id ?? null,
    /* ID pengajuan (grup) multi-item; null untuk baris lama (tiap baris
       lama = pengajuannya sendiri). Kolom grup_id dibuat migrasi
       202612110004 — baca toleran bila migrasi belum dijalankan. */
    grupId: r.grup_id ?? null,
    pengadaanId: r.pengadaan_id ?? null,
    statusSebelumGabung: r.status_sebelum_gabung ?? null,
    barangId: r.barang_id,
    namaBarang: r.nama_barang,
    spesifikasi: r.spesifikasi,
    jumlah: r.jumlah == null ? null : Number(r.jumlah),
    satuan: r.satuan,
    /* Wakil tidak menerima harga permintaan sama sekali (Zan, 11 Des
       2026) — dikosongkan di server; HRGA tetap melihat harga
       tersimpan, Gabung ke Pengadaan tetap memakainya. */
    hargaSatuan: untukWakil || r.harga_satuan == null ? null : Number(r.harga_satuan),
    total: untukWakil || r.total == null ? null : Number(r.total),
    status: r.status,
  };
}

function permintaanRow(args) {
  return {
    tanggal: args.tanggal,
    divisi: titleCaseID(args.divisi),
    pemohon: args.pemohon ? titleCaseID(args.pemohon) : null,
    barang_id: args.barangId ?? null,
    nama_barang: args.namaBarang,
    spesifikasi: args.spesifikasi || null,
    jumlah: args.jumlah ?? null,
    satuan: args.satuan || null,
    harga_satuan: args.hargaSatuan ?? null,
    total: args.total ?? null,
    /* Default di sini hanya cadangan: handler create selalu menimpa
       status dari sisa stok nyata (Zan, 17 Des 2026). */
    status: args.status || "MENUNGGU ANALISA",
  };
}

/* Harga permintaan buatan WAKIL divisi (Zan, 11 Des 2026): wakil tidak
   melihat/mengisi harga, jadi harga TIDAK diambil dari client. Item
   katalog (barangId terisi) harganya diisi server dari master stok
   supaya HRGA + Gabung ke Pengadaan tetap memakai harga yang benar;
   item manual tersimpan harga 0 (HRGA melengkapi lewat edit). */
async function hargaPermintaanWakil(barangId, jumlah) {
  if (barangId == null) return { harga_satuan: 0, total: 0 };
  const rows = await db(`stok_barang?id=eq.${barangId}&select=harga_satuan&limit=1`);
  const harga = rows?.[0]?.harga_satuan == null ? 0 : Number(rows[0].harga_satuan);
  return { harga_satuan: harga, total: jumlah == null ? 0 : Math.round(jumlah * harga) };
}

/* Sisa stok gudang nyata per barang (Zan, 17 Des 2026): stok_awal +
   MASUK - KELUAR, rumus yang sama dengan menu Stok Gudang
   (hitungStok di client). Barang tidak ada di master = sisa 0.
   kecualiPermintaanId: baris KELUAR milik permintaan itu sendiri
   tidak dihitung, supaya menyetujui ulang/mengedit item DISETUJUI
   tidak mengurangi stoknya dua kali dalam perhitungan. */
async function petaSisaStok(kecualiPermintaanId = null) {
  const [masters, transaksi] = await Promise.all([
    db("stok_barang?select=id,nama_barang,stok_awal"),
    db("stok_transaksi?select=barang_id,nama_barang,jenis,jumlah,permintaan_id"),
  ]);
  const byId = new Map();
  const byNama = new Map();
  for (const m of masters || []) {
    const entri = { sisa: Number(m.stok_awal ?? 0) };
    byId.set(m.id, entri);
    byNama.set(String(m.nama_barang || "").trim().toLowerCase(), entri);
  }
  for (const t of transaksi || []) {
    if (kecualiPermintaanId != null && t.permintaan_id === kecualiPermintaanId) continue;
    const entri = t.barang_id != null
      ? byId.get(t.barang_id)
      : byNama.get(String(t.nama_barang || "").trim().toLowerCase());
    if (!entri) continue;
    entri.sisa += (t.jenis === "MASUK" ? 1 : -1) * Number(t.jumlah ?? 0);
  }
  return {
    sisa(barangId, namaBarang) {
      const entri = barangId != null
        ? byId.get(barangId)
        : byNama.get(String(namaBarang || "").trim().toLowerCase());
      return entri ? entri.sisa : 0;
    },
  };
}

/* Status awal permintaan per item (Zan, 17 Des 2026): stok gudang
   tidak cukup untuk jumlah yang diminta (termasuk kosong/tidak ada
   di master) -> langsung DIAJUKAN (Stok Kosong), siap digabung ke
   Pengadaan tanpa menunggu tombol HRGA. Stok cukup -> MENUNGGU
   ANALISA, keputusan Setujui/Tolak di tangan HRGA. */
function statusAwalPermintaan(sisa, jumlah) {
  return Number(jumlah ?? 0) > sisa ? "DIAJUKAN" : "MENUNGGU ANALISA";
}

/* ID pengajuan (grup) baru untuk satu pengajuan multi-item: UUID acak
   (Zan, 11 Des 2026). Fallback bila crypto.randomUUID tidak ada. */
function grupIdBaru() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/* Penerimaan barang pengadaan (Zan, 17 Des 2026): catatan resmi di
   tabel pengadaan_penerimaan (migrasi 202612170001, kunci unik
   kunci_idempoten + pengadaan_item_id). Selama migrasi belum
   dijalankan di SQL Editor, penerimaan tetap persisten sebagai
   transaksi MASUK bertanda khusus di keterangan — tanda yang sama
   tetap ditulis sesudah migrasi, dan getData menggabungkan dua
   sumber itu (dedupe kunci+item) supaya riwayat lama tidak hilang
   dan tidak terhitung dua kali. */
const TANDA_PENERIMAAN = /\[penerimaan-pengadaan:(\d+):(\d+):([A-Za-z0-9-]+)\]/;

function penerimaanDariTransaksi(transaksiRows) {
  const hasil = [];
  for (const t of Array.isArray(transaksiRows) ? transaksiRows : []) {
    if (t.jenis !== "MASUK") continue;
    const m = TANDA_PENERIMAAN.exec(t.keterangan || "");
    if (!m) continue;
    hasil.push({
      id: `trx-${t.id}`,
      pengadaanId: Number(m[1]),
      pengadaanItemId: Number(m[2]),
      namaBarang: t.nama_barang,
      qty: Number(t.jumlah ?? 0),
      tanggal: t.tanggal,
      oleh: t.dicatat_oleh ?? null,
      catatan: (t.keterangan || "").replace(TANDA_PENERIMAAN, "").replace(/^Penerimaan pengadaan[^—]*—\s*/, "").trim() || null,
      kunciIdempoten: m[3],
    });
  }
  return hasil;
}

function gabungPenerimaan(barisTabel, transaksiRows, itemRows) {
  const namaItem = new Map((Array.isArray(itemRows) ? itemRows : []).map((it) => [it.id, it.nama_barang]));
  const perKunci = new Map();
  for (const r of Array.isArray(barisTabel) ? barisTabel : []) {
    perKunci.set(`${r.kunci_idempoten}:${r.pengadaan_item_id}`, {
      id: r.id,
      pengadaanId: r.pengadaan_id,
      pengadaanItemId: r.pengadaan_item_id,
      namaBarang: namaItem.get(r.pengadaan_item_id) ?? "-",
      qty: Number(r.qty ?? 0),
      tanggal: r.tanggal,
      oleh: r.diterima_oleh ?? null,
      catatan: r.catatan ?? null,
      kunciIdempoten: r.kunci_idempoten,
    });
  }
  for (const r of penerimaanDariTransaksi(transaksiRows)) {
    const kunci = `${r.kunciIdempoten}:${r.pengadaanItemId}`;
    if (!perKunci.has(kunci)) perKunci.set(kunci, r);
  }
  return [...perKunci.values()].sort((a, b) => String(a.tanggal).localeCompare(String(b.tanggal)) || String(a.id).localeCompare(String(b.id)));
}

function statusPenerimaanDari(items, penerimaan) {
  const totalQty = (items || []).reduce((s, it) => s + Number(it.qty ?? 0), 0);
  const totalDiterima = (penerimaan || []).reduce((s, r) => s + Number(r.qty ?? 0), 0);
  if (totalDiterima <= 0) return "BELUM_DITERIMA";
  return totalDiterima >= totalQty ? "LENGKAP" : "SEBAGIAN";
}

function mapPengadaan(r, items, fotoTtdUrl = null, penerimaan = []) {
  const diterimaPerItem = new Map();
  for (const rec of penerimaan || []) {
    diterimaPerItem.set(rec.pengadaanItemId, (diterimaPerItem.get(rec.pengadaanItemId) ?? 0) + Number(rec.qty ?? 0));
  }
  const daftar = (items || []).map((it) => {
    const qty = Number(it.qty ?? 0);
    const qtyDiterima = diterimaPerItem.get(it.id) ?? 0;
    return {
      id: it.id,
      barangId: it.barang_id ?? null,
      namaBarang: it.nama_barang,
      merkSpesifikasi: it.merk_spesifikasi,
      satuan: it.satuan,
      qty,
      qtyDiterima,
      sisaBelumDiterima: Math.max(0, qty - qtyDiterima),
      hargaSatuan: it.harga_satuan == null ? null : Number(it.harga_satuan),
      keterangan: it.keterangan,
    };
  });
  const subtotal = daftar.reduce((s, it) => s + (it.qty || 0) * (it.hargaSatuan || 0), 0);
  return {
    id: r.id,
    tanggalPengajuan: r.tanggal_pengajuan,
    periodeKebutuhan: r.periode_kebutuhan,
    divisi: r.divisi,
    pemohon: r.pemohon,
    status: r.status,
    keterangan: r.keterangan,
    fotoTtdUrl,
    verifikasiFoto: r.verifikasi_foto ?? null,
    alasanVerifikasi: r.alasan_verifikasi ?? null,
    statusPenerimaan: statusPenerimaanDari(daftar, penerimaan),
    penerimaan: (penerimaan || []).map(({ kunciIdempoten, pengadaanId, ...rec }) => rec),
    items: daftar,
    subtotal,
    /* Total = subtotal saja — PPN dihapus (Zan, 11 Des 2026 09:22 WIB).
       Kolom ppn_persen di database dibiarkan (tidak dibaca lagi). */
    grandTotal: subtotal,
  };
}

function pengadaanRow(args) {
  return {
    tanggal_pengajuan: args.tanggalPengajuan,
    periode_kebutuhan: args.periodeKebutuhan,
    divisi: titleCaseID(args.divisi),
    pemohon: titleCaseID(args.pemohon),
    status: args.status || "DIAJUKAN",
    keterangan: args.keterangan || null,
  };
}

function pengadaanItemRow(pengadaanId, it) {
  return {
    pengadaan_id: pengadaanId,
    barang_id: it.barangId ?? null,
    nama_barang: titleCaseID(it.namaBarang),
    merk_spesifikasi: it.merkSpesifikasi || null,
    satuan: it.satuan ? titleCaseID(it.satuan) : null,
    qty: it.qty,
    harga_satuan: it.hargaSatuan ?? null,
    keterangan: it.keterangan || null,
  };
}

/* Gabungkan baris permintaan jadi item pengadaan (murni, tanpa I/O —
   dipakai aksi gabungPermintaanKePengadaan; diuji
   scripts/qa-permintaan-digital.mjs). Kunci: barang_id bila ada, bila
   NULL cocok lewat nama (case-insensitive). Qty dijumlah; harga/satuan
   dari master bila ada, bila tidak dari baris permintaan pertama yang
   punya nilai. Baris dengan jumlah null/0 menyumbang 0 dan tidak
   menghasilkan item bila totalnya 0. */
function gabungItemPermintaan(baris, masters) {
  const masterById = new Map((masters || []).map((m) => [m.id, m]));
  const grup = new Map();
  for (const p of baris) {
    /* Cocok-nama dinormalisasi (huruf kecil + spasi/tanda baca diratakan)
       supaya "Kresek Sampah Uk. 60" dan "kresek sampah uk.60" (ketikan
       wakil yang berbeda) tetap dikenali sebagai barang yang sama.
       Hanya untuk barang_id NULL; barang ber-id selalu cocok via id. */
    const kunci =
      p.barang_id != null
        ? `id:${p.barang_id}`
        : `nama:${String(p.nama_barang || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim()}`;
    const g = grup.get(kunci) ?? {
      barangId: p.barang_id ?? null,
      namaBarang: p.nama_barang,
      satuan: null,
      hargaSatuan: null,
      qty: 0,
    };
    const m = p.barang_id != null ? masterById.get(p.barang_id) : null;
    if (m) {
      g.namaBarang = m.nama_barang;
      if (g.satuan == null && m.satuan) g.satuan = m.satuan;
      if (g.hargaSatuan == null && m.harga_satuan != null) g.hargaSatuan = Number(m.harga_satuan);
    }
    if (g.satuan == null && p.satuan) g.satuan = p.satuan;
    if (g.hargaSatuan == null && p.harga_satuan != null) g.hargaSatuan = Number(p.harga_satuan);
    g.qty += Number(p.jumlah ?? 0);
    grup.set(kunci, g);
  }
  return [...grup.values()].filter((g) => g.qty > 0);
}

/* Sinkronisasi baris KELUAR untuk satu permintaan: permintaan DISETUJUI ->
   tepat satu baris KELUAR (permintaan_id = id permintaan); status lain ->
   baris KELUAR dihapus. Dipanggil create/update permintaan supaya Total
   Keluar di Stok Gudang selalu sama dengan jumlah permintaan yang
   disetujui (rumus file Excel). Permintaan tanpa jumlah tidak mengurangi
   stok (baris KELUAR dilewati). */
async function sinkronKeluarPermintaan(p) {
  /* DALAM PENGADAAN: permintaan yang sudah digabung ke pengadaan tetap
     dihitung keluar bila sebelumnya sudah disetujui (barang sudah
     diserahkan ke divisi) — baris KELUAR yang ada dipertahankan dan
     qty-nya diperbarui bila berubah; tidak dibuat baru bila belum ada
     (permintaan DIAJUKAN stok-kosong yang digabung memang belum
     mengurangi stok). */
  if (p.status === "DALAM PENGADAAN") {
    const ada = await db(`stok_transaksi?permintaan_id=eq.${p.id}&select=id&limit=1`);
    if (ada && ada.length > 0 && p.jumlah != null && Number(p.jumlah) > 0) {
      await db(`stok_transaksi?id=eq.${ada[0].id}`, {
        method: "PATCH",
        body: {
          jumlah: p.jumlah,
          satuan: p.satuan || null,
          harga_satuan: p.harga_satuan ?? null,
          total: p.total ?? null,
          nama_barang: p.nama_barang,
          divisi: p.divisi,
        },
        headers: { prefer: "return=minimal" },
      });
    }
    return;
  }
  await db(`stok_transaksi?permintaan_id=eq.${p.id}`, { method: "DELETE" });
  if (p.status === "DISETUJUI" && p.jumlah != null && Number(p.jumlah) > 0) {
    const gudang = await db("stok_gudang?select=id&order=id.asc&limit=1");
    await db("stok_transaksi", {
      method: "POST",
      body: {
        tanggal: p.tanggal,
        jenis: "KELUAR",
        barang_id: p.barang_id ?? null,
        nama_barang: p.nama_barang,
        no_nota: null,
        jumlah: p.jumlah,
        satuan: p.satuan || null,
        harga_satuan: p.harga_satuan ?? null,
        total: p.total ?? null,
        supplier: null,
        gudang_id: gudang?.[0]?.id ?? null,
        divisi: p.divisi,
        dicatat_oleh: null,
        permintaan_id: p.id,
        keterangan: `Disetujui: ${p.pemohon || "-"} — ${p.divisi}`,
      },
    });
  }
}

function assetRow(args, extra = {}) {
  return {
    grup: GRUP_TETAP,
    jenis: titleCaseID(args.jenis),
    nama: titleCaseID(args.nama),
    spesifikasi: args.spesifikasi ? titleCaseID(args.spesifikasi) : null,
    divisi: titleCaseID(args.divisi),
    lokasi: args.lokasi ? titleCaseID(args.lokasi) : null,
    ruangan: args.ruangan ? titleCaseID(args.ruangan) : null,
    pengguna: args.pengguna ? titleCaseID(args.pengguna) : null,
    harga_beli: args.hargaBeli,
    harga_pasar: args.hargaPasar ?? null,
    tanggal_masuk: args.tanggalMasuk,
    /* Kosong = ikut tahun tanggal masuk (semantik demo artifact). */
    tahun_perolehan: args.tahunPerolehan ?? Number(args.tanggalMasuk.slice(0, 4)),
    keterangan: titleCaseID(args.keterangan),
    status: args.status,
    catatan: args.catatan || null,
    ...extra,
  };
}

/* Cari id kendaraan dari nomor polisi (untuk mengisi FK servis;
   plat yatim — belum ada di tabel kendaraan — tetap boleh disimpan
   dengan kendaraan_id null). */
async function kendaraanIdDariPlat(plat) {
  const rows = await db(`kendaraan?nomor_polisi=eq.${q(plat)}&select=id&limit=1`);
  return rows?.[0]?.id ?? null;
}

async function ambilAset(id) {
  const rows = await db(`assets?id=eq.${id}&select=*&limit=1`);
  return rows?.[0] ?? null;
}

async function ambilPengadaan(id) {
  const rows = await db(`pengadaan?id=eq.${id}&select=id,status,foto_ttd_key&limit=1`);
  return rows?.[0] ?? null;
}

/* Riwayat penerimaan satu pengadaan dari dua sumber (tabel
   pengadaan_penerimaan bila migrasi sudah jalan + tanda transaksi
   MASUK), digabung tanpa dobel. */
async function penerimaanPengadaan(pengadaanId) {
  const [barisTabel, transaksiRows, itemRows] = await Promise.all([
    dbAman(`pengadaan_penerimaan?pengadaan_id=eq.${pengadaanId}&select=*&order=tanggal.asc,id.asc`),
    dbAman("stok_transaksi?jenis=eq.MASUK&select=*&order=tanggal.asc,id.asc"),
    dbAman(`pengadaan_item?pengadaan_id=eq.${pengadaanId}&select=id,nama_barang`),
  ]);
  return gabungPenerimaan(barisTabel, transaksiRows, itemRows)
    .filter((r) => r.pengadaanId === pengadaanId);
}


/* ---------------- Pengaturan Profil (Zan, 17 Des 2026) ----------------
   Semua aksi profil hanya menyentuh akun dari sesi yang login;
   client tidak pernah mengirim id/email target. */

function labelPerangkat(userAgent) {
  const ua = String(userAgent || "");
  if (!ua) return "Perangkat tidak tercatat";
  const os = /Android/i.test(ua) ? "Android"
    : /iPhone/i.test(ua) ? "iPhone"
    : /iPad/i.test(ua) ? "iPad"
    : /Windows/i.test(ua) ? "Windows"
    : /Macintosh|Mac OS/i.test(ua) ? "Mac"
    : /Linux/i.test(ua) ? "Linux" : "Perangkat lain";
  const browser = /Edg\//i.test(ua) ? "Edge"
    : /OPR\/|Opera/i.test(ua) ? "Opera"
    : /Firefox\//i.test(ua) ? "Firefox"
    : /Chrome\//i.test(ua) ? "Chrome"
    : /Safari\//i.test(ua) ? "Safari" : "";
  return browser ? `${os} · ${browser}` : os;
}

async function barisPenggunaSaya(me) {
  const rows = await db(`users?id=eq.${me.id}&select=*&limit=1`);
  const u = rows?.[0];
  if (!u) throw new UserError("Sesi berakhir, silakan masuk lagi", 401);
  return u;
}

async function verifikasiPasswordSaya(me, password) {
  const u = await barisPenggunaSaya(me);
  const hash = await hashPassword(password, u.salt || "00".repeat(16));
  if (!samaKonstan(hash, u.password_hash)) {
    throw new UserError("Password saat ini salah", 400);
  }
  return u;
}

async function hashSesiSaatIni(event) {
  const token = parseCookies(event)[COOKIE_SESI];
  return token ? sha256Hex(token) : "";
}

/* Keluarkan semua sesi lain akun ini; sesi saat ini tetap masuk. */
async function hapusSesiLain(me, event) {
  const hash = await hashSesiSaatIni(event);
  const terhapus = await db(
    `sessions?email=eq.${q(me.email)}&token_hash=neq.${q(hash)}`,
    { method: "DELETE", headers: { prefer: "return=representation" } },
  ).catch(() => []);
  return Array.isArray(terhapus) ? terhapus.length : 0;
}

/* ---------------- Aksi ---------------- */

/* ---------------- Audit log (Zan, 17 Des 2026) ----------------
   Siapa edit apa kapan: setiap aksi tambah/ubah/hapus data penting
   dicatat server-side ke tabel audit_log (migrasi 202612170004)
   sesudah aksi berhasil. Pencatatan TIDAK boleh menggagalkan aksi
   pengguna: tabel belum ada (migrasi belum jalan) atau insert gagal
   = dilewati + dicatat di log server. Password/hash/token/foto
   base64 tidak pernah masuk ringkasan/perubahan. */
const AUDIT_AKSI = {
  createAsset: ["Tambah", "Aset", "assets"], updateAsset: ["Ubah", "Aset", "assets"],
  jualAsset: ["Jual", "Aset", "assets"], batalJualAsset: ["Batal Jual", "Aset", "assets"],
  deleteAsset: ["Hapus", "Aset", "assets"], deleteAssets: ["Hapus Massal", "Aset", "assets"],
  createKendaraan: ["Tambah", "Kendaraan", "kendaraan"], updateKendaraan: ["Ubah", "Kendaraan", "kendaraan"],
  deleteKendaraan: ["Hapus", "Kendaraan", "kendaraan"],
  createServis: ["Tambah", "Servis Kendaraan", "servis_kendaraan"], updateServis: ["Ubah", "Servis Kendaraan", "servis_kendaraan"],
  deleteServis: ["Hapus", "Servis Kendaraan", "servis_kendaraan"],
  addMaster: ["Tambah", "Data Master", "master_items"], updateMaster: ["Ubah", "Data Master", "master_items"],
  deleteMaster: ["Hapus", "Data Master", "master_items"],
  createStokGudang: ["Tambah", "Gudang", "stok_gudang"], updateStokGudang: ["Ubah", "Gudang", "stok_gudang"],
  deleteStokGudang: ["Hapus", "Gudang", "stok_gudang"],
  createStokBarang: ["Tambah", "Stok Barang", "stok_barang"], updateStokBarang: ["Ubah", "Stok Barang", "stok_barang"],
  deleteStokBarang: ["Hapus", "Stok Barang", "stok_barang"],
  createStokTransaksi: ["Tambah", "Transaksi Stok", "stok_transaksi"], updateStokTransaksi: ["Ubah", "Transaksi Stok", "stok_transaksi"],
  deleteStokTransaksi: ["Hapus", "Transaksi Stok", "stok_transaksi"],
  createPermintaan: ["Tambah", "Permintaan", "permintaan_barang"], createPermintaanMulti: ["Tambah", "Permintaan", "permintaan_barang"],
  updatePermintaan: ["Ubah", "Permintaan", "permintaan_barang"], deletePermintaan: ["Hapus", "Permintaan", "permintaan_barang"],
  createPengadaan: ["Tambah", "Pengadaan", "pengadaan"], updatePengadaan: ["Ubah", "Pengadaan", "pengadaan"],
  updateStatusPengadaan: ["Ubah Status", "Pengadaan", "pengadaan"], deletePengadaan: ["Hapus", "Pengadaan", "pengadaan"],
  uploadFotoTtdPengadaan: ["Upload Foto TTD", "Pengadaan", "pengadaan"], hapusFotoTtdPengadaan: ["Hapus Foto TTD", "Pengadaan", "pengadaan"],
  terimaBarangPengadaan: ["Barang Diterima", "Pengadaan", "pengadaan"],
  gabungPermintaanKePengadaan: ["Gabung ke Pengadaan", "Pengadaan", "pengadaan"],
  createPengguna: ["Tambah", "Pengguna", "users"], updatePengguna: ["Ubah", "Pengguna", "users"],
  resetPasswordPengguna: ["Reset Password", "Pengguna", "users"], setAktifPengguna: ["Ubah Status Aktif", "Pengguna", "users"],
  deletePengguna: ["Hapus", "Pengguna", "users"],
  updateProfil: ["Ubah Profil", "Pengguna", null], gantiEmail: ["Ganti Email", "Pengguna", null],
  gantiPassword: ["Ganti Password", "Pengguna", null],
};
const AUDIT_KUNCI_TERLARANG = /password|hash|salt|token|secret|base64|foto/i;
function auditBersihkan(nilai, kedalaman = 0) {
  if (nilai == null || typeof nilai === "number" || typeof nilai === "boolean") return nilai;
  if (typeof nilai === "string") return nilai.length > 160 ? `${nilai.slice(0, 160)}…` : nilai;
  if (Array.isArray(nilai)) {
    if (kedalaman >= 2) return `[${nilai.length} item]`;
    return nilai.slice(0, 20).map((v) => auditBersihkan(v, kedalaman + 1));
  }
  if (typeof nilai === "object") {
    if (kedalaman >= 2) return "[…]";
    const hasil = {};
    for (const [k, v] of Object.entries(nilai)) {
      if (AUDIT_KUNCI_TERLARANG.test(k)) continue;
      hasil[k] = auditBersihkan(v, kedalaman + 1);
    }
    return hasil;
  }
  return String(nilai);
}
function auditNamaEntitas(args, lama, result) {
  const kandidat = [
    args?.namaBarang, args?.nama, args?.nomorPolisi, args?.email, args?.emailBaru,
    lama?.nama_barang, lama?.nama, lama?.nomor_polisi, lama?.email, lama?.kode_aset, lama?.kode_barang, lama?.kode,
    result?.kode, result?.nama,
  ];
  const nama = kandidat.find((v) => typeof v === "string" && v.trim());
  if (nama) return nama.trim().slice(0, 160);
  if (Array.isArray(args?.items) && args.items.length) {
    return `${args.items.length} item: ${args.items.map((i) => i?.namaBarang).filter(Boolean).slice(0, 3).join(", ")}`.slice(0, 160);
  }
  if (Array.isArray(args?.ids)) return `${args.ids.length} aset`;
  return null;
}
async function auditAmbilLama(actionName, args) {
  const info = AUDIT_AKSI[actionName];
  if (!info || !info[2] || args?.id == null) return null;
  try {
    const rows = await db(`${info[2]}?id=eq.${q(args.id)}&select=*&limit=1`);
    return rows?.[0] ?? null;
  } catch {
    return null;
  }
}
async function catatAudit(event, actionName, args, lama, result) {
  const info = AUDIT_AKSI[actionName];
  if (!info) return;
  try {
    const me = await penggunaDariSesi(event).catch(() => null);
    if (!me) return;
    const [aksi, entitas] = info;
    const nama = auditNamaEntitas(args, lama, result);
    const entitasId = args?.id ?? result?.id ?? null;
    let ringkasan = `${aksi} ${entitas}${nama ? `: ${nama}` : ""}${entitasId != null ? ` (#${entitasId})` : ""}`;
    if (lama?.status && args?.status && lama.status !== args.status) {
      ringkasan += ` — status ${lama.status} → ${args.status}`;
    }
    if (lama?.role && args?.role && lama.role !== args.role) {
      ringkasan += ` — peran ${lama.role} → ${args.role}`;
    }
    const perubahan = {};
    if (lama) perubahan.sebelum = auditBersihkan(lama);
    const sesudah = auditBersihkan(args ?? {});
    delete sesudah.token;
    if (Object.keys(sesudah).length) perubahan.sesudah = sesudah;
    await db("audit_log", {
      method: "POST",
      body: {
        user_id: me.id ?? null, user_nama: me.nama, user_email: me.email, user_role: me.role,
        aksi, entitas, entitas_id: entitasId != null ? String(entitasId) : null,
        entitas_nama: nama, ringkasan: ringkasan.slice(0, 500), perubahan,
      },
      headers: { prefer: "return=minimal" },
    });
  } catch (e) {
    console.error("Audit log gagal dicatat:", actionName, e?.message || e);
  }
}

const actions = {
  async register(ctx, args) {
    /* Registrasi digerbang env (Zan, 11 Des 2026): endpoint menolak
       dengan 403 bila env ALLOW_REGISTRATION bukan "true" (diubah
       parent di Vercel + redeploy). Dibuka lagi sementara 20:08 WIB
       supaya Pak Yudha (owner) bisa daftar sendiri, lalu ditutup lagi.
       KEAMANAN: akun hasil daftar sendiri SELALU WAKIL_DIVISI dengan
       divisi kosong — tidak melihat data apa pun sampai Super Admin
       mengubah perannya di Kelola Pengguna. Role tidak pernah diambil
       dari input client dan tidak otomatis berdasarkan nama. */
    if (!ALLOW_REGISTRATION) {
      throw new UserError("Pendaftaran akun ditutup. Hubungi GA untuk dibuatkan akun.", 403);
    }
    await cekRateLimit(args.email, ctx.ipHash);
    const existing = await db(`users?email=eq.${q(args.email)}&select=id&limit=1`);
    if (existing && existing.length > 0) {
      await catatPercobaan(args.email, ctx.ipHash, false);
      return { result: { ok: false, nama: "", pesan: "Email itu sudah terdaftar, coba masuk atau pakai email lain", token: "" } };
    }
    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    const passwordHash = await hashPassword(args.password, salt);
    try {
      await db("users", {
        method: "POST",
        body: { nama: args.nama, email: args.email, password_hash: passwordHash, salt, role: "WAKIL_DIVISI", divisi: null },
        headers: { prefer: "return=minimal" },
      });
    } catch (e) {
      if (e.status === 409) {
        return { result: { ok: false, nama: "", pesan: "Email itu sudah terdaftar, coba masuk atau pakai email lain", token: "" } };
      }
      throw e;
    }
    const cookie = await buatSesi(args.email, args.nama, ctx.event);
    return {
      result: { ok: true, nama: args.nama, pesan: "Akun berhasil dibuat", token: "cookie-session" },
      headers: { "set-cookie": cookie },
    };
  },

  async login(ctx, args) {
    const email = args.email;
    /* Cek rate-limit + ambil pengguna paralel (latency, Zan 11 Des
       2026); rate-limit tetap ditegakkan sebelum hash/sesi dibuat.
       select=* supaya tetap jalan bila kolom aktif belum ada
       (migrasi 202612110001 belum dijalankan). */
    const [, rows] = await Promise.all([
      cekRateLimit(email, ctx.ipHash),
      db(`users?email=eq.${q(email)}&select=*&limit=1`),
    ]);
    const user = rows?.[0];
    /* Tetap hash walau user tidak ada, supaya waktu respons tidak
       membocorkan email mana yang terdaftar. */
    const hash = await hashPassword(args.password, user?.salt || "00".repeat(16));
    if (!user || !samaKonstan(hash, user.password_hash)) {
      await catatPercobaan(email, ctx.ipHash, false);
      return { result: { ok: false, nama: "", pesan: "Email atau password salah", token: "" } };
    }
    /* Akun yang dinonaktifkan HRGA tidak bisa masuk (Kelola Pengguna). */
    if (user.aktif === false) {
      await catatPercobaan(email, ctx.ipHash, false);
      return { result: { ok: false, nama: "", pesan: "Akun ini sudah dinonaktifkan, hubungi GA", token: "" } };
    }
    const [, cookie] = await Promise.all([
      catatPercobaan(email, ctx.ipHash, true),
      buatSesi(email, user.nama, ctx.event),
    ]);
    return {
      result: { ok: true, nama: user.nama, pesan: "Login berhasil", token: "cookie-session" },
      headers: { "set-cookie": cookie },
    };
  },

  /* Ping aktivitas dari client saat pengguna berinteraksi (klik/ketik/
     sentuh/scroll, ter-throttle di client) dan saat menekan "Tetap
     masuk" di peringatan idle: pengguna yang aktif mengisi form tanpa
     request API lain tidak boleh dianggap idle oleh server. */
  async sentuhSesi(ctx) {
    await penggunaDariSesi(ctx.event);
    return { result: { ok: true } };
  },

  async logout(ctx) {
    const token = parseCookies(ctx.event)[COOKIE_SESI];
    if (token) {
      await db(`sessions?token_hash=eq.${q(await sha256Hex(token))}`, { method: "DELETE" }).catch(() => {});
    }
    return {
      result: { ok: true },
      headers: { "set-cookie": `${COOKIE_SESI}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax` },
    };
  },


  async getProfil(ctx) {
    const me = await penggunaDariSesi(ctx.event);
    const hash = await hashSesiSaatIni(ctx.event);
    const rows = await db(`sessions?email=eq.${q(me.email)}&select=*&order=created_at.desc`);
    const sesi = (rows || [])
      .filter((r) => new Date(r.expires_at).getTime() > Date.now())
      .map((r) => ({
        id: r.id,
        perangkat: labelPerangkat(r.user_agent),
        ip: r.ip_address ?? null,
        dibuat: r.created_at ?? null,
        terakhirOnline: r.last_seen_at ?? r.created_at ?? null,
        saatIni: r.token_hash === hash,
      }))
      .sort((a, b) => Number(b.saatIni) - Number(a.saatIni));
    return {
      result: {
        profil: {
          id: me.id, nama: me.nama, email: me.email, role: me.role,
          divisi: me.divisi, fotoUrl: await fotoSignedUrl(me.fotoKey),
        },
        sesi,
      },
    };
  },

  async updateProfil(ctx, args) {
    const me = await penggunaDariSesi(ctx.event);
    const patch = { nama: args.nama };
    let fotoKeyBaru = null;
    if (args.foto) {
      if (!["image/png", "image/jpeg"].includes(args.foto.mimeType)) {
        throw new UserError("Foto profil harus berformat PNG atau JPG/JPEG", 400);
      }
      const bytes = Buffer.from(args.foto.dataBase64, "base64");
      if (bytes.length === 0 || bytes.length > 2 * 1024 * 1024) {
        throw new UserError("Ukuran foto profil maksimal 2 MB", 400);
      }
      if (!cekMagicBytes(bytes, args.foto.mimeType)) {
        throw new UserError("File foto tidak valid", 400);
      }
      fotoKeyBaru = await saveFoto(args.foto);
      patch.foto_key = fotoKeyBaru;
    } else if (args.hapusFoto) {
      patch.foto_key = null;
    }
    try {
      await db(`users?id=eq.${me.id}`, {
        method: "PATCH", body: patch, headers: { prefer: "return=minimal" },
      });
    } catch (e) {
      if (fotoKeyBaru) await hapusFotoStorage(fotoKeyBaru);
      if ("foto_key" in patch) {
        throw new UserError("Migrasi foto profil (202612170003) belum dijalankan di Supabase", 400);
      }
      throw e;
    }
    if (("foto_key" in patch) && me.fotoKey && me.fotoKey !== patch.foto_key) {
      await hapusFotoStorage(me.fotoKey);
    }
    await db(`sessions?email=eq.${q(me.email)}`, {
      method: "PATCH", body: { nama: args.nama }, headers: { prefer: "return=minimal" },
    }).catch(() => {});
    const fotoKey = "foto_key" in patch ? patch.foto_key : me.fotoKey;
    return { result: { ok: true, nama: args.nama, fotoUrl: await fotoSignedUrl(fotoKey) } };
  },

  async gantiEmail(ctx, args) {
    const me = await penggunaDariSesi(ctx.event);
    await verifikasiPasswordSaya(me, args.password);
    if (args.emailBaru === me.email) {
      throw new UserError("Email baru sama dengan email saat ini", 400);
    }
    const ada = await db(`users?email=eq.${q(args.emailBaru)}&select=id&limit=1`);
    if (ada && ada.length > 0) {
      throw new UserError("Email itu sudah dipakai akun lain", 409);
    }
    try {
      await db(`users?id=eq.${me.id}`, {
        method: "PATCH", body: { email: args.emailBaru }, headers: { prefer: "return=minimal" },
      });
    } catch (e) {
      if (e.status === 409) throw new UserError("Email itu sudah dipakai akun lain", 409);
      throw e;
    }
    /* Sesi mengikuti email baru supaya tidak terkunci keluar. */
    await db(`sessions?email=eq.${q(me.email)}`, {
      method: "PATCH", body: { email: args.emailBaru }, headers: { prefer: "return=minimal" },
    });
    return { result: { ok: true, email: args.emailBaru } };
  },

  async gantiPassword(ctx, args) {
    const me = await penggunaDariSesi(ctx.event);
    await verifikasiPasswordSaya(me, args.passwordLama);
    if (args.passwordBaru === args.passwordLama) {
      throw new UserError("Password baru tidak boleh sama dengan password lama", 400);
    }
    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    const passwordHash = await hashPassword(args.passwordBaru, salt);
    await db(`users?id=eq.${me.id}`, {
      method: "PATCH",
      body: { password_hash: passwordHash, salt },
      headers: { prefer: "return=minimal" },
    });
    const sesiLainKeluar = await hapusSesiLain(me, ctx.event);
    return { result: { ok: true, sesiLainKeluar } };
  },

  async logoutSemuaSesiLain(ctx) {
    const me = await penggunaDariSesi(ctx.event);
    const keluar = await hapusSesiLain(me, ctx.event);
    return { result: { ok: true, keluar } };
  },

  async getData(ctx) {
    /* ensureMaster paralel dengan cek sesi (tidak saling tergantung;
       ter-cache 60 detik per instance). */
    const [me] = await Promise.all([penggunaDariSesi(ctx.event), ensureMaster()]);
    /* Wakil divisi hanya boleh melihat permintaan divisinya + katalog
       barang (untuk picker): tabel lain TIDAK di-query sama sekali
       (latency + penegakan di server, Zan 11 Des 2026) — sebelumnya
       semua tabel diambil lalu dibuang. Permintaan disaring divisi
       langsung di query. */
    if (me.role === "WAKIL_DIVISI") {
      /* Wakil tanpa divisi = akun daftar sendiri yang belum diaktifkan
         Super Admin (Zan, 11 Des 2026): payload kosong total — katalog
         pun tidak dikirim — sampai perannya diubah di Kelola Pengguna. */
      const [barangRows, permintaanRows, userRows] = me.divisi
        ? await Promise.all([
            dbAman("stok_barang?select=*&order=nama_barang.asc"),
            dbAman(`permintaan_barang?divisi=eq.${q(me.divisi)}&select=*&order=tanggal.desc,id.desc`),
            db("users?select=id,nama"),
          ])
        : [[], [], []];
      const namaById = new Map((userRows || []).map((u) => [u.id, u.nama]));
      return {
        result: {
          pengguna: { id: me.id, nama: me.nama, email: me.email, role: me.role, divisi: me.divisi, fotoUrl: await fotoSignedUrl(me.fotoKey) },
          namaHrga: null,
          masters: [],
          assets: [],
          kendaraan: [],
          servis: [],
          gudang: [],
          stokBarang: (barangRows || []).map((r) => mapStokBarang(r, true)),
          stokTransaksi: [],
          permintaan: (permintaanRows || []).map((r) => mapPermintaan(r, namaById, true)),
          pengadaan: [],
          stats: { totalUnit: 0, totalHargaBeli: 0, totalHargaPasar: 0, jumlahDivisi: 0, kondisiBaik: 0, kondisiRusak: 0, berfoto: 0, terjual: 0, totalHargaJual: 0, rusakSiapJual: 0, jumlahKendaraan: 0 },
        },
      };
    }
    /* Semua query tabel paralel dalam satu gelombang. Nama pengaju +
       nama HRGA diturunkan dari satu query users yang sama (sebelumnya
       namaHrga() query terpisah sesudahnya). Signed URL semua foto
       (aset + form pengadaan) diambil batch dalam satu request. */
    const [masters, rows, kendaraanRows, servisRows, gudangRows, barangRows, transaksiRows, permintaanRows, pengadaanRows, pengadaanItemRows, penerimaanRows, userRows] = await Promise.all([
      db("master_items?select=*&order=category.asc,name.asc"),
      db("assets?select=*&order=id.desc"),
      db("kendaraan?select=*&order=nomor_polisi.asc"),
      db("servis_kendaraan?select=*&order=tanggal.desc,id.desc"),
      /* dbAman: tabel Stok baru ada setelah migrasi 202612100003 jalan. */
      dbAman("stok_gudang?select=*&order=nama.asc"),
      dbAman("stok_barang?select=*&order=nama_barang.asc"),
      dbAman("stok_transaksi?select=*&order=tanggal.desc,id.desc"),
      dbAman("permintaan_barang?select=*&order=tanggal.desc,id.desc"),
      dbAman("pengadaan?select=*&order=tanggal_pengajuan.desc,id.desc"),
      dbAman("pengadaan_item?select=*&order=id.asc"),
      /* dbAman: tabel penerimaan baru ada setelah migrasi 202612170001;
         sebelum itu riwayat dibaca dari tanda di transaksi MASUK. */
      dbAman("pengadaan_penerimaan?select=*&order=tanggal.asc,id.asc"),
      db("users?select=id,nama,role,aktif&order=id.asc"),
    ]);
    const namaById = new Map((userRows || []).map((u) => [u.id, u.nama]));
    const list = rows || [];
    const itemRowsByPengadaan = new Map();
    for (const it of pengadaanItemRows || []) {
      if (!itemRowsByPengadaan.has(it.pengadaan_id)) itemRowsByPengadaan.set(it.pengadaan_id, []);
      itemRowsByPengadaan.get(it.pengadaan_id).push(it);
    }
    const penerimaanByPengadaan = new Map();
    for (const rec of gabungPenerimaan(penerimaanRows, transaksiRows, pengadaanItemRows)) {
      if (!penerimaanByPengadaan.has(rec.pengadaanId)) penerimaanByPengadaan.set(rec.pengadaanId, []);
      penerimaanByPengadaan.get(rec.pengadaanId).push(rec);
    }
    /* Nama HRGA untuk default kolom pemohon pengadaan (Zan, 11 Des
       2026): akun ADMIN aktif id terkecil, sama seperti namaHrga(). */
    const namaHrgaValue =
      (userRows || []).find((u) => (u.role ?? "ADMIN") === "ADMIN" && u.aktif !== false)?.nama ?? null;
    const fotoUrls = await fotoSignedUrls([
      ...list.map((r) => r.foto_key),
      ...(pengadaanRows || []).map((p) => p.foto_ttd_key),
    ]);
    return {
      result: {
        pengguna: { id: me.id, nama: me.nama, email: me.email, role: me.role, divisi: me.divisi, fotoUrl: await fotoSignedUrl(me.fotoKey) },
        namaHrga: namaHrgaValue,
        masters: (masters || []).map((m) => ({
          id: m.id,
          category: m.category,
          name: m.name,
          code: m.code,
          extra: m.extra,
          harga: m.harga == null ? null : Number(m.harga),
        })),
        assets: list.map((r) => mapAsset(r, fotoUrls.get(r.foto_key) ?? null)),
        kendaraan: (kendaraanRows || []).map(mapKendaraan),
        servis: (servisRows || []).map(mapServis),
        gudang: (gudangRows || []).map(mapStokGudang),
        stokBarang: (barangRows || []).map((r) => mapStokBarang(r, false)),
        stokTransaksi: (transaksiRows || []).map(mapStokTransaksi),
        permintaan: (permintaanRows || []).map((r) => mapPermintaan(r, namaById, false)),
        pengadaan: (pengadaanRows || []).map((p) =>
          mapPengadaan(p, itemRowsByPengadaan.get(p.id) || [], fotoUrls.get(p.foto_ttd_key) ?? null, penerimaanByPengadaan.get(p.id) || [])),
        stats: {
          totalUnit: list.length,
          totalHargaBeli: list.reduce((s, r) => s + Number(r.harga_beli), 0),
          totalHargaPasar: list.reduce((s, r) => s + Number(r.harga_pasar ?? 0), 0),
          jumlahDivisi: new Set(list.map((r) => r.divisi)).size,
          kondisiBaik: list.filter((r) => (r.keterangan || "").toUpperCase() === "BAIK").length,
          kondisiRusak: list.filter((r) => (r.keterangan || "").toUpperCase().includes("RUSAK")).length,
          berfoto: list.filter((r) => r.foto_key).length,
          terjual: list.filter((r) => r.status === "TERJUAL").length,
          totalHargaJual: list.reduce((s, r) => s + Number(r.harga_jual ?? 0), 0),
          rusakSiapJual: list.filter((r) => (r.keterangan || "").toUpperCase().includes("RUSAK") && r.status !== "TERJUAL").length,
          jumlahKendaraan: (kendaraanRows || []).length,
        },
      },
    };
  },

  async createAsset(ctx, args) {
    await requireAdmin(ctx.event);
    /* Foto, kode divisi, dan ensureMaster paralel; kode semua unit
       dicek bentrok dalam satu query lalu di-insert SEKALIGUS
       (latency, Zan 11 Des 2026) — sebelumnya 3 round-trip berurutan
       per unit. Insert massal PostgREST bersifat atomik: semua unit
       masuk atau tidak sama sekali. */
    const [fotoKey, kodeDivisi] = await Promise.all([
      saveFoto(args.foto),
      kodeDivisiDari(args.divisi),
      ensureMaster(),
    ]);
    try {
      const kodes = [];
      for (let attempt = 0; attempt < 20 && kodes.length < args.jumlah; attempt++) {
        const kandidat = [];
        while (kandidat.length < args.jumlah - kodes.length) {
          const kode = buatKodeAcak(kodeDivisi);
          if (!kodes.includes(kode) && !kandidat.includes(kode)) kandidat.push(kode);
        }
        const bentrok = await db(`assets?kode=in.(${kandidat.join(",")})&select=kode`);
        const terpakai = new Set((bentrok || []).map((r) => r.kode));
        kodes.push(...kandidat.filter((k) => !terpakai.has(k)));
      }
      if (kodes.length < args.jumlah) throw new Error("Gagal membuat kode aset unik");
      await db("assets", {
        method: "POST",
        body: kodes.map((kode) => assetRow(args, { kode, foto_key: fotoKey })),
        headers: { prefer: "return=minimal" },
      });
      return { result: { kodes } };
    } catch (e) {
      await hapusFotoStorage(fotoKey);
      throw e;
    }
  },

  async updateAsset(ctx, args) {
    await requireAdmin(ctx.event);
    const lama = await ambilAset(args.id);
    if (!lama) throw new UserError("Aset tidak ditemukan", 404);
    const fotoKey = await saveFoto(args.foto);
    const patch = assetRow(args, { updated_at: new Date().toISOString() });
    if (fotoKey) patch.foto_key = fotoKey;
    else if (args.hapusFoto) patch.foto_key = null;
    await db(`assets?id=eq.${args.id}`, {
      method: "PATCH",
      body: patch,
      headers: { prefer: "return=minimal" },
    });
    if ((fotoKey || args.hapusFoto) && lama.foto_key && lama.foto_key !== fotoKey) {
      await hapusFotoStorage(lama.foto_key);
    }
    return { result: { ok: true } };
  },

  async jualAsset(ctx, args) {
    await requireAdmin(ctx.event);
    const aset = await ambilAset(args.id);
    if (!aset) throw new UserError("Aset tidak ditemukan", 404);
    if (aset.status === "TERJUAL") throw new UserError("Aset ini sudah terjual");
    if (!(aset.keterangan || "").toUpperCase().includes("RUSAK")) {
      throw new UserError("Hanya aset berkondisi rusak yang bisa dijual");
    }
    await db(`assets?id=eq.${args.id}`, {
      method: "PATCH",
      body: {
        status: "TERJUAL",
        harga_jual: args.hargaJual,
        tanggal_jual: args.tanggalJual,
        pembeli: args.pembeli || null,
        updated_at: new Date().toISOString(),
      },
      headers: { prefer: "return=minimal" },
    });
    return { result: { ok: true } };
  },

  async batalJualAsset(ctx, args) {
    await requireAdmin(ctx.event);
    const aset = await ambilAset(args.id);
    if (!aset) throw new UserError("Aset tidak ditemukan", 404);
    if (aset.status !== "TERJUAL") throw new UserError("Aset ini belum terjual");
    await db(`assets?id=eq.${args.id}`, {
      method: "PATCH",
      body: {
        status: "DI LOKASI",
        harga_jual: null,
        tanggal_jual: null,
        pembeli: null,
        updated_at: new Date().toISOString(),
      },
      headers: { prefer: "return=minimal" },
    });
    return { result: { ok: true } };
  },

  async deleteAsset(ctx, args) {
    await requireAdmin(ctx.event);
    const aset = await ambilAset(args.id);
    await db(`assets?id=eq.${args.id}`, { method: "DELETE" });
    if (aset?.foto_key) await hapusFotoStorage(aset.foto_key);
    return { result: { ok: true } };
  },

  async deleteAssets(ctx, args) {
    await requireAdmin(ctx.event);
    const ids = [...new Set(args.ids)];
    const rows = await db(`assets?id=in.(${ids.join(",")})&select=id,foto_key`);
    const existing = rows || [];
    if (existing.length > 0) {
      await db(`assets?id=in.(${existing.map((r) => r.id).join(",")})`, { method: "DELETE" });
      await Promise.all(existing.map((r) => hapusFotoStorage(r.foto_key)));
    }
    return { result: { dihapus: existing.length } };
  },

  async createKendaraan(ctx, args) {
    await requireAdmin(ctx.event);
    const dup = await db(`kendaraan?nomor_polisi=eq.${q(args.nomorPolisi)}&select=id&limit=1`);
    if (dup && dup.length > 0) throw new UserError(`Nomor polisi ${args.nomorPolisi} sudah terdaftar`);
    const inserted = await db("kendaraan", {
      method: "POST",
      body: kendaraanRow(args),
      headers: { prefer: "return=representation" },
    });
    return { result: { id: inserted?.[0]?.id ?? 0 } };
  },

  async updateKendaraan(ctx, args) {
    await requireAdmin(ctx.event);
    const dup = await db(`kendaraan?nomor_polisi=eq.${q(args.nomorPolisi)}&select=id`);
    if ((dup || []).some((d) => d.id !== args.id)) {
      throw new UserError(`Nomor polisi ${args.nomorPolisi} sudah terdaftar`);
    }
    await db(`kendaraan?id=eq.${args.id}`, {
      method: "PATCH",
      body: { ...kendaraanRow(args), updated_at: new Date().toISOString() },
      headers: { prefer: "return=minimal" },
    });
    return { result: { ok: true } };
  },

  async deleteKendaraan(ctx, args) {
    await requireAdmin(ctx.event);
    await db(`kendaraan?id=eq.${args.id}`, { method: "DELETE" });
    return { result: { ok: true } };
  },

  async listServis(ctx, args) {
    await requireAdmin(ctx.event);
    let query = "servis_kendaraan?select=*";
    if (args.divisi) query += `&divisi=eq.${q(args.divisi)}`;
    if (args.nomorPolisi) query += `&nomor_polisi=eq.${q(args.nomorPolisi)}`;
    if (args.dari) query += `&tanggal=gte.${args.dari}`;
    if (args.sampai) query += `&tanggal=lte.${args.sampai}`;
    const cari = args.cari?.trim();
    if (cari) {
      const t = q(cari);
      query += `&or=(jenis_service.ilike.*${t}*,item.ilike.*${t}*,nomor_polisi.ilike.*${t}*,remark.ilike.*${t}*)`;
    }
    query += "&order=tanggal.desc,id.desc";
    const rows = await db(query);
    return { result: { servis: (rows || []).map(mapServis) } };
  },

  async createServis(ctx, args) {
    await requireAdmin(ctx.event);
    const kendaraanId = args.kendaraanId ?? (await kendaraanIdDariPlat(args.nomorPolisi));
    const inserted = await db("servis_kendaraan", {
      method: "POST",
      body: { ...servisRow(args), kendaraan_id: kendaraanId },
      headers: { prefer: "return=representation" },
    });
    return { result: { id: inserted?.[0]?.id ?? 0 } };
  },

  async updateServis(ctx, args) {
    await requireAdmin(ctx.event);
    const kendaraanId = args.kendaraanId ?? (await kendaraanIdDariPlat(args.nomorPolisi));
    await db(`servis_kendaraan?id=eq.${args.id}`, {
      method: "PATCH",
      body: { ...servisRow(args), kendaraan_id: kendaraanId },
      headers: { prefer: "return=minimal" },
    });
    return { result: { ok: true } };
  },

  async deleteServis(ctx, args) {
    await requireAdmin(ctx.event);
    await db(`servis_kendaraan?id=eq.${args.id}`, { method: "DELETE" });
    return { result: { ok: true } };
  },

  async addMaster(ctx, args) {
    await requireAdmin(ctx.event);
    const dup = await db(`master_items?category=eq.${q(args.category)}&select=name`);
    if ((dup || []).some((d) => d.name.toLowerCase() === args.name.toLowerCase())) {
      throw new UserError(`"${args.name}" sudah ada di data master`);
    }
    const inserted = await db("master_items", {
      method: "POST",
      body: {
        category: args.category,
        name: args.name,
        code: args.code ? args.code.toUpperCase() : null,
        extra: args.extra || null,
        harga: args.harga ?? null,
      },
      headers: { prefer: "return=representation" },
    });
    return { result: { id: inserted?.[0]?.id ?? 0 } };
  },

  async updateMaster(ctx, args) {
    await requireAdmin(ctx.event);
    const lamaRows = await db(`master_items?id=eq.${args.id}&select=*&limit=1`);
    const lama = lamaRows?.[0];
    if (!lama) throw new UserError("Data master tidak ditemukan", 404);

    const namaBaru = args.name;
    const extraBaru = args.extra || null;
    const hargaBaru = args.harga ?? null;
    const namaBerubah = String(lama.name ?? "").trim() !== namaBaru;

    /* Tolak duplikat sebelum data mana pun disentuh, supaya kegagalan
       tidak meninggalkan cascade setengah jalan. */
    const seKategori = await db(
      `master_items?category=eq.${q(lama.category)}&select=id,name`,
    );
    if ((seKategori || []).some(
      (r) => r.id !== lama.id && kunciCascadeMaster(r.name) === kunciCascadeMaster(namaBaru),
    )) {
      throw new UserError(`"${namaBaru}" sudah ada di data master`);
    }

    /* Daftar cascade [tabel, jalankan]. Divisi di sini hanya sisi
       aset/kendaraan; divisi stok (permintaan/users/transaksi) adalah
       daftar lain dan sengaja tidak disentuh walau namanya tumpang
       tindih, mis. FFI. */
    const cascade = {};
    const pekerjaan = [];
    const tambahPekerjaan = (tabel, jalankan) => {
      cascade[tabel] = 0;
      pekerjaan.push([tabel, jalankan]);
    };

    if (lama.category === "jenis" && namaBerubah) {
      tambahPekerjaan("assets", () =>
        cascadeMasterPatch("assets", "jenis", lama.name, { jenis: namaBaru }));
      tambahPekerjaan("master_items", () =>
        cascadeMasterPatch(
          "master_items", "extra", lama.name, { extra: namaBaru },
          "&category=eq.nama_aset",
        ));
    } else if (lama.category === "nama_aset") {
      const patchAset = {};
      if (namaBerubah) patchAset.nama = namaBaru;
      /* Extra/harga dikosongkan hanya menghapus standar master;
         jenis/harga aset yang sudah ada dibiarkan, tidak di-null-kan. */
      if (extraBaru && String(lama.extra ?? "").trim() !== extraBaru) {
        patchAset.jenis = extraBaru;
      }
      if (hargaBaru != null && Number(lama.harga ?? NaN) !== hargaBaru) {
        patchAset.harga_beli = hargaBaru;
      }
      tambahPekerjaan("assets", async () =>
        Object.keys(patchAset).length
          ? cascadeMasterPatch("assets", "nama", lama.name, patchAset)
          : 0);
    } else if (lama.category === "divisi" && namaBerubah) {
      tambahPekerjaan("assets", () =>
        cascadeMasterPatch("assets", "divisi", lama.name, { divisi: namaBaru }));
      tambahPekerjaan("kendaraan", () =>
        cascadeMasterPatch("kendaraan", "divisi", lama.name, { divisi: namaBaru }));
      tambahPekerjaan("servis_kendaraan", () =>
        cascadeMasterPatch(
          "servis_kendaraan", "divisi", lama.name, { divisi: namaBaru },
        ));
    } else if (["lokasi", "ruangan", "pengguna"].includes(lama.category) && namaBerubah) {
      tambahPekerjaan("assets", () =>
        cascadeMasterPatch("assets", lama.category, lama.name, {
          [lama.category]: namaBaru,
        }));
    }

    /* Cascade dulu, master terakhir: bila berhenti di tengah, master
       masih bernilai lama sehingga edit yang sama bisa diulangi untuk
       menyelesaikan sisa baris. Kegagalan selalu dilempar sebagai
       error berisi ringkasan yang sudah berubah, bukan sukses diam. */
    for (const [tabel, jalankan] of pekerjaan) {
      try {
        cascade[tabel] = await jalankan();
      } catch {
        throw new UserError(
          `Cascade edit master ke ${tabel} gagal; data master belum diperbarui. ` +
          `Yang sudah ikut berubah: ${ringkasCascadeMaster(cascade)}. ` +
          "Ulangi edit yang sama untuk menyelesaikan sisanya.",
          500,
        );
      }
    }

    try {
      await db(`master_items?id=eq.${args.id}`, {
        method: "PATCH",
        body: {
          name: namaBaru,
          code: args.code ? args.code.toUpperCase() : null,
          extra: extraBaru,
          harga: hargaBaru,
        },
        headers: { prefer: "return=minimal" },
      });
    } catch {
      throw new UserError(
        "Data yang memakai master sudah ikut berubah " +
        `(${ringkasCascadeMaster(cascade)}), tetapi data master gagal diperbarui. ` +
        "Ulangi edit yang sama.",
        500,
      );
    }
    return { result: { ok: true, cascade } };
  },

  async deleteMaster(ctx, args) {
    await requireAdmin(ctx.event);
    await db(`master_items?id=eq.${args.id}`, { method: "DELETE" });
    return { result: { ok: true } };
  },

  /* ---------------- Manajemen Stok (Zan, 10 Des 2026) ---------------- */

  async createStokGudang(ctx, args) {
    await requireAdmin(ctx.event);
    const dup = await db(`stok_gudang?kode=eq.${q(args.kode)}&select=id&limit=1`);
    if (dup && dup.length > 0) throw new UserError(`Kode gudang ${args.kode} sudah terdaftar`);
    const inserted = await db("stok_gudang", {
      method: "POST",
      body: stokGudangRow(args),
      headers: { prefer: "return=representation" },
    });
    return { result: { id: inserted?.[0]?.id ?? 0 } };
  },

  async updateStokGudang(ctx, args) {
    await requireAdmin(ctx.event);
    /* Transaksi menunjuk gudang lewat gudang_id, bukan nama/kode,
       jadi rename gudang otomatis tampil mengikuti master. */
    const dup = await db(`stok_gudang?kode=eq.${q(args.kode)}&select=id`);
    if ((dup || []).some((d) => d.id !== args.id)) {
      throw new UserError(`Kode gudang ${args.kode} sudah terdaftar`);
    }
    await db(`stok_gudang?id=eq.${args.id}`, {
      method: "PATCH",
      body: stokGudangRow(args),
      headers: { prefer: "return=minimal" },
    });
    return { result: { ok: true } };
  },

  async deleteStokGudang(ctx, args) {
    await requireAdmin(ctx.event);
    await db(`stok_gudang?id=eq.${args.id}`, { method: "DELETE" });
    return { result: { ok: true } };
  },

  async createStokBarang(ctx, args) {
    await requireAdmin(ctx.event);
    /* Kode di-generate server dari jenis yang dipilih (Zan, 11 Des 2026);
       kode kiriman client (bila ada) diabaikan. */
    const kode = await kodeBarangBerikutnya(args.jenisBarang);
    const dupNama = await db(`stok_barang?nama_barang=ilike.${q(args.namaBarang)}&select=id&limit=1`);
    if (dupNama && dupNama.length > 0) {
      throw new UserError(`Nama barang ${args.namaBarang} sudah terdaftar`);
    }
    const inserted = await db("stok_barang", {
      method: "POST",
      body: { ...stokBarangRow(args), kode_barang: kode },
      headers: { prefer: "return=representation" },
    });
    return { result: { id: inserted?.[0]?.id ?? 0, kodeBarang: kode } };
  },

  async updateStokBarang(ctx, args) {
    await requireAdmin(ctx.event);
    /* Jenis + kode DIKUNCI setelah dibuat (Zan, 11 Des 2026): edit hanya
       boleh mengubah nama/satuan/harga/stok/keterangan. Kode/jenis kiriman
       client diabaikan. Duplikat nama (case-insensitive) tetap ditolak.
       Rename TIDAK menulis ulang snapshot nama_barang di transaksi,
       permintaan, dan item pengadaan (riwayat dibiarkan apa adanya,
       Zan 11 Des 2026); katalog/picker membaca stok_barang langsung,
       dan nilai stok dihitung sisa x harga_satuan master saat tampil,
       jadi harga baru langsung memengaruhi nilai stok sekarang. */
    const dupNama = await db(`stok_barang?nama_barang=ilike.${q(args.namaBarang)}&select=id`);
    if ((dupNama || []).some((d) => d.id !== args.id)) {
      throw new UserError(`Nama barang ${args.namaBarang} sudah terdaftar`);
    }
    const { kode_barang: _kodeAbaikan, jenis_barang: _jenisAbaikan, ...patch } = stokBarangRow(args);
    await db(`stok_barang?id=eq.${args.id}`, {
      method: "PATCH",
      body: patch,
      headers: { prefer: "return=minimal" },
    });
    return { result: { ok: true } };
  },

  async deleteStokBarang(ctx, args) {
    await requireAdmin(ctx.event);
    /* Hapus katalog (Zan, 13 Des 2026): hanya barang yang BELUM pernah
       dipakai. FK riwayat memang ON DELETE SET NULL + snapshot nama,
       tapi barang berriwayat sengaja DIBLOKIR supaya tautan riwayat ke
       master tidak putus diam-diam. Cek barang_id DAN snapshot nama
       (baris lama/manual bisa barang_id NULL tapi namanya sama). */
    const rows = await db(`stok_barang?id=eq.${args.id}&select=id,nama_barang&limit=1`);
    const barang = rows?.[0];
    if (!barang) throw new UserError("Barang tidak ditemukan", 404);
    const polaNama = String(barang.nama_barang).replace(/[%_\\]/g, "\\$&");
    const sumberRiwayat = [
      ["stok_transaksi", "transaksi stok"],
      ["permintaan_barang", "permintaan divisi"],
      ["pengadaan_item", "pengadaan"],
    ];
    const terpakai = [];
    await Promise.all(sumberRiwayat.map(async ([tabel, label]) => {
      const [viaId, viaNama] = await Promise.all([
        db(`${tabel}?select=id&barang_id=eq.${args.id}&limit=1`),
        db(`${tabel}?select=id&nama_barang=ilike.${q(polaNama)}&limit=1`),
      ]);
      if ((viaId?.length ?? 0) > 0 || (viaNama?.length ?? 0) > 0) terpakai.push(label);
    }));
    if (terpakai.length > 0) {
      throw new UserError(
        `Barang ${barang.nama_barang} tidak bisa dihapus karena sudah dipakai di ${terpakai.join(", ")}. Riwayatnya harus tetap utuh; barang hanya bisa dihapus bila belum pernah dipakai.`,
        409,
      );
    }
    const terhapus = await db(`stok_barang?id=eq.${args.id}`, {
      method: "DELETE",
      headers: { prefer: "return=representation" },
    });
    if (!terhapus?.length) throw new UserError("Barang tidak ditemukan", 404);
    return { result: { ok: true } };
  },

  async createStokTransaksi(ctx, args) {
    await requireAdmin(ctx.event);
    if (args.jenis === "KELUAR" && !args.divisi?.trim()) {
      throw new UserError("Divisi wajib dipilih untuk barang KELUAR", 400);
    }
    const master = await validasiMasterTransaksi(args);
    const inserted = await db("stok_transaksi", {
      method: "POST",
      body: stokTransaksiRow({ ...args, barangId: master.id, namaBarang: master.nama }),
      headers: { prefer: "return=representation" },
    });
    return { result: { id: inserted?.[0]?.id ?? 0, barangId: master.id } };
  },

  async updateStokTransaksi(ctx, args) {
    await requireAdmin(ctx.event);
    if (args.jenis === "KELUAR" && !args.divisi?.trim()) {
      throw new UserError("Divisi wajib dipilih untuk barang KELUAR", 400);
    }
    const master = await validasiMasterTransaksi(args);
    await db(`stok_transaksi?id=eq.${args.id}`, {
      method: "PATCH",
      body: stokTransaksiRow({ ...args, barangId: master.id, namaBarang: master.nama }),
      headers: { prefer: "return=minimal" },
    });
    return { result: { ok: true, barangId: master.id } };
  },

  async deleteStokTransaksi(ctx, args) {
    await requireAdmin(ctx.event);
    await db(`stok_transaksi?id=eq.${args.id}`, { method: "DELETE" });
    return { result: { ok: true } };
  },

  async createPermintaan(ctx, args) {
    const me = await penggunaDariSesi(ctx.event);
    if (me.role === "WAKIL_DIVISI" && !me.divisi) {
      throw new UserError("Akun Anda belum diaktifkan. Hubungi admin untuk mengaktifkan akun Anda.", 403);
    }
    /* Status awal ditentukan SERVER dari sisa stok nyata (Zan, 17 Des
       2026): stok tidak cukup -> langsung DIAJUKAN (Stok Kosong);
       stok cukup -> MENUNGGU ANALISA. Status dari client diabaikan
       untuk SEMUA peran, termasuk admin: pemohon tidak boleh
       memasang status sendiri (bisa menyetujui permintaannya
       sendiri). Wakil divisi: divisi + pemohon dipaksa dari akunnya
       — input client diabaikan supaya wakil tidak bisa mengajukan
       atas nama divisi lain. user_id selalu tercatat. */
    const baris = permintaanRow(args);
    baris.status = statusAwalPermintaan(
      (await petaSisaStok()).sisa(baris.barang_id, baris.nama_barang),
      baris.jumlah,
    );
    if (me.role === "WAKIL_DIVISI") {
      baris.divisi = me.divisi;
      baris.pemohon = me.nama;
      /* Harga dari client diabaikan: katalog diisi server dari master,
         manual tersimpan 0 (wakil tidak melihat harga). */
      Object.assign(baris, await hargaPermintaanWakil(baris.barang_id, baris.jumlah));
    }
    baris.user_id = me.id;
    let inserted;
    try {
      inserted = await db("permintaan_barang", {
        method: "POST",
        body: baris,
        headers: { prefer: "return=representation" },
      });
    } catch (e) {
      /* Kolom user_id belum ada (migrasi 202612110001 belum dijalankan):
         simpan tanpa user_id supaya permintaan tetap tercatat. */
      const { user_id: _abaikan, ...tanpaUser } = baris;
      inserted = await db("permintaan_barang", {
        method: "POST",
        body: tanpaUser,
        headers: { prefer: "return=representation" },
      });
    }
    const id = inserted?.[0]?.id ?? 0;
    if (id) await sinkronKeluarPermintaan({ ...baris, id });
    return { result: { id } };
  },

  /* Satu pengajuan berisi N item dalam satu kali simpan (Zan, 11 Des
     2026): semua baris berbagi grup_id + tanggal/divisi/pemohon yang
     sama; status per item ditentukan sisa stok (Zan, 17 Des 2026):
     stok tidak cukup -> DIAJUKAN, stok cukup -> MENUNGGU ANALISA.
     Wakil
     divisi: divisi + pemohon dipaksa dari akunnya (seperti
     createPermintaan). Item manual yang dicentang "Simpan ke master"
     dibuatkan/ditautkan master dulu (kode otomatis dari jenisnya) —
     pola yang sama dengan createPengadaan. */
  async createPermintaanMulti(ctx, args) {
    const me = await penggunaDariSesi(ctx.event);
    if (me.role === "WAKIL_DIVISI" && !me.divisi) {
      throw new UserError("Akun Anda belum diaktifkan. Hubungi admin untuk mengaktifkan akun Anda.", 403);
    }
    const divisi = me.role === "WAKIL_DIVISI" ? me.divisi : titleCaseID(args.divisi);
    const pemohon = me.role === "WAKIL_DIVISI" ? me.nama : (args.pemohon ? titleCaseID(args.pemohon) : null);
    /* Status per item dari sisa stok nyata — args.status dari client
       diabaikan untuk semua peran (lihat createPermintaan). Item
       sejenis dalam satu pengajuan mengurangi sisa efektif item
       berikutnya, supaya dua item yang masing-masing "cukup" tapi
       jumlahnya melebihi stok tidak dua-duanya lolos analisa. */
    const petaStok = await petaSisaStok();
    const terpakai = new Map();
    const grupId = grupIdBaru();
    const baris = [];
    for (const it of args.items) {
      const isWakil = me.role === "WAKIL_DIVISI";
      /* Wakil + simpan ke master: harga master tersimpan 0 (wakil tidak
         mengisi harga; HRGA bisa mengubahnya di Data Master). Bila nama
         ternyata sudah ada di master, harga permintaan mengikuti harga
         master yang sudah tersimpan (diisi server di bawah). */
      const barangId = it.simpanKeMaster
        ? await masterIdUntukItem(isWakil ? { ...it, hargaSatuan: 0 } : it)
        : (it.barangId ?? null);
      const hargaWakil = isWakil ? await hargaPermintaanWakil(barangId, it.jumlah ?? null) : null;
      const kunciStok = barangId != null ? `id:${barangId}` : `nama:${String(it.namaBarang || "").trim().toLowerCase()}`;
      const sisaEfektif = petaStok.sisa(barangId, it.namaBarang) - (terpakai.get(kunciStok) ?? 0);
      const status = statusAwalPermintaan(sisaEfektif, it.jumlah ?? null);
      if (status === "MENUNGGU ANALISA") terpakai.set(kunciStok, (terpakai.get(kunciStok) ?? 0) + Number(it.jumlah ?? 0));
      baris.push({
        tanggal: args.tanggal,
        divisi,
        pemohon,
        barang_id: barangId,
        nama_barang: it.namaBarang,
        spesifikasi: it.spesifikasi || null,
        jumlah: it.jumlah ?? null,
        satuan: it.satuan || null,
        harga_satuan: hargaWakil ? hargaWakil.harga_satuan : (it.hargaSatuan ?? null),
        total: hargaWakil ? hargaWakil.total : (it.total ?? null),
        status,
        user_id: me.id,
        grup_id: grupId,
      });
    }
    let inserted;
    try {
      inserted = await db("permintaan_barang", {
        method: "POST",
        body: baris,
        headers: { prefer: "return=representation" },
      });
    } catch (e) {
      /* Kolom grup_id belum ada (migrasi 202612110004 belum dijalankan):
         simpan tanpa grup_id supaya pengajuan tetap tercatat (pola yang
         sama dengan fallback user_id di createPermintaan). */
      const tanpaGrup = baris.map(({ grup_id: _abaikan, ...r }) => r);
      inserted = await db("permintaan_barang", {
        method: "POST",
        body: tanpaGrup,
        headers: { prefer: "return=representation" },
      });
    }
    const daftar = inserted || [];
    for (let i = 0; i < daftar.length; i++) {
      await sinkronKeluarPermintaan({ ...baris[i], id: daftar[i].id });
    }
    return { result: { ids: daftar.map((r) => r.id).filter((x) => x), grupId } };
  },

  async updatePermintaan(ctx, args) {
    await requireAdmin(ctx.event);
    const lamaRows = await db(`permintaan_barang?id=eq.${args.id}&select=id,status,pengadaan_id,barang_id,nama_barang,jumlah&limit=1`);
    const lama = lamaRows?.[0];
    if (!lama) throw new UserError("Permintaan tidak ditemukan", 404);
    const baris = permintaanRow(args);
    if (lama.status === "DALAM PENGADAAN") {
      /* Sudah digabung ke pengadaan: isian boleh dikoreksi, tapi status
         tetap DALAM PENGADAAN dan tautan pengadaan_id tidak dilepas. */
      baris.status = "DALAM PENGADAAN";
    } else if (args.status === "DALAM PENGADAAN") {
      throw new UserError("Status Dalam Pengadaan hanya bisa diatur lewat Gabung ke Pengadaan");
    } else {
      /* Transisi status permintaan (Teh Rifa, 14 Des 2026) — hanya
         HRGA ke atas (requireAdmin di atas; Wakil 403):
           MENUNGGU ANALISA -> DISETUJUI (acc, stok ada, KELUAR otomatis)
                             | DIAJUKAN (acc, stok kosong/ditunda)
                             | DITOLAK (keputusan analisa HRGA)
           DIAJUKAN -> DISETUJUI (stok sudah tersedia) | DITOLAK
         Koreksi keputusan HRGA sendiri (DISETUJUI/DITOLAK -> keputusan
         lain) tetap boleh; kembali ke MENUNGGU ANALISA tidak boleh —
         item yang sudah dianalisa tidak jadi belum dianalisa lagi.
         Status tidak dikirim = status lama dipertahankan. */
      const statusBaru = args.status ?? lama.status;
      const boleh = {
        "MENUNGGU ANALISA": ["MENUNGGU ANALISA", "DISETUJUI", "DIAJUKAN", "DITOLAK"],
        DIAJUKAN: ["DIAJUKAN", "DISETUJUI", "DITOLAK"],
        DISETUJUI: ["DISETUJUI", "DIAJUKAN", "DITOLAK"],
        DITOLAK: ["DITOLAK", "DISETUJUI", "DIAJUKAN"],
      }[lama.status] || [lama.status];
      if (!boleh.includes(statusBaru)) {
        throw new UserError(`Status permintaan tidak bisa diubah dari ${lama.status} ke ${statusBaru}`);
      }
      /* Guard stok (Zan, 17 Des 2026): DISETUJUI hanya bila sisa stok
         nyata cukup untuk jumlah yang diminta — tombol Setujui
         disembunyikan di UI saat stok kosong, dan server menolak
         juga supaya tidak bisa diakali lewat API. Tolak tetap boleh
         kapan pun (analisa HRGA dari histori/warning). */
      const sisa = (await petaSisaStok(args.id)).sisa(baris.barang_id, baris.nama_barang);
      if (statusBaru === "DISETUJUI" && Number(baris.jumlah ?? 0) > sisa) {
        throw new UserError(`Stok ${baris.nama_barang} tidak cukup untuk disetujui: sisa stok ${sisa}, diminta ${baris.jumlah}. Item tetap Diajukan (Stok Kosong) menunggu pengadaan, atau ditolak dari hasil analisa.`);
      }
      /* Edit item yang belum diputuskan (MENUNGGU ANALISA/DIAJUKAN)
         dengan barang/jumlah berubah: status dihitung ulang dari
         stok saat ini. Item DITOLAK/DISETUJUI tidak dihidupkan
         kembali oleh edit biasa (status sama dipertahankan). */
      const berubahBarangJumlah =
        (baris.barang_id ?? null) !== (lama.barang_id ?? null) ||
        String(baris.nama_barang || "").trim().toLowerCase() !== String(lama.nama_barang || "").trim().toLowerCase() ||
        Number(baris.jumlah ?? 0) !== Number(lama.jumlah ?? 0);
      if (statusBaru === lama.status && berubahBarangJumlah && (lama.status === "MENUNGGU ANALISA" || lama.status === "DIAJUKAN")) {
        baris.status = statusAwalPermintaan(sisa, baris.jumlah);
      } else {
        baris.status = statusBaru;
      }
    }
    await db(`permintaan_barang?id=eq.${args.id}`, {
      method: "PATCH",
      body: baris,
      headers: { prefer: "return=minimal" },
    });
    await sinkronKeluarPermintaan({ ...baris, id: args.id });
    return { result: { ok: true } };
  },

  async deletePermintaan(ctx, args) {
    await requireAdmin(ctx.event);
    await db(`stok_transaksi?permintaan_id=eq.${args.id}`, { method: "DELETE" });
    await db(`permintaan_barang?id=eq.${args.id}`, { method: "DELETE" });
    return { result: { ok: true } };
  },

  async createPengadaan(ctx, args) {
    const me = await requireAdmin(ctx.event);
    /* Pemohon pengadaan SELALU HRGA (Zan, 11 Des 2026) — nama diambil
       dari akun ADMIN yang aktif (namaHrga), BUKAN dari akun yang login
       (mis. Fauzan Abdullah) atau isian client. Fallback bila tidak ada
       akun ADMIN aktif: isian client, lalu nama sesi. */
    const pemohon = (await namaHrga()) || args.pemohon?.trim() || me.nama;
    /* Pengajuan baru SELALU berstatus DIAJUKAN — status apa pun dari
       client diabaikan (Zan, 11 Des 2026 09:17 WIB). Tanpa ini client
       bisa membuat pengajuan langsung DISETUJUI, celah yang sama polanya
       dengan bug edit yang diperbaiki di updatePengadaan. Status hanya
       berubah lewat updateStatusPengadaan (DITOLAK manual)
       atau validasi foto form (DISETUJUI). */
    const inserted = await db("pengadaan", {
      method: "POST",
      body: { ...pengadaanRow(args), pemohon: titleCaseID(pemohon), status: "DIAJUKAN" },
      headers: { prefer: "return=representation" },
    });
    const id = inserted?.[0]?.id ?? 0;
    if (id && args.items.length > 0) {
      /* Item manual yang dicentang "Simpan ke master" dibuatkan/ditautkan
         master dulu (kode otomatis dari jenisnya); item dari picker sudah
         membawa barangId. */
      const items = [];
      for (const it of args.items) {
        const barangId = it.simpanKeMaster ? await masterIdUntukItem(it) : (it.barangId ?? null);
        items.push({ ...it, barangId });
      }
      await db("pengadaan_item", {
        method: "POST",
        body: items.map((it) => pengadaanItemRow(id, it)),
      });
    }
    return { result: { id } };
  },

  async updatePengadaan(ctx, args) {
    await requireAdmin(ctx.event);
    /* Edit TIDAK boleh mengubah status: pengajuan yang sudah DISETUJUI
       (atau status apa pun) harus tetap berstatus sama setelah diedit
       (Zan, 11 Des 2026). Status hanya berubah lewat updateStatusPengadaan
       (DITOLAK manual) atau validasi foto form (DISETUJUI).
       Form edit client memang tidak mengirim status, jadi tanpa ini
       pengadaanRow() selalu memaksa status kembali ke "DIAJUKAN". */
    const lama = await ambilPengadaan(args.id);
    if (!lama) throw new UserError("Pengajuan tidak ditemukan", 404);
    if ((await penerimaanPengadaan(args.id)).length > 0) {
      throw new UserError("Pengajuan yang barangnya sudah diterima tidak bisa diedit — riwayat penerimaan dan stok harus tetap utuh");
    }
    await db(`pengadaan?id=eq.${args.id}`, {
      method: "PATCH",
      body: { ...pengadaanRow(args), status: lama.status },
      headers: { prefer: "return=minimal" },
    });
    await db(`pengadaan_item?pengadaan_id=eq.${args.id}`, { method: "DELETE" });
    if (args.items.length > 0) {
      const items = [];
      for (const it of args.items) {
        const barangId = it.simpanKeMaster ? await masterIdUntukItem(it) : (it.barangId ?? null);
        items.push({ ...it, barangId });
      }
      await db("pengadaan_item", {
        method: "POST",
        body: items.map((it) => pengadaanItemRow(args.id, it)),
      });
    }
    return { result: { ok: true } };
  },

  async updateStatusPengadaan(ctx, args) {
    await requireAdmin(ctx.event);
    if (args.status === "DITOLAK" && (await penerimaanPengadaan(args.id)).length > 0) {
      throw new UserError("Pengajuan yang barangnya sudah diterima tidak bisa ditolak");
    }
    await db(`pengadaan?id=eq.${args.id}`, {
      method: "PATCH",
      body: { status: args.status },
      headers: { prefer: "return=minimal" },
    });
    return { result: { ok: true } };
  },

  /* Upload foto form bertanda tangan (Zan, 11 Des 2026): foto dianalisa
     server dengan Gemini Vision SEBELUM status berubah. Hanya foto yang
     lolos (benar form + ada tanda tangan Manager/Finance) yang mengubah
     status menjadi DISETUJUI — semua keputusan diambil di sini, bukan
     di client. Tanpa key Gemini, foto tersimpan sebagai MENUNGGU dan
     status TIDAK berubah (fallback aman). */
  async uploadFotoTtdPengadaan(ctx, args) {
    await requireAdmin(ctx.event);
    const lama = await ambilPengadaan(args.id);
    if (!lama) throw new UserError("Pengajuan tidak ditemukan", 404);
    if (lama.status === "DITOLAK") {
      throw new UserError("Pengajuan yang ditolak tidak bisa diunggah foto");
    }
    const fotoKey = await saveFoto(args.foto);
    try {
      const hasil = await validasiFotoTtd(args.foto.dataBase64, args.foto.mimeType);
      const patch = {
        foto_ttd_key: fotoKey,
        verifikasi_foto: hasil.keputusan,
        alasan_verifikasi: hasil.alasan,
      };
      let statusBaru = lama.status;
      if (hasil.keputusan === "VALID") {
        patch.status = "DISETUJUI";
        statusBaru = "DISETUJUI";
      }
      await db(`pengadaan?id=eq.${args.id}`, {
        method: "PATCH",
        body: patch,
        headers: { prefer: "return=minimal" },
      });
      if (lama.foto_ttd_key && lama.foto_ttd_key !== fotoKey) {
        await hapusFotoStorage(lama.foto_ttd_key);
      }
      return {
        result: {
          ok: true,
          status: statusBaru,
          verifikasiFoto: hasil.keputusan,
          alasanVerifikasi: hasil.alasan,
          fotoTtdUrl: await fotoSignedUrl(fotoKey),
        },
      };
    } catch (e) {
      /* PATCH gagal: hapus file yang baru diunggah supaya tidak yatim. */
      await hapusFotoStorage(fotoKey);
      throw e;
    }
  },

  /* Hapus foto form bertanda tangan. Status TIDAK diubah: foto yang
     dihapus setelah DISETUJUI tidak membatalkan persetujuan (keputusan
     Zan, 11 Des 2026). */
  async hapusFotoTtdPengadaan(ctx, args) {
    await requireAdmin(ctx.event);
    const lama = await ambilPengadaan(args.id);
    if (!lama) throw new UserError("Pengajuan tidak ditemukan", 404);
    await db(`pengadaan?id=eq.${args.id}`, {
      method: "PATCH",
      body: { foto_ttd_key: null, verifikasi_foto: null, alasan_verifikasi: null },
      headers: { prefer: "return=minimal" },
    });
    if (lama.foto_ttd_key) await hapusFotoStorage(lama.foto_ttd_key);
    return { result: { ok: true, status: lama.status } };
  },

  /* Penerimaan barang tiba di HO (Zan, 17 Des 2026): semi-otomatis.
     Hanya pengadaan DISETUJUI Finance; HRGA/Owner/Super Admin saja
     (requireAdmin menolak wakil). Qty per item divalidasi terhadap
     sisa belum diterima. Anti-dobel: kunciIdempoten yang sama
     (submit ulang/retry/dobel klik) mengembalikan hasil lama tanpa
     membuat transaksi MASUK kedua — ditegakkan unik di tabel
     pengadaan_penerimaan bila migrasi sudah jalan, dan cek tanda
     transaksi MASUK sebelum migrasi. Stok nambah lewat transaksi
     MASUK; permintaan Diajukan TIDAK otomatis disetujui. */
  async terimaBarangPengadaan(ctx, args) {
    const me = await requireAdmin(ctx.event);
    const pengadaanRows = await db(`pengadaan?id=eq.${args.id}&select=*&limit=1`);
    const pengadaan = pengadaanRows?.[0];
    if (!pengadaan) throw new UserError("Pengajuan tidak ditemukan", 404);
    if (pengadaan.status !== "DISETUJUI") {
      throw new UserError("Barang hanya bisa diterima untuk pengajuan yang sudah disetujui Manager/Finance");
    }
    const itemRows = await db(`pengadaan_item?pengadaan_id=eq.${args.id}&select=*&order=id.asc`);
    const itemById = new Map((itemRows || []).map((it) => [it.id, it]));
    const penerimaanLama = await penerimaanPengadaan(args.id);
    if (penerimaanLama.some((r) => r.kunciIdempoten === args.kunciIdempoten)) {
      return { result: { ok: true, duplikat: true, statusPenerimaan: statusPenerimaanDari(itemRows, penerimaanLama) } };
    }
    const diterimaPerItem = new Map();
    for (const r of penerimaanLama) {
      diterimaPerItem.set(r.pengadaanItemId, (diterimaPerItem.get(r.pengadaanItemId) ?? 0) + Number(r.qty ?? 0));
    }
    const rencana = [];
    const terlihat = new Set();
    for (const masuk of args.items) {
      const item = itemById.get(masuk.pengadaanItemId);
      if (!item) throw new UserError("Ada item yang bukan bagian pengajuan ini");
      if (terlihat.has(item.id)) throw new UserError(`Item ${item.nama_barang} dikirim dua kali`);
      terlihat.add(item.id);
      const qty = Number(masuk.qtyDiterima);
      const sisa = Number(item.qty ?? 0) - (diterimaPerItem.get(item.id) ?? 0);
      if (qty > sisa) {
        throw new UserError(`Qty diterima ${item.nama_barang} (${qty}) melebihi sisa belum diterima (${sisa})`);
      }
      if (qty > 0) rencana.push({ item, qty });
    }
    if (rencana.length === 0) {
      throw new UserError("Isi qty diterima minimal satu item");
    }
    /* Tabel penerimaan ada? Probe sekali: sebelum migrasi 202612170001
       jalan, query gagal dan penerimaan dicatat lewat tanda di
       transaksi MASUK saja (tetap persisten + terbaca getData). */
    const tabelAda = await db("pengadaan_penerimaan?select=id&limit=1").then(() => true).catch(() => false);
    let barisPenerimaan = [];
    if (tabelAda) {
      try {
        barisPenerimaan = await db("pengadaan_penerimaan", {
          method: "POST",
          body: rencana.map(({ item, qty }) => ({
            pengadaan_id: args.id,
            pengadaan_item_id: item.id,
            qty,
            tanggal: args.tanggalTerima,
            catatan: args.catatan || null,
            diterima_oleh: me.nama,
            kunci_idempoten: args.kunciIdempoten,
          })),
          headers: { prefer: "return=representation" },
        });
      } catch (e) {
        /* Bentrok kunci unik = submit yang sama sudah masuk duluan. */
        if (e.status === 409) {
          const kini = await penerimaanPengadaan(args.id);
          return { result: { ok: true, duplikat: true, statusPenerimaan: statusPenerimaanDari(itemRows, kini) } };
        }
        throw e;
      }
    }
    try {
      const [gudang, transaksiLama] = await Promise.all([
        db("stok_gudang?select=id&order=id.asc&limit=1"),
        db("stok_transaksi?jenis=eq.MASUK&select=barang_id,nama_barang,supplier,tanggal,id&order=tanggal.desc,id.desc"),
      ]);
      const supplierTerakhir = (item) => {
        const cocok = (transaksiLama || []).find((t) => t.supplier && (
          (item.barang_id != null && t.barang_id === item.barang_id) ||
          String(t.nama_barang || "").trim().toLowerCase() === String(item.nama_barang || "").trim().toLowerCase()
        ));
        return cocok?.supplier ?? null;
      };
      const barisTransaksi = [];
      for (const { item, qty } of rencana) {
        /* Barang manual belum di master: buatkan master supaya stoknya
           benar-benar terhitung (sisa stok dihitung per master). */
        let barangId = item.barang_id ?? null;
        if (barangId == null) {
          const ada = await db(`stok_barang?nama_barang=ilike.${q(titleCaseID(item.nama_barang))}&select=id&limit=1`);
          barangId = ada?.[0]?.id ?? null;
          if (barangId == null) {
            const kode = await kodeBarangBerikutnya("AUL");
            const dibuat = await db("stok_barang", {
              method: "POST",
              body: {
                kode_barang: kode,
                jenis_barang: "AUL",
                nama_barang: titleCaseID(item.nama_barang),
                satuan: item.satuan ? titleCaseID(item.satuan) : null,
                harga_satuan: item.harga_satuan ?? null,
                stok_awal: 0,
                stok_minimum: 5,
                keterangan: "Dari penerimaan pengadaan",
              },
              headers: { prefer: "return=representation" },
            });
            barangId = dibuat?.[0]?.id ?? null;
          }
          if (barangId != null) {
            await db(`pengadaan_item?id=eq.${item.id}`, {
              method: "PATCH",
              body: { barang_id: barangId },
              headers: { prefer: "return=minimal" },
            }).catch(() => {});
          }
        }
        const harga = item.harga_satuan == null ? null : Number(item.harga_satuan);
        barisTransaksi.push({
          tanggal: args.tanggalTerima,
          jenis: "MASUK",
          barang_id: barangId,
          nama_barang: item.nama_barang,
          no_nota: null,
          jumlah: qty,
          satuan: item.satuan || null,
          harga_satuan: harga,
          total: harga == null ? null : Math.round(qty * harga),
          supplier: supplierTerakhir(item),
          gudang_id: gudang?.[0]?.id ?? null,
          divisi: pengadaan.divisi,
          dicatat_oleh: me.nama,
          permintaan_id: null,
          keterangan: `Penerimaan pengadaan #${args.id} (${pengadaan.divisi} — ${pengadaan.periode_kebutuhan})${args.catatan ? ` — ${args.catatan}` : ""} [penerimaan-pengadaan:${args.id}:${item.id}:${args.kunciIdempoten}]`,
        });
      }
      const transaksiBaru = await db("stok_transaksi", {
        method: "POST",
        body: barisTransaksi,
        headers: { prefer: "return=representation" },
      });
      /* Tautkan baris penerimaan ke transaksi MASUK-nya. */
      if (tabelAda && Array.isArray(barisPenerimaan) && Array.isArray(transaksiBaru)) {
        for (let i = 0; i < barisPenerimaan.length; i++) {
          if (transaksiBaru[i]?.id != null) {
            await db(`pengadaan_penerimaan?id=eq.${barisPenerimaan[i].id}`, {
              method: "PATCH",
              body: { stok_transaksi_id: transaksiBaru[i].id },
              headers: { prefer: "return=minimal" },
            }).catch(() => {});
          }
        }
      }
    } catch (e) {
      /* Transaksi MASUK gagal: batalkan baris penerimaan supaya
         kunci idempoten bisa dipakai ulang untuk retry yang sah. */
      if (tabelAda && Array.isArray(barisPenerimaan)) {
        for (const r of barisPenerimaan) {
          await db(`pengadaan_penerimaan?id=eq.${r.id}`, { method: "DELETE" }).catch(() => {});
        }
      }
      throw e;
    }
    const kini = await penerimaanPengadaan(args.id);
    return {
      result: {
        ok: true,
        duplikat: false,
        jumlahItem: rencana.length,
        totalQty: rencana.reduce((s, r) => s + r.qty, 0),
        statusPenerimaan: statusPenerimaanDari(itemRows, kini),
      },
    };
  },

  async deletePengadaan(ctx, args) {
    await requireAdmin(ctx.event);
    if ((await penerimaanPengadaan(args.id)).length > 0) {
      throw new UserError("Pengajuan yang barangnya sudah diterima tidak bisa dihapus — stok dan riwayat penerimaan harus tetap utuh");
    }
    const lama = await ambilPengadaan(args.id);
    /* Kembalikan permintaan yang tertaut: pengadaan_id di-set null
       otomatis oleh FK on delete set null, jadi ambil dulu
       SEBELUM hapus. Status kembali seperti sebelum digabung. */
    const tertaut = await db(
      `permintaan_barang?pengadaan_id=eq.${args.id}&status=eq.${q("DALAM PENGADAAN")}&select=id,status_sebelum_gabung`,
    ).catch(() => []);
    await db(`pengadaan?id=eq.${args.id}`, { method: "DELETE" });
    for (const r of tertaut || []) {
      await db(`permintaan_barang?id=eq.${r.id}`, {
        method: "PATCH",
        body: {
          status: r.status_sebelum_gabung === "DISETUJUI" ? "DISETUJUI" : "DIAJUKAN",
          pengadaan_id: null,
          status_sebelum_gabung: null,
        },
        headers: { prefer: "return=minimal" },
      });
    }
    if (lama?.foto_ttd_key) await hapusFotoStorage(lama.foto_ttd_key);
    return { result: { ok: true } };
  },

  /* ---------------- Kelola Pengguna (HRGA/Owner/Super Admin) ---- */

  async listAuditLog(ctx, args) {
    /* Riwayat Perubahan hanya Super Admin + Owner (Zan, 17 Des 2026);
       HRGA dan Wakil Divisi ditolak server. */
    const me = await requireSuperAdmin(ctx.event);
    const filter = ["select=*", "order=created_at.desc", "limit=300"];
    /* Akun Super Admin (Zan + Rizal) tidak dimunculkan ke Owner
       (Zan, 17 Des 2026): baris audit pelaku Super Admin disaring
       server-side untuk Owner; Super Admin melihat semuanya. */
    if (me.role === "OWNER") filter.push("user_role=neq.SUPER_ADMIN");
    if (args.tanggalDari) filter.push(`created_at=gte.${args.tanggalDari}T00:00:00.000Z`);
    if (args.tanggalSampai) filter.push(`created_at=lte.${args.tanggalSampai}T23:59:59.999Z`);
    if (args.entitas) filter.push(`entitas=eq.${q(args.entitas)}`);
    if (args.pengguna) { const cariPengguna = q(args.pengguna.replace(/[,()*]/g, " ").trim());
      if (cariPengguna) filter.push(`or=(user_nama.ilike.*${cariPengguna}*,user_email.ilike.*${cariPengguna}*)`); }
    let rows = [];
    let tabelAda = true;
    try {
      rows = (await db(`audit_log?${filter.join("&")}`)) || [];
    } catch {
      tabelAda = false;
    }
    return {
      result: {
        tabelAda,
        riwayat: rows.map((r) => ({
          id: r.id, waktu: r.created_at, pengguna: r.user_nama, email: r.user_email,
          peran: r.user_role, aksi: r.aksi, entitas: r.entitas,
          entitasId: r.entitas_id, entitasNama: r.entitas_nama,
          ringkasan: r.ringkasan, perubahan: r.perubahan ?? null,
        })),
      },
    };
  },

  async listPengguna(ctx) {
    const me = await requireAdmin(ctx.event);
    /* select=* + petakan hanya field aman (tanpa password_hash/salt),
       supaya tetap jalan bila kolom role/divisi/aktif belum ada. */
    const rows = await db("users?select=*&order=nama.asc");
    /* PENGECUALIAN 1: akun Super Admin hanya ditampilkan ke Super
       Admin sendiri — Owner (walau haknya setara) dan HRGA tidak
       melihatnya di daftar pengguna. */
    const terlihat = (rows || []).filter(
      (u) => me.role === "SUPER_ADMIN" || (u.role ?? "ADMIN") !== "SUPER_ADMIN",
    );
    /* PENGECUALIAN 2: status online + terakhir aktif hanya untuk
       Super Admin; Owner/HRGA/Wakil tidak menerima field-nya sama
       sekali di payload. Online = aktivitas terakhir dalam 5 menit. */
    const sayaSuper = me.role === "SUPER_ADMIN";
    const sekarang = Date.now();
    return {
      result: {
        pengguna: terlihat.map((u) => ({
          id: u.id,
          nama: u.nama,
          email: u.email,
          role: u.role ?? "ADMIN",
          divisi: u.divisi ?? null,
          aktif: u.aktif !== false,
          dibuat: u.created_at,
          ...(sayaSuper
            ? {
                last_seen_at: u.last_seen_at ?? null,
                online:
                  !!u.last_seen_at &&
                  sekarang - new Date(u.last_seen_at).getTime() <= 5 * 60 * 1000,
              }
            : {}),
        })),
      },
    };
  },

  async createPengguna(ctx, args) {
    const me = await requireAdmin(ctx.event);
    /* Akun OWNER / ADMIN / SUPER_ADMIN hanya boleh dibuat Super
       Admin/Owner; HRGA hanya boleh membuat Wakil Divisi. */
    if (args.role !== "WAKIL_DIVISI" && !setaraSuperAdmin(me)) {
      throw new UserError("Hanya Super Admin/Owner yang bisa membuat akun Owner/Admin/Super Admin", 403);
    }
    if (args.role === "WAKIL_DIVISI" && !args.divisi) {
      throw new UserError("Divisi wajib dipilih untuk Wakil Divisi");
    }
    if (!DIVISI_STOK.includes(args.divisi) && args.role === "WAKIL_DIVISI") {
      throw new UserError("Divisi tidak dikenal");
    }
    const divisi = args.role === "WAKIL_DIVISI" ? args.divisi : null;
    const existing = await db(`users?email=eq.${q(args.email)}&select=id&limit=1`);
    if (existing && existing.length > 0) throw new UserError("Email itu sudah terdaftar");
    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    const passwordHash = await hashPassword(args.password, salt);
    try {
      const inserted = await db("users", {
        method: "POST",
        body: { nama: args.nama, email: args.email, password_hash: passwordHash, salt, role: args.role, divisi },
        headers: { prefer: "return=representation" },
      });
      return { result: { id: inserted?.[0]?.id ?? 0 } };
    } catch (e) {
      if (e.status === 409) throw new UserError("Email itu sudah terdaftar");
      if (String(e.detail || "").includes("column")) {
        throw new UserError("Migrasi pengguna (202612110001) belum dijalankan di Supabase");
      }
      throw e;
    }
  },

  async updatePengguna(ctx, args) {
    const me = await requireAdmin(ctx.event);
    if (args.id === me.id) throw new UserError("Peran akun sendiri tidak bisa diubah di sini");
    if (args.role === "WAKIL_DIVISI" && !args.divisi) {
      throw new UserError("Divisi wajib dipilih untuk Wakil Divisi");
    }
    const target = (await db(`users?id=eq.${args.id}&select=*&limit=1`))?.[0];
    if (!target) throw new UserError("Pengguna tidak ditemukan", 404);
    const peranTarget = target.role ?? "ADMIN";
    /* Akun OWNER / ADMIN / SUPER_ADMIN hanya boleh diubah Super
       Admin/Owner; HRGA hanya boleh mengubah Wakil Divisi. */
    if ((peranTarget !== "WAKIL_DIVISI" || args.role !== "WAKIL_DIVISI") && !setaraSuperAdmin(me)) {
      throw new UserError("Hanya Super Admin/Owner yang bisa mengubah akun Owner/Admin/Super Admin", 403);
    }
    /* Super Admin terakhir tidak boleh diturunkan perannya. */
    if (peranTarget === "SUPER_ADMIN" && args.role !== "SUPER_ADMIN") {
      if ((await jumlahAktifPeran("SUPER_ADMIN")) <= 1) {
        throw new UserError("Tidak bisa menurunkan peran Super Admin terakhir");
      }
    }
    await db(`users?id=eq.${args.id}`, {
      method: "PATCH",
      body: { nama: args.nama, role: args.role, divisi: args.role === "WAKIL_DIVISI" ? args.divisi : null },
      headers: { prefer: "return=minimal" },
    });
    return { result: { ok: true } };
  },

  async resetPasswordPengguna(ctx, args) {
    const me = await requireAdmin(ctx.event);
    const target = (await db(`users?id=eq.${args.id}&select=*&limit=1`))?.[0];
    if (!target) throw new UserError("Pengguna tidak ditemukan", 404);
    /* Password akun OWNER / ADMIN / SUPER_ADMIN hanya boleh direset
       Super Admin/Owner (reset = pengambilalihan akun). */
    if ((target.role ?? "ADMIN") !== "WAKIL_DIVISI" && !setaraSuperAdmin(me)) {
      throw new UserError("Hanya Super Admin/Owner yang bisa mereset password akun Owner/Admin/Super Admin", 403);
    }
    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    const passwordHash = await hashPassword(args.password, salt);
    await db(`users?id=eq.${args.id}`, {
      method: "PATCH",
      body: { password_hash: passwordHash, salt },
      headers: { prefer: "return=minimal" },
    });
    return { result: { ok: true } };
  },

  async setAktifPengguna(ctx, args) {
    const me = await requireAdmin(ctx.event);
    if (args.id === me.id) throw new UserError("Tidak bisa menonaktifkan akun sendiri");
    const target = (await db(`users?id=eq.${args.id}&select=*&limit=1`))?.[0];
    if (!target) throw new UserError("Pengguna tidak ditemukan", 404);
    const peranTarget = target.role ?? "ADMIN";
    /* Akun OWNER / ADMIN / SUPER_ADMIN hanya boleh
       diaktifkan/dinonaktifkan Super Admin/Owner. */
    if (peranTarget !== "WAKIL_DIVISI" && !setaraSuperAdmin(me)) {
      throw new UserError("Hanya Super Admin/Owner yang bisa mengubah status akun Owner/Admin/Super Admin", 403);
    }
    /* Super Admin terakhir tidak boleh dinonaktifkan. */
    if (!args.aktif && peranTarget === "SUPER_ADMIN") {
      if ((await jumlahAktifPeran("SUPER_ADMIN")) <= 1) {
        throw new UserError("Tidak bisa menonaktifkan Super Admin terakhir");
      }
    }
    await db(`users?id=eq.${args.id}`, {
      method: "PATCH",
      body: { aktif: args.aktif },
      headers: { prefer: "return=minimal" },
    });
    return { result: { ok: true } };
  },

  async deletePengguna(ctx, args) {
    const me = await requireAdmin(ctx.event);
    if (args.id === me.id) throw new UserError("Tidak bisa menghapus akun sendiri");
    const target = (await db(`users?id=eq.${args.id}&select=*&limit=1`))?.[0];
    if (!target) throw new UserError("Pengguna tidak ditemukan", 404);
    const peranTarget = target.role ?? "ADMIN";
    /* Akun OWNER / ADMIN / SUPER_ADMIN hanya boleh dihapus Super Admin/Owner. */
    if (peranTarget !== "WAKIL_DIVISI" && !setaraSuperAdmin(me)) {
      throw new UserError("Hanya Super Admin/Owner yang bisa menghapus akun Owner/Admin/Super Admin", 403);
    }
    /* Super Admin terakhir tidak boleh dihapus. */
    if (peranTarget === "SUPER_ADMIN") {
      if ((await jumlahAktifPeran("SUPER_ADMIN")) <= 1) {
        throw new UserError("Tidak bisa menghapus Super Admin terakhir");
      }
    }
    await db(`users?id=eq.${args.id}`, { method: "DELETE" });
    return { result: { ok: true } };
  },

  /* ---------------- Gabung Permintaan ke Pengadaan (HRGA saja) -----
     Satu pengadaan baru dari permintaan bulan yang dipilih: barang yang
     sama qty-nya dijumlah (gabungItemPermintaan), harga/satuan dari
     master. Permintaan yang ikut jadi DALAM PENGADAAN + tertaut
     pengadaan_id, supaya tidak bisa digabung dua kali. */
  async gabungPermintaanKePengadaan(ctx, args) {
    const me = await requireAdmin(ctx.event);
    /* Prasyarat: kolom pengadaan_id (migrasi 202612110001). Dicek dulu
       SEBELUM pengadaan dibuat supaya tidak ada setengah jalan. */
    const probe = await db("permintaan_barang?select=pengadaan_id,status_sebelum_gabung&limit=1").catch(() => null);
    if (!probe) {
      throw new UserError("Migrasi permintaan digital (202612110001 / 202612110002) belum dijalankan di Supabase");
    }
    const ids = [...new Set(args.permintaanIds)];
    const rows = await db(`permintaan_barang?id=in.(${ids.join(",")})&select=*`);
    const byId = new Map((rows || []).map((r) => [r.id, r]));
    const hilang = ids.filter((id) => !byId.has(id));
    if (hilang.length > 0) throw new UserError(`Permintaan tidak ditemukan: ${hilang.join(", ")}`);
    /* Yang boleh digabung hanya yang sudah acc HRGA: DISETUJUI atau
       DIAJUKAN (stok kosong). MENUNGGU ANALISA belum diputuskan HRGA,
       jadi tidak boleh ikut pengadaan (Teh Rifa, 14 Des 2026). */
    const tidakBoleh = ids
      .map((id) => byId.get(id))
      .filter((r) => r.status === "MENUNGGU ANALISA" || r.status === "DITOLAK" || r.status === "DALAM PENGADAAN");
    if (tidakBoleh.length > 0) {
      throw new UserError("Ada permintaan yang masih menunggu analisa / ditolak / sudah digabung — tidak bisa digabung");
    }
    const masters = await db("stok_barang?select=id,nama_barang,satuan,harga_satuan");
    const items = gabungItemPermintaan([...byId.values()], masters || []);
    if (items.length === 0) {
      throw new UserError("Tidak ada item dengan jumlah yang bisa digabung (semua jumlah kosong/nol)");
    }
    /* Pemohon pengadaan gabungan juga HRGA (Zan, 11 Des 2026) — sama
       seperti buat manual: nama dari akun ADMIN yang aktif, bukan nama
       akun yang login atau isian client. */
    const pemohon = (await namaHrga()) || args.pemohon?.trim() || me.nama;
    const inserted = await db("pengadaan", {
      method: "POST",
      body: {
        ...pengadaanRow({
          tanggalPengajuan: args.tanggalPengajuan,
          periodeKebutuhan: args.periodeKebutuhan,
          divisi: args.divisi,
          pemohon,
          keterangan: args.keterangan || `Gabungan ${ids.length} permintaan divisi`,
        }),
        status: "DIAJUKAN",
      },
      headers: { prefer: "return=representation" },
    });
    const pengadaanId = inserted?.[0]?.id ?? 0;
    if (!pengadaanId) throw new Error("Gagal membuat pengadaan gabungan");
    await db("pengadaan_item", {
      method: "POST",
      body: items.map((it) => pengadaanItemRow(pengadaanId, it)),
    });
    for (const id of ids) {
      await db(`permintaan_barang?id=eq.${id}`, {
        method: "PATCH",
        body: { status: "DALAM PENGADAAN", pengadaan_id: pengadaanId, status_sebelum_gabung: byId.get(id).status },
        headers: { prefer: "return=minimal" },
      });
    }
    return { result: { id: pengadaanId, jumlahPermintaan: ids.length, jumlahItem: items.length } };
  },

  async getAsetPublik(ctx, args) {
    /* PUBLIK, tanpa requireSession: halaman scan /scan/<id> harus bisa
       dibuka siapa pun yang memindai QR label. Hanya satu aset per ID,
       tanpa daftar aset dan tanpa sesi. */
    const row = await ambilAset(args.id);
    if (!row) return { result: { asset: null } };
    return { result: { asset: mapAsset(row, await fotoSignedUrl(row.foto_key)) } };
  },

};

/* ---------------- Handler ---------------- */

/* Logika inti — identik dengan handler Netlify, hanya namanya diubah
   supaya adaptor Vercel di bawah bisa memakainya. */
async function tangani(event) {
  try {
    if (!SUPABASE_URL || !SERVICE_KEY) {
      console.error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum diatur di Vercel");
      return jsonResponse(500, { error: { message: "Server belum dikonfigurasi, hubungi admin" } });
    }
    if (event.httpMethod !== "POST") {
      return jsonResponse(405, { error: { message: "Metode tidak diizinkan" } });
    }
    /* Header khusus anti-CSRF (lihat shim client). */
    if ((event.headers["x-ptr-request"] || "") !== "1") {
      return jsonResponse(403, { error: { message: "Permintaan ditolak" } });
    }
    /* Origin check: lolos bila origin sama dengan host yang dilayani
       (otomatis mencakup origin Vercel apa pun — nama project Vercel
       belum diketahui saat file ini ditulis, jadi tidak di-hardcode)
       ATAU origin ada di daftar izin. Situs Netlify lama
       (enterprise-ptr.netlify.app) tetap diizinkan selama transisi,
       dan host tambahan bisa ditambah lewat env ALLOWED_ORIGINS
       (daftar dipisah koma, tanpa skema). */
    const ORIGIN_DIIZINKAN = new Set([
      "enterprise-ptr.netlify.app",
      ...String(process.env.ALLOWED_ORIGINS || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ]);
    const origin = event.headers.origin;
    if (origin) {
      let originHost = "";
      try {
        originHost = new URL(origin).host;
      } catch {
        return jsonResponse(403, { error: { message: "Permintaan ditolak" } });
      }
      const host = event.headers["x-forwarded-host"] || event.headers.host || "";
      if (originHost !== host && !ORIGIN_DIIZINKAN.has(originHost)) {
        return jsonResponse(403, { error: { message: "Permintaan ditolak" } });
      }
    }
    if ((event.body || "").length > 12_500_000) {
      return jsonResponse(413, { error: { message: "Data yang dikirim terlalu besar" } });
    }

    let payload;
    try {
      payload = JSON.parse(event.body || "{}");
    } catch {
      return jsonResponse(400, { error: { message: "Data yang dikirim tidak valid" } });
    }
    const actionName = payload?.action;
    const schema = typeof actionName === "string" ? schemas[actionName] : undefined;
    const action = typeof actionName === "string" ? actions[actionName] : undefined;
    if (!schema || !action) {
      return jsonResponse(400, { error: { message: "Permintaan tidak dikenal" } });
    }
    const parsed = schema.safeParse(payload.args ?? {});
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const pesan =
        issue && !/^(Invalid|Expected|Too|Unrecognized)/.test(issue.message)
          ? issue.message
          : "Data yang dikirim tidak valid, periksa kembali isian form";
      return jsonResponse(400, { error: { message: pesan } });
    }

    const ctx = { event, ipHash: await ipHashDari(event) };
    const auditLama = await auditAmbilLama(actionName, parsed.data);
    const { result, headers } = await action(ctx, parsed.data);
    await catatAudit(event, actionName, parsed.data, auditLama, result);
    return jsonResponse(200, { result }, headers || {});
  } catch (e) {
    if (e instanceof UserError) {
      return jsonResponse(e.status, { error: { message: e.message } });
    }
    /* Detail internal hanya ke log server, tidak ke client. */
    console.error("API error:", e?.message || e, e?.detail || "");
    return jsonResponse(500, { error: { message: "Terjadi kesalahan di server, coba lagi" } });
  }
}

/* ---------------- Adaptor Vercel ---------------- */

/* Vercel Serverless Function: export default handler(req, res) dengan
   req/res Node. Seluruh logika di atas ditulis untuk bentuk event
   Netlify, jadi adaptor ini hanya menormalisasi request ke bentuk event
   (httpMethod, headers, body string) lalu menerapkan objek respons
   {statusCode, headers, body} ke res. Tidak ada logika bisnis di sini.
   Catatan: Vercel mem-parse body JSON otomatis bila content-type
   application/json, sehingga req.body biasanya sudah objek — diubah
   kembali ke string supaya pemeriksaan ukuran body tetap bekerja. */
export default async function handler(req, res) {
  let body = "";
  if (req.body !== undefined && req.body !== null) {
    body = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
  }
  const event = { httpMethod: req.method, headers: req.headers || {}, body };
  const out = await tangani(event);
  for (const [key, value] of Object.entries(out.headers || {})) {
    res.setHeader(key, value);
  }
  return res.status(out.statusCode).send(out.body);
}

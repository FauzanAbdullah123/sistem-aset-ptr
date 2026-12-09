/* Migrasi data dari app.db (SQLite versi Muse) ke Supabase (PostgreSQL).
 *
 * Cara pakai (dari folder aplikasi ini):
 *   node scripts/migrate-sqlite-to-supabase.mjs
 *   bun  scripts/migrate-sqlite-to-supabase.mjs
 * Opsi: --db <path app.db>  --out <path file SQL hasil>
 *
 * Hasilnya file SQL (default supabase/import-from-app-db.sql) yang
 * dijalankan di Supabase Dashboard > SQL Editor SETELAH skema
 * supabase/migrations/202612090001_initial.sql.
 *
 * Yang ikut: users (hash password tetap sama, jadi login lama tetap
 * jalan), master_items, assets (ID dipertahankan supaya referensi QR
 * aset yang sudah tercetak tetap menunjuk aset yang sama).
 * Yang TIDAK ikut: sessions (semua orang login ulang, demi keamanan)
 * dan file foto (foto di Muse tersimpan sebagai blob terpisah;
 * unggah ulang fotonya lewat aplikasi setelah deploy).
 *
 * PERINGATAN: file SQL hasil berisi hash password pengguna.
 * Jangan commit ke Git dan jangan dibagikan. Sudah masuk .gitignore.
 */
import { writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const argValue = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const dbPath = argValue("--db", join(rootDir, "app.db"));
const outPath = argValue("--out", join(rootDir, "supabase", "import-from-app-db.sql"));

async function bukaSqlite(path) {
  /* Bun: bun:sqlite. Node >= 22.5: node:sqlite. */
  try {
    const { Database } = await import("bun:sqlite");
    const db = new Database(path, { readonly: true });
    return {
      all: (sql) => db.query(sql).all(),
      close: () => db.close(),
    };
  } catch {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(path, { readOnly: true });
    return {
      all: (sql) => db.prepare(sql).all(),
      close: () => db.close(),
    };
  }
}

const lit = (v) => {
  if (v === null || v === undefined) return "null";
  if (typeof v === "number") return String(v);
  return `'${String(v).replace(/'/g, "''")}'`;
};
/* created_at/updated_at di SQLite: epoch milidetik. */
const ts = (ms) =>
  ms === null || ms === undefined ? "now()" : `to_timestamp(${Number(ms) / 1000})`;

const db = await bukaSqlite(dbPath);
const tabelAda = (nama) =>
  db.all(`select name from sqlite_master where type='table' and name='${nama}'`).length > 0;

const lines = [
  "-- Hasil migrasi app.db -> Supabase. Berisi hash password: JANGAN di-commit/dibagikan.",
  "-- Jalankan setelah supabase/migrations/202612090001_initial.sql.",
  "begin;",
];

let jumlahFoto = 0;
const ringkasan = [];

if (tabelAda("users")) {
  const rows = db.all("select * from users order by id");
  for (const r of rows) {
    lines.push(
      `insert into public.users (id, nama, username, password_hash, salt, created_at) overriding system value values (${r.id}, ${lit(r.nama)}, ${lit(r.username)}, ${lit(r.password_hash)}, ${lit(r.salt)}, ${ts(r.created_at)}) on conflict do nothing;`,
    );
  }
  ringkasan.push(`users: ${rows.length}`);
}

if (tabelAda("master_items")) {
  const rows = db.all("select * from master_items order by id");
  for (const r of rows) {
    lines.push(
      `insert into public.master_items (id, category, name, code, extra, harga, created_at) overriding system value values (${r.id}, ${lit(r.category)}, ${lit(r.name)}, ${lit(r.code)}, ${lit(r.extra)}, ${lit(r.harga)}, ${ts(r.created_at)}) on conflict do nothing;`,
    );
  }
  ringkasan.push(`master_items: ${rows.length}`);
}

if (tabelAda("assets")) {
  const rows = db.all("select * from assets order by id");
  for (const r of rows) {
    if (r.foto_key) jumlahFoto++;
    lines.push(
      `insert into public.assets (id, kode, grup, jenis, nama, lokasi, sub_lokasi, ruangan, pengguna, harga_beli, harga_pasar, tanggal_masuk, keterangan, status, catatan, foto_key, harga_jual, tanggal_jual, pembeli, created_at, updated_at) overriding system value values (${r.id}, ${lit(r.kode)}, ${lit(r.grup)}, ${lit(r.jenis)}, ${lit(r.nama)}, ${lit(r.lokasi)}, ${lit(r.sub_lokasi)}, ${lit(r.ruangan)}, ${lit(r.pengguna)}, ${lit(r.harga_beli)}, ${lit(r.harga_pasar)}, ${lit(r.tanggal_masuk)}, ${lit(r.keterangan)}, ${lit(r.status)}, ${lit(r.catatan)}, null, ${lit(r.harga_jual ?? null)}, ${lit(r.tanggal_jual ?? null)}, ${lit(r.pembeli ?? null)}, ${ts(r.created_at)}, ${ts(r.updated_at)}) on conflict do nothing;`,
    );
  }
  ringkasan.push(`assets: ${rows.length}`);
}

/* Samakan sequence identity dengan ID terbesar hasil impor. */
for (const tabel of ["users", "master_items", "assets"]) {
  lines.push(
    `select setval(pg_get_serial_sequence('public.${tabel}', 'id'), coalesce((select max(id) from public.${tabel}), 1));`,
  );
}
lines.push("commit;", "");

db.close();
await writeFile(outPath, lines.join("\n"));
console.log(`Selesai: ${outPath}`);
console.log(`Data yang diekspor — ${ringkasan.join(", ") || "tidak ada tabel yang dikenal"}`);
if (jumlahFoto > 0) {
  console.log(
    `Catatan: ${jumlahFoto} aset berfoto; file fotonya tidak ikut migrasi, unggah ulang lewat aplikasi setelah deploy.`,
  );
}
console.log("Sessions tidak ikut migrasi: semua pengguna login ulang di versi Netlify.");
console.log("File hasil berisi hash password — jangan di-commit atau dibagikan.");

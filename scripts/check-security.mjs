/* Cek keamanan cepat sebelum deploy:
 *   node scripts/check-security.mjs
 * Memastikan tidak ada kredensial hardcoded / kunci rahasia di kode
 * client dan bundle hasil build Netlify (deploy/dist bila ada). */
import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");

/* Pola yang tidak boleh muncul di kode yang dikirim ke browser.
   Nama variabel env (mis. SUPABASE_SERVICE_ROLE_KEY) di teks halaman
   Deploy itu wajar; yang dilarang adalah NILAI kuncinya. */
const TERLARANG = [
  { nama: "nilai service_role key (JWT)", pola: /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/ },
  { nama: "kunci rahasia Supabase format baru", pola: /sb_secret_[A-Za-z0-9_-]+/ },
  { nama: "password hardcoded", pola: /password\s*[:=]\s*["'][^"']{3,}["']/i },
  { nama: "private key", pola: /-----BEGIN (RSA |EC )?PRIVATE KEY-----/ },
];

async function* berkas(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const path = join(dir, e.name);
    if (e.isDirectory()) yield* berkas(path);
    else if (/\.(ts|tsx|js|mjs|html|css|json)$/.test(e.name)) yield path;
  }
}

let masalah = 0;
for (const dir of [join(rootDir, "client", "src"), join(rootDir, "deploy", "shims"), join(rootDir, "deploy", "dist")]) {
  for await (const path of berkas(dir)) {
    const isi = await readFile(path, "utf8");
    for (const { nama, pola } of TERLARANG) {
      if (pola.test(isi)) {
        console.error(`DITEMUKAN ${nama} di ${path.replace(rootDir + "/", "")}`);
        masalah++;
      }
    }
  }
}

const distAda = await stat(join(rootDir, "deploy", "dist", "index.html")).catch(() => null);
console.log(distAda ? "Bundle deploy/dist ikut diperiksa." : "deploy/dist belum ada (jalankan build Netlify dulu untuk cek bundle).");
if (masalah > 0) {
  console.error(`GAGAL: ${masalah} temuan. Perbaiki sebelum deploy.`);
  process.exit(1);
}
console.log("OK: tidak ada kredensial hardcoded / nilai kunci rahasia di kode client.");

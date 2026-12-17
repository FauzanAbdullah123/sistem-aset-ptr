/* QA portal modal (Zan, 17 Des 2026): kartu kaca Liquid Glass memakai
   backdrop-filter; leluhur ber-backdrop-filter menjadi containing block
   bagi keturunan position:fixed, jadi modal di dalam kartu terikat ke
   kotak kartu dan panelnya bisa jatuh di luar layar (Data Master tab
   Nama Aset: backdrop kelihatan, panel hilang). Semua dialog fixed
   wajib dibungkus <PortalKeShell> yang mem-portal ke root .ga-shell.
   Cek statis App.tsx. Jalankan: node scripts/qa-portal-modal.mjs */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(join(DIR, "..", "client", "src", "App.tsx"), "utf-8");
const lines = SRC.split("\n");
let lolos = 0, gagal = 0;
const cek = (nama, ok, info = "") => {
  if (ok) { lolos++; console.log(`  OK   ${nama}`); }
  else { gagal++; console.log(`  FAIL ${nama} ${info}`); }
};

cek("PortalKeShell didefinisikan + createPortal ke .ga-shell",
  /function PortalKeShell/.test(SRC) && /createPortal\(children, target\)/.test(SRC) &&
  /querySelector\("\.ga-shell"\)/.test(SRC));

const dialog = lines
  .map((l, i) => ({ l, i }))
  .filter(({ l }) => l.includes("fixed inset-0") && l.includes("role="));
cek("ada dialog fixed untuk dicek", dialog.length >= 9, `dapat ${dialog.length}`);
for (const { l, i } of dialog) {
  const label = (l.match(/aria-label=\{?`?([^"`}]+)/) || [])[1] || `baris ${i + 1}`;
  cek(`dialog "${label}" dibungkus PortalKeShell`,
    (lines[i - 1] || "").includes("<PortalKeShell>"));
}
const buka = (SRC.match(/<PortalKeShell>/g) || []).length;
const tutup = (SRC.match(/<\/PortalKeShell>/g) || []).length;
cek("buka/tutup PortalKeShell seimbang", buka === tutup, `${buka} vs ${tutup}`);
cek("ModalForm memakai portal (semua form tambah/ubah selain aset)",
  /function ModalForm[\s\S]{0,4000}?<PortalKeShell>/.test(SRC));
cek("divisi kendaraan tidak lagi bergantung form.jenis KELUAR",
  !/divisi: form\.jenis === "KELUAR"/.test(SRC));

console.log(`\nQA portal-modal: ${lolos}/${lolos + gagal} lolos`);
process.exit(gagal ? 1 : 0);

/* QA tab Barang Stok di Data Master = katalog sederhana (Zan, 12 Des 2026):
   - MasterView me-render MasterBarangStokView, BUKAN StokBarangView penuh.
   - Komponen katalog tidak memuat kartu ringkasan, kolom stok operasional
     (Stok Awal/Masuk/Keluar/Sisa/Nilai Sisa/Status), maupun Ekspor.
   - Kolom katalog: Kode, Jenis, Nama Barang, Satuan, Harga Satuan,
     Stok Minimum, Aksi (Edit + Hapus dengan konfirmasi; server menolak
     barang yang sudah dipakai di riwayat — diuji qa-kode-barang).
   - Form edit hanya field katalog; stok_awal lama dipertahankan saat
     edit (tidak ter-reset), barang baru mulai dari 0.
   - Menu Stok Gudang operasional (StokBarangView) tetap lengkap.
   Cek statis atas client/src/App.tsx. Jalankan:
   node scripts/qa-master-barang-stok.mjs */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const app = readFileSync(join(DIR, "..", "client", "src", "App.tsx"), "utf8");

let lolos = 0, gagal = 0;
const cek = (nama, ok, info = "") => {
  if (ok) { lolos++; console.log(`  OK   ${nama}`); }
  else { gagal++; console.log(`  FAIL ${nama} ${info}`); }
};

/* Potongan komponen katalog: dari deklarasinya sampai komponen berikutnya. */
const awalKatalog = app.indexOf("function MasterBarangStokView");
const akhirKatalog = app.indexOf("/* ---------------- Data Gudang", awalKatalog);
const katalog = awalKatalog >= 0 && akhirKatalog > awalKatalog ? app.slice(awalKatalog, akhirKatalog) : "";
cek("komponen MasterBarangStokView ada", katalog.length > 0);

/* MasterView memakai komponen katalog, bukan halaman stok penuh. */
const awalMaster = app.indexOf("function MasterView");
const master = app.slice(awalMaster, app.indexOf("\nfunction ", awalMaster + 10));
cek("tab barang-stok me-render MasterBarangStokView", master.includes("<MasterBarangStokView"));
cek("MasterView tidak me-render StokBarangView", !master.includes("<StokBarangView"));

/* Yang TIDAK boleh ada di tab katalog. */
for (const terlarang of ["KartuRingkasan", "Ekspor", "Stok Awal", "Nilai Sisa", "Perlu Restock", "hitungStok", "PillStatus"]) {
  cek(`katalog tanpa "${terlarang}"`, !katalog.includes(terlarang));
}
for (const kolom of ['label="Masuk"', 'label="Keluar"', 'label="Sisa"', 'label="Status"']) {
  cek(`katalog tanpa kolom ${kolom}`, !katalog.includes(kolom));
}

/* Kolom katalog yang wajib ada. */
for (const kolom of ['label="Kode"', 'label="Jenis"', 'label="Nama Barang"', "Satuan", 'label="Harga Satuan"', 'label="Stok Minimum"', "Aksi", "BtnEdit", "BtnHapus"]) {
  cek(`katalog punya ${kolom}`, katalog.includes(kolom));
}

/* Form hanya field katalog; stok awal dipertahankan saat edit. */
for (const field of ["Nama Barang", "Jenis Barang", "Satuan", "Harga Satuan (Rp)", "Stok Minimum (ambang restock)", "Keterangan"]) {
  cek(`form katalog punya field ${field}`, katalog.includes(`label="${field}"`));
}
cek("edit mempertahankan stokAwal lama", katalog.includes("stokAwal: editing ? editing.stokAwal : 0"));
cek("simpan lewat api stok_barang yang sama", katalog.includes("api.updateStokBarang") && katalog.includes("api.createStokBarang"));
cek("hapus katalog lewat api deleteStokBarang", katalog.includes("api.deleteStokBarang"));
cek("hapus katalog pakai modal konfirmasi", katalog.includes("ModalHapusStok") && katalog.includes("Hapus Barang dari Katalog?"));
cek("konfirmasi menyebut blokir barang berriwayat", katalog.includes("tidak bisa dihapus supaya riwayatnya tetap utuh"));
cek("tombol hapus ada di kartu HP + tabel desktop", (katalog.match(/BtnHapus/g) || []).length >= 2);

/* Menu Stok Gudang operasional tetap lengkap. */
const awalStok = app.indexOf("function StokBarangView");
const stok = app.slice(awalStok, app.indexOf("/* ---------------- Data Master: katalog Barang Stok", awalStok));
cek("Stok Gudang tetap punya kartu ringkasan", stok.includes("KartuRingkasan"));
cek("Stok Gudang tetap punya Ekspor Excel", stok.includes("Ekspor Excel"));
cek("Stok Gudang tetap punya kolom Sisa + Status", stok.includes('label="Sisa"') && stok.includes('label="Status"'));

console.log(`\nQA master-barang-stok: ${lolos}/${lolos + gagal} lolos`);
process.exit(gagal ? 1 : 0);

#!/usr/bin/env python3
"""Standardisasi nama + jenis + kode barang stok (Zan, 11 Des 2026).

- Nama diambil dari file Excel admin GA (170 item Sheet 1) + 11 item ekstra
  yang hanya muncul di transaksi/permintaan, lalu disesuaikan/dicocokkan:
  typo dibetulkan + Title Case (lihat scripts/normalisasi_titlecase.py).
- Jenis barang dengan prefix kode:
    ATK — Alat Tulis Kantor
    AKB — Alat Kebersihan
    OBT — Obat & P3K
    ELK — Elektronik & Komputer
    KMN — Kemasan & Plastik
    AUL — Alat Umum & Lainnya
- Kode lama (ATK-001..ATK-212) DIHAPUS. Kode baru: PREFIX + nomor urut
  3 digit per jenis, diurutkan alfabetis berdasarkan nama standar di dalam
  tiap jenis (deterministik).

Modul ini dipakai scripts/gen-seed-stok.py (regenerasi seed) dan
scripts/buat-migrasi-kode-barang.py (migrasi data live).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from normalisasi_titlecase import title_case  # noqa: E402

JENIS_BARANG = {
    "ATK": "Alat Tulis Kantor",
    "AKB": "Alat Kebersihan",
    "OBT": "Obat & P3K",
    "ELK": "Elektronik & Komputer",
    "KMN": "Kemasan & Plastik",
    "AUL": "Alat Umum & Lainnya",
}

# Pemetaan eksplisit nama standar -> jenis. Kunci = nama standar huruf kecil.
# Setiap dari 181 barang HARUS ada di sini; jenis_untuk() melempar bila tidak
# ada, supaya tidak ada barang yang terkategorikan diam-diam oleh tebakan.
_JENIS = {}
def _isi(jenis, *nama):
    for n in nama:
        _JENIS[n.lower()] = jenis

_isi("ATK",
    "AE7 Bolpen Biru", "AE7 Bolpen Hitam", "AE7 Bolpen Merah",
    "Amplop Coklat Panjang Kecil", "Amplop Coklat Uk. 1/2 Folio",
    "Amplop Coklat Uk. Folio", "Amplop Putih Kecil", "Amplop Putih Panjang",
    "BABR",
    "Binder Clips No. 105", "Binder Clips No. 107", "Binder Clips No. 155",
    "Binder Clips No. 200", "Binder Clips No. 260",
    "Bindex Besar", "Bindex Faktur",
    "Buku Batik Besar", "Buku Batik Folio", "Buku Bigg Boss", "Buku Campus",
    "Buku Nota 2 Ply", "Buku Nota 3 Ply", "Buku Tulis Sidu 58 Lembar",
    "Cloth Tape Hitam", "Cutter Besar", "Document Tray", "Double Tape Kecil",
    "Form Batalan", "Form Kas/Parkir", "Gunting Sedang",
    "Hekter Besar", "Hekter Kecil", "Isi Hekter Besar", "Isi Hekter Kecil",
    "Kalkulator", "Karet",
    "Kertas 2 Ply Normal", "Kertas 2 Ply PRS", "Kertas 3 Ply Normal",
    "Kertas 3 Ply PRS", "Kertas 4 Ply PRS", "Kertas A4", "Kertas Buram",
    "Kertas F4",
    "Kwitansi Besar", "Kwitansi Kecil",
    "Lakban 2 Jari", "Lakban 3 Jari Bening", "Lakban 3 Jari Coklat",
    "Lem Kertas Cair", "Lem Kertas Stick",
    "Map Biola", "Map Business File", "Map Kancing", "Map L Carinex",
    "Map Snelhecter", "Map Zipper Ukuran B5",
    "Materai 10.000", "Nikiko Box File",
    "Paper Clips No. 5", "Paper Fastener", "Penggaris ZRM", "Penghapus Joyko",
    "Penjepit Pita", "Pensil Faber Castle", "Pensil Joyko",
    "Pita E-Print SO10031", "Pita Epson SO15531/15086",
    "PO Cibaduyut", "PO Cinunuk", "PO Cipadung", "PO Dakota",
    "Push PIN", "Refill Cutter Besar", "Selotip", "Serutan Pensil",
    "Snowman Refill Bolpen Biru", "Snowman Refill Bolpen Hitam",
    "Snowman Refill Bolpen Merah",
    "Spidol Marker Biru", "Spidol Marker Hitam", "Spidol Marker Merah",
    "Spidol Permanen Biru", "Spidol Permanen Hitam", "Spidol Permanen Merah",
    "Spidol Snowman Kecil Hitam", "Stabilo Boss", "Stabilo Kenko",
    "Stamp Date", "Stamp Pad",
    "Sticky Notes 6301", "Sticky Notes 6306", "Sticky Notes 6307",
    "Sticky Notes 6542", "Sticky Notes 6561",
    "Stopmap Folio",
    "Tinta Epson 003 Black", "Tinta Epson 003 Cyan", "Tinta Epson 003 Magenta",
    "Tinta Epson 003 Yellow", "Tinta Epson 664 Black", "Tinta Epson 664 Cyan",
    "Tinta Epson 664 Magenta", "Tinta Epson 664 Yellow",
    "Tinta Spidol Non Permanen", "Tinta Spidol Permanen", "Tinta Stamp Pad",
    "Tinta Stempel Merah", "Tinta Stempel Violet", "Tipe-x Roll Joyko",
    "Topla File Bag Mini", "Trigonal Clips No. 3", "Zebra Gel Pen Kokoro Red",
    "Stapler Remover",
)
_isi("AKB",
    "Cling Botol", "Cling Refill", "Handwash",
    "Kamper Dahlia", "Kamper Swallow", "Kanebo", "Kanebo Kobe", "Kemoceng",
    "Keset Karet", "Pengharum Ruangan Gantung",
    "Sapu Lantai", "Sapu Lidi", "Sapu Plafon/Rakbol Dragon Bulat",
    "Soklin Lantai", "Stella Spray", "Sunlight",
    "Tempat Sampah Yutaka 10 Liter", "Tissue Toilet", "Tissue Wajah",
    "Tong Biru Ukuran 60 Liter", "Trashbag Uk. 60", "Vixal Botol", "WPC",
)
_isi("OBT",
    "Betadine 5ml", "Diapet", "Hansaplast", "Kayu Putih 60ml", "Komix",
    "Mixagrif", "Panadol Hijau", "Panadol Merah", "Promagh",
    "Salonpas/Koyo", "Sanmol", "Tolak Angin", "Tolak Linu",
)
_isi("ELK",
    "Baterai AA", "Baterai AAA",
    "Kabel HDMI Vention AACBH 2m 4K 60Hz", "Keyboard",
    "Lampu Inlite 12 Watt", "Lampu Inlite 15 Watt", "Mouse",
    "Mouse Set Keyboard", "Orbit WiFi", "Terminal 5 Colokan Torch",
)
_isi("KMN",
    "Karung",
    "Kresek Uk. 24", "Kresek Uk. 28", "Kresek Uk. 30", "Kresek Uk. 35",
    "Plastik Koin 15x30", "Plastik Nametag Uk. B5",
    "Plastik Ukuran 10x20", "Plastik Ukuran 40x60", "Rafia",
    "Zipper Bag A5",
)
_isi("AUL",
    "Ban Uang Semua Nominal", "Cap Lunas", "Cap PTR",
    "Gembok Gudang Haston Uk. 60", "Gembok Mobil", "Laci Meja",
    "Papan Dada", "Slip Bank", "Styrofoam", "Tas Setor",
)

# Barang yang jenisnya meragukan (keputusan diambil, Zan boleh koreksi):
# - "Cap Lunas" & "Cap PTR": bentuknya stempel (bisa ATK), tapi fungsinya
#   cap resmi/administratif -> AUL.
# - "Papan Dada": papan nama dada untuk acara; bisa ATK, diputuskan AUL.
# - "Karet": diasumsikan karet gelang kantor -> ATK.
# - "BABR": singkatan tak jelas, satuan Buku -> ATK.
# - "Map Zipper Ukuran B5": map (folder) -> ATK.
# - "Stapler Remover": alat meja kantor (pelepas hekter) -> ATK.
# - "Plastik Nametag Uk. B5" & "Zipper Bag A5": plastik/kemasan -> KMN
#   (beda dengan "Topla File Bag Mini" yang tas file kantor -> ATK).
# - "Karung": karung plastik/anyaman -> KMN (bukan alat kebersihan).
# - "Kanebo" (ekstra, tanpa merek) vs "Kanebo Kobe": dua barang berbeda.
RAGU = [
    ("Cap Lunas", "AUL", "Bentuknya stempel (bisa ATK); diputuskan AUL karena cap administratif."),
    ("Cap PTR", "AUL", "Stempel perusahaan; bisa ATK, diputuskan AUL."),
    ("Papan Dada", "AUL", "Papan nama dada; bisa ATK, diputuskan AUL."),
    ("Karet", "ATK", "Diasumsikan karet gelang kantor."),
    ("BABR", "ATK", "Singkatan tak jelas; satuan Buku, diputuskan ATK."),
    ("Map Zipper Ukuran B5", "ATK", "Map (folder), bukan kemasan."),
    ("Stapler Remover", "ATK", "Alat meja kantor pelepas hekter."),
    ("Plastik Nametag Uk. B5", "KMN", "Plastik/kemasan; beda dengan tas file kantor."),
    ("Zipper Bag A5", "KMN", "Kantong plastik zip; beda dengan Topla File Bag Mini (ATK)."),
    ("Karung", "KMN", "Karung anyaman/plastik; bukan alat kebersihan."),
    ("Kanebo", "AKB", "Tanpa merek (beda dengan Kanebo Kobe); tetap dua barang."),
    ("Cling Botol", "AKB", "Cling = pembersih kaca."),
    ("Kamper Dahlia", "AKB", "Kamper = pewangi/pengusir ngengat, perawatan ruangan."),
]


def nama_standar(nama):
    """Nama standar: perbaiki typo + Title Case."""
    return title_case(nama)


def jenis_untuk(nama_baru):
    """Jenis (prefix) untuk satu nama standar. Melempar bila belum dipetakan."""
    kunci = " ".join(str(nama_baru).split()).lower()
    if kunci not in _JENIS:
        raise KeyError(f"barang belum dipetakan jenisnya: {nama_baru!r}")
    return _JENIS[kunci]


def beri_kode(daftar):
    """Beri kode PREFIX-001.. per jenis, alfabetis per nama standar.

    `daftar`: list dict dengan kunci 'nama' (nama standar) + 'jenis'.
    Mengembalikan dict id(daftar) -> kode. Menulis juga 'kode_baru' ke dict.
    """
    per_jenis = {}
    for b in daftar:
        per_jenis.setdefault(b["jenis"], []).append(b)
    for jenis, items in per_jenis.items():
        items.sort(key=lambda x: x["nama"].lower())
        for i, b in enumerate(items, start=1):
            b["kode_baru"] = f"{jenis}-{i:03d}"
    return {id(b): b["kode_baru"] for b in daftar}


if __name__ == "__main__":
    print(f"terpetakan: {len(_JENIS)} nama -> jenis")
    from collections import Counter
    print(Counter(_JENIS.values()))

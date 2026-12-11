#!/usr/bin/env python3
"""Pecah migrasi 0006 (Title Case) menjadi chunk per tabel.

Latar: migrasi 0006 di live hanya sebagian yang jalan (browser hanya
memasukkan 254 dari 457 baris saat entri manual ke SQL Editor). Chunk
yang pendek (<=130 baris) jauh lebih andal dimasukkan satu per satu.

Sumber kebenaran = file 0006 itu sendiri (di-parse, bukan diregenerasi
dari seed): tiap entri (baris komentar + baris UPDATE) disalin
BYTE-IDENTIK ke chunk. Satu-satunya yang berubah: header chunk dan
satu query verifikasi di akhir tiap chunk.

Rencana chunk (di supabase/migrations/0006-chunks/):
  01-assets.sql            assets            13 UPDATE
  02-kendaraan.sql         kendaraan         18 UPDATE
  03-master_items.sql      master_items       8 UPDATE
  04-permintaan_barang.sql permintaan_barang  2 UPDATE
  05-servis_kendaraan-a.sql servis_kendaraan 62 UPDATE (bagian a dari 2)
  06-servis_kendaraan-b.sql servis_kendaraan 61 UPDATE (bagian b dari 2)
  07-stok_transaksi.sql    stok_transaksi     2 UPDATE
  TOTAL 166 UPDATE. Seksi stok_barang (47 UPDATE) SENGAJA tidak dipecah:
  sudah jalan di live (diagnostik 0 tersisa untuk stok_barang).

Tiap chunk diakhiri SATU query verifikasi (count(*) sisa nilai lama
seksi itu — HARUS 0 setelah chunk jalan). Urutan chunk bebas (tiap
UPDATE independen, WHERE nilai lama); tiap chunk IDEMPOTEN.

Jalankan: python3 scripts/pecah-migrasi-0006.py
Output: supabase/migrations/0006-chunks/*.sql
Jalankan ulang script ini setiap kali 0006 diregenerasi — JANGAN edit
chunk manual. Uji: python3 scripts/qa-chunk-0006.py
"""
import re
from collections import defaultdict
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
SUMBER = REPO / "supabase" / "migrations" / "202612100006_title_case.sql"
OUT_DIR = REPO / "supabase" / "migrations" / "0006-chunks"

# (nama file, tabel, bagian servis: None | "a" | "b")
RENCANA = [
    ("01-assets.sql", "assets", None),
    ("02-kendaraan.sql", "kendaraan", None),
    ("03-master_items.sql", "master_items", None),
    ("04-permintaan_barang.sql", "permintaan_barang", None),
    ("05-servis_kendaraan-a.sql", "servis_kendaraan", "a"),
    ("06-servis_kendaraan-b.sql", "servis_kendaraan", "b"),
    ("07-stok_transaksi.sql", "stok_transaksi", None),
]
# Jumlah UPDATE per tabel di 0006 saat dibuat (11 Des 2026). Kalau 0006
# diregenerasi dan jumlahnya berubah, perbarui angka ini — script gagal
# dengan sengaja supaya chunk tidak diam-diam tidak lengkap.
JUMLAH_UPDATE_HARAP = {
    "assets": 13,
    "kendaraan": 18,
    "master_items": 8,
    "permintaan_barang": 2,
    "servis_kendaraan": 123,
    "stok_transaksi": 2,
}
# servis_kendaraan dipecah dua: 62 + 61 (masing-masing file <=130 baris).
SERVIS_A = 62
BATAS_BARIS = 130

POLA_SEKSI = re.compile(r"^-- ---------- (\w+) \(.*\) ----------$")
POLA_UPDATE = re.compile(
    r"^update public\.(\w+) set (\w+) = '((?:[^']|'')*)' "
    r"where btrim\(\2\) = '((?:[^']|'')*)';$")


def parse_0006():
    """Kembalikan {tabel: [(baris komentar, baris UPDATE), ...]}."""
    seksi = {}
    tabel = None
    komentar = []
    for line in SUMBER.read_text(encoding="utf-8").split("\n"):
        m = POLA_SEKSI.match(line)
        if m:
            tabel = m.group(1)
            seksi[tabel] = []
            komentar = []
            continue
        if line.startswith("-- Verifikasi"):
            break
        if tabel is None:
            continue
        if line.startswith("-- "):
            komentar.append(line)
            continue
        if line.startswith("update public."):
            assert komentar, f"UPDATE tanpa komentar di seksi {tabel}: {line[:80]}"
            seksi[tabel].append(("\n".join(komentar), line))
            komentar = []
    for t, harap in JUMLAH_UPDATE_HARAP.items():
        dapat = len(seksi.get(t, []))
        assert dapat == harap, (
            f"UPDATE {t} di 0006: {dapat} (harap {harap}) — perbarui "
            "JUMLAH_UPDATE_HARAP bila 0006 memang diregenerasi")
    assert len(seksi.get("stok_barang", [])) == 47, (
        "seksi stok_barang di 0006 bukan 47 UPDATE — periksa file sumber")
    return seksi


def query_verifikasi(tabel, entri):
    """Satu SELECT count(*) sisa nilai lama chunk ini (HARUS 0)."""
    per_kolom = defaultdict(list)
    for _komen, upd in entri:
        m = POLA_UPDATE.match(upd)
        assert m, f"UPDATE tidak ter-parse: {upd[:100]}"
        _t, kolom, _baru, lama = m.groups()
        if lama not in per_kolom[kolom]:
            per_kolom[kolom].append(lama)
    syarat = " or ".join(
        f"btrim({kolom}) in ({', '.join(chr(39) + v + chr(39) for v in nilais)})"
        for kolom, nilais in sorted(per_kolom.items()))
    return (f"-- Verifikasi chunk ini (HARUS 0): jumlah baris yang masih "
            f"berisi nilai lama dari UPDATE di atas.\n"
            f"select count(*) as sisa_nilai_lama from public.{tabel} "
            f"where {syarat};")


def main():
    seksi = parse_0006()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    # Bersihkan chunk lama supaya tidak ada file usang bila rencana berubah.
    for lama in OUT_DIR.glob("*.sql"):
        lama.unlink()
    total = 0
    for nama_file, tabel, bagian in RENCANA:
        entri = seksi[tabel]
        if bagian == "a":
            entri = entri[:SERVIS_A]
            label = f"{tabel}, bagian a dari 2 — {len(entri)} UPDATE"
        elif bagian == "b":
            entri = entri[SERVIS_A:]
            label = f"{tabel}, bagian b dari 2 — {len(entri)} UPDATE"
        else:
            label = f"{tabel} — {len(entri)} UPDATE"
        isi = []
        isi.append(f"-- Chunk {nama_file[:-4]} dari migrasi 0006 (Title Case) — "
                   f"JANGAN EDIT, diregenerasi oleh scripts/pecah-migrasi-0006.py.")
        isi.append("-- Jalankan setelah 0005. Urutan chunk bebas (tiap UPDATE "
                   "independen, WHERE nilai lama). IDEMPOTEN.")
        isi.append(f"-- Seksi: {label}.")
        isi.append("")
        for komen, upd in entri:
            isi.append(komen)
            isi.append(upd)
        isi.append(query_verifikasi(tabel, entri))
        teks = "\n".join(isi) + "\n"
        jumlah_baris = teks.count("\n")  # baris sebenarnya (query verifikasi 2 baris)
        assert jumlah_baris <= BATAS_BARIS, (
            f"{nama_file}: {jumlah_baris} baris (batas {BATAS_BARIS})")
        (OUT_DIR / nama_file).write_text(teks, encoding="utf-8")
        total += len(entri)
        print(f"{nama_file}: {len(entri)} UPDATE, {jumlah_baris} baris")
    assert total == 166, f"total UPDATE chunk: {total} (harap 166)"
    print(f"total {total} UPDATE di {len(RENCANA)} chunk "
          f"(stok_barang 47 UPDATE tidak dipecah — sudah jalan di live)")


if __name__ == "__main__":
    main()

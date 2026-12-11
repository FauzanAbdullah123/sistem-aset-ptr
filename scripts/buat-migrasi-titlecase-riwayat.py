#!/usr/bin/env python3
"""Generate migrasi Title Case RIWAYAT (0007) + mapping markdown.

Keputusan Zan 11 Des 2026 09:17 WIB: snapshot nama barang di riwayat
(permintaan_barang.nama_barang, stok_transaksi.nama_barang,
pengadaan_item.nama_barang) JUGA diselaraskan ke Title Case / nama standar
— jangan dibiarkan apa adanya (keputusan sebelumnya di 0006 sengaja
membiarkan riwayat utuh; keputusan baru ini membatalkannya).

Nilai BARU:
- Bila snapshot cocok dengan nama LAMA master (perbandingan tanpa peduli
  huruf + spasi digabung) -> nama standar dari
  supabase/mapping-kode-barang-2026-12-11.md (hasil standardisasi 0005).
- Bila tidak cocok dengan master mana pun (mis. 17 item pengadaan yang
  barang_id-nya NULL) -> Title Case dari teks yang ada, pakai aturan
  titleCaseID yang sama (normalisasi_titlecase.py).

Nilai LAMA: seed LAMA (commit 30e9924, sebelum standardisasi) — SAMA
seperti 0005/0006. JANGAN baca git HEAD (berisi seed baru).

UPDATE per nilai, WHERE btrim(nama_barang) = 'nilai lama' (seperti 0006)
supaya spasi di ujung nilai live tidak menggagalkan pencocokan.
IDEMPOTEN, aman diulang. JANGAN ubah 0005/0006 (0006 sedang dijalankan
di Supabase live dari commit 5a7517a yang ter-pin).

Setelah 0007 jalan, jalankan supabase/diagnostik-title-case.sql (tahap
0007) — hasilnya HARUS 0 baris.

Jalankan: python3 scripts/buat-migrasi-titlecase-riwayat.py
Output: supabase/migrations/202612100007_title_case_riwayat.sql
        supabase/mapping-title-case-riwayat-2026-12-11.md
JANGAN klaim migrasi sudah jalan di Supabase — parent menjalankannya
via browser seperti migrasi sebelumnya. Urutan: 0005 -> 0006 -> 0007.
"""
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from normalisasi_titlecase import title_case

REPO = Path(__file__).resolve().parent.parent
# Commit terakhir SEBELUM standardisasi (seed masih berisi nilai lama).
SEED_LAMA_REF = "30e9924"
OUT_SQL = REPO / "supabase" / "migrations" / "202612100007_title_case_riwayat.sql"
OUT_MD = REPO / "supabase" / "mapping-title-case-riwayat-2026-12-11.md"
MAP_KODE = REPO / "supabase" / "mapping-kode-barang-2026-12-11.md"


def head(nama_file):
    r = subprocess.run(["git", "show", f"{SEED_LAMA_REF}:{nama_file}"],
                       capture_output=True, text=True, cwd=REPO)
    assert r.returncode == 0, f"git show {nama_file} gagal: {r.stderr}"
    return r.stdout


def split_top(s):
    parts, cur, q = [], "", False
    for ch in s:
        if ch == "'":
            q = not q
            cur += ch
        elif ch == "," and not q:
            parts.append(cur.strip())
            cur = ""
        else:
            cur += ch
    parts.append(cur.strip())
    return parts


def unq(v):
    if v is None:
        return None
    v = v.strip()
    if v in ("NULL", "null"):
        return None
    if len(v) >= 2 and v[0] == "'" and v[-1] == "'":
        return v[1:-1].replace("''", "'")
    return v


def sql_str(v):
    return "'" + str(v).replace("'", "''") + "'"


def baris_values(sql, awalan_insert):
    """Kembalikan list tuple kolom untuk baris VALUES di bawah INSERT tertentu."""
    out, aktif = [], False
    for line in sql.split("\n"):
        t = line.strip()
        if t.startswith(awalan_insert):
            aktif = True
            continue
        if aktif and t.startswith("("):
            isi = t[1:-2] if t.endswith("),") else t[1:-1] if t.endswith(")") else t[1:]
            out.append(split_top(isi))
        elif aktif and t.endswith(";"):
            aktif = False
    return out


def kunci(s):
    """Kunci pencocokan: huruf kecil, spasi digabung (btrim + collapse)."""
    return " ".join((s or "").split()).lower()


def main():
    # ---- Peta nama lama master -> nama standar (dari mapping 0005) ----
    peta = {}  # kunci(nama lama) -> (nama lama, nama baru, kode baru)
    for line in MAP_KODE.read_text(encoding="utf-8").split("\n"):
        m = re.match(r"^\| (ATK-\d+) \| (.*?) \| (.*?) \| ([A-Z]+) \| ([A-Z]+-\d+) \|$", line)
        if m:
            kode_lama, lama, baru, _jenis, kode_baru = m.groups()
            peta[kunci(lama)] = (lama, baru, kode_baru)

    sql_stok = head("supabase/seed-stok.sql")
    # (tabel, kolom, indeks di VALUES)
    SUMBER = [
        ("permintaan_barang", "nama_barang", 5, "insert into public.permintaan_barang"),
        ("stok_transaksi", "nama_barang", 3, "insert into public.stok_transaksi"),
        ("pengadaan_item", "nama_barang", 1, "insert into public.pengadaan_item"),
    ]
    # (tabel, kolom, lama, baru, jumlah_baris, sumber)
    PERUBAHAN = []  # sumber: "master" | "titlecase"
    TIDAK_BERUBAH = Counter()
    for tabel, kolom, idx, awalan in SUMBER:
        rows = baris_values(sql_stok, awalan)
        hitung = Counter(unq(r[idx]) for r in rows if unq(r[idx]) is not None)
        for lama, n in sorted(hitung.items()):
            lama_b = " ".join(lama.split())
            entri = peta.get(kunci(lama))
            if entri is not None:
                _, baru, _kode = entri
                sumber = "master"
            else:
                baru = title_case(lama_b)
                sumber = "titlecase"
            if baru == lama_b:
                TIDAK_BERUBAH[(tabel, kolom)] += n
            else:
                PERUBAHAN.append((tabel, kolom, lama_b, baru, n, sumber))

    # Gabungkan bila nilai lama yang sama muncul di beberapa tabel? Tidak —
    # tiap tabel butuh UPDATE sendiri. Tapi bila nilai lama yang sama muncul
    # dua kali di tabel yang sama (tidak mungkin: Counter sudah menggabung),
    # aman. Urutkan per tabel.
    PERUBAHAN.sort(key=lambda p: (p[0], p[2]))

    # ---- Tulis SQL ----
    out = []
    out.append("-- Migrasi Title Case RIWAYAT (Zan, 11 Des 2026 09:17 WIB): snapshot")
    out.append("-- nama barang di riwayat JUGA diselaraskan (keputusan baru — 0006")
    out.append("-- sengaja membiarkan riwayat utuh, keputusan ini membatalkannya).")
    out.append("-- Nilai baru = nama standar 0005 bila snapshot cocok dengan nama")
    out.append("-- lama master; bila tidak cocok (mis. 17 item pengadaan manual),")
    out.append("-- Title Case dari teks yang ada (aturan titleCaseID yang sama).")
    out.append("-- UPDATE per nilai (WHERE btrim exact — spasi di ujung nilai live")
    out.append("-- tidak menggagalkan pencocokan). IDEMPOTEN, aman diulang.")
    out.append("-- JANGAN jalankan sebelum 0005 + 0006. Urutan: 0005 -> 0006 -> 0007.")
    out.append("-- SETELAH migrasi jalan, jalankan supabase/diagnostik-title-case.sql")
    out.append("-- (tahap 0007): hasilnya HARUS 0 baris; tiap baris yang muncul =")
    out.append("-- nilai lama yang masih tersisa — jalankan UPDATE itu satu per satu.")
    out.append("")
    tabel_saat_ini = None
    for tabel, kolom, lama, baru, n, sumber in PERUBAHAN:
        if tabel != tabel_saat_ini:
            total_t = sum(v for (t, c, l, b, v, s) in PERUBAHAN if t == tabel)
            out.append(f"-- ---------- {tabel} ({total_t} baris terdampak) ----------")
            tabel_saat_ini = tabel
        asal = "nama standar 0005" if sumber == "master" else "title_case teks"
        out.append(f"-- {kolom}: {lama!r} -> {baru!r} ({n} baris; {asal})")
        out.append(f"update public.{tabel} set {kolom} = {sql_str(baru)} where btrim({kolom}) = {sql_str(lama)};")
    out.append("")
    out.append("-- Verifikasi (angka yang diharapkan ada di komentar tiap baris):")
    out.append("select 'permintaan_barang' as tabel, count(*) as jumlah from public.permintaan_barang; -- harap 334")
    out.append("select 'stok_transaksi' as tabel, count(*) as jumlah from public.stok_transaksi; -- harap 346")
    out.append("select 'pengadaan_item' as tabel, count(*) as jumlah from public.pengadaan_item; -- harap 29")
    OUT_SQL.write_text("\n".join(out) + "\n", encoding="utf-8")

    # ---- Tulis mapping markdown ----
    md = []
    md.append("# Mapping Title Case Riwayat — 11 Desember 2026")
    md.append("")
    md.append("Keputusan Zan 11 Des 2026 09:17 WIB: snapshot nama barang di riwayat (`permintaan_barang.nama_barang`, `stok_transaksi.nama_barang`, `pengadaan_item.nama_barang`) JUGA diselaraskan — jangan dibiarkan apa adanya. Nilai baru = nama standar 0005 bila snapshot cocok dengan nama lama master; bila tidak cocok dengan master mana pun (barang manual di pengadaan), Title Case dari teks yang ada (aturan titleCaseID yang sama, pengecualian kode/nomor model/akronim tetap berlaku).")
    md.append("")
    md.append(f"Total nilai berbeda yang berubah: **{len(PERUBAHAN)}** (jumlah baris = total kemunculan nilai itu di seed lama).")
    md.append("")
    tabel_saat_ini = None
    for tabel, kolom, lama, baru, n, sumber in PERUBAHAN:
        if tabel != tabel_saat_ini:
            md.append(f"## {tabel}")
            md.append("")
            md.append("| Nilai lama | Nilai baru | Baris | Sumber |")
            md.append("|---|---|---|---|")
            tabel_saat_ini = tabel
        asal = "Nama standar 0005" if sumber == "master" else "Title Case teks"
        md.append(f"| {lama} | {baru} | {n} | {asal} |")
    md.append("")
    md.append("## Nilai yang sudah sesuai (tidak berubah)")
    md.append("")
    for (tabel, kolom), n in sorted(TIDAK_BERUBAH.items()):
        md.append(f"- {tabel}.{kolom}: {n} baris sudah sesuai")
    md.append("")
    md.append("## Catatan")
    md.append("")
    md.append("- Hanya casing/ejaan nama yang berubah; jumlah baris, jumlah, harga, total, dan status TIDAK berubah (334 permintaan, 346 transaksi, 29 item pengadaan; total Disetujui tetap Rp21.105.885, total MASUK tetap Rp21.658.796).")
    md.append("- `barang_id` (tautan ke master) TIDAK diubah: 17 item pengadaan manual tetap NULL; 12 item yang sudah tertaut tetap tertaut.")
    md.append("- Nilai yang ejaannya tidak jelas dan tidak boleh ditebak tetap mengikuti aturan titleCaseID yang sama (mis. `BABR` tetap `BABR`).")
    md.append("")
    OUT_MD.write_text("\n".join(md) + "\n", encoding="utf-8")
    total_baris = sum(n for *_, n, _s in PERUBAHAN)
    per_tabel = {}
    for tabel, _k, _l, _b, n, _s in PERUBAHAN:
        per_tabel[tabel] = per_tabel.get(tabel, 0) + n
    print(f"perubahan nilai berbeda: {len(PERUBAHAN)} ({total_baris} kemunculan baris)")
    for t, n in sorted(per_tabel.items()):
        print(f"  {t}: {n} baris")
    print(f"ditulis {OUT_SQL} dan {OUT_MD}")


if __name__ == "__main__":
    main()

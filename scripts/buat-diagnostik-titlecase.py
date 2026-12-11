#!/usr/bin/env python3
"""Bangun supabase/diagnostik-title-case.sql dari migrasi 0006 + 0007.

Diagnostik ini dijalankan di Supabase SQL Editor SETELAH migrasi 0006
(tahap 0006) dan SETELAH migrasi 0007 (tahap 0006 + 0007).
Hasilnya HARUS 0 baris pada tahap yang sudah dijalankan. Tiap baris yang
muncul = satu nilai LAMA yang masih tersisa di database (UPDATE-nya
terlewat — mis. salah ketik saat pengetikan manual ke SQL Editor).
Perbaiki dengan menjalankan UPDATE itu satu per satu (nilai baru ada di
supabase/mapping-title-case-2026-12-11.md untuk 0006 dan
supabase/mapping-title-case-riwayat-2026-12-11.md untuk 0007):
    update public.<tabel> set <kolom> = '<nilai baru>'
    where btrim(<kolom>) = '<nilai lama>';

Satu SELECT per pasangan (tahap, tabel, kolom) dengan IN berisi semua
nilai lama di kolom itu — jadi satu nilai yang terlewat langsung ketahuan
tahap, kolom, dan nilainya, tanpa harus memeriksa UPDATE satu per satu.

Sumber kebenaran = file migrasi itu sendiri (di-parse, bukan diregenerasi
dari seed) supaya diagnostik selalu cocok dengan file yang dijalankan.
Jalankan ulang script ini setiap kali 0006/0007 diregenerasi:
    python3 scripts/buat-diagnostik-titlecase.py
"""
import re
from collections import defaultdict
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
MIGRASI = [
    ("0006", REPO / "supabase" / "migrations" / "202612100006_title_case.sql"),
    ("0007", REPO / "supabase" / "migrations" / "202612100007_title_case_riwayat.sql"),
]
OUT_SQL = REPO / "supabase" / "diagnostik-title-case.sql"
# Jumlah UPDATE di tiap migrasi saat dibuat (11 Des 2026). Kalau salah satu
# migrasi diregenerasi dan jumlahnya berubah, perbarui angka ini — script
# gagal dengan sengaja supaya diagnostik tidak diam-diam tidak lengkap.
JUMLAH_UPDATE_HARAP = {"0006": 213, "0007": 67}


def sql_str(v):
    return "'" + str(v).replace("'", "''") + "'"


def main():
    pola = re.compile(
        r"^update public\.(\w+) set (\w+) = '((?:[^']|'')*)' "
        r"where btrim\(\2\) = '((?:[^']|'')*)';$")
    # (tahap, tabel, kolom) -> [nilai lama]
    per_kolom = defaultdict(list)
    total = 0
    for tahap, path in MIGRASI:
        jumlah = 0
        for line in path.read_text(encoding="utf-8").split("\n"):
            m = pola.match(line.strip())
            if not m:
                continue
            tabel, kolom, baru, lama = m.groups()
            per_kolom[(tahap, tabel, kolom)].append(lama.replace("''", "'"))
            jumlah += 1
        harap = JUMLAH_UPDATE_HARAP[tahap]
        assert jumlah == harap, (
            f"UPDATE ter-parse di {tahap}: {jumlah} (harap {harap}) — "
            "perbarui JUMLAH_UPDATE_HARAP bila migrasi memang diregenerasi")
        total += jumlah
    assert per_kolom, "tidak ada UPDATE ter-parse dari migrasi"

    out = []
    out.append("-- Diagnostik pasca-migrasi Title Case (0006 + 0007) — 11 Des 2026.")
    out.append("-- Jalankan di Supabase SQL Editor SETELAH migrasi 0006, lalu lagi")
    out.append("-- SETELAH migrasi 0007. Hasil HARUS 0 baris pada tahap yang sudah")
    out.append("-- dijalankan (setelah 0006 saja, baris tahap 0007 wajar masih ada).")
    out.append("-- Tiap baris yang muncul = satu nilai LAMA yang masih tersisa di")
    out.append("-- database (UPDATE-nya terlewat — mis. salah ketik saat pengetikan")
    out.append("-- manual ke SQL Editor). Perbaiki dengan menjalankan UPDATE itu")
    out.append("-- satu per satu (nilai baru ada di mapping-title-case-2026-12-11.md")
    out.append("-- untuk tahap 0006 dan mapping-title-case-riwayat-2026-12-11.md")
    out.append("-- untuk tahap 0007):")
    out.append("--   update public.<tabel> set <kolom> = '<nilai baru>' where btrim(<kolom>) = '<nilai lama>';")
    out.append("-- Dibangkitkan otomatis dari 202612100006_title_case.sql dan")
    out.append("-- 202612100007_title_case_riwayat.sql oleh")
    out.append("-- scripts/buat-diagnostik-titlecase.py — jangan edit manual.")
    out.append("")
    blok = []
    for (tahap, tabel, kolom), nilais in sorted(per_kolom.items()):
        unik = sorted(set(nilais))
        daftar = ", ".join(sql_str(v) for v in unik)
        blok.append(
            f"select '{tahap}' as tahap, '{tabel}.{kolom}' as field, "
            f"btrim({kolom}) as nilai_lama, "
            f"count(*) as jumlah from public.{tabel} "
            f"where btrim({kolom}) in ({daftar}) group by btrim({kolom})")
    out.append("\nunion all\n".join(blok))
    out.append("order by 1, 2, 3;")
    OUT_SQL.write_text("\n".join(out) + "\n", encoding="utf-8")
    print(f"ditulis {OUT_SQL}")
    print(f"  {total} nilai lama dalam {len(per_kolom)} pasangan (tahap, tabel, kolom)")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Bangun supabase/diagnostik-title-case.sql dari migrasi 0006.

Diagnostik ini dijalankan di Supabase SQL Editor SETELAH migrasi 0006.
Hasilnya HARUS 0 baris. Tiap baris yang muncul = satu nilai LAMA yang
masih tersisa di database (UPDATE-nya terlewat — mis. salah ketik saat
pengetikan manual 0006 ke SQL Editor). Perbaiki dengan menjalankan
UPDATE itu satu per satu (nilai baru ada di
supabase/mapping-title-case-2026-12-11.md):
    update public.<tabel> set <kolom> = '<nilai baru>'
    where btrim(<kolom>) = '<nilai lama>';

Satu SELECT per pasangan (tabel, kolom) dengan IN berisi semua nilai lama
di kolom itu — jadi satu nilai yang terlewat langsung ketahuan kolom dan
nilainya, tanpa harus memeriksa 213 UPDATE satu per satu.

Sumber kebenaran = file 0006 itu sendiri (di-parse, bukan diregenerasi
dari seed) supaya diagnostik selalu cocok dengan file yang dijalankan.
Jalankan ulang script ini setiap kali 0006 diregenerasi:
    python3 scripts/buat-diagnostik-titlecase.py
"""
import re
from collections import defaultdict
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
IN_SQL = REPO / "supabase" / "migrations" / "202612100006_title_case.sql"
OUT_SQL = REPO / "supabase" / "diagnostik-title-case.sql"
# Jumlah UPDATE di 0006 saat dibuat (11 Des 2026). Kalau 0006 diregenerasi
# dan jumlahnya berubah, perbarui angka ini — script gagal dengan sengaja
# supaya diagnostik tidak diam-diam tidak lengkap.
JUMLAH_UPDATE_HARAP = 213


def sql_str(v):
    return "'" + str(v).replace("'", "''") + "'"


def main():
    pola = re.compile(
        r"^update public\.(\w+) set (\w+) = '((?:[^']|'')*)' "
        r"where btrim\(\2\) = '((?:[^']|'')*)';$")
    per_kolom = defaultdict(list)  # (tabel, kolom) -> [nilai lama]
    jumlah = 0
    for line in IN_SQL.read_text(encoding="utf-8").split("\n"):
        m = pola.match(line.strip())
        if not m:
            continue
        tabel, kolom, baru, lama = m.groups()
        per_kolom[(tabel, kolom)].append(lama.replace("''", "'"))
        jumlah += 1
    assert jumlah == JUMLAH_UPDATE_HARAP, (
        f"UPDATE ter-parse di 0006: {jumlah} (harap {JUMLAH_UPDATE_HARAP}) — "
        "perbarui JUMLAH_UPDATE_HARAP bila 0006 memang diregenerasi")
    assert per_kolom, "tidak ada UPDATE ter-parse dari 0006"

    out = []
    out.append("-- Diagnostik pasca-migrasi 0006 (Title Case) — 11 Des 2026.")
    out.append("-- Jalankan di Supabase SQL Editor SETELAH migrasi 0006.")
    out.append("-- Hasil HARUS 0 baris. Tiap baris yang muncul = satu nilai LAMA yang")
    out.append("-- masih tersisa di database (UPDATE-nya terlewat — mis. salah ketik")
    out.append("-- saat pengetikan manual ke SQL Editor). Perbaiki dengan menjalankan")
    out.append("-- UPDATE itu satu per satu (nilai baru ada di")
    out.append("-- supabase/mapping-title-case-2026-12-11.md):")
    out.append("--   update public.<tabel> set <kolom> = '<nilai baru>' where btrim(<kolom>) = '<nilai lama>';")
    out.append("-- Dibangkitkan otomatis dari 202612100006_title_case.sql oleh")
    out.append("-- scripts/buat-diagnostik-titlecase.py — jangan edit manual.")
    out.append("")
    blok = []
    for (tabel, kolom), nilais in sorted(per_kolom.items()):
        unik = sorted(set(nilais))
        daftar = ", ".join(sql_str(v) for v in unik)
        blok.append(
            f"select '{tabel}.{kolom}' as field, btrim({kolom}) as nilai_lama, "
            f"count(*) as jumlah from public.{tabel} "
            f"where btrim({kolom}) in ({daftar}) group by btrim({kolom})")
    out.append("\nunion all\n".join(blok))
    out.append("order by 1, 2;")
    OUT_SQL.write_text("\n".join(out) + "\n", encoding="utf-8")
    print(f"ditulis {OUT_SQL}")
    print(f"  {jumlah} nilai lama dalam {len(per_kolom)} pasangan (tabel, kolom)")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Uji ketahanan migrasi 0005 terhadap salah ketik nama (regresi live 11 Des 2026).

Latar: migrasi 0005 versi lama gagal di Supabase live karena Fase 1
mencocokkan nama persis — browser mengetik file 409 baris manual (paste
diblokir) dan satu karakter nama meleset (O jadi 0), ATK-009 tidak pindah
ke TMP, Fase 2 tabrakan unique constraint. Versi baru Fase 1 TIDAK
mencocokkan nama sama sekali (satu statement LIKE 'ATK-%' + jenis NULL),
jadi salah ketik nama apa pun tidak boleh lagi menggagalkan migrasi.

Skenario (masing-masing di tabel fresh, katalog lama dari 30e9924):
  1. O->0: 'Pita Epson SO15531/15086' jadi 'Pita Epson S015531/15086'
     (persis kasus live 11 Des 2026).
  2. Spasi ujung: 'Pita E-print SO10031' jadi 'Pita E-print SO10031 '
     (varian dari Excel).
  3. Idempotensi: jalankan 0005 dua kali di skenario 1 -> keadaan sama.
Setiap skenario menegaskan 181 barang berakhir benar: jenis terisi,
kode unik per prefix, urut 001..N, tanpa TMP tersisa, dan nama baris yang
namanya dikorupsi tetap jadi nama standar (Fase 2 mengunci kode TMP,
bukan nama).

Jalankan: python3 scripts/qa-migrasi-typo.py
Butuh env (pgserver/psycopg ada di user site-packages):
  PYTHONPATH=/home/hatch/.local/lib/python3.12/site-packages
  LD_LIBRARY_PATH=/home/hatch/.local/lib/python3.12/site-packages/pgserver.libs:/home/hatch/.local/lib/python3.12/site-packages/pgserver/pginstall/lib
Keluar non-zero bila ada cek yang gagal.
"""
import shutil
import sys
from pathlib import Path

import importlib.util

# buat-migrasi-kode-barang.py memakai strip di nama file, jadi tidak bisa
# di-import biasa — muat berdasarkan path (dipakai hanya untuk parser
# katalog lama baca_katalog()).
_spec = importlib.util.spec_from_file_location(
    "buat_migrasi_kode_barang",
    Path(__file__).resolve().parent / "buat-migrasi-kode-barang.py")
_mod = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_mod)
baca_katalog = _mod.baca_katalog

import pgserver
import psycopg

REPO = Path(__file__).resolve().parent.parent
MIGRASI = REPO / "supabase" / "migrations" / "202612100005_kode_barang_jenis.sql"
JENIS_HARAP = {"ATK": 114, "AKB": 23, "OBT": 13, "ELK": 10, "KMN": 11, "AUL": 10}

DDL_STOK = """
create table public.stok_barang (
  id bigserial primary key,
  kode_barang text unique not null,
  nama_barang text not null,
  satuan text, harga_satuan integer, stok_awal integer,
  stok_minimum integer, keterangan text
);
"""
DDL_PENGADAAN_ITEM = """
create table public.pengadaan_item (
  id bigserial primary key,
  pengadaan_id bigint, nama_barang text, qty integer
);
"""


def siapkan(cur, korupsi):
    """Buat ulang tabel + isi 181 baris katalog lama (satu nama dikorupsi)."""
    cur.execute("drop table if exists public.pengadaan_item cascade;")
    cur.execute("drop table if exists public.stok_barang cascade;")
    cur.execute(DDL_STOK)
    cur.execute(DDL_PENGADAAN_ITEM)
    items = baca_katalog()
    assert len(items) == 181
    baris = []
    for b in items:
        nama = korupsi(b["kode_lama"], b["nama_lama"])
        baris.append((b["kode_lama"], nama, b["satuan"], b["harga"],
                      b["awal"], b["minimum"], "Seed Sistem ATK 2026"))
    cur.executemany(
        "insert into public.stok_barang "
        "(kode_barang, nama_barang, satuan, harga_satuan, stok_awal, "
        "stok_minimum, keterangan) values (%s, %s, %s, %s, %s, %s, %s)",
        baris)


def verifikasi(cur, label):
    gagal, ok = [], []

    def cek(nama, dapat, harap):
        (ok if dapat == harap else gagal).append(f"{nama}: {dapat} (harap {harap})")

    cur.execute("select count(*) from public.stok_barang")
    cek("jumlah barang", cur.fetchone()[0], 181)
    cur.execute("select count(*) from public.stok_barang where jenis_barang is null")
    cek("barang tanpa jenis", cur.fetchone()[0], 0)
    cur.execute("select jenis_barang, count(*) from public.stok_barang "
                "group by jenis_barang order by jenis_barang")
    for jenis, jml in cur.fetchall():
        cek(f"barang jenis {jenis}", jml, JENIS_HARAP[jenis])
    cur.execute("select count(*) from (select kode_barang from public.stok_barang "
                "group by kode_barang having count(*)>1) d")
    cek("kode duplikat", cur.fetchone()[0], 0)
    cur.execute("select count(*) from (select lower(btrim(nama_barang)) from "
                "public.stok_barang group by 1 having count(*)>1) d")
    cek("nama duplikat (case-insensitive)", cur.fetchone()[0], 0)
    cur.execute("select count(*) from public.stok_barang "
                "where split_part(kode_barang,'-',1) <> jenis_barang")
    cek("kode prefix != jenis", cur.fetchone()[0], 0)
    cur.execute("select jenis_barang, array_agg(cast(split_part(kode_barang,'-',2) as int)) "
                "from public.stok_barang group by jenis_barang")
    for jenis, nomors in cur.fetchall():
        cek(f"kode {jenis} urut 001..{len(nomors):03d}",
            sorted(nomors), list(range(1, len(nomors) + 1)))
    cur.execute("select count(*) from public.stok_barang where kode_barang like 'TMP-%'")
    cek("kode TMP tersisa", cur.fetchone()[0], 0)
    cur.execute("select count(*) from information_schema.columns where "
                "table_schema='public' and table_name='pengadaan_item' "
                "and column_name='barang_id'")
    cek("kolom pengadaan_item.barang_id ada", cur.fetchone()[0], 1)
    # Baris yang namanya dikorupsi harus tetap jadi nama standar.
    cur.execute("select nama_barang from public.stok_barang where kode_barang='ATK-068'")
    cek("ATK-068 nama standar", cur.fetchone()[0], "Pita Epson SO15531/15086")
    cur.execute("select nama_barang from public.stok_barang where kode_barang='ATK-009'")
    cek("ATK-009 = BABR", cur.fetchone()[0], "BABR")
    cur.execute("select nama_barang from public.stok_barang where kode_barang='ATK-067'")
    cek("ATK-067 nama standar", cur.fetchone()[0], "Pita E-Print SO10031")
    cur.execute("select count(*) from public.stok_barang "
                "where nama_barang like '%S015531%'")
    cek("nama korup S015531 tersisa", cur.fetchone()[0], 0)
    cur.execute("select count(*) from public.stok_barang "
                "where nama_barang <> btrim(nama_barang)")
    cek("nama ber-spasi ujung tersisa", cur.fetchone()[0], 0)

    print(f"\n--- HASIL {label} ---")
    for s in ok:
        print(f"  OK   {s}")
    for s in gagal:
        print(f"  GAGAL {s}")
    return len(gagal)


def jalankan_migrasi(cur):
    cur.execute(MIGRASI.read_text(encoding="utf-8"))


def main():
    shutil.rmtree("/tmp/pg-qa-typo", ignore_errors=True)
    server = pgserver.get_server("/tmp/pg-qa-typo")
    uri = server.get_uri("postgres")
    print(f"Postgres lokal: {uri}")
    total_gagal = 0
    try:
        with psycopg.connect(uri, autocommit=True) as conn:
            with conn.cursor() as cur:
                print("== Skenario 1: nama O->0 ('Pita Epson S015531/15086') ==")
                siapkan(cur, lambda kode, nama:
                        "Pita Epson S015531/15086" if kode == "ATK-009" else nama)
                jalankan_migrasi(cur)
                total_gagal += verifikasi(cur, "SKENARIO 1 (O->0)")

                print("\n== Skenario 3: idempotensi — 0005 dijalankan kedua kali ==")
                jalankan_migrasi(cur)
                total_gagal += verifikasi(cur, "SKENARIO 3 (idempotensi)")

                print("\n== Skenario 2: nama ber-spasi ujung ('Pita E-print SO10031 ') ==")
                siapkan(cur, lambda kode, nama:
                        "Pita E-print SO10031 " if kode == "ATK-010" else nama)
                jalankan_migrasi(cur)
                total_gagal += verifikasi(cur, "SKENARIO 2 (spasi ujung)")
        print(f"\nRINGKASAN qa-migrasi-typo: total gagal={total_gagal}")
        sys.exit(1 if total_gagal else 0)
    finally:
        server.cleanup()


if __name__ == "__main__":
    main()

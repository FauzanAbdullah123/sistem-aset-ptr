#!/usr/bin/env python3
"""QA lokal chunk migrasi 0006 di PostgreSQL sementara (pgserver).

Jalur yang diuji (Zan, 11 Des 2026): FASE A qa-stok-local.py
(0001+0002 + seed FFI/kendaraan/servis + 0003 + SEED STOK LAMA +
0004 + 0005), lalu CHUNK 0006 (01..07) BUKAN file 0006 utuh —
membuktikan chunk-chunk itu mengubah data lama dengan benar, persis
seperti yang akan dijalankan parent via browser satu per satu.

PENTING: SEMUA seed di sini diambil dari commit 30e9924 (sebelum
Title Case), BUKAN dari git HEAD — seed HEAD sudah berisi nilai BARU
(commit 3dbd58c), sehingga DB lokal dari HEAD tidak lagi berisi nilai
lama dan tes konversi jadi hampa (diagnostik pra-chunk hanya 5 baris,
bukan 166). Dengan seed lama, DB lokal mereplikasi persis keadaan live
sebelum 0006: diagnostik tahap 0006 = 166 baris.

Memverifikasi:
- sebelum chunk: diagnostik tahap 0006 = 166 baris (situasi live saat
  ini: 213 - 47 stok_barang yang sudah terkonversi),
- tiap chunk: query verifikasi di akhir chunk = 0 (sisa nilai lama 0),
- setelah semua chunk: diagnostik tahap 0006 = 0 baris,
- chunk 2x (idempotensi): diagnostik tetap 0, total tidak berubah,
- total tetap: 283 aset, 59 kendaraan, 166 servis, 181 barang,
  334 permintaan, 346 transaksi, 2 pengadaan, 29 item; total Disetujui
  November 2026 Rp21.105.885; total pembelian MASUK Rp21.658.796;
  per divisi & per minggu sama seperti qa-stok-local.py,
- konvergensi Title Case untuk semua field cakupan 0006 (sisa 0),
- byte-identitas: entri (komentar + UPDATE) di chunk == entri di 0006
  untuk seksi yang sama, dalam urutan yang sama,
- determinisme generator: jalankan ulang scripts/pecah-migrasi-0006.py,
  hash file chunk tidak berubah.

Pakai: python3 scripts/qa-chunk-0006.py
Butuh env (pgserver/psycopg ada di user site-packages):
  PYTHONPATH=/home/hatch/.local/lib/python3.12/site-packages
  LD_LIBRARY_PATH=/home/hatch/.local/lib/python3.12/site-packages/pgserver.libs:/home/hatch/.local/lib/python3.12/site-packages/pgserver/pginstall/lib
"""
import hashlib
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from normalisasi_titlecase import title_case  # noqa: E402

import pgserver
import psycopg

REPO = Path(__file__).resolve().parent.parent
CHUNK_DIR = REPO / "supabase" / "migrations" / "0006-chunks"
CHUNKS = ["01-assets.sql", "02-kendaraan.sql", "03-master_items.sql",
          "04-permintaan_barang.sql", "05-servis_kendaraan-a.sql",
          "06-servis_kendaraan-b.sql", "07-stok_transaksi.sql"]
JUMLAH_UPDATE_CHUNK = {"01-assets.sql": 13, "02-kendaraan.sql": 18,
                       "03-master_items.sql": 8, "04-permintaan_barang.sql": 2,
                       "05-servis_kendaraan-a.sql": 62,
                       "06-servis_kendaraan-b.sql": 61,
                       "07-stok_transaksi.sql": 2}

TARGETS = {
    "stok_barang": 181, "assets": 283, "kendaraan": 59, "servis": 166,
    "masuk": 82, "keluar": 264, "permintaan": 334,
    "pengadaan": 2, "pengadaan_item": 29,
}
TOTAL_DSETUJUI = 21105885
TOTAL_MASUK = 21658796
PER_DIVISI = {"UFS": 3694893, "Kino GT": 4489591, "Kino MT": 3792310,
              "FFI": 3346266, "Head Office": 1360828, "Unilever": 4421997}
PER_MINGGU = {45: 3999826, 46: 4858196, 47: 5362873, 48: 6884990}

# Field cakupan Title Case 0006 (sama seperti FIELD_TITLE_CASE di
# qa-stok-local.py, minus snapshot riwayat nama_barang yang baru
# ditangani migrasi 0007 — bukan oleh chunk ini).
FIELD_TITLE_CASE = [
    ("master_items", "name"),
    ("assets", "jenis"), ("assets", "nama"), ("assets", "spesifikasi"),
    ("assets", "divisi"), ("assets", "lokasi"), ("assets", "ruangan"),
    ("assets", "pengguna"), ("assets", "keterangan"),
    ("kendaraan", "merk"), ("kendaraan", "jenis_kendaraan"),
    ("kendaraan", "kategori"), ("kendaraan", "divisi"),
    ("kendaraan", "kondisi"), ("kendaraan", "catatan"),
    ("servis_kendaraan", "divisi"), ("servis_kendaraan", "jenis_service"),
    ("servis_kendaraan", "item"), ("servis_kendaraan", "satuan"),
    ("servis_kendaraan", "pic"), ("servis_kendaraan", "remark"),
    ("stok_barang", "nama_barang"), ("stok_barang", "satuan"),
    ("permintaan_barang", "divisi"), ("permintaan_barang", "pemohon"),
    ("stok_transaksi", "divisi"), ("stok_transaksi", "dicatat_oleh"),
    ("pengadaan", "divisi"), ("pengadaan", "pemohon"),
]


def jalankan(cur, path):
    cur.execute(Path(path).read_text(encoding="utf-8"))


def diagnostik_0006(cur):
    """Jumlah baris diagnostik tahap 0006 (harus 0 bila chunk lengkap)."""
    sql = (REPO / "supabase" / "diagnostik-title-case.sql").read_text(
        encoding="utf-8")
    cur.execute(sql)
    rows = cur.fetchall()
    return [r for r in rows if r[0] == "0006"], rows


def cek_total(cur, label):
    gagal = []
    ok = []

    def cek(nama, dapat, harap):
        (ok if dapat == harap else gagal).append(f"{nama}: {dapat} (harap {harap})")

    cur.execute("select count(*) from public.stok_barang")
    cek("stok_barang", cur.fetchone()[0], TARGETS["stok_barang"])
    cur.execute("select count(*) from public.assets")
    cek("assets", cur.fetchone()[0], TARGETS["assets"])
    cur.execute("select count(*) from public.kendaraan")
    cek("kendaraan", cur.fetchone()[0], TARGETS["kendaraan"])
    cur.execute("select count(*) from public.servis_kendaraan")
    cek("servis_kendaraan", cur.fetchone()[0], TARGETS["servis"])
    cur.execute("select count(*) from public.stok_transaksi where jenis='MASUK'")
    cek("transaksi MASUK", cur.fetchone()[0], TARGETS["masuk"])
    cur.execute("select count(*) from public.stok_transaksi where jenis='KELUAR'")
    cek("transaksi KELUAR", cur.fetchone()[0], TARGETS["keluar"])
    cur.execute("select count(*) from public.permintaan_barang")
    cek("permintaan_barang", cur.fetchone()[0], TARGETS["permintaan"])
    cur.execute("select count(*) from public.pengadaan")
    cek("pengadaan", cur.fetchone()[0], TARGETS["pengadaan"])
    cur.execute("select count(*) from public.pengadaan_item")
    cek("pengadaan_item", cur.fetchone()[0], TARGETS["pengadaan_item"])
    cur.execute("select coalesce(sum(total),0) from public.permintaan_barang where status='DISETUJUI'")
    cek("total Disetujui (Rp)", int(cur.fetchone()[0]), TOTAL_DSETUJUI)
    cur.execute("select coalesce(sum(total),0) from public.stok_transaksi where jenis='MASUK'")
    cek("total pembelian MASUK (Rp)", int(cur.fetchone()[0]), TOTAL_MASUK)
    cur.execute("select divisi, coalesce(sum(total),0) from public.permintaan_barang "
                "where status='DISETUJUI' group by divisi order by divisi")
    for divisi, total in cur.fetchall():
        cek(f"Disetujui {divisi} (Rp)", int(total), PER_DIVISI[divisi])
    cur.execute("select extract(week from tanggal)::int as mg, coalesce(sum(total),0) "
                "from public.permintaan_barang where status='DISETUJUI' group by mg order by mg")
    for mg, total in cur.fetchall():
        cek(f"Disetujui Minggu {mg} (Rp)", int(total), PER_MINGGU[mg])
    # Konvergensi Title Case cakupan 0006.
    sisa = []
    for tabel, kolom in FIELD_TITLE_CASE:
        cur.execute(f"select distinct {kolom} from public.{tabel} where {kolom} is not null")
        for (nilai,) in cur.fetchall():
            if title_case(nilai) != nilai:
                sisa.append((tabel, kolom, nilai))
    cek("nilai belum Title Case (cakupan 0006)", len(sisa), 0)
    for t, k, lama in sisa[:20]:
        print(f"   SISA {t}.{k}: {lama!r}")
    print(f"\n--- HASIL {label} ---")
    for s in ok:
        print(f"  OK   {s}")
    for s in gagal:
        print(f"  GAGAL {s}")
    return len(gagal)


def jalankan_chunk(cur, nama_file):
    """Jalankan satu chunk: UPDATE-nya, lalu query verifikasi akhirnya."""
    teks = (CHUNK_DIR / nama_file).read_text(encoding="utf-8")
    baris = [b for b in teks.split("\n") if b.strip()]
    updates = [b for b in baris if b.startswith("update public.")]
    verif = [b for b in baris if b.startswith("select count(*) as sisa_nilai_lama")]
    assert len(updates) == JUMLAH_UPDATE_CHUNK[nama_file], (
        f"{nama_file}: {len(updates)} UPDATE (harap {JUMLAH_UPDATE_CHUNK[nama_file]})")
    assert len(verif) == 1, f"{nama_file}: query verifikasi tidak ditemukan"
    assert len(baris) <= 130, f"{nama_file}: {len(baris)} baris (batas 130)"
    for u in updates:
        cur.execute(u)
    cur.execute(verif[0])
    return cur.fetchone()[0]


def cek_byte_identik():
    """Entri chunk == entri 0006 seksi yang sama, urutan sama."""
    import re
    pola_seksi = re.compile(r"^-- ---------- (\w+) \(.*\) ----------$")
    seksi = {}
    tabel = None
    for line in (REPO / "supabase" / "migrations" / "202612100006_title_case.sql"
                 ).read_text(encoding="utf-8").split("\n"):
        m = pola_seksi.match(line)
        if m:
            tabel = m.group(1)
            seksi[tabel] = []
            continue
        if line.startswith("-- Verifikasi"):
            break
        if tabel is not None and line.startswith(("update public.", "-- ")):
            seksi[tabel].append(line)
    rencana = [("01-assets.sql", "assets", None),
               ("02-kendaraan.sql", "kendaraan", None),
               ("03-master_items.sql", "master_items", None),
               ("04-permintaan_barang.sql", "permintaan_barang", None),
               ("05-servis_kendaraan-a.sql", "servis_kendaraan", "a"),
               ("06-servis_kendaraan-b.sql", "servis_kendaraan", "b"),
               ("07-stok_transaksi.sql", "stok_transaksi", None)]
    gagal = 0
    for nama_file, tabel, bagian in rencana:
        entri = seksi[tabel]
        if bagian == "a":
            entri = entri[:124]
        elif bagian == "b":
            entri = entri[124:]
        chunk_baris = [b for b in (CHUNK_DIR / nama_file).read_text(
            encoding="utf-8").split("\n")
            if b.startswith(("update public.", "-- ")) and
            not b.startswith("-- Chunk") and not b.startswith("-- Jalankan") and
            not b.startswith("-- Seksi") and not b.startswith("-- Verifikasi")]
        if chunk_baris != entri:
            print(f"  GAGAL byte-identik {nama_file}: {len(chunk_baris)} baris "
                  f"vs {len(entri)} di 0006")
            gagal += 1
        else:
            print(f"  OK   byte-identik {nama_file} ({len(entri)} baris)")
    return gagal


def hash_chunk():
    return {p.name: hashlib.sha256(p.read_bytes()).hexdigest()
            for p in sorted(CHUNK_DIR.glob("*.sql"))}


def main():
    import shutil
    shutil.rmtree("/tmp/pg-qa-chunk-0006", ignore_errors=True)
    mig = REPO / "supabase" / "migrations"
    SEED_LAMA_REF = "30e9924"
    seed_lama = Path("/tmp/seed-stok-lama-qa-chunk.sql")
    seed_lama.write_text(subprocess.run(
        ["git", "-C", str(REPO), "show", f"{SEED_LAMA_REF}:supabase/seed-stok.sql"],
        check=True, capture_output=True, text=True).stdout, encoding="utf-8")
    # Seed FFI/kendaraan/servis JUGA dari 30e9924: seed HEAD sudah berisi
    # nilai Title Case baru, jadi tidak mereplikasi keadaan live pra-0006.
    seed_ffi = Path("/tmp/seed-ffi-lama-qa-chunk.sql")
    seed_kendaraan = Path("/tmp/seed-kendaraan-lama-qa-chunk.sql")
    seed_servis = Path("/tmp/seed-servis-lama-qa-chunk.sql")
    for path, ref_file in (
            (seed_ffi, "supabase/seed-ffi-horeca-kopo.sql"),
            (seed_kendaraan, "supabase/seed-kendaraan-pengiriman.sql"),
            (seed_servis, "supabase/seed-monitoring-service.sql")):
        path.write_text(subprocess.run(
            ["git", "-C", str(REPO), "show", f"{SEED_LAMA_REF}:{ref_file}"],
            check=True, capture_output=True, text=True).stdout, encoding="utf-8")

    total_gagal = 0
    server = pgserver.get_server("/tmp/pg-qa-chunk-0006")
    uri = server.get_uri("postgres")
    print(f"Postgres lokal: {uri}")
    try:
        with psycopg.connect(uri, autocommit=True) as conn:
            with conn.cursor() as cur:
                cur.execute("do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if; end $$;")
                cur.execute("create schema if not exists storage;")
                cur.execute("create table if not exists storage.buckets (id text primary key, name text, public boolean);")
                print("== Setup: 0001+0002 + seed LAMA (30e9924) + 0003 + seed stok LAMA + 0004 + 0005 ==")
                jalankan(cur, mig / "202612090001_initial.sql")
                jalankan(cur, mig / "202612090002_tambah-email.sql")
                jalankan(cur, mig / "202612100001_spesifikasi_tahun_perolehan_kendaraan.sql")
                jalankan(cur, mig / "202612100002_divisi_kategori_servis.sql")
                jalankan(cur, seed_ffi)
                jalankan(cur, seed_kendaraan)
                jalankan(cur, seed_servis)
                jalankan(cur, mig / "202612100003_stok.sql")
                jalankan(cur, seed_lama)
                jalankan(cur, mig / "202612100004_foto_ttd_pengadaan.sql")
                jalankan(cur, mig / "202612100005_kode_barang_jenis.sql")

                # Situasi live saat ini: 0006 sebagian (hanya stok_barang).
                # DB lokal dari seed lama masih berisi SEMUA nilai lama
                # 0006 (kecuali stok_barang yang sudah dikonversi 0005),
                # jadi diagnostik tahap 0006 harus 166 baris.
                rows6, _ = diagnostik_0006(cur)
                print(f"\n== Sebelum chunk: diagnostik tahap 0006 = {len(rows6)} baris (harap 166) ==")
                from collections import Counter
                print("   per field:", dict(Counter(r[1] for r in rows6)))
                if len(rows6) != 166:
                    print("  GAGAL pra-chunk diagnostik 0006 bukan 166")
                    total_gagal += 1
                else:
                    print("  OK   pra-chunk diagnostik 0006 = 166 (cocok situasi live)")

                print("\n== FASE 1: jalankan chunk 01..07 berurutan ==")
                for nama_file in CHUNKS:
                    sisa = jalankan_chunk(cur, nama_file)
                    status = "OK  " if sisa == 0 else "GAGAL"
                    print(f"  {status} {nama_file}: verifikasi sisa = {sisa} (harap 0)")
                    if sisa != 0:
                        total_gagal += 1
                rows6, _ = diagnostik_0006(cur)
                print(f"\n== Setelah chunk: diagnostik tahap 0006 = {len(rows6)} baris (harap 0) ==")
                if rows6:
                    for r in rows6[:10]:
                        print(f"   SISA {r[1]}: {r[2]!r} x{r[3]}")
                    total_gagal += 1
                else:
                    print("  OK   diagnostik tahap 0006 = 0")
                total_gagal += cek_total(cur, "FASE 1 (setelah chunk)")

                print("\n== FASE 2 (idempotensi): jalankan chunk 2x ==")
                for nama_file in CHUNKS:
                    sisa = jalankan_chunk(cur, nama_file)
                    if sisa != 0:
                        print(f"  GAGAL {nama_file}: verifikasi sisa = {sisa} (harap 0)")
                        total_gagal += 1
                rows6, _ = diagnostik_0006(cur)
                print(f"  diagnostik tahap 0006 setelah run ke-2 = {len(rows6)} baris (harap 0)")
                if rows6:
                    total_gagal += 1
                total_gagal += cek_total(cur, "FASE 2 (idempotensi)")

        print("\n== FASE 3: byte-identitas chunk vs 0006 + determinisme generator ==")
        total_gagal += cek_byte_identik()
        sebelum = hash_chunk()
        subprocess.run([sys.executable, str(REPO / "scripts" / "pecah-migrasi-0006.py")],
                       check=True, capture_output=True, text=True, cwd=REPO)
        sesudah = hash_chunk()
        if sebelum == sesudah:
            print("  OK   generator deterministik (hash chunk tidak berubah)")
        else:
            print("  GAGAL generator tidak deterministik")
            total_gagal += 1

        print(f"\nRINGKASAN: total gagal={total_gagal}")
        sys.exit(1 if total_gagal else 0)
    finally:
        server.cleanup()


if __name__ == "__main__":
    main()

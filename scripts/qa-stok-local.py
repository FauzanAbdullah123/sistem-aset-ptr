#!/usr/bin/env python3
"""QA lokal migrasi + seed Sistem Manajemen GA di PostgreSQL sementara (pgserver).

Jalur yang diuji (Zan, 11 Des 2026):
- FASE A (jalur live): migrasi 0001+0002 + seed FFI/kendaraan/servis,
  lalu 0003 + SEED STOK LAMA (dari commit 30e9924, sebelum standardisasi) +
  0004 + 0005 + 0006 + 0007.
  -> membuktikan migrasi 0005/0006/0007 mengubah data lama dengan benar.
  SEMUA seed fase A dari commit 30e9924 (sebelum Title Case): seed HEAD
  sudah berisi nilai BARU, sehingga DB lokal tidak lagi berisi nilai
  lama dan tes konversi jadi hampa — celah ini yang membuat bug urutan
  'Oli Rem (1000 ml)' di 0006 lolos tanpa ketahuan (ditemukan QA chunk
  11 Des 2026). Jangan kembalikan ke HEAD.
- FASE B (jalur fresh): seed-stok.sql baru + 0007 -> hasil harus KONVERGEN
  dengan fase A (kode/jenis/nama sama, total sama). Seed baru masih
  membawa nama snapshot LAMA (generator seed tidak menormalisasi riwayat),
  jadi 0007 dijalankan lagi setelah seed dimuat — sama seperti 0005/0006
  yang juga dijalankan ulang di fase B/C.
- FASE C (idempotensi): 0005 + 0006 + 0007 + seed baru sekali lagi -> sama lagi.

Memverifikasi:
- jumlah baris per tabel vs target Excel,
- total Disetujui November 2026 = Rp21.105.885 (per divisi & per minggu),
- total pembelian MASUK = Rp21.658.796,
- sisa terhitung (awal + MASUK - KELUAR) vs Sisa Stok Excel,
- status terhitung (sisa <= stok_minimum) vs Status Excel,
- ambang stok_minimum persis rumus Excel (179 barang = 5; Tinta Epson
  664 Cyan/Yellow = 1), termasuk setelah migrasi ambang 202612130001,
- 181 barang: semua punya jenis, kode unik, urut 001..N per prefix tanpa
  lompat, prefix cocok dengan jenis, nama unik case-insensitive,
- pengadaan_item.barang_id: jumlah tertaut (fase A: 0, fase B/C: 12),
- permintaan/transaksi dengan barang_id NULL: dilaporkan jumlahnya +
  berapa yang namanya cocok dengan master (TIDAK ditebak tautannya),
- konvergensi Title Case: title_case(nilai) == nilai untuk semua field
  yang dicakup (sisa harus 0 di luar pengecualian) — termasuk snapshot
  nama_barang riwayat (Zan, 11 Des 2026 09:17 WIB: riwayat JUGA
  di-Title Case via migrasi 0007).

Pakai: python3 scripts/qa-stok-local.py
Butuh env (pgserver/psycopg ada di user site-packages):
  PYTHONPATH=/home/hatch/.local/lib/python3.12/site-packages
  LD_LIBRARY_PATH=/home/hatch/.local/lib/python3.12/site-packages/pgserver.libs:/home/hatch/.local/lib/python3.12/site-packages/pgserver/pginstall/lib
"""
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from normalisasi_titlecase import title_case  # noqa: E402

import pgserver
import psycopg

REPO = Path(__file__).resolve().parent.parent

TARGETS = {
    "stok_gudang": 1,
    "stok_barang": 181,
    "masuk": 82,
    "keluar": 264,
    "permintaan": 334,
    "pengadaan": 2,
    "pengadaan_item": 29,
    "assets": 283,
    "kendaraan": 59,  # 59 pengiriman; 3 FFI tumpang tindih platnya
    "servis": 166,
}
TOTAL_DSETUJUI = 21105885
TOTAL_MASUK = 21658796
# Divisi permintaan setelah migrasi Title Case 0006.
PER_DIVISI = {"UFS": 3694893, "Kino GT": 4489591, "Kino MT": 3792310,
              "FFI": 3346266, "Head Office": 1360828, "Unilever": 4421997}
PER_MINGGU = {45: 3999826, 46: 4858196, 47: 5362873, 48: 6884990}
JENIS_HARAP = {"ATK": 114, "AKB": 23, "OBT": 13, "ELK": 10, "KMN": 11, "AUL": 10}

# Field yang dicakup normalisasi Title Case (tabel, kolom). Snapshot
# riwayat (nama_barang di permintaan/transaksi/pengadaan_item) IKUT
# dicakup sejak migrasi 0007 (Zan, 11 Des 2026 09:17 WIB). Kode, plat,
# nomor rangka/mesin/BPKB/KIR, status alur, dan catatan aset SENGAJA
# tidak masuk daftar ini.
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
    ("permintaan_barang", "nama_barang"),
    ("stok_transaksi", "divisi"), ("stok_transaksi", "dicatat_oleh"),
    ("stok_transaksi", "nama_barang"),
    ("pengadaan", "divisi"), ("pengadaan", "pemohon"),
    ("pengadaan_item", "nama_barang"),
]


def jalankan(cur, path):
    sql = Path(path).read_text(encoding="utf-8")
    cur.execute(sql)


def jalankan_teks(cur, sql):
    cur.execute(sql)


def verifikasi(cur, fase, harap_tertaut_pengadaan):
    gagal = []
    ok = []

    def cek(nama, dapat, harap):
        (ok if dapat == harap else gagal).append(f"{nama}: {dapat} (harap {harap})")

    cur.execute("select count(*) from public.stok_gudang")
    cek("stok_gudang", cur.fetchone()[0], TARGETS["stok_gudang"])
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

    # --- Jenis + kode barang ---
    cur.execute("select count(*) from public.stok_barang where jenis_barang is null")
    cek("barang tanpa jenis", cur.fetchone()[0], 0)
    cur.execute("select jenis_barang, count(*) from public.stok_barang group by jenis_barang order by jenis_barang")
    for jenis, jml in cur.fetchall():
        cek(f"barang jenis {jenis}", jml, JENIS_HARAP[jenis])
    cur.execute("select count(*) from (select kode_barang from public.stok_barang group by kode_barang having count(*)>1) d")
    cek("kode duplikat", cur.fetchone()[0], 0)
    cur.execute("select count(*) from (select lower(btrim(nama_barang)) from public.stok_barang group by 1 having count(*)>1) d")
    cek("nama duplikat (case-insensitive)", cur.fetchone()[0], 0)
    cur.execute("select count(*) from public.stok_barang where split_part(kode_barang,'-',1) <> jenis_barang")
    cek("kode prefix != jenis", cur.fetchone()[0], 0)
    # Urutan 001..N tanpa lompat per prefix.
    cur.execute("select jenis_barang, array_agg(cast(split_part(kode_barang,'-',2) as int)) from public.stok_barang group by jenis_barang")
    for jenis, nomors in cur.fetchall():
        harap = list(range(1, len(nomors) + 1))
        cek(f"kode {jenis} urut 001..{len(nomors):03d}", sorted(nomors), harap)

    # --- pengadaan_item.barang_id ---
    cur.execute("select count(*) from information_schema.columns where table_schema='public' and table_name='pengadaan_item' and column_name='barang_id'")
    cek("kolom pengadaan_item.barang_id ada", cur.fetchone()[0], 1)
    cur.execute("select count(*) from public.pengadaan_item where barang_id is not null")
    cek("pengadaan_item tertaut ke master", cur.fetchone()[0], harap_tertaut_pengadaan)
    cur.execute("select count(*) from public.pengadaan_item p left join public.stok_barang b on b.id=p.barang_id where p.barang_id is not null and b.id is null")
    cek("pengadaan_item barang_id yatim", cur.fetchone()[0], 0)

    # --- barang_id NULL di permintaan/transaksi: laporkan saja ---
    cur.execute("select count(*) from public.permintaan_barang where barang_id is null")
    n_perm_null = cur.fetchone()[0]
    cur.execute("select count(*) from public.permintaan_barang p where p.barang_id is null and exists (select 1 from public.stok_barang b where lower(btrim(b.nama_barang))=lower(btrim(p.nama_barang)))")
    n_perm_cocok = cur.fetchone()[0]
    cur.execute("select count(*) from public.stok_transaksi where barang_id is null")
    n_trx_null = cur.fetchone()[0]
    cur.execute("select count(*) from public.stok_transaksi t where t.barang_id is null and exists (select 1 from public.stok_barang b where lower(btrim(b.nama_barang))=lower(btrim(t.nama_barang)))")
    n_trx_cocok = cur.fetchone()[0]
    print(f"\n[{fase}] permintaan barang_id NULL: {n_perm_null} (nama cocok master: {n_perm_cocok})")
    print(f"[{fase}] transaksi barang_id NULL: {n_trx_null} (nama cocok master: {n_trx_cocok})")

    # --- Ambang restock persis rumus Excel (Zan, 13 Des 2026) ---
    cur.execute("select stok_minimum, count(*) from public.stok_barang group by stok_minimum order by stok_minimum")
    ambang = {int(k): v for k, v in cur.fetchall()}
    cek("barang ambang 5", ambang.get(5, 0), TARGETS["stok_barang"] - 2)
    cek("barang ambang 1", ambang.get(1, 0), 2)
    cek("barang ambang selain 1/5", sum(v for k, v in ambang.items() if k not in (1, 5)), 0)
    cur.execute("select nama_barang from public.stok_barang where stok_minimum = 1 order by nama_barang")
    cek("nama barang ambang 1", [r[0] for r in cur.fetchall()],
        ["Tinta Epson 664 Cyan", "Tinta Epson 664 Yellow"])

    # --- Konvergensi Title Case ---
    sisa = []
    for tabel, kolom in FIELD_TITLE_CASE:
        cur.execute(f"select distinct {kolom} from public.{tabel} where {kolom} is not null")
        for (nilai,) in cur.fetchall():
            if title_case(nilai) != nilai:
                sisa.append((tabel, kolom, nilai, title_case(nilai)))
    cek("nilai belum Title Case (di luar pengecualian)", len(sisa), 0)
    for t, k, lama, baru in sisa[:20]:
        print(f"   SISA {t}.{k}: {lama!r} -> {baru!r}")

    # Sisa terhitung vs Sisa Stok Excel.
    import openpyxl
    xlsx = Path.home() / "workspace" / "user" / "files" / "Sistem_ATK_2026_Bulanan_Mingguan_6_Divisi_2__AutoRecovered.xlsx"
    wb = openpyxl.load_workbook(xlsx, data_only=True)
    ws1 = wb["1.Stok Gudang"]
    excel_sisa, excel_status = {}, {}
    for r in range(5, 175):
        nama = ws1.cell(row=r, column=2).value
        if not nama:
            continue
        excel_sisa[" ".join(str(nama).split()).lower()] = ws1.cell(row=r, column=8).value
        excel_status[" ".join(str(nama).split()).lower()] = ws1.cell(row=r, column=10).value

    cur.execute("""
        select lower(btrim(b.nama_barang)),
               b.stok_awal
                 + coalesce(sum(case when t.jenis='MASUK' then t.jumlah else 0 end), 0)
                 - coalesce(sum(case when t.jenis='KELUAR' then t.jumlah else 0 end), 0) as sisa,
               b.stok_minimum
        from public.stok_barang b
        left join public.stok_transaksi t on t.barang_id = b.id
        group by b.id, b.nama_barang, b.stok_awal, b.stok_minimum
    """)
    beda_sisa, beda_status = [], []
    for kunci, sisa, minimum in cur.fetchall():
        if kunci in excel_sisa and int(sisa) != int(excel_sisa[kunci] or 0):
            beda_sisa.append((kunci, int(excel_sisa[kunci] or 0), int(sisa)))
        status_hitung = "Perlu Restock" if sisa <= minimum else "Aman"
        if kunci in excel_status and status_hitung != excel_status[kunci]:
            beda_status.append((kunci, excel_status[kunci], status_hitung, int(sisa), int(minimum)))
    print(f"\n[{fase}] Sisa terhitung != Sisa Excel: {len(beda_sisa)} item")
    for b in beda_sisa:
        print(f"   {b[0]}: Excel {b[1]} vs hitung {b[2]}")
    print(f"[{fase}] Status terhitung != Status Excel: {len(beda_status)} item")
    for b in beda_status:
        print(f"   {b[0]}: Excel {b[1]} vs hitung {b[2]} (sisa {b[3]}, min {b[4]})")

    print(f"\n--- HASIL {fase} ---")
    for s in ok:
        print(f"  OK   {s}")
    for s in gagal:
        print(f"  GAGAL {s}")
    return len(gagal), len(beda_sisa), len(beda_status)


def main():
    # Direktori data dari run sebelumnya (termasuk yang crash) harus dibuang:
    # migrasi 0002 me-rename kolom username -> email, sehingga run ulang
    # 0001 di atas data lama gagal ("column username does not exist").
    import shutil
    shutil.rmtree("/tmp/pg-qa-stok", ignore_errors=True)
    mig = REPO / "supabase" / "migrations"
    # Seed stok LAMA dari commit 30e9924 (sebelum standardisasi) untuk jalur
    # live. JANGAN dari git HEAD — HEAD kini berisi seed BARU (kode/jenis
    # baru), jadi Fase A tidak lagi menguji jalur live bila pakai HEAD.
    SEED_LAMA_REF = "30e9924"
    seed_lama = Path("/tmp/seed-stok-lama-qa.sql")
    seed_lama.write_text(subprocess.run(
        ["git", "-C", str(REPO), "show", f"{SEED_LAMA_REF}:supabase/seed-stok.sql"],
        check=True, capture_output=True, text=True).stdout, encoding="utf-8")
    # Seed FFI/kendaraan/servis JUGA dari 30e9924, alasan yang sama:
    # seed HEAD sudah berisi nilai Title Case BARU (commit 3dbd58c),
    # sehingga 0006 jadi no-op untuk tabel-tabel itu dan bug urutan
    # (mis. 'Oli Rem (1000 ml)') tidak ketahuan di QA ini.
    def seed_ref(nama_file):
        p = Path(f"/tmp/seed-lama-qa-{Path(nama_file).stem}.sql")
        p.write_text(subprocess.run(
            ["git", "-C", str(REPO), "show", f"{SEED_LAMA_REF}:{nama_file}"],
            check=True, capture_output=True, text=True).stdout, encoding="utf-8")
        return p
    seed_ffi_lama = seed_ref("supabase/seed-ffi-horeca-kopo.sql")
    seed_kendaraan_lama = seed_ref("supabase/seed-kendaraan-pengiriman.sql")
    seed_servis_lama = seed_ref("supabase/seed-monitoring-service.sql")

    server = pgserver.get_server("/tmp/pg-qa-stok")
    uri = server.get_uri("postgres")
    print(f"Postgres lokal: {uri}")
    total_gagal = 0
    try:
        with psycopg.connect(uri, autocommit=True) as conn:
            with conn.cursor() as cur:
                cur.execute("do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if; end $$;")
                # Stub skema storage supaya insert bucket di migrasi 0001 jalan.
                cur.execute("create schema if not exists storage;")
                cur.execute("create table if not exists storage.buckets (id text primary key, name text, public boolean);")
                print("== Setup: migrasi 0001+0002 + seed FFI/kendaraan/servis ==")
                jalankan(cur, mig / "202612090001_initial.sql")
                jalankan(cur, mig / "202612090002_tambah-email.sql")
                jalankan(cur, mig / "202612100001_spesifikasi_tahun_perolehan_kendaraan.sql")
                jalankan(cur, mig / "202612100002_divisi_kategori_servis.sql")
                jalankan(cur, seed_ffi_lama)
                jalankan(cur, seed_kendaraan_lama)
                jalankan(cur, seed_servis_lama)
                print("== FASE A (jalur live): 0003 + seed LAMA + 0004 + 0005 + 0006 + 0007 + ambang Excel ==")
                jalankan(cur, mig / "202612100003_stok.sql")
                jalankan(cur, seed_lama)
                jalankan(cur, mig / "202612100004_foto_ttd_pengadaan.sql")
                jalankan(cur, mig / "202612100005_kode_barang_jenis.sql")
                jalankan(cur, mig / "202612100006_title_case.sql")
                jalankan(cur, mig / "202612100007_title_case_riwayat.sql")
                jalankan(cur, mig / "202612130001_ambang_restock_excel.sql")
                g, _, _ = verifikasi(cur, "FASE A", harap_tertaut_pengadaan=0)
                total_gagal += g
                print("\n== FASE B (konvergensi): seed-stok.sql BARU + 0007 + ambang Excel ==")
                jalankan(cur, REPO / "supabase" / "seed-stok.sql")
                jalankan(cur, mig / "202612100007_title_case_riwayat.sql")
                jalankan(cur, mig / "202612130001_ambang_restock_excel.sql")
                g, _, _ = verifikasi(cur, "FASE B", harap_tertaut_pengadaan=12)
                total_gagal += g
                print("\n== FASE C (idempotensi): 0005 + 0006 + 0007 + seed baru lagi ==")
                jalankan(cur, mig / "202612100005_kode_barang_jenis.sql")
                jalankan(cur, mig / "202612100006_title_case.sql")
                jalankan(cur, mig / "202612100007_title_case_riwayat.sql")
                jalankan(cur, REPO / "supabase" / "seed-stok.sql")
                jalankan(cur, mig / "202612100007_title_case_riwayat.sql")
                jalankan(cur, mig / "202612130001_ambang_restock_excel.sql")
                g, s, st = verifikasi(cur, "FASE C", harap_tertaut_pengadaan=12)
                total_gagal += g
        print(f"\nRINGKASAN: total gagal={total_gagal} | beda sisa Excel fase C={s} | beda status Excel fase C={st}")
        sys.exit(1 if total_gagal else 0)
    finally:
        server.cleanup()


if __name__ == "__main__":
    main()

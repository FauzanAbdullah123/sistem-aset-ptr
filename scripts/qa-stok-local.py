#!/usr/bin/env python3
"""QA lokal migrasi + seed Stok di PostgreSQL sementara (pgserver).

Menjalankan supabase/migrations/202612100003_stok.sql lalu
supabase/seed-stok.sql, kemudian memverifikasi:
- jumlah baris per tabel vs target Excel,
- total Disetujui November 2026 = Rp21.105.885 (per divisi & per minggu),
- total pembelian MASUK = Rp21.658.796,
- sisa terhitung (awal + MASUK - KELUAR) vs Sisa Stok Excel,
- status terhitung (sisa < stok_minimum) vs Status Excel,
- idempotensi: jalankan migrasi + seed sekali lagi, hitung ulang.

Pakai: python3 scripts/qa-stok-local.py
"""
import sys
from pathlib import Path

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
}
TOTAL_DSETUJUI = 21105885
TOTAL_MASUK = 21658796
PER_DIVISI = {"UFS": 3694893, "KINO GT": 4489591, "KINO MT": 3792310,
              "FFI": 3346266, "Head Office": 1360828, "Unilever": 4421997}
PER_MINGGU = {45: 3999826, 46: 4858196, 47: 5362873, 48: 6884990}


def jalankan(cur, path):
    sql = Path(path).read_text(encoding="utf-8")
    cur.execute(sql)


def verifikasi(cur):
    gagal = []
    ok = []

    def cek(nama, dapat, harap):
        (ok if dapat == harap else gagal).append(f"{nama}: {dapat} (harap {harap})")

    cur.execute("select count(*) from public.stok_gudang")
    cek("stok_gudang", cur.fetchone()[0], TARGETS["stok_gudang"])
    cur.execute("select count(*) from public.stok_barang")
    cek("stok_barang", cur.fetchone()[0], TARGETS["stok_barang"])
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

    # Sisa terhitung vs Sisa Stok Excel (disimpan di seed? tidak — bandingkan
    # dengan file Excel langsung via data yang sudah dibaca generator: kita
    # hitung ulang dari S1 di sini dengan openpyxl).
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
        status_hitung = "Perlu Restock" if sisa < minimum else "Aman"
        if kunci in excel_status and status_hitung != excel_status[kunci]:
            beda_status.append((kunci, excel_status[kunci], status_hitung, int(sisa), int(minimum)))
    print(f"\nSisa terhitung != Sisa Excel: {len(beda_sisa)} item")
    for b in beda_sisa:
        print(f"   {b[0]}: Excel {b[1]} vs hitung {b[2]}")
    print(f"Status terhitung != Status Excel: {len(beda_status)} item")
    for b in beda_status:
        print(f"   {b[0]}: Excel {b[1]} vs hitung {b[2]} (sisa {b[3]}, min {b[4]})")

    print("\n--- HASIL ---")
    for s in ok:
        print(f"  OK   {s}")
    for s in gagal:
        print(f"  GAGAL {s}")
    return len(gagal), len(beda_sisa), len(beda_status)


def main():
    server = pgserver.get_server("/tmp/pg-qa-stok")
    uri = server.get_uri("postgres")
    print(f"Postgres lokal: {uri}")
    try:
        with psycopg.connect(uri, autocommit=True) as conn:
            with conn.cursor() as cur:
                # Role service_role hanya ada di Supabase; buat tiruannya
                # supaya GRANT di migrasi bisa jalan di Postgres lokal.
                cur.execute("do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if; end $$;")
                print("== Jalankan migrasi ==")
                jalankan(cur, REPO / "supabase" / "migrations" / "202612100003_stok.sql")
                print("== Jalankan seed ==")
                jalankan(cur, REPO / "supabase" / "seed-stok.sql")
                print("== Verifikasi putaran 1 ==")
                g1, s1, st1 = verifikasi(cur)
                print("\n== Jalankan migrasi + seed LAGI (idempotensi) ==")
                jalankan(cur, REPO / "supabase" / "migrations" / "202612100003_stok.sql")
                jalankan(cur, REPO / "supabase" / "seed-stok.sql")
                print("== Verifikasi putaran 2 ==")
                g2, s2, st2 = verifikasi(cur)
        print(f"\nRINGKASAN: gagal putaran1={g1} putaran2={g2} | "
              f"beda sisa Excel={s1} | beda status Excel={st1}")
        sys.exit(1 if (g1 or g2) else 0)
    finally:
        server.cleanup()


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Generate migrasi Title Case (0006) + mapping markdown dari seed LAMA.

Sumber nilai LAMA: seed di commit 30e9924 (sebelum Title Case). Nilai BARU =
title_case(nilai lama) dari scripts/normalisasi_titlecase.py. Hanya
nilai yang berubah yang masuk migrasi (UPDATE per nilai, WHERE old exact
dengan btrim — spasi di ujung nilai live tidak menggagalkan pencocokan)
sehingga migrasi IDEMPOTEN dan aman diulang.

Setelah regenerate 0006, jalankan scripts/buat-diagnostik-titlecase.py
untuk memperbarui supabase/diagnostik-title-case.sql (query yang
menemukan nilai lama yang masih tersisa bila ada UPDATE yang terlewat).

Cakupan (Zan, 11 Des 2026 07:47 WIB):
- master_items.name
- assets: jenis, nama, spesifikasi, divisi, ruangan, pengguna, keterangan
  (BUKAN: kode, grup, lokasi(NULL di seed), status enum, catatan)
- kendaraan: merk, jenis_kendaraan, kondisi, divisi, kategori, catatan
  (BUKAN: plat, rangka, mesin, BPKB, KIR, tahun, harga)
- servis_kendaraan: divisi, jenis_service, item, satuan, pic, remark
  (BUKAN: plat, tanggal, km, qty, harga, total)
- stok_barang: nama_barang (dicocokkan nama pra-0005 — bila 0005 sudah
  jalan, UPDATE ini menemukan 0 baris; bila 0006 jalan dulu, tetap benar),
  satuan
- permintaan_barang.divisi, stok_transaksi.divisi, pengadaan.divisi
  (dimensi; BUKAN snapshot nama_barang di riwayat — riwayat tetap utuh)

Jalankan: python3 scripts/buat-migrasi-titlecase.py
Output: supabase/migrations/202612100006_title_case.sql
        supabase/mapping-title-case-2026-12-11.md
JANGAN klaim migrasi sudah jalan di Supabase — parent menjalankannya
via browser seperti migrasi sebelumnya. Urutan yang dianjurkan: 0005
dulu, baru 0006 (konvergen bila dibalik).
"""
import subprocess
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from normalisasi_titlecase import title_case

REPO = Path(__file__).resolve().parent.parent
# Commit terakhir SEBELUM Title Case (seed masih berisi nilai lama).
# Dipakai sebagai sumber nilai lama; git HEAD kini berisi seed BARU.
SEED_LAMA_REF = "30e9924"
OUT_SQL = REPO / "supabase" / "migrations" / "202612100006_title_case.sql"
OUT_MD = REPO / "supabase" / "mapping-title-case-2026-12-11.md"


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


# (tabel, kolom, indeks_kolom_di_VALUES, jumlah_baris_dengan_nilai_lama)
PERUBAHAN = []  # (tabel, kolom, lama, baru, jumlah_baris)
SESUAI = Counter()  # (tabel, kolom) -> jumlah nilai sudah Title Case


def kumpul(tabel, kolom, nilai_list):
    hitung = Counter(v for v in nilai_list if v is not None)
    for lama, n in sorted(hitung.items()):
        baru = title_case(lama)
        if baru == lama:
            SESUAI[(tabel, kolom)] += n
        else:
            PERUBAHAN.append((tabel, kolom, lama, baru, n))


def main():
    # ---- master_items (seed-master + FFI) ----
    for f in ("supabase/seed-master.sql", "supabase/seed-ffi-horeca-kopo.sql"):
        rows = baris_values(head(f), "insert into public.master_items")
        kumpul("master_items", "name", [unq(r[1]) for r in rows])

    # ---- assets FFI: (kode, grup, jenis, nama, spesifikasi, divisi, lokasi,
    # ruangan, pengguna, harga_beli, harga_pasar, tanggal_masuk,
    # tahun_perolehan, keterangan, status, catatan, foto_key) ----
    rows = baris_values(head("supabase/seed-ffi-horeca-kopo.sql"),
                        "insert into public.assets")
    for kolom, idx in (("jenis", 2), ("nama", 3), ("spesifikasi", 4),
                       ("divisi", 5), ("ruangan", 7), ("pengguna", 8),
                       ("keterangan", 13)):
        kumpul("assets", kolom, [unq(r[idx]) for r in rows])

    # ---- kendaraan FFI: (pic, plat, merk, jenis, tahun, rangka, mesin,
    # bpkb, stnk, pajak, kir, tgl_kir, kondisi, tgl_beli, harga, catatan) ----
    rows = baris_values(head("supabase/seed-ffi-horeca-kopo.sql"),
                        "insert into public.kendaraan")
    for kolom, idx in (("merk", 2), ("jenis_kendaraan", 3), ("kondisi", 12),
                       ("catatan", 15)):
        kumpul("kendaraan", kolom, [unq(r[idx]) for r in rows])

    # ---- kendaraan pengiriman: kolom sama ----
    rows = baris_values(head("supabase/seed-kendaraan-pengiriman.sql"),
                        "insert into public.kendaraan")
    for kolom, idx in (("merk", 2), ("jenis_kendaraan", 3), ("kondisi", 12),
                       ("divisi", 17)):
        kumpul("kendaraan", kolom, [unq(r[idx]) for r in rows])

    # ---- servis: (kendaraan_id, plat, divisi, tanggal, km_awal, km_akhir,
    # jenis_service, item, qty, satuan, harga, total, pic, remark) ----
    rows = baris_values(head("supabase/seed-monitoring-service.sql"),
                        "insert into public.servis_kendaraan")
    for kolom, idx in (("divisi", 2), ("jenis_service", 6), ("item", 7),
                       ("satuan", 9), ("pic", 12), ("remark", 13)):
        kumpul("servis_kendaraan", kolom, [unq(r[idx]) for r in rows])

    # ---- stok: katalog (kode, nama, satuan, harga, awal, minimum, ket.),
    # permintaan (id, tanggal, divisi, pemohon, barang_id, nama, spesifikasi,
    # jumlah, satuan, harga, total, status), transaksi (tanggal, jenis,
    # barang_id, nama, nota, jumlah, satuan, harga, total, supplier,
    # gudang_id, divisi, dicatat_oleh, permintaan_id, keterangan),
    # pengadaan (id, tanggal, periode, divisi, pemohon, ppn, status, ket.) ----
    sql_stok = head("supabase/seed-stok.sql")
    rows = baris_values(sql_stok, "insert into public.stok_barang")
    kumpul("stok_barang", "nama_barang", [unq(r[1]) for r in rows])
    kumpul("stok_barang", "satuan", [unq(r[2]) for r in rows])
    rows = baris_values(sql_stok, "insert into public.permintaan_barang")
    kumpul("permintaan_barang", "divisi", [unq(r[2]) for r in rows])
    rows = baris_values(sql_stok, "insert into public.stok_transaksi")
    kumpul("stok_transaksi", "divisi", [unq(r[11]) for r in rows])
    rows = baris_values(sql_stok, "insert into public.pengadaan ")
    kumpul("pengadaan", "divisi", [unq(r[3]) for r in rows])

    # Gabungkan duplikat nilai yang sama dari beberapa sumber (mis. kendaraan
    # FFI + pengiriman) — jumlah baris dijumlahkan.
    gabung = {}
    for tabel, kolom, lama, baru, n in PERUBAHAN:
        k = (tabel, kolom, lama, baru)
        gabung[k] = gabung.get(k, 0) + n
    perubahan = sorted(gabung.items())

    # ---- Urutan aman dalam tiap (tabel, kolom) ----
    # title_case TIDAK idempoten untuk semua nilai: ada nilai baru yang
    # sama persis dengan nilai lama lain ('Oli rem (1000ml)' ->
    # 'Oli Rem (1000 ml)', sementara 'Oli Rem (1000 ml)' -> 'Oli Rem
    # (1000 Ml)'). Bila konsumen ('Oli Rem (1000 ml)') jalan SEBELUM
    # produsen ('Oli rem (1000ml)'), produsen menciptakan lagi nilai lama
    # itu dan migrasi sekali jalan menyisakan 1 baris (ditemukan QA chunk
    # 11 Des 2026). Karena itu, dalam tiap (tabel, kolom), produsen harus
    # jalan SEBELUM konsumen nilai yang diproduksinya.
    def urutkan_tanpa_siklus(grup):
        """grup: [(lama, baru, n)] terurut alfabetis -> urutan aman."""
        grup = list(grup)
        for _ in range(len(grup) ** 2 + 1):
            buruk = None
            for i in range(len(grup)):
                for j in range(i + 1, len(grup)):
                    if grup[i][0] == grup[j][1]:
                        buruk = (i, j)
                        break
                if buruk:
                    break
            if not buruk:
                return grup
            i, j = buruk
            produsen = grup.pop(j)
            grup.insert(i, produsen)
        raise AssertionError("siklus produsen/konsumen di migrasi Title Case")

    perubahan_urut = []
    grup_saat_ini, isi_grup = None, []
    for kunci, n in perubahan + [((None, None, None, None), 0)]:
        if kunci[:2] != grup_saat_ini and isi_grup:
            perubahan_urut.extend(
                ((grup_saat_ini[0], grup_saat_ini[1], lama, baru), jml)
                for lama, baru, jml in urutkan_tanpa_siklus(isi_grup))
            isi_grup = []
        if kunci[0] is None:
            break
        grup_saat_ini = kunci[:2]
        isi_grup.append((kunci[2], kunci[3], n))
    perubahan = perubahan_urut

    # ---- Tulis SQL ----
    out = []
    out.append("-- Migrasi Title Case (Zan, 11 Des 2026 07:47 WIB): semua data")
    out.append("-- aset, kendaraan, service, dan stok ditulis Title Case + typo")
    out.append("-- yang jelas dibetulkan. UPDATE per nilai (WHERE old exact dengan")
    out.append("-- btrim — spasi di ujung nilai live tidak menggagalkan pencocokan).")
    out.append("-- IDEMPOTEN, aman diulang; jalankan kedua tidak mengubah apa-apa.")
    out.append("-- JANGAN jalankan sebelum membaca mapping-title-case-2026-12-11.md.")
    out.append("-- Urutan yang dianjurkan: 0005 dulu, baru 0006 (konvergen bila dibalik).")
    out.append("-- Nilai yang SENGAJA dibiarkan (kode/plat/nomor/model/akronim)")
    out.append("-- tidak ada di file ini — lihat mapping untuk daftar pengecualian.")
    out.append("-- SETELAH migrasi jalan, jalankan supabase/diagnostik-title-case.sql:")
    out.append("-- hasilnya HARUS 0 baris; tiap baris yang muncul = nilai lama yang")
    out.append("-- masih tersisa karena UPDATE-nya terlewat (mis. salah ketik saat")
    out.append("-- pengetikan manual ke SQL Editor) — jalankan UPDATE itu satu per satu.")
    out.append("")
    tabel_saat_ini = None
    for (tabel, kolom, lama, baru), n in perubahan:
        if tabel != tabel_saat_ini:
            out.append(f"-- ---------- {tabel} ({sum(v for (t, c, l, b), v in perubahan if t == tabel)} baris terdampak) ----------")
            tabel_saat_ini = tabel
        out.append(f"-- {kolom}: {lama!r} -> {baru!r} ({n} baris)")
        out.append(f"update public.{tabel} set {kolom} = {sql_str(baru)} where btrim({kolom}) = {sql_str(lama)};")
    out.append("")
    out.append("-- Verifikasi (angka yang diharapkan ada di komentar tiap baris):")
    out.append("select 'master_items' as tabel, count(*) as jumlah from public.master_items;")
    out.append("select 'assets' as tabel, count(*) as jumlah from public.assets;")
    out.append("select 'kendaraan' as tabel, count(*) as jumlah from public.kendaraan;")
    out.append("select 'servis_kendaraan' as tabel, count(*) as jumlah from public.servis_kendaraan;")
    out.append("select 'stok_barang' as tabel, count(*) as jumlah from public.stok_barang;")
    out.append("select 'permintaan_barang' as tabel, count(*) as jumlah from public.permintaan_barang;")
    out.append("select 'stok_transaksi' as tabel, count(*) as jumlah from public.stok_transaksi;")
    out.append("select 'pengadaan' as tabel, count(*) as jumlah from public.pengadaan;")
    OUT_SQL.write_text("\n".join(out) + "\n", encoding="utf-8")

    # ---- Tulis mapping markdown ----
    md = []
    md.append("# Mapping Title Case — 11 Desember 2026")
    md.append("")
    md.append("Aturan (Zan, 11 Des 2026 07:47 WIB): semua data aset, kendaraan, service, dan stok ditulis Title Case — huruf pertama tiap kata kapital, sisanya kecil. Sekalian betulkan typo yang jelas. Snapshot riwayat (`nama_barang` di `permintaan_barang` / `stok_transaksi` / `pengadaan_item`) TIDAK diubah.")
    md.append("")
    md.append(f"Total nilai berbeda yang berubah: **{len(perubahan)}** (dari semua seed; jumlah baris = total kemunculan nilai itu di seed).")
    md.append("")
    tabel_saat_ini = None
    for (tabel, kolom, lama, baru), n in perubahan:
        if tabel != tabel_saat_ini:
            md.append(f"## {tabel}")
            md.append("")
            md.append("| Kolom | Nilai lama | Nilai baru | Baris |")
            md.append("|---|---|---|---|")
            tabel_saat_ini = tabel
        md.append(f"| {kolom} | {lama} | {baru} | {n} |")
    md.append("")
    md.append("## Nilai yang sudah Title Case (tidak berubah)")
    md.append("")
    for (tabel, kolom), n in sorted(SESUAI.items()):
        md.append(f"- {tabel}.{kolom}: {n} nilai sudah sesuai")
    md.append("")
    md.append("## Pengecualian (SENGAJA dibiarkan apa adanya)")
    md.append("")
    md.append("- Kode aset (`PTRKPS…`, `PTRFFI…`) dan kode barang baru (`ATK-001…`, `AKB-001…`, dst.) — bukan teks tampilan.")
    md.append("- Plat nomor (`B 9787 BXI`), nomor rangka/mesin/BPKB/KIR.")
    md.append("- Nomor model / kode produk: `SO10031`, `SO15531/15086`, `Epson 003/664`, `AE7`, `ZRM`, `N6a06`, `5M`, `AX1500`, `MK-120`, `SM-19`, `LQ-2190`, dan token berisi angka-huruf sejenis.")
    md.append("- Akronim: FFI, UFS, PT, GT, HPC, MT, KIR, BPKB, STNK, KM, LAN, AC, CPU, SSD, RAM, HDMI, PO, BV, SS, DSS, PD, SPC, ZRM, UTP, WD, XP, PTR, HRGA, HVS, WiFi, AA, AAA.")
    md.append("- Status alur (`DI LOKASI`, `TERJUAL`, `DIAJUKAN`, `DIPERIKSA`, `DISETUJUI`, `DITOLAK`, `MASUK`, `KELUAR`) — nilai enum alur kerja, bukan teks bebas; tetap kapital semua. (Beda dengan kolom `keterangan`/`kondisi`: `BAIK` → `Baik`, `RUSAK RINGAN` → `Rusak Ringan`, dst. — itu teks kondisi dan ikut dinormalisasi, lihat tabel di atas.)")
    md.append("- `grup` aset (`FFI HORECA`) dan `catatan` aset (`Migrasi FFI HORECA - KOPO`, dst.) — di luar scope field yang diminta Zan (grup label sistem; catatan bukan teks yang dinormalisasi).")
    md.append("- Item servis yang ejaannya tidak jelas dan tidak boleh ditebak: `BABR`, `WPC`, `Pring`, `Cring Nozzle`, `Kawat Kas` (`Kas` tidak jelas), `Cor pala accu` (`pala` tidak jelas), `termostarter`, `Pirodo`, `Kleman`, `Dekrup`, `Howel` (ejaan merek sesuai file).")
    md.append("- Keputusan `N PLY`: ditulis **`N Ply`** dengan spasi di semua tempat (contoh: `Buku Nota 2 Ply`, `Kertas 2 Ply Normal`).")
    md.append("")
    OUT_MD.write_text("\n".join(md) + "\n", encoding="utf-8")
    total_baris = sum(n for _, n in perubahan)
    print(f"perubahan nilai berbeda: {len(perubahan)} ({total_baris} kemunculan baris)")
    print(f"ditulis {OUT_SQL} dan {OUT_MD}")


if __name__ == "__main__":
    main()

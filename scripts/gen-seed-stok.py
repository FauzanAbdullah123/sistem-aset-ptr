#!/usr/bin/env python3
"""Generate seed SQL untuk Menu Manajemen Stok dari file Excel admin GA.

Sumber (dibaca langsung, bukan asumsi):
- Sistem_ATK_2026_Bulanan_Mingguan_6_Divisi_2__AutoRecovered.xlsx
  Sheet 1 "Stok Gudang" (170 item), Sheet 2 "Barang Masuk" (82 baris),
  Sheet 3 "Permintaan Divisi" (334 baris nyata), Sheet 6 "Form Belanja ATK"
  (2 formulir pengadaan).

Output: ../supabase/seed-stok.sql
Jalankan: python3 scripts/gen-seed-stok.py

KEPUTUSAN DATA (dicatat, bukan dibuang diam-diam):
1. Sheet 1 baris 175-204 (ATK-172 s.d. ATK-201) hanya berisi kode tanpa
   nama/angka -> slot template kosong, TIDAK diimpor.
2. Sheet 2 baris 5-418 kosong (template) dan baris 501 (DES-001, tanpa
   barang) -> TIDAK diimpor. Yang masuk: 82 baris (419-500).
3. Sheet 3: hanya 334 baris yang punya divisi + nama barang yang diimpor.
   - 78 baris (semua 2026-11-26, Minggu 48) hanya berisi tanggal + status
     "Disetujui" tanpa divisi/pemohon/barang/jumlah -> baris kosong/sampah,
     TIDAK diimpor (total biayanya 0, jadi tidak mengubah total ringkasan).
   - 303 baris (417-719) hanya berisi status "Disetujui" tanpa isi lain
     -> juga TIDAK diimpor.
   - 2 baris status kosong (R108 Stella Spray, R110 Komix) -> diimpor
     sebagai "DIAJUKAN".
   - 5 baris jumlah kosong (R20, R110, R123, R281, R291) -> jumlah NULL.
4. Satuan dinormalisasi (Pcs/pcs -> Pcs, Box/box -> Box, dst.); bila satuan
   kosong di transaksi/permintaan, diambil dari satuan katalog barang itu.
5. Nama barang dicocokkan tanpa peduli huruf besar/kecil dan spasi ujung
   ('Slip Bank'/'Slip bank', 'CAP PTR'/'Cap PTR', 'Pita E-print SO10031 '
   -> satu barang). 11 nama yang tidak ada di katalog diberi kode lanjutan
   ATK-202 dst. (bukan memakai slot kosong ATK-172..201).
6. stok_minimum DIBACA dari angka ambang di rumus Status Stok Excel
   kolom J, persis IF(sisa<=ambang,"Perlu Restock","Aman") (Zan,
   13 Des 2026): umum 5, kecuali Tinta Epson 664 Cyan/Yellow 1.
   Barang ekstra dari transaksi/permintaan (di luar katalog Excel)
   memakai ambang umum 5. Status terhitung aplikasi: sisa <= minimum.
7. KELUAR di stok_transaksi DITURUNKAN dari permintaan berstatus Disetujui
   (264 baris) — persis seperti rumus Total Keluar di Sheet 1 — dan ditaut
   ke permintaan asalnya lewat permintaan_id (id permintaan dibuat eksplisit
   1..334 supaya tautan ini deterministik). Satu permintaan Disetujui TIDAK
   dibuatkan baris KELUAR: R123 "Karet" (UFS, 12 Nov 2026) jumlahnya kosong
   di Excel sehingga tidak bisa mengurangi stok; total biayanya 0 jadi
   ringkasan tidak berubah.
8. INKONSISTENSI ASLI FILE (bukan kesalahan import): "Pita E-print
   SO10031" — Sheet 1 Total Masuk = 22, tapi Sheet 2 berisi 2 baris @20
   (NOV-001 + NOV-002) = 40. Sisa terhitung sistem akan 18 lebih besar
   dari kolom Sisa Stok di Excel untuk barang ini. Dicatat di sini dan di
   laporan; admin bisa mengoreksi salah satu sisi di Excel.
9. Pengadaan dari Sheet 6 (2 formulir): form 01/12/2026 -> DIAJUKAN;
   form 05/11/2026 -> DISETUJUI (item-itemnya sudah terbeli di November
   menurut Sheet 2). PPN 11% di kedua form Excel, TAPI PPN dihapus dari
   pengadaan (Zan, 11 Des 2026 09:22 WIB): seed menulis ppn_persen=0
   dan API tidak lagi membaca kolom itu; total = subtotal saja.
11. Standardisasi (Zan, 11 Des 2026): nama master dinormalisasi Title Case
    + typo dibetulkan, dikategorikan ke jenis (ATK/AKB/OBT/ELK/KMN/AUL),
    kode lama ATK-001..ATK-212 DIHAPUS diganti PREFIX-001.. per jenis
    (alfabetis per nama standar). Riwayat TIDAK diubah: nama snapshot di
    permintaan/transaksi/pengadaan_item tetap ejaan Excel asli; yang
    dinormalisasi hanya master stok_barang + divisi/pemohon (dimensi).
    Item pengadaan ditautkan barang_id bila namanya cocok dengan master.
10. Semua baris seed ditandai keterangan 'Seed Sistem ATK 2026' (seperti
    catatan 'Migrasi Kendaraan Pengiriman' di seed kendaraan) supaya seed
    idempoten: jalankan ulang -> baris lama bertanda itu dihapus dulu.
"""

import datetime as dt
import re
import sys
from pathlib import Path

import openpyxl

sys.path.insert(0, str(Path(__file__).resolve().parent))
from normalisasi_titlecase import title_case
from standardisasi_barang import beri_kode, jenis_untuk, nama_standar

REPO = Path(__file__).resolve().parent.parent
XLSX = Path.home() / "workspace" / "user" / "files" / "Sistem_ATK_2026_Bulanan_Mingguan_6_Divisi_2__AutoRecovered.xlsx"
OUT = REPO / "supabase" / "seed-stok.sql"

MARKER = "Seed Sistem ATK 2026"

# Normalisasi satuan: kunci = huruf kecil, nilai = bentuk kanonik.
SATUAN = {
    "pcs": "Pcs", "box": "Box", "rim": "Rim", "pak": "Pak",
    "botol": "Botol", "buku": "Buku", "lembar": "Lembar",
    "sachet": "Sachet", "strip": "Strip", "roll": "Roll",
    "lusin": "Lusin", "pouch": "Pouch", "set": "Set",
    "dus": "Dus", "slong": "Slong",
}


def norm_satuan(v):
    if v is None:
        return None
    s = str(v).strip()
    if not s:
        return None
    return SATUAN.get(s.lower(), s[:1].upper() + s[1:])


def clean_text(v):
    if v is None:
        return None
    if isinstance(v, str):
        s = " ".join(v.split())
        return s if s else None
    return str(v)


def nama_kunci(v):
    """Kunci pencocokan nama barang: strip + huruf kecil."""
    t = clean_text(v)
    return t.lower() if t else None


def num(v):
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return int(v) if float(v).is_integer() else v
    try:
        return int(str(v).replace(".", "").replace(",", "").strip())
    except (ValueError, AttributeError):
        return None


def tgl(v):
    if isinstance(v, dt.datetime):
        return v.date().isoformat()
    if isinstance(v, dt.date):
        return v.isoformat()
    if isinstance(v, str):
        s = v.strip()
        for fmt in ("%d/%m/%Y", "%Y-%m-%d"):
            try:
                return dt.datetime.strptime(s, fmt).date().isoformat()
            except ValueError:
                continue
    return None


def sql_str(v):
    if v is None:
        return "NULL"
    return "'" + str(v).replace("'", "''") + "'"


def sql_num(v):
    return "NULL" if v is None else str(v)


def main():
    wb = openpyxl.load_workbook(XLSX, data_only=True)
    # Workbook kedua tanpa data_only untuk membaca rumus Status Stok
    # (kolom J) — angka ambangnya adalah sumber kebenaran stok_minimum.
    wb_rumus = openpyxl.load_workbook(XLSX, data_only=False)

    # ---------- Sheet 1: Stok Gudang (katalog) ----------
    ws1 = wb["1.Stok Gudang"]
    ws1_rumus = wb_rumus["1.Stok Gudang"]
    katalog = {}  # kunci nama -> dict barang
    urutan_kode = []
    for r in range(5, ws1.max_row + 1):
        kode = clean_text(ws1.cell(row=r, column=1).value)
        nama = clean_text(ws1.cell(row=r, column=2).value)
        if not nama:
            continue  # slot template kosong (ATK-172..201)
        satuan = norm_satuan(ws1.cell(row=r, column=3).value)
        harga = num(ws1.cell(row=r, column=4).value)
        awal = num(ws1.cell(row=r, column=5).value) or 0
        masuk = num(ws1.cell(row=r, column=6).value) or 0
        keluar = num(ws1.cell(row=r, column=7).value) or 0
        sisa = num(ws1.cell(row=r, column=8).value)
        if sisa is None:
            sisa = awal + masuk - keluar
        status = clean_text(ws1.cell(row=r, column=10).value) or "Perlu Restock"
        rumus_status = ws1_rumus.cell(row=r, column=10).value
        cocok_ambang = re.search(r"<=\s*(\d+(?:\.\d+)?)", str(rumus_status or ""))
        assert cocok_ambang, f"ambang rumus Status Stok tidak terbaca baris {r}: {rumus_status!r}"
        minimum = num(cocok_ambang.group(1))
        katalog[nama_kunci(nama)] = {
            "kode": kode, "nama": nama, "satuan": satuan, "harga": harga,
            "awal": awal, "minimum": minimum, "sisa": sisa, "status": status,
        }
        urutan_kode.append(kode)
    assert len(katalog) == 170, f"katalog: {len(katalog)} (harap 170)"
    assert len(set(urutan_kode)) == 170, "ada kode barang duplikat di Sheet 1"

    # ---------- Sheet 2: Barang Masuk ----------
    ws2 = wb["2.Barang Masuk"]
    masuk_rows = []
    for r in range(5, ws2.max_row + 1):
        tanggal = tgl(ws2.cell(row=r, column=1).value)
        nota = clean_text(ws2.cell(row=r, column=2).value)
        nama = clean_text(ws2.cell(row=r, column=3).value)
        if not nama:
            continue  # baris template kosong / DES-001 tanpa barang
        satuan = norm_satuan(ws2.cell(row=r, column=4).value)
        jumlah = num(ws2.cell(row=r, column=5).value)
        harga = num(ws2.cell(row=r, column=6).value)
        total = num(ws2.cell(row=r, column=7).value)
        supplier = clean_text(ws2.cell(row=r, column=8).value)
        masuk_rows.append({
            "tanggal": tanggal, "nota": nota, "nama": nama, "satuan": satuan,
            "jumlah": jumlah, "harga": harga, "total": total,
            "supplier": supplier, "row": r,
        })
    assert len(masuk_rows) == 82, f"barang masuk: {len(masuk_rows)} (harap 82)"

    # ---------- Sheet 3: Permintaan Divisi ----------
    ws3 = wb["3.Permintaan Divisi"]
    permintaan = []
    for r in range(5, ws3.max_row + 1):
        tanggal = tgl(ws3.cell(row=r, column=1).value)
        divisi = clean_text(ws3.cell(row=r, column=4).value)
        pemohon = clean_text(ws3.cell(row=r, column=5).value)
        nama = clean_text(ws3.cell(row=r, column=6).value)
        if not divisi or not nama:
            continue  # 78 + 303 baris kosong/sampah (lihat docstring)
        spesifikasi = clean_text(ws3.cell(row=r, column=7).value)
        jumlah = num(ws3.cell(row=r, column=8).value)
        satuan = norm_satuan(ws3.cell(row=r, column=9).value)
        harga = num(ws3.cell(row=r, column=10).value)
        total = num(ws3.cell(row=r, column=11).value)
        status_xl = clean_text(ws3.cell(row=r, column=12).value)
        status = {"Disetujui": "DISETUJUI", "Diajukan": "DIAJUKAN",
                  "Ditolak": "DITOLAK"}.get(status_xl, "DIAJUKAN")
        permintaan.append({
            "tanggal": tanggal, "divisi": divisi, "pemohon": pemohon,
            "nama": nama, "spesifikasi": spesifikasi, "jumlah": jumlah,
            "satuan": satuan, "harga": harga, "total": total,
            "status": status, "row": r,
        })
    assert len(permintaan) == 334, f"permintaan: {len(permintaan)} (harap 334)"
    total_disetujui = sum(p["total"] or 0 for p in permintaan if p["status"] == "DISETUJUI")
    assert total_disetujui == 21105885, f"total Disetujui: {total_disetujui} (harap 21105885)"

    # ---------- Barang ekstra: nama di transaksi/permintaan yang tidak ada
    # di katalog (cocok case-insensitive). Diberi kode ATK-202 dst. ----------
    def tambah_ekstra(nama, satuan=None, harga=None):
        k = nama_kunci(nama)
        if k in katalog:
            return katalog[k]
        katalog[k] = {
            "kode": None, "nama": clean_text(nama), "satuan": satuan,
            "harga": harga, "awal": 0, "minimum": 5, "sisa": 0,
            "status": "Baru (dari transaksi)",
        }
        return katalog[k]

    for m in masuk_rows:
        k = nama_kunci(m["nama"])
        if k not in katalog:
            tambah_ekstra(m["nama"], m["satuan"], m["harga"])
    for p in permintaan:
        k = nama_kunci(p["nama"])
        if k not in katalog:
            tambah_ekstra(p["nama"], p["satuan"], p["harga"])
    # Isi satuan/harga barang ekstra dari transaksi bila masih kosong.
    for m in masuk_rows + permintaan:
        b = katalog[nama_kunci(m["nama"])]
        if b["kode"] is None:
            if b["satuan"] is None:
                b["satuan"] = m["satuan"]
            if b["harga"] is None and m["harga"]:
                b["harga"] = m["harga"]
    ekstra = [b for b in katalog.values() if b["kode"] is None]
    for i, b in enumerate(sorted(ekstra, key=lambda x: x["nama"].lower())):
        b["kode"] = f"ATK-{202 + i}"
    print(f"barang ekstra dari transaksi/permintaan: {len(ekstra)} -> "
          + ", ".join(f"{b['kode']} {b['nama']}" for b in ekstra))

    # Fallback satuan transaksi/permintaan dari katalog bila kosong.
    for m in masuk_rows:
        if m["satuan"] is None:
            m["satuan"] = katalog[nama_kunci(m["nama"])]["satuan"]
    for p in permintaan:
        if p["satuan"] is None:
            p["satuan"] = katalog[nama_kunci(p["nama"])]["satuan"]

    # ---------- Standardisasi nama + kode per jenis (Zan, 11 Des 2026) ----
    # Kode lama ATK-001..ATK-212 DIHAPUS; kode baru PREFIX-001.. per jenis,
    # alfabetis per nama standar. Riwayat (nama snapshot di permintaan /
    # transaksi / pengadaan) TIDAK diubah — hanya master stok_barang.
    # Kunci katalog (nama_kunci dari nama Excel asli) dipertahankan supaya
    # semua lookup permintaan/transaksi tetap jalan.
    for b in katalog.values():
        b["nama"] = nama_standar(b["nama"])
        b["jenis"] = jenis_untuk(b["nama"])
    beri_kode(list(katalog.values()))
    # beri_kode() menulis 'kode_baru'; jadikan itu kode katalog.
    for b in katalog.values():
        b["kode"] = b["kode_baru"]
    assert len(katalog) == 181, f"katalog setelah standardisasi: {len(katalog)}"
    assert len({b["kode"] for b in katalog.values()}) == 181, "kode baru duplikat"
    print("standardisasi: " +
          ", ".join(f"{j}={sum(1 for b in katalog.values() if b['jenis']==j)}"
                    for j in ("ATK", "AKB", "OBT", "ELK", "KMN", "AUL")))

    # ---------- Sheet 6: Form Belanja ATK (2 pengadaan) ----------
    ws6 = wb["6, Form Belanja ATK"]

    def baca_form(baris_judul):
        # R+1: Tanggal Pengajuan | Periode Kebutuhan
        # R+2: Divisi/Departemen | Nama Pemohon
        # R+4: header tabel item — DUA LAYOUT BERBEDA di file ini:
        #   form 1: No, Nama, Merk, Satuan, Qty, (kosong), Harga, Total, Ket.
        #   form 2: No, Nama, Merk, Qty, Satuan, Harga, Total, Ket.
        #   -> kolom dideteksi dari teks header, bukan posisi tetap.
        tgl_raw = ws6.cell(row=baris_judul + 1, column=2).value
        if isinstance(tgl_raw, str):
            # Form 1 menyimpan tanggal sebagai teks ':01/12/2026'.
            tgl_raw = tgl_raw.lstrip(":").strip()
        tanggal = tgl(tgl_raw)
        periode = clean_text(ws6.cell(row=baris_judul + 1, column=8).value)
        if periode and periode.startswith(":"):
            periode = periode[1:].strip()
        divisi = clean_text(ws6.cell(row=baris_judul + 2, column=2).value)
        if divisi and divisi.startswith(":"):
            divisi = divisi[1:].strip()
        pemohon = clean_text(ws6.cell(row=baris_judul + 2, column=8).value)
        if pemohon and pemohon.startswith(":"):
            pemohon = pemohon[1:].strip()
        header = [clean_text(ws6.cell(row=baris_judul + 4, column=c).value)
                  for c in range(1, 10)]
        def kolom(nama_header):
            for i, h in enumerate(header, start=1):
                if h and nama_header.lower() in h.lower():
                    return i
            return None
        c_satuan = kolom("Satuan")
        c_qty = kolom("Qty")
        c_harga = kolom("Harga Satuan")
        c_total = kolom("Total Harga")
        assert c_satuan and c_qty and c_harga and c_total, f"header form {tanggal}: {header}"
        items = []
        r = baris_judul + 5  # baris pertama item (setelah header tabel)
        while True:
            label = clean_text(ws6.cell(row=r, column=1).value)
            b = clean_text(ws6.cell(row=r, column=2).value)
            c = clean_text(ws6.cell(row=r, column=3).value)
            if label == "SUBTOTAL":
                # Nilai subtotal/PPN/grand TIDAK selalu di kolom Total Harga:
                # form 2 menaruhnya satu kolom ke kanan (col 8). Ambil angka
                # pertama yang ada di baris itu.
                def angka_baris(rr):
                    for cc in range(1, 10):
                        v = num(ws6.cell(row=rr, column=cc).value)
                        if v is not None:
                            return v
                    return None
                subtotal = angka_baris(r)
                ppn = angka_baris(r + 1)
                grand = angka_baris(r + 2)
                break
            if r > baris_judul + 60:
                raise ValueError(f"SUBTOTAL tidak ketemu di form {tanggal}")
            if b is None and c is None:
                r += 1
                continue
            # Nama barang di B bila ada, kalau tidak di C; merk di C bila B ada.
            nama = b if b else c
            merk = c if b else None
            qty = num(ws6.cell(row=r, column=c_qty).value)
            satuan = norm_satuan(ws6.cell(row=r, column=c_satuan).value)
            harga = num(ws6.cell(row=r, column=c_harga).value)
            items.append({"nama": nama, "merk": merk, "satuan": satuan,
                          "qty": qty, "harga": harga})
            r += 1
        return {"tanggal": tanggal, "periode": periode, "divisi": divisi,
                "pemohon": pemohon, "items": items, "subtotal": subtotal,
                "ppn": ppn, "grand": grand}

    form1 = baca_form(1)    # 01/12/2026, 1 item
    form2 = baca_form(27)   # 05/11/2026, 28 item
    assert len(form1["items"]) == 1, f"form1 items: {len(form1['items'])}"
    assert len(form2["items"]) == 28, f"form2 items: {len(form2['items'])}"
    # Verifikasi subtotal form dari item yang ada harganya.
    for f in (form1, form2):
        hitung = sum((i["qty"] or 0) * (i["harga"] or 0) for i in f["items"])
        assert hitung == f["subtotal"], f"subtotal form {f['tanggal']}: {hitung} != {f['subtotal']}"
    pengadaan = [
        {**form1, "status": "DIAJUKAN"},
        {**form2, "status": "DISETUJUI"},
    ]

    # ---------- Tulis SQL ----------
    out = []
    out.append("-- Seed Stok — data asli admin GA dari file")
    out.append("-- Sistem_ATK_2026_Bulanan_Mingguan_6_Divisi_2__AutoRecovered.xlsx")
    out.append("-- Dihasilkan scripts/gen-seed-stok.py (JANGAN edit manual — ubah")
    out.append("-- generatornya lalu jalankan ulang). Jalankan SETELAH migrasi")
    out.append("-- supabase/migrations/202612100003_stok.sql + 202612100005_kode_barang_jenis.sql")
    out.append("-- + 202612100006_title_case.sql, di Supabase SQL Editor.")
    out.append("-- Idempoten: baris seed lama (keterangan 'Seed Sistem ATK 2026')")
    out.append("-- dihapus dulu sebelum insert ulang.")
    out.append("-- Target verifikasi: 170 item katalog + 11 ekstra, 82 barang masuk,")
    out.append("-- 334 permintaan (265 Disetujui = Rp21.105.885), 264 KELUAR turunan,")
    out.append("-- 2 pengadaan (1 + 28 item).")
    out.append("-- stok_minimum = angka ambang rumus Status Stok Excel IF(sisa<=ambang,...):")
    out.append("-- umum 5, Tinta Epson 664 Cyan/Yellow 1; barang ekstra juga 5.")
    out.append("")

    # Gudang
    out.append("-- 1) Gudang")
    out.append("delete from public.stok_gudang where keterangan like '%Seed Sistem ATK 2026%';")
    out.append("insert into public.stok_gudang (kode, nama, lokasi, penanggung_jawab, keterangan) values")
    out.append("  ('GDA-ATK', 'Gudang ATK', NULL, NULL, 'Gudang ATK pusat — Seed Sistem ATK 2026')")
    out.append("  on conflict (kode) do update set nama = excluded.nama, keterangan = excluded.keterangan;")
    out.append("")

    # Barang
    out.append("-- 2) Katalog barang (170 dari Sheet 1 + 11 ekstra dari transaksi/permintaan)")
    out.append("delete from public.stok_barang where keterangan like '%Seed Sistem ATK 2026%';")
    baris_barang = []
    for b in katalog.values():
        baris_barang.append(
            f"  ({sql_str(b['kode'])}, {sql_str(b['nama'])}, {sql_str(b['jenis'])}, {sql_str(b['satuan'])}, "
            f"{sql_num(b['harga'])}, {b['awal']}, {b['minimum']}, '{MARKER}')")
    out.append("insert into public.stok_barang (kode_barang, nama_barang, jenis_barang, satuan, harga_satuan, stok_awal, stok_minimum, keterangan) values")
    out.append(",\n".join(baris_barang))
    out.append("  on conflict (kode_barang) do update set nama_barang = excluded.nama_barang, jenis_barang = excluded.jenis_barang, satuan = excluded.satuan,")
    out.append("    harga_satuan = excluded.harga_satuan, stok_awal = excluded.stok_awal,")
    out.append("    stok_minimum = excluded.stok_minimum, keterangan = excluded.keterangan;")
    out.append("")

    # Permintaan (id eksplisit 1..334 supaya KELUAR bisa menautkan permintaan_id)
    out.append("-- 3) Permintaan divisi (334 baris nyata Sheet 3; id eksplisit 1..334)")
    out.append("delete from public.permintaan_barang;")
    out.append("insert into public.permintaan_barang (id, tanggal, divisi, pemohon, barang_id, nama_barang, spesifikasi, jumlah, satuan, harga_satuan, total, status) overriding system value values")
    baris_perm = []
    for i, p in enumerate(permintaan, start=1):
        b = katalog[nama_kunci(p["nama"])]
        baris_perm.append(
            f"  ({i}, {sql_str(p['tanggal'])}, {sql_str(title_case(p['divisi']))}, {sql_str(title_case(p['pemohon']))}, "
            f"(select id from public.stok_barang where kode_barang = {sql_str(b['kode'])}), "
            f"{sql_str(p['nama'])}, {sql_str(p['spesifikasi'])}, {sql_num(p['jumlah'])}, "
            f"{sql_str(p['satuan'])}, {sql_num(p['harga'])}, {sql_num(p['total'])}, {sql_str(p['status'])})")
    out.append(",\n".join(baris_perm) + ";")
    out.append("select setval('public.permintaan_barang_id_seq', (select max(id) from public.permintaan_barang));")
    out.append("")

    # Transaksi: MASUK (82) + KELUAR turunan Disetujui (265)
    out.append("-- 4) Transaksi keluar/masuk (82 MASUK dari Sheet 2 + 264 KELUAR turunan permintaan Disetujui)")
    out.append("delete from public.stok_transaksi where keterangan like '%Seed Sistem ATK 2026%';")
    baris_trx = []
    for m in masuk_rows:
        b = katalog[nama_kunci(m["nama"])]
        baris_trx.append(
            f"  ({sql_str(m['tanggal'])}, 'MASUK', "
            f"(select id from public.stok_barang where kode_barang = {sql_str(b['kode'])}), "
            f"{sql_str(m['nama'])}, {sql_str(m['nota'])}, {sql_num(m['jumlah'])}, {sql_str(m['satuan'])}, "
            f"{sql_num(m['harga'])}, {sql_num(m['total'])}, {sql_str(m['supplier'])}, "
            f"(select id from public.stok_gudang where kode = 'GDA-ATK'), NULL, NULL, NULL, '{MARKER}')")
    for i, p in enumerate(permintaan, start=1):
        if p["status"] != "DISETUJUI" or p["jumlah"] is None:
            # R123 "Karet": Disetujui tapi jumlah kosong -> tidak ada
            # pengurangan stok yang bisa dicatat; baris KELUAR dilewati.
            continue
        b = katalog[nama_kunci(p["nama"])]
        baris_trx.append(
            f"  ({sql_str(p['tanggal'])}, 'KELUAR', "
            f"(select id from public.stok_barang where kode_barang = {sql_str(b['kode'])}), "
            f"{sql_str(p['nama'])}, NULL, {sql_num(p['jumlah'])}, {sql_str(p['satuan'])}, "
            f"{sql_num(p['harga'])}, {sql_num(p['total'])}, NULL, "
            f"(select id from public.stok_gudang where kode = 'GDA-ATK'), {sql_str(title_case(p['divisi']))}, NULL, {i}, "
            f"'Disetujui: {title_case(p['pemohon'])} — {title_case(p['divisi'])} · {MARKER}')")
    out.append("insert into public.stok_transaksi (tanggal, jenis, barang_id, nama_barang, no_nota, jumlah, satuan, harga_satuan, total, supplier, gudang_id, divisi, dicatat_oleh, permintaan_id, keterangan) values")
    out.append(",\n".join(baris_trx) + ";")
    out.append("")

    # Pengadaan (id eksplisit 1, 2)
    out.append("-- 5) Pengadaan barang (2 formulir Sheet 6; id eksplisit 1, 2)")
    out.append("delete from public.pengadaan_item where pengadaan_id in (select id from public.pengadaan where keterangan like '%Seed Sistem ATK 2026%');")
    out.append("delete from public.pengadaan where keterangan like '%Seed Sistem ATK 2026%';")
    baris_pg = []
    for i, pg in enumerate(pengadaan, start=1):
        # ppn_persen=0: PPN dihapus dari pengadaan (Zan, 11 Des 2026);
        # kolom tidak dibaca lagi API, total = subtotal saja.
        baris_pg.append(
            f"  ({i}, {sql_str(pg['tanggal'])}, {sql_str(pg['periode'])}, {sql_str(title_case(pg['divisi']))}, "
            f"{sql_str(title_case(pg['pemohon']))}, 0, {sql_str(pg['status'])}, '{MARKER}')")
    out.append("insert into public.pengadaan (id, tanggal_pengajuan, periode_kebutuhan, divisi, pemohon, ppn_persen, status, keterangan) overriding system value values")
    out.append(",\n".join(baris_pg) + ";")
    out.append("select setval('public.pengadaan_id_seq', (select max(id) from public.pengadaan));")
    # Tautkan barang_id bila nama item cocok dengan master (nama standar,
    # case-insensitive); bila tidak cocok -> NULL (item manual / di luar master).
    kode_master = {b["nama"].lower(): b["kode"] for b in katalog.values()}
    baris_item = []
    for i, pg in enumerate(pengadaan, start=1):
        for it in pg["items"]:
            k = kode_master.get(title_case(it["nama"]).lower())
            bid = (f"(select id from public.stok_barang where kode_barang = {sql_str(k)})"
                   if k else "NULL")
            baris_item.append(
                f"  ({i}, {bid}, {sql_str(it['nama'])}, {sql_str(it['merk'])}, {sql_str(it['satuan'])}, "
                f"{sql_num(it['qty'])}, {sql_num(it['harga'])}, NULL)")
    out.append("insert into public.pengadaan_item (pengadaan_id, barang_id, nama_barang, merk_spesifikasi, satuan, qty, harga_satuan, keterangan) values")
    out.append(",\n".join(baris_item) + ";")
    out.append("")

    # Verifikasi
    out.append("-- 6) Verifikasi (angka yang diharapkan ada di komentar tiap baris)")
    out.append("select 'stok_gudang' as tabel, count(*) as jumlah from public.stok_gudang; -- harap 1")
    out.append("select 'stok_barang' as tabel, count(*) as jumlah from public.stok_barang; -- harap 181 (170 + 11 ekstra)")
    out.append("select 'stok_transaksi MASUK' as tabel, count(*) as jumlah from public.stok_transaksi where jenis = 'MASUK'; -- harap 82")
    out.append("select 'stok_transaksi KELUAR' as tabel, count(*) as jumlah from public.stok_transaksi where jenis = 'KELUAR'; -- harap 264 (265 Disetujui minus 1 tanpa jumlah)")
    out.append("select 'permintaan_barang' as tabel, count(*) as jumlah from public.permintaan_barang; -- harap 334")
    out.append("select 'permintaan Disetujui (Rp)' as tabel, coalesce(sum(total), 0) as jumlah from public.permintaan_barang where status = 'DISETUJUI'; -- harap 21105885")
    out.append("select 'pengadaan' as tabel, count(*) as jumlah from public.pengadaan; -- harap 2")
    out.append("select 'pengadaan_item' as tabel, count(*) as jumlah from public.pengadaan_item; -- harap 29 (1 + 28)")
    out.append("select 'total pembelian MASUK (Rp)' as tabel, coalesce(sum(total), 0) as jumlah from public.stok_transaksi where jenis = 'MASUK'; -- harap 21658796")

    OUT.write_text("\n".join(out) + "\n", encoding="utf-8")
    print(f"ditulis {OUT} ({len(out)} baris)")
    print(f"katalog: {len(katalog)} barang (170 Sheet 1 + {len(ekstra)} ekstra)")
    print(f"barang masuk: {len(masuk_rows)} | permintaan: {len(permintaan)} "
          f"(Disetujui {sum(1 for p in permintaan if p['status']=='DISETUJUI')}, "
          f"Diajukan {sum(1 for p in permintaan if p['status']=='DIAJUKAN')}, "
          f"Ditolak {sum(1 for p in permintaan if p['status']=='DITOLAK')})")
    print(f"KELUAR turunan: {sum(1 for p in permintaan if p['status']=='DISETUJUI')}")
    print(f"total Disetujui: Rp{total_disetujui:,}")
    print(f"pengadaan: form1 {len(form1['items'])} item ({form1['tanggal']}, DIAJUKAN), "
          f"form2 {len(form2['items'])} item ({form2['tanggal']}, DISETUJUI)")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Generate seed SQL untuk kendaraan Pengiriman + monitoring service.

Sumber (dibaca langsung, bukan asumsi):
- DATA_KENDARAAN_PENGIRIMAN_PT_PINTU_TIGA_RAHARJA.xlsx (59 unit, sheet Vehicle)
- 11.MONITORING_SERVICE_KENDARAAN_PTR_NOVEMBER_2026.xlsx (rekap Nov 2026, 5 sheet divisi)
- SERVICE_KENDARAAN_FFI_2026.xlsx (rekap + 16 kartu service divisi FFI)

Output:
- ../supabase/seed-kendaraan-pengiriman.sql
- ../supabase/seed-monitoring-service.sql

Jalankan: python3 scripts/gen-seed-kendaraan-servis.py
"""
import datetime as dt
import re
import sys
from pathlib import Path

import openpyxl

sys.path.insert(0, str(Path(__file__).resolve().parent))
from normalisasi_titlecase import title_case

REPO = Path(__file__).resolve().parent.parent
FILES = Path.home() / "workspace" / "user" / "files"
PENGIRIMAN = FILES / "DATA_KENDARAAN_PENGIRIMAN_PT_PINTU_TIGA_RAHARJA.xlsx"
MON_NOV = FILES / "11.MONITORING_SERVICE_KENDARAAN_PTR_NOVEMBER_2026.xlsx"
SERV_FFI = FILES / "SERVICE_KENDARAAN_FFI_2026.xlsx"


def clean(v):
    if v is None:
        return None
    if isinstance(v, str):
        s = v.strip()
        return s if s and s != "-" else None
    return v


def clean_text(v):
    v = clean(v)
    if v is None:
        return None
    return " ".join(str(v).split())


def num(v):
    if v is None:
        return None
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return int(v) if float(v).is_integer() else v
    try:
        return int(str(v).replace(".", "").replace(",", "").strip())
    except (ValueError, AttributeError):
        return None


def parse_date(v, fixes):
    """Kembalikan 'YYYY-MM-DD' atau None. Typo tahun >2100 -> 2026."""
    if v is None:
        return None
    if isinstance(v, dt.datetime):
        return v.date().isoformat()
    if isinstance(v, dt.date):
        return v.isoformat()
    s = str(v).strip()
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", s)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    m = re.match(r"^(\d{1,2})/(\d{1,2})/(\d{4,5})$", s)
    if m:
        d, mo, y = int(m.group(1)), int(m.group(2)), m.group(3)
        if len(y) > 4 or int(y) > 2100:
            fixes.append((s, "2026"))
            y = 2026
        else:
            y = int(y)
        try:
            return dt.date(y, mo, d).isoformat()
        except ValueError:
            fixes.append((s, "TIDAK VALID"))
            return None
    fixes.append((s, "TIDAK VALID"))
    return None


def sql_str(v):
    if v is None:
        return "NULL"
    return "'" + str(v).replace("'", "''") + "'"


def sql_num(v):
    return "NULL" if v is None else str(v)


PLATE_RE = re.compile(r"^[A-Z]{1,2}\s\d{1,4}\s[A-Z]{1,3}$")


def norm_plate(raw, kendaraan_plates, notes):
    """Normalisasi ringan plat. Kembalikan (plat, alasan) atau (None, alasan)."""
    if raw is None:
        return None, None
    s = " ".join(str(raw).split()).strip()
    if not s or s == "-":
        return None, None
    if PLATE_RE.match(s):
        return PLAT_KOREKSI.get(s, s), None
    # 'D D 8082 CS' -> 'D 8082 CS' (huruf ganda di depan)
    m = re.match(r"^([A-Z])\s+\1\s+(\d+\s+[A-Z]{1,3})$", s)
    if m:
        cand = f"{m.group(1)} {m.group(2)}"
        if cand in kendaraan_plates:
            notes.append((s, cand, "normalisasi huruf ganda; cocok dengan data kendaraan"))
            return cand, "norm"
        notes.append((s, cand, "normalisasi huruf ganda; TIDAK ada di data kendaraan, tetap pakai hasil normalisasi"))
        return cand, "norm"
    if s.startswith("("):
        return None, "catatan dalam kurung, dianggap baris lanjutan"
    return s, "bukan format plat, disimpan apa adanya"


# Koreksi plat (Zan, 10 Des 2026 11:22 + 11:34 WIB; komit 29fd226):
# 'B 9857 BXI' di file servis adalah typo untuk 'B 9857 SCM' (L300 25 Box
# milik Yusuf). Dicatat di generator supaya regenerate tidak mengembalikan
# typo itu (dan supaya baris servisnya menaut ke kendaraan yang benar).
PLAT_KOREKSI = {"B 9857 BXI": "B 9857 SCM"}

# Koreksi sub-divisi (Zan, 10 Des 2026 11:48-11:58 WIB; komit 7a972b0).
# Dicatat di generator supaya regenerate tidak mengembalikan divisi mentah
# dari Excel: KINO GT -> Kino GT HPC; KOPO MIX -> UFS, kecuali D 8165 EB
# (Kino GT HPC) dan D 8583 DS (Cadangan). KINO MT/FFI/Unilever/Cadangan tetap.
DIVISI_KENDARAAN = {"KINO GT": "Kino GT HPC"}
KOPO_MIX_KECUALI = {"D 8165 EB": "Kino GT HPC", "D 8583 DS": "Cadangan"}


def divisi_kendaraan(divisi_excel, plat):
    if divisi_excel == "KOPO MIX":
        return KOPO_MIX_KECUALI.get(plat, "UFS")
    return DIVISI_KENDARAAN.get(divisi_excel, divisi_excel)


# Divisi sheet Monitoring November -> divisi final: sheet UFS tetap UFS
# (BUKAN Unilever); sheet KINO GT = Kino GT HPC; UNILEVER -> Unilever.
DIVISI_SHEET_NOV = {"FFI": "FFI", "KINO GT": "Kino GT HPC", "UFS": "UFS",
                    "KINO MT": "KINO MT", "UNILEVER": "Unilever"}


# ---------------------------------------------------------------- Pengiriman
def load_pengiriman():
    wb = openpyxl.load_workbook(PENGIRIMAN, data_only=True)
    ws = wb["Vehicle"]
    rows = []
    for r in ws.iter_rows(min_row=3, values_only=True):
        if r[2] is None:
            continue
        rows.append(
            {
                "divisi": divisi_kendaraan(clean_text(r[1]), clean_text(r[2])),
                "plat": clean_text(r[2]),
                "merk": clean_text(r[3]),
                "jenis": clean_text(r[4]),
                "tahun": num(r[5]),
                "rangka": clean_text(r[6]),
                "mesin": clean_text(r[7]),
                "bpkb": clean_text(r[8]),
                "kir": clean_text(r[9]),
                "kondisi": clean_text(r[10]),
            }
        )
    return rows


# ------------------------------------------------------- Monitoring November
def load_monitoring_nov(kendaraan_plates):
    wb = openpyxl.load_workbook(MON_NOV, data_only=True)
    items, fixes, notes = [], [], []
    per_sheet = {}
    for sheet in wb.sheetnames:
        divisi = DIVISI_SHEET_NOV.get(sheet.strip(), sheet.strip())
        st = per_sheet.setdefault(sheet.strip(), {"item": 0, "total": 0, "total_row": None, "zero_spacer": 0})
        ws = wb[sheet]
        cur_plat, cur_tgl, cur_jenis = None, None, None
        for r in ws.iter_rows(min_row=4, values_only=True):
            if clean_text(r[0]) == "TOTAL NOVEMBER":
                st["total_row"] = num(r[11])  # subtotal sheet, BUKAN item servis
                continue
            plat_raw, tgl_raw = r[1], r[2]
            jenis, item = clean_text(r[6]), clean_text(r[7])
            total = num(r[11])
            if jenis is None and item is None:
                if total == 0:
                    st["zero_spacer"] += 1  # baris kosong pemisah (total 0, tanpa item)
                continue  # baris kosong / pemisah / subtotal
            if plat_raw is not None:
                p, note = norm_plate(plat_raw, kendaraan_plates, notes)
                if p is not None:
                    cur_plat = p
                    cur_tgl, cur_jenis = None, None  # blok kendaraan baru
                elif note and "lanjutan" in note:
                    pass  # '(Grandmax)': tetap kendaraan yang sama
                else:
                    cur_plat = str(plat_raw).strip()  # 'Gudang': subjek baru
                    cur_tgl, cur_jenis = None, None
            tgl = parse_date(tgl_raw, fixes)
            if tgl is not None:
                # tanggal baru = event baru: jenis ikut reset (kecuali baris
                # ini punya jenis sendiri, dipakai di bawah)
                cur_tgl, cur_jenis = tgl, jenis
            elif jenis is not None:
                cur_jenis = jenis
            if tgl is None:
                tgl = cur_tgl
            if jenis is None:
                jenis = cur_jenis
            qty, satuan = num(r[8]), clean_text(r[9])
            harga = num(r[10])
            if total is None and qty is not None and harga is not None:
                total = qty * harga
            items.append(
                {
                    "sumber": "monitoring-nov-2026",
                    "divisi": divisi,
                    "plat": cur_plat,
                    "tanggal": cur_tgl,
                    "km_awal": num(r[3]),
                    "km_akhir": num(r[4]),
                    "jenis": jenis,
                    "item": item,
                    "qty": qty,
                    "satuan": satuan,
                    "harga": harga,
                    "total": total,
                    "pic": None,
                    "remark": clean_text(r[12]),
                }
            )
            st["item"] += 1
            st["total"] += items[-1]["total"] or 0
    return items, fixes, notes, per_sheet


# ------------------------------------------------------------- Service FFI
def load_service_ffi():
    wb = openpyxl.load_workbook(SERV_FFI, data_only=True)
    ws = wb["REKAP_DIVISI_FFI"]
    rekap = {}
    for r in ws.iter_rows(min_row=8, values_only=True):
        if r[1] is None:
            continue
        rekap[clean_text(r[1])] = {
            "merk": clean_text(r[2]),
            "jenis": clean_text(r[3]),
            "tahun": num(r[4]),
            "pic": clean_text(r[5]),
            "kir": clean_text(r[6]),
            "kondisi": clean_text(r[8]),
            "jml_item": num(r[12]),
            "total": num(r[13]),
        }
    items, fixes = [], []
    for sheet in wb.sheetnames:
        if sheet == "REKAP_DIVISI_FFI":
            continue
        plat = PLAT_KOREKSI.get(sheet.strip(), sheet.strip())
        ws = wb[sheet]
        pic_utama = (rekap.get(plat) or {}).get("pic")
        for r in ws.iter_rows(min_row=12, values_only=True):
            tgl_raw, pic_raw = r[1], r[2]
            jenis, item = clean_text(r[6]), clean_text(r[7])
            # Baris bernomor SELALU diimpor (termasuk baris total 0 dan
            # baris tanpa tanggal); yang di-skip hanya baris kosong total
            # (tanpa No, tanggal, jenis, DAN item).
            if r[0] is None and tgl_raw is None and jenis is None and item is None:
                continue
            tgl = parse_date(tgl_raw, fixes)
            qty, satuan = num(r[8]), clean_text(r[9])
            harga = num(r[10])
            total = num(r[11])
            if total is None and qty is not None and harga is not None:
                total = qty * harga
            bengkel, rem2 = clean_text(r[12]), clean_text(r[13])
            remark = bengkel
            if rem2:
                remark = f"{remark} — {rem2}" if remark else rem2
            items.append(
                {
                    "sumber": "service-ffi-2026",
                    "divisi": "FFI",
                    "plat": plat,
                    "tanggal": tgl,
                    "km_awal": num(r[3]),
                    "km_akhir": num(r[4]),
                    "jenis": jenis,
                    "item": item,
                    "qty": qty,
                    "satuan": satuan,
                    "harga": harga,
                    "total": total,
                    "pic": clean_text(pic_raw) or pic_utama,
                    "remark": remark,
                }
            )
    return rekap, items, fixes


def dedupe_key(it):
    """Kunci dedupe antar file. Baris bertanggal: (plat, tanggal, jenis,
    item, total). Baris TANPA tanggal: dicocokkan via (plat, item, total)
    — tanggal/jenis tidak ikut karena bisa kosong di salah satu file."""
    plat = (it["plat"] or "").strip().upper()
    item = (it["item"] or "").strip().lower()
    total = it["total"] if it["total"] is not None else -1
    if not it["tanggal"]:
        return (plat, "", "", item, total)
    return (
        plat,
        it["tanggal"],
        (it["jenis"] or "").strip().lower(),
        item,
        total,
    )


def main():
    peng = load_pengiriman()
    kendaraan_plates = {p["plat"] for p in peng}
    print(f"Pengiriman: {len(peng)} baris, {len(kendaraan_plates)} plat unik")
    null_kondisi = [p["plat"] for p in peng if p["kondisi"] is None]
    print(f"  kondisi NULL -> 'BAIK': {null_kondisi}")
    print(f"  tahun NULL: {[p['plat'] for p in peng if p['tahun'] is None]}")
    div_count = {}
    for p in peng:
        div_count[p["divisi"]] = div_count.get(p["divisi"], 0) + 1
    print(f"  divisi: {dict(sorted(div_count.items()))} (patokan terkoreksi: FFI 16, UFS 8, Kino GT HPC 13, KINO MT 8, Unilever 7, Cadangan 7)")

    rekap, ffi_items, fixes_ffi = load_service_ffi()
    print(f"Service FFI: {len(ffi_items)} baris dari {len(rekap)} kartu")
    # cross-check rekap vs kartu
    from collections import defaultdict

    per_plat = defaultdict(list)
    for it in ffi_items:
        per_plat[it["plat"]].append(it)
    # ATURAN HITUNG "Jml Item" (sesuai rumus file): yang dihitung sebagai
    # item adalah baris yang kolom Item-nya terisi. Baris yang hanya punya
    # Jenis (tanpa Item) tetap diimpor dan masuk total biaya, tapi tidak
    # dihitung sebagai item — itu sebabnya D 8154 DN punya 7 baris tapi
    # 5 item, dan D 8826 EC 6 baris tapi 5 item.
    tot_item_terisi = 0
    for plat, rk in sorted(rekap.items()):
        got = per_plat.get(plat, [])
        n_item = sum(1 for i in got if (i["item"] or "").strip())
        tot = sum(i["total"] or 0 for i in got)
        tot_item_terisi += n_item
        status = "OK" if n_item == (rk["jml_item"] or 0) and tot == (rk["total"] or 0) else "MISMATCH"
        print(f"  {plat}: {len(got)} baris / {n_item} item (rekap {rk['jml_item']}) / Rp{tot} (rekap Rp{rk['total']}) {status}")
    print(f"  total baris FFI (kartu): {len(ffi_items)}, total item (Item terisi): {tot_item_terisi} (rekap 58), total biaya: Rp{sum(i['total'] or 0 for i in ffi_items)} (rekap Rp25.582.600)")

    nov_items, fixes_nov, notes_nov, per_sheet = load_monitoring_nov(kendaraan_plates)
    print(f"Monitoring Nov: {len(nov_items)} item")
    for d in sorted(per_sheet):
        st = per_sheet[d]
        ok = "OK" if st["total"] == st["total_row"] else "MISMATCH"
        print(f"  sheet {d}: {st['item']} item / Rp{st['total']} / TOTAL-row file Rp{st['total_row']} {ok} (spacer total-0: {st['zero_spacer']})")
    print("  CATATAN: hitungan 110 baris = 105 item servis + 5 baris TOTAL NOVEMBER (subtotal per sheet, BUKAN item — tidak diimpor; kalau diimpor total biaya jadi dobel).")
    print(f"  tanggal tanpa tanggal (NULL setelah carry-forward): {sum(1 for i in nov_items if i['tanggal'] is None)}")
    print(f"  perbaikan tanggal: {fixes_nov + fixes_ffi}")
    for n in notes_nov:
        print(f"  catatan plat: {n}")

    # dedupe: kartu FFI dulu (lebih kaya), lalu Nov
    seen, unik, dupe = {}, [], 0
    for it in ffi_items + nov_items:
        k = dedupe_key(it)
        if k in seen:
            dupe += 1
            continue
        seen[k] = it
        unik.append(it)
    print(f"Dedupe: {len(ffi_items)} FFI + {len(nov_items)} Nov = {len(ffi_items) + len(nov_items)} -> unik {len(unik)}, duplikat di-skip {dupe}")

    orphans = sorted({i["plat"] for i in unik if i["plat"] not in kendaraan_plates})
    print(f"Plat yatim (servis tapi tidak ada di data kendaraan): {len(orphans)}")
    print(f"  {orphans}")

    # ---------------- seed kendaraan pengiriman ----------------
    out = []
    out.append("-- Seed kendaraan Pengiriman — DATA_KENDARAAN_PENGIRIMAN_PT_PINTU_TIGA_RAHARJA.xlsx")
    out.append("-- 59 unit, kategori 'Pengiriman', divisi sesuai kolom DIVISI file.")
    out.append("-- Kolom file yang tidak ada (STNK/pajak/KIR-tanggal, tanggal beli, harga, PIC) -> NULL.")
    out.append("-- KONDISI NULL di file -> 'BAIK' (kolom NOT NULL). Idempoten (ON CONFLICT DO NOTHING).")
    out.append("-- 3 plat lama (B 9787 BXI, B 9857 SCM, D 8764 GL) sudah ada dari migrasi FFI:")
    out.append("--   INSERT di-skip oleh ON CONFLICT; UPDATE di bawah hanya mengisi kategori+divisi")
    out.append("--   (field lain dibiarkan apa adanya — data FFI lebih lengkap, mis. STNK B 9787 BXI).")
    out.append("insert into public.kendaraan (pic, nomor_polisi, merk, jenis_kendaraan, tahun, no_rangka, no_mesin, no_bpkb, tgl_perpanjang_stnk, tgl_pajak, no_kir, tgl_kir, kondisi, tanggal_beli, harga, catatan, kategori, divisi) values")
    vals = []
    for p in peng:
        vals.append(
            "  (NULL, %s, %s, %s, %s, %s, %s, %s, NULL, NULL, %s, NULL, %s, NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', %s)"
            % (
                sql_str(p["plat"]),
                sql_str(title_case(p["merk"])),
                sql_str(title_case(p["jenis"])),
                sql_num(p["tahun"]),
                sql_str(p["rangka"]),
                sql_str(p["mesin"]),
                sql_str(p["bpkb"]),
                sql_str(p["kir"]),
                sql_str(title_case(p["kondisi"] or "BAIK")),
                sql_str(title_case(p["divisi"])),
            )
        )
    out.append(",\n".join(vals))
    out.append("on conflict (nomor_polisi) do nothing;")
    out.append("")
    out.append("-- Backfill kategori + divisi untuk 3 plat yang sudah ada (ketiganya UFS, koreksi 10 Des 2026).")
    out.append("update public.kendaraan set kategori = coalesce(kategori, 'Pengiriman'), divisi = 'UFS'")
    out.append("where nomor_polisi in ('B 9787 BXI', 'B 9857 SCM', 'D 8764 GL');")
    (REPO / "supabase" / "seed-kendaraan-pengiriman.sql").write_text("\n".join(out) + "\n")
    print("Wrote supabase/seed-kendaraan-pengiriman.sql")

    # ---------------- seed monitoring service ----------------
    out = []
    out.append("-- Seed riwayat servis kendaraan — dari 2 file:")
    out.append("--   11.MONITORING_SERVICE_KENDARAAN_PTR_NOVEMBER_2026.xlsx (Nov 2026, semua divisi)")
    out.append("--   SERVICE_KENDARAAN_FFI_2026.xlsx (kartu service divisi FFI, Jan–Agu 2026)")
    out.append("-- Dedupe pada (plat, tanggal, jenis, item, total): item yang sama di kedua file hanya sekali.")
    out.append("-- Baris TANPA tanggal didedupe via (plat, item, total).")
    out.append("-- REKONSILIASI (terverifikasi dari file, 10 Des 2026):")
    out.append("--   November: 105 item servis (FFI 24, KINO GT 14, UFS 28, KINO MT 15, UNILEVER 24),")
    out.append("--   total Rp28.190.000. Hitungan 110 baris = 105 item + 5 baris TOTAL NOVEMBER")
    out.append("--   (subtotal per sheet, BUKAN item servis — tidak diimpor; kalau diimpor total dobel).")
    out.append("--   Kartu FFI: 61 baris diimpor, 58 item (Item terisi) / Rp25.582.600 — cocok rekap.")
    out.append("--   ATURAN 'Jml Item': baris yang kolom Item-nya terisi. Baris yang hanya punya")
    out.append("--   Jenis (tanpa Item) tetap diimpor + masuk total biaya, tapi tidak dihitung item")
    out.append("--   (D 8154 DN 7 baris/5 item, D 8826 EC 6 baris/5 item).")
    out.append("--   D 8352 OC: 1 baris tanpa tanggal (draglink, Rp435.000) diimpor dengan tanggal NULL.")
    out.append("--   D 8136 ZU: kartu kosong (0 item) — unit tetap tampil via Data Kendaraan.")
    out.append("-- Baris yang platnya belum ada di tabel kendaraan tetap disimpan (kendaraan_id NULL).")
    out.append("-- Idempoten: unique index servis_kendaraan_dedupe_idx + ON CONFLICT DO NOTHING.")
    out.append("insert into public.servis_kendaraan (kendaraan_id, nomor_polisi, divisi, tanggal, km_awal, km_akhir, jenis_service, item, qty, satuan, harga_satuan, total, pic, remark) values")
    vals = []
    for it in sorted(unik, key=lambda x: (x["plat"] or "", x["tanggal"] or "", x["jenis"] or "")):
        vals.append(
            "  ((select id from public.kendaraan where nomor_polisi = %s), %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)"
            % (
                sql_str(it["plat"]),
                sql_str(it["plat"]),
                sql_str(title_case(it["divisi"])),
                sql_str(it["tanggal"]),
                sql_num(it["km_awal"]),
                sql_num(it["km_akhir"]),
                sql_str(title_case(it["jenis"])),
                sql_str(title_case(it["item"])),
                sql_num(it["qty"]),
                sql_str(title_case(it["satuan"])),
                sql_num(it["harga"]),
                sql_num(it["total"]),
                sql_str(title_case(it["pic"])),
                sql_str(title_case(it["remark"])),
            )
        )
    out.append(",\n".join(vals))
    out.append("on conflict (nomor_polisi, tanggal, jenis_service, item, total) do nothing;")
    out.append("")
    out.append("-- Backfill PIC kendaraan dari 'PIC Utama' rekap FFI (hanya bila pic masih kosong).")
    for plat in sorted(rekap):
        pic = rekap[plat]["pic"]
        if pic:
            out.append(
                "update public.kendaraan set pic = %s where nomor_polisi = %s and (pic is null or pic = '');"
                % (sql_str(title_case(pic)), sql_str(plat))
            )
    (REPO / "supabase" / "seed-monitoring-service.sql").write_text("\n".join(out) + "\n")
    print(f"Wrote supabase/seed-monitoring-service.sql ({len(unik)} item unik)")
    print(f"Total biaya servis (unik): Rp{sum(i['total'] or 0 for i in unik)}")


if __name__ == "__main__":
    sys.exit(main())

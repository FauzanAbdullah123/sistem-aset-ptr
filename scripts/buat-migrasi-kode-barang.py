#!/usr/bin/env python3
"""Hasilkan migrasi kode barang + pemetaan 181 barang (Tugas 1).

Membaca katalog SAAT INI dari supabase/seed-stok.sql (kode lama ATK-001..
ATK-212), menerapkan standardisasi (scripts/standardisasi_barang.py), lalu
menulis:
- supabase/migrations/202612100005_kode_barang_jenis.sql
- supabase/mapping-kode-barang-2026-12-11.md (tabel lengkap lama -> baru)

Migrasi IDEMPOTEN dan aman diulang:
- Fase 1: SEMUA kode lama dipindah ke 'TMP-<kode lama>' dalam SATU
  statement (`like 'ATK-%' and jenis_barang is null`) — TANPA mencocokkan
  nama. Nama di database live bisa berbeda satu karakter dari seed
  (huruf O vs angka 0, spasi di ujung); pencocokan nama persis pernah
  membuat migrasi GAGAL di live 11 Des 2026 (ATK-009 tidak pindah ke TMP
  lalu Fase 2 tabrakan unique constraint). Penjaga idempotensi adalah
  `jenis_barang is null`: setelah migrasi sukses semua baris punya jenis,
  jadi jalankan ulang = no-op; seed BARU (jenis sudah terisi) juga tidak
  tersentuh. Baris TMP dari run yang terputus di tengah tidak cocok
  `like 'ATK-%'` sehingga Fase 2 tetap bisa menyelesaikannya.
- Fase 2: tiap baris di-UPDATE (kode baru + nama standar + jenis) dengan
  pencocokan 'TMP-<kode lama>'. Dijalankan 2x -> fase 1 & 2 tidak menemukan
  apa-apa (kode lama sudah habis), jadi no-op.
- Riwayat (permintaan/transaksi/pengadaan_item) TIDAK disentuh.

Sumber katalog LAMA: commit 30e9924 (sebelum standardisasi). JANGAN baca
dari git HEAD — HEAD kini berisi seed BARU (kode/jenis baru).

Jalankan: python3 scripts/buat-migrasi-kode-barang.py
"""
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from standardisasi_barang import (  # noqa: E402
    JENIS_BARANG, beri_kode, jenis_untuk, nama_standar,
)

REPO = Path(__file__).resolve().parent.parent
SEED = REPO / "supabase" / "seed-stok.sql"
# Commit terakhir SEBELUM standardisasi (seed masih berisi kode/nama lama).
# Dipakai sebagai sumber nilai lama; git HEAD kini berisi seed BARU.
SEED_LAMA_REF = "30e9924"
OUT_SQL = REPO / "supabase" / "migrations" / "202612100005_kode_barang_jenis.sql"
OUT_MD = REPO / "supabase" / "mapping-kode-barang-2026-12-11.md"


def sql_str(v):
    if v is None:
        return "NULL"
    return "'" + str(v).replace("'", "''") + "'"


def baca_katalog():
    """Parse baris katalog dari seed-stok.sql di SEED_LAMA_REF (sebelum
    standardisasi) -> list dict. Sengaja dari ref yang dipin, bukan dari
    git HEAD: HEAD kini berisi seed BARU (kode/nama sudah standar)."""
    import subprocess
    r = subprocess.run(["git", "show", f"{SEED_LAMA_REF}:supabase/seed-stok.sql"],
                       capture_output=True, text=True, cwd=REPO)
    assert r.returncode == 0, f"git show seed-stok.sql gagal: {r.stderr}"
    text = r.stdout
    m = re.search(
        r"insert into public\.stok_barang \(kode_barang, nama_barang, satuan, "
        r"harga_satuan, stok_awal, stok_minimum, keterangan\) values\n(.*?)\n"
        r"  on conflict",
        text, re.DOTALL)
    blok = m.group(1)
    # Tiap baris: ('KODE', 'Nama', 'Satuan', harga, awal, minimum, 'ket')
    pola = re.compile(
        r"\('([^']*(?:''[^']*)*)', '([^']*(?:''[^']*)*)', "
        r"('([^']*(?:''[^']*)*)'|NULL), (\d+|NULL), (\d+), (\d+), '([^']*)'\)")
    items = []
    for mm in pola.finditer(blok):
        items.append({
            "kode_lama": mm.group(1).replace("''", "'"),
            "nama_lama": mm.group(2).replace("''", "'"),
            "satuan": (mm.group(4) or "").replace("''", "'") or None,
            "harga": None if mm.group(5) == "NULL" else int(mm.group(5)),
            "awal": int(mm.group(6)),
            "minimum": int(mm.group(7)),
        })
    return items


def main():
    items = baca_katalog()
    assert len(items) == 181, f"katalog: {len(items)} (harap 181)"
    # Semua kode lama harus berpola ATK-NNN supaya Fase 1 (LIKE 'ATK-%')
    # memindahkan semuanya tanpa kecuali.
    assert all(re.fullmatch(r"ATK-\d+", b["kode_lama"]) for b in items), \
        "ada kode lama di luar pola ATK-NNN — Fase 1 tidak akan memindahkannya"
    for b in items:
        b["nama"] = nama_standar(b["nama_lama"])
        b["jenis"] = jenis_untuk(b["nama"])
    beri_kode(items)
    assert len({b["kode_baru"] for b in items}) == 181, "kode baru duplikat!"
    assert len({b["nama"].lower() for b in items}) == 181, "nama standar duplikat!"
    per_jenis = Counter(b["jenis"] for b in items)
    for jenis, n in sorted(per_jenis.items()):
        kodes = sorted(b["kode_baru"] for b in items if b["jenis"] == jenis)
        harap = [f"{jenis}-{i:03d}" for i in range(1, n + 1)]
        assert kodes == harap, f"urutan {jenis} tidak kontinu: {kodes} != {harap}"

    # ---------- Tulis migrasi ----------
    out = []
    out.append("-- Migrasi 202612100005 — Standardisasi barang stok + kode per jenis")
    out.append("-- (Zan, 11 Des 2026).")
    out.append("--")
    out.append("-- 1) Kode lama (ATK-001..ATK-212, semua prefix ATK) DIHAPUS, diganti kode")
    out.append("--    baru per jenis: ATK (Alat Tulis Kantor), AKB (Alat Kebersihan),")
    out.append("--    OBT (Obat & P3K), ELK (Elektronik & Komputer), KMN (Kemasan & Plastik),")
    out.append("--    AUL (Alat Umum & Lainnya). Nomor urut 001..N per jenis, alfabetis")
    out.append("--    berdasarkan nama standar (deterministik).")
    out.append("-- 2) Nama barang dibetulkan typo + Title Case (lihat")
    out.append("--    supabase/mapping-kode-barang-2026-12-11.md untuk tabel lengkap).")
    out.append("-- 3) Kolom baru jenis_barang di stok_barang + barang_id (nullable, FK)")
    out.append("--    di pengadaan_item (untuk picker pengadaan).")
    out.append("-- 4) RIWAYAT TIDAK DISENTUH: nama_barang snapshot di permintaan_barang,")
    out.append("--    stok_transaksi, dan pengadaan_item tetap apa adanya.")
    out.append("-- IDEMPOTEN: aman dijalankan ulang (fase 1 & 2 no-op bila sudah jalan).")
    out.append("-- JALANKAN di Supabase SQL Editor SETELAH deploy kode baru.")
    out.append("")
    out.append("alter table public.stok_barang add column if not exists jenis_barang text;")
    out.append("do $$ begin")
    out.append("  if not exists (select 1 from pg_constraint where conname = 'stok_barang_jenis_check') then")
    out.append("    alter table public.stok_barang add constraint stok_barang_jenis_check")
    out.append("      check (jenis_barang is null or jenis_barang in ('ATK','AKB','OBT','ELK','KMN','AUL'));")
    out.append("  end if;")
    out.append("end $$;")
    out.append("alter table public.pengadaan_item add column if not exists barang_id bigint")
    out.append("  references public.stok_barang(id) on delete set null;")
    out.append("create index if not exists pengadaan_item_barang_idx on public.pengadaan_item (barang_id);")
    out.append("")
    out.append("-- Fase 1: pindahkan SEMUA kode lama ke kode sementara dalam SATU")
    out.append("-- statement, supaya tidak bentrok unique constraint saat ganti kode")
    out.append("-- (mis. ATK-001 lama vs ATK-001 baru). SENGAJA tanpa mencocokkan")
    out.append("-- nama: nama di database live bisa berbeda satu karakter dari seed")
    out.append("-- (huruf O vs angka 0, spasi di ujung) dan pencocokan nama persis")
    out.append("-- pernah membuat migrasi GAGAL di live 11 Des 2026 (ATK-009 tidak")
    out.append("-- pindah ke TMP lalu Fase 2 tabrakan unique constraint).")
    out.append("-- Penjaga idempotensi: hanya baris yang jenis_barang-nya masih NULL")
    out.append("-- yang dipindah. Setelah migrasi sukses semua baris punya jenis,")
    out.append("-- jadi jalankan ulang = no-op; seed BARU (jenis sudah terisi) juga")
    out.append("-- tidak tersentuh. Baris TMP dari run yang terputus di tengah tidak")
    out.append("-- cocok LIKE 'ATK-%' sehingga Fase 2 di bawah tetap bisa")
    out.append("-- menyelesaikannya. Baris yang ditambah admin setelah seed (jenis")
    out.append("-- sudah terisi lewat aplikasi) tidak tersentuh; baris lama yang")
    out.append("-- tidak ada di pemetaan akan tertinggal sebagai TMP-... dan ketahuan")
    out.append("-- di query verifikasi 'kode TMP tersisa' di akhir file.")
    out.append("update public.stok_barang set kode_barang = 'TMP-' || kode_barang where kode_barang like 'ATK-%' and jenis_barang is null;")
    out.append("")
    out.append("-- Fase 2: kode baru + nama standar + jenis (dicocokkan kode sementara).")
    for b in sorted(items, key=lambda x: (x["jenis"], x["kode_baru"])):
        out.append(
            f"update public.stok_barang set kode_barang = {sql_str(b['kode_baru'])}, "
            f"nama_barang = {sql_str(b['nama'])}, jenis_barang = {sql_str(b['jenis'])} "
            f"where kode_barang = {sql_str('TMP-' + b['kode_lama'])};")
    out.append("")
    out.append("-- Verifikasi (angka yang diharapkan ada di komentar tiap baris).")
    out.append("select 'stok_barang' as tabel, count(*) as jumlah from public.stok_barang; -- harap 181")
    out.append("select 'tanpa jenis' as cek, count(*) as jumlah from public.stok_barang where jenis_barang is null; -- harap 0 (kecuali barang yang ditambah admin setelah seed)")
    out.append("select 'kode duplikat' as cek, count(*) as jumlah from (select kode_barang from public.stok_barang group by kode_barang having count(*) > 1) t; -- harap 0")
    out.append("select 'nama duplikat (case-insensitive)' as cek, count(*) as jumlah from (select lower(btrim(nama_barang)) from public.stok_barang group by 1 having count(*) > 1) t; -- harap 0")
    out.append("select jenis_barang, count(*) as jumlah from public.stok_barang group by jenis_barang order by jenis_barang;")
    out.append("select 'kolom barang_id pengadaan_item' as cek, count(*) as jumlah from information_schema.columns where table_name = 'pengadaan_item' and column_name = 'barang_id'; -- harap 1")
    out.append("select 'kode TMP tersisa' as cek, count(*) as jumlah from public.stok_barang where kode_barang like 'TMP-%'; -- harap 0 (fase 2 tidak jalan penuh bila > 0)")
    OUT_SQL.write_text("\n".join(out) + "\n", encoding="utf-8")

    # ---------- Tulis pemetaan markdown ----------
    md = []
    md.append("# Pemetaan Kode Barang Stok — 11 Desember 2026")
    md.append("")
    md.append("Kode lama (ATK-001..ATK-212) dihapus, diganti kode baru per jenis. "
              "Nama dibetulkan typo + Title Case. Sumber: "
              "`supabase/migrations/202612100005_kode_barang_jenis.sql` "
              "(BELUM dijalankan di Supabase) + `scripts/standardisasi_barang.py`.")
    md.append("")
    md.append(f"Total: **{len(items)} barang** — " +
              ", ".join(f"{JENIS_BARANG[j]} ({j}): {per_jenis[j]}" for j in sorted(per_jenis)))
    md.append("")
    md.append("| Kode Lama | Nama Lama | Nama Baru | Jenis | Kode Baru |")
    md.append("|---|---|---|---|---|")
    for b in sorted(items, key=lambda x: (x["jenis"], x["kode_baru"])):
        md.append(f"| {b['kode_lama']} | {b['nama_lama']} | {b['nama']} | {b['jenis']} | {b['kode_baru']} |")
    md.append("")
    md.append("## Barang yang jenisnya meragukan (keputusan builder, Zan boleh koreksi)")
    md.append("")
    from standardisasi_barang import RAGU
    for nama, jenis, alasan in RAGU:
        md.append(f"- **{nama}** → {jenis} ({JENIS_BARANG[jenis]}): {alasan}")
    OUT_MD.write_text("\n".join(md) + "\n", encoding="utf-8")

    print(f"ditulis {OUT_SQL}")
    print(f"ditulis {OUT_MD}")
    print(f"total: {len(items)} barang; per jenis: {dict(sorted(per_jenis.items()))}")
    berubah_nama = [b for b in items if b["nama"] != b["nama_lama"]]
    print(f"nama berubah (typo/casing): {len(berubah_nama)}")
    for b in berubah_nama:
        print(f"   {b['kode_lama']}: {b['nama_lama']!r} -> {b['nama']!r}")


if __name__ == "__main__":
    main()

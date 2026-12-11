#!/usr/bin/env python3
"""Normalisasi Title Case untuk data Sistem Manajemen GA (Zan, 11 Des 2026).

Aturan (disepakati Zan 11 Des 2026 07:47 WIB):
- Title Case: huruf pertama tiap kata kapital, sisanya huruf kecil.
- BUKAN capslock semua, BUKAN huruf kecil di kata kedua.
- Sekalian betulkan typo yang jelas.

PENGECUALIAN (tidak diubah):
- Kode (aset PTR..., kode barang ATK-001...), plat nomor, nomor rangka/mesin/
  BPKB/KIR, nomor model / kode produk (SO10031, Epson 003/664, AE7, ZRM, ...).
- Akronim yang memang singkatan: FFI, UFS, PT, GT, HPC, MT, KIR, BPKB, STNK,
  KM, LAN, AC, CPU, SSD, RAM, HDMI, PO, BV, SS, GS, NS, GMB, JP, DSS, PD, SPC.
- "2PLY"/"3PLY"/"4PLY" -> "2 Ply" dst. (satu bentuk konsisten).

Modul ini adalah SUMBER KEBENARAN untuk pemetaan migrasi + seed.
Port JavaScript-nya ada di deploy/api/index.js (fungsi titleCaseID) dan harus
berperilaku sama — lihat vectors di bawah (dipakai QA paritas).
"""

import re

# Akronim: token ini dipertahankan kapital semua (pencocokan tanpa peduli huruf).
AKRONIM = {
    "ffi", "ufs", "pt", "gt", "hpc", "mt", "kir", "bpkb", "stnk", "km",
    "lan", "ac", "cpu", "ssd", "ram", "hdmi", "po", "bv", "ss", "gs",
    "ns", "gmb", "jp", "dss", "pd", "spc", "zrm", "utp", "prs", "wd", "xp",
    "ptr", "hrga",  # HRGA = Human Resources & General Affair (divisi)
    "hr", "ha",  # HR = Human Resources; HA = kode/inisial pemohon di
    # permintaan ("Pak Ryan (HR)", "Bu Ica (HA)") — dibiarkan kapital
    # (QA stok lokal 11 Des 2026: tanpa ini jadi "(Hr)"/"(Ha)").
}

# Token yang dipertahankan persis seperti tertulis (merek/kode yang ejaannya
# khas dan bukan akronim umum). Kunci = huruf kecil, nilai = bentuk persis.
PERTAHANKAN = {
    "tp-link": "TP-Link",  # merek; bukan "Tp-Link"
    "babr": "BABR",     # singkatan tak jelas di katalog ATK (satuan Buku) — jangan ditebak
    "wpc": "WPC",       # nama produk pembersih
    "pring": "Pring",   # item servis tak jelas — jangan ditebak
    "cring": "Cring",   # item servis tak jelas ("Cring Nozzle") — jangan ditebak
    "kawat": "Kawat",   # (lihat "Kawat Kas" — "Kas"-nya tidak ditebak)
    "kas": "Kas",       # lihat di atas
    "pala": "Pala",     # "Cor pala accu" — "pala" tak jelas, jangan ditebak
    "termostarter": "Termostarter",  # item servis tak jelas — jangan ditebak
    "pirodo": "Pirodo",   # istilah bengkel (piringan rem) — dipertahankan
    "kleman": "Kleman",   # istilah bengkel (klem) — dipertahankan
    "dekrup": "Dekrup",   # istilah bengkel (clutch cover) — dipertahankan
    "howel": "Howel",     # merek kabel (ejaan di file; bukan "Howell" tanpa bukti)
    "aacbh": "AACBH",     # kode model kabel Vention
    "lrldsx": "LRLDSX",   # kode model part Fuji
    "aa": "AA",           # ukuran baterai (AA/AAA), bukan kata biasa
    "aaa": "AAA",         # ukuran baterai
    "wifi": "WiFi",       # ejaan merek (bukan "Wifi")
}

# Token huruf kecil yang dipertahankan (model prosesor Intel dkk.).
PERTAHANKAN_KECIL = {"i3", "i5", "i7", "i9"}

# Token yang dipertahankan huruf kecil (pemisah / partikel ukuran).
KECIL = {"x"}  # "120 x 100" — x pemisah ukuran, bukan kata

# Perbaikan token: kunci = token huruf kecil -> nilai pengganti persis.
PERBAIKAN_TOKEN = {
    "bolben": "Bolpen",
    "bussines": "Business",
    "nominall": "Nominal",
    "pengirman": "Pengiriman",
    "routher": "Router",
    "custome": "Custom",
    "troley": "Trolley",
    "scnd": "Second",
    "da;am": "Dalam",
    "kamoas": "Kampas",
    "tutp": "Tutup",
    "alumunium": "Aluminium",
    "governoor": "Governor",
    "rilley": "Relay",
    "hydrolik": "Hidrolik",
    "lobang": "Lubang",
    "mesinbelakang": "Mesin Belakang",
    "pc": "Pcs",
    "wi_fi6": "Wi-Fi 6",
    "shockbraker": "Shock Braker",
    "bracker": "Braker",
    "braker": "Braker",
    "grandmax": "Grand Max",
    "60hz": "60Hz",
    "4k": "4K",
    "1000ml": "1000 ml",
    "24volt": "24 Volt",
    "24volt ": "24 Volt",
    "uk": "Uk.",
    "kobe": "Kobe",
}

# Perbaikan frasa (diterapkan dulu, pencocokan tanpa peduli huruf).
PERBAIKAN_FRASA = [
    ("sneil hecter", "Snelhecter"),
    ("tie road", "Tie Rod"),
    ("ganti oli mesin", "Ganti Oli Mesin"),
]

# Bentuk konsisten untuk "N PLY".
PLY_RE = re.compile(r"^(\d+)\s*ply$", re.IGNORECASE)
WATT_RE = re.compile(r"^(\d+)watt$", re.IGNORECASE)
VOLT_RE = re.compile(r"^(\d+)volt$", re.IGNORECASE)
ANGKA_SATUAN_RE = re.compile(r"^(\d+)(ml|mm|cm|kg|g|l|liter|pcs|watt|volt)$", re.IGNORECASE)


def _judul_token(tok):
    """Title Case satu token tanpa spasi (bisa berisi - / . dan digit)."""
    # Kupas tanda baca pembungkus: "(samyoon)" -> inti "samyoon" + "(...)".
    awal, akhir = "", ""
    while tok and tok[0] in "([{\"'":
        awal += tok[0]
        tok = tok[1:]
    while tok and tok[-1] in ")]}'\"":
        akhir = tok[-1] + akhir
        tok = tok[:-1]
    if not tok:
        return awal + akhir
    return awal + _judul_inti(tok) + akhir


def _judul_inti(tok):
    rendah = tok.lower()
    if rendah in AKRONIM:
        return rendah.upper()
    if rendah in PERTAHANKAN:
        return PERTAHANKAN[rendah]
    if rendah in PERTAHANKAN_KECIL:
        return rendah
    if rendah in KECIL:
        return rendah
    if rendah in PERBAIKAN_TOKEN:
        return PERBAIKAN_TOKEN[rendah]
    m = PLY_RE.match(tok)
    if m:
        return f"{m.group(1)} Ply"
    m = WATT_RE.match(tok)
    if m:
        return f"{m.group(1)} Watt"
    m = VOLT_RE.match(tok)
    if m:
        return f"{m.group(1)} Volt"
    if "-" in tok:
        # Segmen model singkat yang memang kapital semua dipertahankan
        # ("SM-19", "MK-120", "LQ-2190"); kata biasa di-Title Case.
        def _bagian(p):
            if p.isupper() and p.isalpha() and len(p) <= 3:
                return p
            return _judul_inti(p) if p else p
        return "-".join(_bagian(p) for p in tok.split("-"))
    if "." in tok and not tok[0].isdigit():
        # "Jln.Banceuy" -> "Jln. Banceuy"; "A.Yani" -> "A. Yani".
        # Bagian yang sudah membawa titik (mis. "Uk.") dirapikan dulu.
        bagian = [p for p in tok.split(".") if p != ""]
        hasil = ". ".join(_judul_inti(p).rstrip(".") for p in bagian)
        return hasil + ("." if tok.endswith(".") else "")
    if any(c.isdigit() for c in tok):
        # Token berisi angka (model/kode/nomor): biarkan apa adanya,
        # kecuali satu huruf awal + angka ("l300" -> "L300", "t490" -> "T490").
        m = re.match(r"^([a-z])(\d.*)$", tok)
        if m and tok.islower():
            return m.group(1).upper() + m.group(2)
        return tok
    if len(tok) == 1:
        return tok.upper()
    return tok[0].upper() + tok[1:].lower()


def _judul_bagian(bagian):
    """Title Case satu segmen yang dipisah '/' (tanpa spasi di sekitar '/')."""
    # Pisah juga "(...)" dipertahankan: token di dalam kurung tetap diproses.
    kata = bagian.split(" ")
    return " ".join(_judul_token(k) for k in kata if k != "")


def title_case(nilai):
    """Normalisasi satu nilai teks ke Title Case. None/'' dikembalikan apa adanya."""
    if nilai is None:
        return None
    s = str(nilai).strip()
    if not s:
        return s
    # Perbaikan frasa dulu (tanpa peduli huruf).
    rendah = s.lower()
    for lama, baru in PERBAIKAN_FRASA:
        if lama in rendah:
            i = rendah.index(lama)
            s = s[:i] + baru + s[i + len(lama):]
            rendah = s.lower()
    # Rapikan spasi di sekitar koma dan garis miring.
    s = re.sub(r"\s*,\s*", ", ", s)
    s = re.sub(r"\s*/\s*", "/", s)
    s = re.sub(r"\s+", " ", s).strip()
    # Tiap segmen '/' diproses terpisah, lalu digabung tanpa spasi.
    return "/".join(_judul_bagian(seg) for seg in s.split("/"))


# --- Vectors uji paritas Python <-> JS (dipakai QA) ---
VECTORS = [
    ("Pak Ryan (HR)", "Pak Ryan (HR)"),  # HR akronim, bukan "Hr"
    ("Bu Ica (HA)", "Bu Ica (HA)"),  # HA kode pemohon, bukan "Ha"
    ("PALLET KAYU", "Pallet Kayu"),
    ("mitsubishi l300", "Mitsubishi L300"),
    ("ganti oli", "Ganti Oli"),
    ("press pegas", "Press Pegas"),
    ("AE7 Bolben Merah", "AE7 Bolpen Merah"),
    ("Map Bussines File", "Map Business File"),
    ("Map Sneil Hecter", "Map Snelhecter"),
    ("Ban uang semua nominall", "Ban Uang Semua Nominal"),
    ("Kino GT HPC", "Kino GT HPC"),
    ("KINO MT", "Kino MT"),
    ("KINO GT", "Kino GT"),
    ("FFI HORECA - KOPO", "FFI Horeca - Kopo"),
    ("Storing bengkel", "Storing Bengkel"),
    ("Mobil sudah tua", "Mobil Sudah Tua"),
    ("Harus turun Mesin", "Harus Turun Mesin"),
    ("Kertas 2 PLY Normal", "Kertas 2 Ply Normal"),
    ("Buku Nota 2PLY", "Buku Nota 2 Ply"),
    ("Kertas 3 Ply PRS", "Kertas 3 Ply PRS"),
    ("Lampu inLite 12WATT", "Lampu Inlite 12 Watt"),
    ("Pita E-print SO10031", "Pita E-Print SO10031"),
    ("Tinta Epson 003 Black", "Tinta Epson 003 Black"),
    ("Penggaris ZRM", "Penggaris ZRM"),
    ("Kabel HDMI VENTION AACBH 2m 4K 60hz", "Kabel HDMI Vention AACBH 2m 4K 60Hz"),
    ("ukuran 120 x 100", "Ukuran 120 x 100"),
    ("Ganti oli mesin", "Ganti Oli Mesin"),
    ("service rem", "Service Rem"),
    ("Service Rem dan Shock Braker", "Service Rem Dan Shock Braker"),
    ("Troli roda-2", "Troli Roda-2"),
    ("Jln.Banceuy", "Jln. Banceuy"),
    ("Moh.Toha", "Moh. Toha"),
    ("Blind/Del.Van", "Blind/Del. Van"),
    ("Cek/perbaikan kabel", "Cek/Perbaikan Kabel"),
    ("Kontrol Angin , dan tambal ban", "Kontrol Angin, Dan Tambal Ban"),
    ("Oli rem (1000ml)", "Oli Rem (1000 ml)"),
    ("Klakson 24volt", "Klakson 24 Volt"),
    ("Klakson 24Volt", "Klakson 24 Volt"),
    ("BV GRANDMAX", "BV Grand Max"),
    ("Busi grand max", "Busi Grand Max"),
    ("COLT T 120 SS", "Colt T 120 SS"),
    ("carry ST100", "Carry ST100"),
    ("DAIHATSU", "Daihatsu"),
    ("MITSUBISHI", "Mitsubishi"),
    ("TOYOTA", "Toyota"),
    ("SUZUKI", "Suzuki"),
    ("BAIK", "Baik"),
    ("RUSAK RINGAN", "Rusak Ringan"),
    ("RUSAK BERAT", "Rusak Berat"),
    ("DALAM PERBAIKAN", "Dalam Perbaikan"),
    ("Office equipment", "Office Equipment"),
    ("Meja panjang", "Meja Panjang"),
    ("Keyboard set Mouse", "Keyboard Set Mouse"),
    ("Pengirman", "Pengiriman"),
    ("Routher", "Router"),
    ("Custome (bikin sendiri)", "Custom (Bikin Sendiri)"),
    ("Modem TP-Link Archer AX1500 WI_FI6 AX12", "Modem TP-Link Archer AX1500 Wi-Fi 6 AX12"),
    ("Troley TR200 Orange", "Trolley TR200 Orange"),
    ("Core i3 8100, RAM16/SSD 256GB", "Core i3 8100, RAM16/SSD 256GB"),
    ("SHIM Governoor", "Shim Governor"),
    ("SHIM SHAFT", "Shim Shaft"),
    ("Rilley AC", "Relay AC"),
    ("Seal kruk AS", "Seal Kruk As"),
    ("Pemasangan ban vulkanisir uk 750-15", "Pemasangan Ban Vulkanisir Uk. 750-15"),
    ("Penambahan Oli hydrolik", "Penambahan Oli Hidrolik"),
    ("Overbosh silinder 4 Lobang", "Overbosh Silinder 4 Lubang"),
    ("Insulator/dudukan mesinbelakang", "Insulator/Dudukan Mesin Belakang"),
    ("Tambal ban dan ganti ban dalam (scnd)", "Tambal Ban Dan Ganti Ban Dalam (Second)"),
    ("Ganti ban luar ganti ban da;am ganti kampas ban jasa bongkar pasang",
     "Ganti Ban Luar Ganti Ban Dalam Ganti Kampas Ban Jasa Bongkar Pasang"),
    ("draglink (fuji LRLDSX Tie road (Turbo 7508/09)*2",
     "Draglink (Fuji LRLDSX Tie Rod (Turbo 7508/09)*2"),
    ("Karet shock Bracker", "Karet Shock Braker"),
    ("Service Shockbraker", "Service Shock Braker"),
    ("Tie Road", "Tie Rod"),
    ("Kresek uk.30", "Kresek Uk. 30"),
    ("Amplop Coklat uk. 1/2 Folio", "Amplop Coklat Uk. 1/2 Folio"),
    ("Gembok Gudang Haston uk.60", "Gembok Gudang Haston Uk. 60"),
    ("Pajajaran Diesel/ Parahyangan Diesel BiZZPARK",
     "Pajajaran Diesel/Parahyangan Diesel Bizzpark"),
    ("PD ASCO Jln.Banceuy", "PD Asco Jln. Banceuy"),
    ("PT SAMPURNA (Spesialis Bubut)", "PT Sampurna (Spesialis Bubut)"),
    ("Subur Motor (Jln.A.Yani)", "Subur Motor (Jln. A. Yani)"),
    ("Toyo Motor Moh.Toha", "Toyo Motor Moh. Toha"),
    ("Dempul sanpolax (2kg) Kawat Kas (1 dus) Cutting WD Resibon Amplas dudukan amplas kuas 24",
     "Dempul Sanpolax (2kg) Kawat Kas (1 Dus) Cutting WD Resibon Amplas Dudukan Amplas Kuas 24"),
    ("pcs", "Pcs"),
    ("box", "Box"),
    ("lusin", "Lusin"),
    ("rim", "Rim"),
    ("botol", "Botol"),
    ("liter", "Liter"),
    ("paket", "Paket"),
    ("pc", "Pcs"),
    ("set", "Set"),
]


if __name__ == "__main__":
    gagal = 0
    for lama, harap in VECTORS:
        dapat = title_case(lama)
        ok = dapat == harap
        if not ok:
            gagal += 1
            print(f"FAIL {lama!r} -> {dapat!r} (harap {harap!r})")
    print(f"vectors: {len(VECTORS) - gagal}/{len(VECTORS)} lolos")
    raise SystemExit(1 if gagal else 0)

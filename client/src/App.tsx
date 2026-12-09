import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fileToBase64 } from "@hatch/space-sdk/client";
import QRCode from "qrcode";
import {
Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import {
ArrowDown,
ArrowUp,
ArrowUpDown,
QrCode,
Boxes,
Building2,
Camera,
Database,
Download,
FileDown,
LayoutDashboard,
LogOut,
MapPin,
Pencil,
Plus,
Printer,
Search,
HandCoins,
ClipboardList,
ArrowRight,
AlertTriangle,
CheckCircle2,
Trash2, Wallet,
Wrench,
X
} from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import { api, type ApiResponse } from "./api";
import logoPtr from "./assets/logo-ptr.png";
import logoPtrEmas from "./assets/logo-ptr-emas.png";
import { buatPdfLabel, buatPdfLabelBanyak, type HalamanLabel } from "./label-pdf";
import type { Actions } from "../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();

function sesiToken(): string {
  return localStorage.getItem("ptr-token") ?? "";
}

type Data = ApiResponse<typeof api, "getData">;
type Asset = Data["assets"][number];
type Master = Data["masters"][number];
type Category = Master["category"];
type View = "dashboard" | "aset" | "tambah" | "master";

const CATEGORY_LABEL: Record<Category, string> = {
  jenis: "Jenis",
  nama_aset: "Nama Aset",
  lokasi: "Lokasi",
  sub_lokasi: "Sub Lokasi",
  ruangan: "Ruangan",
  pengguna: "Pengguna",
};

const KONDISI = ["BAIK", "RUSAK RINGAN", "RUSAK BERAT", "DALAM PERBAIKAN"];
const STATUS = ["DI LOKASI", "DIPINJAM", "DALAM PERBAIKAN", "TERJUAL", "DIHAPUSKAN"];
const GRUP_DEFAULT = "General Affair";

/* Kolom Daftar Aset yang bisa diurutkan (klik header tabel di desktop,
   pilihan urutan di HP — urutan yang sama berlaku untuk kartu HP). */
type SortKey =
  | "kode" | "nama" | "jenis" | "lokasi" | "ruangan" | "pengguna"
  | "hargaBeli" | "hargaPasar" | "tanggalMasuk" | "keterangan" | "status";

const SORT_COLUMNS: Array<{ key: SortKey; label: string }> = [
  { key: "kode", label: "Kode" },
  { key: "nama", label: "Nama" },
  { key: "jenis", label: "Jenis" },
  { key: "lokasi", label: "Lokasi" },
  { key: "ruangan", label: "Ruangan" },
  { key: "pengguna", label: "Pengguna" },
  { key: "hargaBeli", label: "Harga Beli" },
  { key: "hargaPasar", label: "Harga Pasar" },
  { key: "tanggalMasuk", label: "Tanggal Masuk" },
  { key: "keterangan", label: "Keterangan" },
  { key: "status", label: "Status" },
];

function nilaiUrut(a: Asset, key: SortKey): string | number | null {
  switch (key) {
    case "kode": return a.kode;
    case "nama": return a.nama;
    case "jenis": return a.jenis;
    case "lokasi": return a.lokasi;
    case "ruangan": return a.ruangan;
    case "pengguna": return a.pengguna;
    case "hargaBeli": return a.hargaBeli;
    case "hargaPasar": return a.hargaPasar;
    case "tanggalMasuk": return a.tanggalMasuk;
    case "keterangan": return a.keterangan;
    case "status": return a.status;
  }
}

function urutkanAset(daftar: Asset[], key: SortKey | null, arah: "asc" | "desc"): Asset[] {
  if (!key) return daftar;
  const faktor = arah === "asc" ? 1 : -1;
  return [...daftar].sort((a, b) => {
    const va = nilaiUrut(a, key);
    const vb = nilaiUrut(b, key);
    /* Nilai kosong selalu di bawah, apa pun arah urutannya. */
    if (va == null && vb == null) return a.id - b.id;
    if (va == null) return 1;
    if (vb == null) return -1;
    const banding =
      typeof va === "number" && typeof vb === "number"
        ? va - vb
        : String(va).localeCompare(String(vb), "id", { numeric: true, sensitivity: "base" });
    return banding !== 0 ? banding * faktor : a.id - b.id;
  });
}

/* Pagination Daftar Aset: maksimal 10 aset per halaman. */
const PER_HALAMAN = 10;

/* Nomor halaman untuk bar pagination: ≤7 halaman tampil semua; kalau
   banyak, tampilkan 1 … jendela sekitar halaman aktif … terakhir. */
function nomorHalaman(aktif: number, total: number): Array<number | "…"> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const jaga = new Set<number>([1, 2, total - 1, total, aktif - 1, aktif, aktif + 1]);
  const urut = [...jaga].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
  const hasil: Array<number | "…"> = [];
  let sebelum = 0;
  for (const n of urut) {
    if (n - sebelum > 1) hasil.push("…");
    hasil.push(n);
    sebelum = n;
  }
  return hasil;
}

function LogoPtr({ className = "h-14 w-14" }: { className?: string }) {  return (
    /* Logo PNG TRANSPARAN (Zan, 9 Des 2026): tanpa kotak putih di
       sekelilingnya — menempel langsung di background navy sidebar/header. */
    <img
      src={logoPtr}
      alt="Logo PT Pintu Tiga Raharja"
      className={`${className} shrink-0 object-contain`}
    />
  );
}

/* Logo PTR sebagai SVG line-art "listrik" yang BENER-BENER mirip NHC
   (dipelajari dari frame video referensi NHC, diperbesar): garis huruf NHC
   SENDIRI adalah listriknya — tabung oranye-merah berapi yang tebal dan
   kasar, berisi ANYAMAN 2 filamen petir zigzag putih-panas yang saling
   melilit, plus filamen cabang kecil yang menempel di tepi tabung.
   Geometri DIEKSTRAK dari logo-ptr.jpg secara programatik (marching
   squares + Douglas-Peucker): kontur luar + dalam pintu, kait bawah, dan
   4 jendela. Kepang + cabang digenerate programatik dari kontur yang sama
   (offset zigzag acak, seeded, deterministik). Gerakan HANYA di dalam
   garis (tanpa blob glow, tanpa halo menyebar, tanpa percik di luar
   logo): energi berlarian maju memutar di tabung + di kepang, dan kilau
   halus pada anyaman. Tekstur kasar garisnya STATIS (filter turbulence +
   displacement dibekukan) — garis TIDAK bergoyang. Dipakai hanya di
   halaman login (logo header/sidebar dan halaman scan tetap memakai logo
   gambar seperti semula). */
const PINTU_LUAR = "M56.6 38.0 L172.6 38.0 L173.0 205.0 L156.0 205.1 L145.0 202.2 L132.6 194.0 L126.4 186.0 L128.0 183.6 L145.0 190.6 L153.0 191.3 L154.9 190.0 L155.0 119.3 L139.0 118.2 L74.7 119.0 L75.1 204.0 L56.0 204.5 L56.4 39.0 Z";
const PINTU_DALAM = "M119.2 40.0 L171.3 41.0 L171.6 198.0 L170.0 203.3 L149.0 201.1 L139.0 196.2 L131.7 189.0 L147.0 193.1 L157.1 192.0 L157.6 117.0 L118.0 115.0 L117.0 47.0 L117.2 41.0 L119.0 40.0 Z";
const JENDELA_KANAN_ATAS = "M130.4 54.0 L159.0 53.2 L159.9 70.0 L131.0 70.9 L130.2 55.0 Z";
const JENDELA_KANAN_BAWAH = "M132.5 85.0 L159.0 85.1 L159.7 102.0 L131.0 102.5 L130.0 87.0 L132.0 85.0 Z";
const JENDELA_KIRI_ATAS = "M74.8 56.0 L99.0 55.6 L99.4 68.0 L75.0 68.6 L74.6 57.0 Z";
const JENDELA_KIRI_BAWAH = "M75.8 87.0 L99.0 87.4 L99.2 100.0 L75.0 100.0 L75.0 87.2 Z";
const KONTOUR = [PINTU_LUAR, PINTU_DALAM, JENDELA_KANAN_ATAS, JENDELA_KANAN_BAWAH, JENDELA_KIRI_ATAS, JENDELA_KIRI_BAWAH];
/* Filamen kepang listrik — digenerate programatik dari kontur trace
   (gen-braid.js): 2 filamen zigzag per kontur yang mengikuti garis
   kontur dengan offset tegak-lurus acak (seeded, deterministik),
   meniru anyaman petir putih-panas di dalam tabung oranye-merah NHC. */
const KEPANG = [
  "M56.6 37.9 L62.6 38.6 L68.6 36.9 L74.6 37.8 L80.6 36.9 L86.6 35.8 L92.6 35.8 L98.6 34.3 L104.6 34.3 L110.6 35.4 L116.6 34.9 L122.6 32.7 L128.6 34.3 L134.6 35.5 L140.6 35.4 L146.6 35.1 L152.6 34.3 L158.6 35.9 L164.6 33.3 L170.6 35.6 L174.0 42.0 L175.5 48.0 L175.7 54.0 L173.9 60.0 L173.8 66.0 L172.2 72.0 L173.3 78.0 L174.3 84.0 L176.0 90.0 L173.9 96.0 L173.3 102.0 L173.6 108.0 L174.0 114.0 L173.2 120.0 L174.9 126.0 L175.5 132.0 L174.3 138.0 L172.5 144.0 L174.7 150.0 L177.6 156.0 L178.2 162.0 L176.5 168.0 L173.5 174.0 L173.7 180.0 L172.1 186.0 L173.9 192.0 L174.2 198.0 L174.4 204.0 L168.0 206.3 L162.0 206.7 L156.0 203.6 L150.6 202.1 L145.8 199.9 L140.3 197.3 L135.3 194.0 L131.5 190.1 L127.8 185.4 L130.5 184.7 L136.7 185.5 L142.0 188.3 L147.4 190.8 L152.5 190.0 L152.3 186.0 L151.6 180.0 L151.2 174.0 L152.6 168.0 L155.3 162.0 L155.1 156.0 L156.6 150.0 L155.1 144.0 L154.9 138.0 L156.5 132.0 L156.5 126.0 L154.9 120.0 L149.5 121.6 L143.4 122.6 L137.7 121.4 L131.7 120.1 L125.7 119.1 L119.7 118.9 L113.7 119.4 L107.7 121.6 L101.7 118.9 L95.7 117.4 L89.7 120.5 L83.7 121.8 L77.7 120.6 L76.8 122.0 L78.4 128.0 L77.5 134.0 L75.5 140.0 L76.8 146.0 L75.7 152.0 L74.9 158.0 L78.2 164.0 L76.8 170.0 L79.8 176.0 L77.6 182.0 L77.1 188.0 L78.5 194.0 L78.3 200.0 L73.2 206.9 L67.2 207.3 L61.2 206.7 L54.8 203.6 L53.8 197.6 L53.8 191.6 L53.0 185.6 L53.2 179.6 L54.1 173.6 L56.7 167.6 L52.7 161.6 L54.6 155.6 L54.3 149.6 L53.3 143.6 L55.0 137.6 L53.8 131.6 L54.6 125.6 L53.4 119.6 L52.6 113.6 L54.0 107.6 L53.8 101.6 L52.7 95.6 L51.9 89.6 L54.2 83.6 L54.4 77.6 L54.6 71.6 L53.3 65.6 L52.7 59.6 L52.7 53.6 L52.7 47.6 L52.7 41.6 Z",
  "M56.6 42.3 L62.6 41.6 L68.6 41.0 L74.6 41.6 L80.6 41.7 L86.6 41.7 L92.6 41.7 L98.6 41.7 L104.6 41.0 L110.6 40.0 L116.6 40.4 L122.6 41.0 L128.6 39.8 L134.6 40.0 L140.6 38.9 L146.6 38.6 L152.6 39.4 L158.6 39.1 L164.6 39.3 L170.6 40.7 L171.4 42.0 L171.7 48.0 L171.2 54.0 L171.9 60.0 L173.4 66.0 L174.2 72.0 L174.2 78.0 L174.2 84.0 L173.7 90.0 L172.1 96.0 L172.9 102.0 L173.5 108.0 L172.2 114.0 L171.8 120.0 L170.2 126.0 L169.6 132.0 L168.5 138.0 L169.2 144.0 L169.6 150.0 L170.9 156.0 L169.5 162.0 L169.3 168.0 L169.8 174.0 L171.4 180.0 L169.3 186.0 L169.5 192.0 L167.7 198.0 L169.8 204.0 L168.0 202.5 L162.0 203.5 L156.0 203.0 L150.8 201.3 L145.9 199.7 L141.4 195.6 L137.4 190.8 L132.2 189.6 L127.5 185.6 L129.9 186.3 L135.4 188.5 L140.3 192.5 L147.2 192.4 L153.9 192.0 L156.1 186.0 L158.9 180.0 L157.4 174.0 L157.8 168.0 L154.8 162.0 L154.2 156.0 L154.3 150.0 L155.3 144.0 L158.3 138.0 L155.6 132.0 L153.9 126.0 L156.3 120.0 L150.0 114.6 L143.9 114.8 L137.7 114.5 L131.7 114.6 L125.7 114.7 L119.7 115.9 L113.7 114.8 L107.7 114.9 L101.7 116.1 L95.7 118.3 L89.7 117.3 L83.7 118.0 L77.7 118.5 L73.2 122.0 L72.9 128.0 L71.4 134.0 L72.4 140.0 L73.8 146.0 L72.5 152.0 L72.3 158.0 L70.0 164.0 L71.4 170.0 L73.2 176.0 L74.5 182.0 L73.7 188.0 L73.9 194.0 L74.1 200.0 L73.0 200.5 L67.1 203.9 L61.1 202.7 L58.0 203.6 L56.4 197.6 L57.2 191.6 L58.1 185.6 L59.7 179.6 L59.6 173.6 L59.8 167.6 L59.8 161.6 L60.2 155.6 L57.1 149.6 L58.1 143.6 L57.6 137.6 L57.8 131.6 L56.6 125.6 L57.1 119.6 L56.1 113.6 L55.2 107.6 L54.7 101.6 L56.2 95.6 L55.5 89.6 L55.0 83.6 L53.2 77.6 L55.9 71.6 L59.0 65.6 L56.1 59.6 L54.5 53.6 L56.5 47.6 L56.0 41.6 Z",
  "M119.3 36.4 L125.2 39.5 L131.2 41.2 L137.2 41.8 L143.1 43.6 L149.2 42.1 L155.2 40.6 L161.2 42.3 L167.1 44.0 L170.2 42.9 L171.4 48.9 L169.8 54.9 L168.2 60.9 L170.3 66.9 L171.0 72.9 L172.2 78.9 L171.3 84.9 L171.4 90.9 L174.4 96.9 L175.1 102.9 L173.5 108.9 L173.6 114.9 L172.0 120.9 L170.8 126.9 L170.4 132.9 L171.3 138.9 L172.5 144.9 L173.1 150.9 L173.5 156.9 L174.5 162.9 L176.8 168.9 L175.3 174.9 L174.5 180.9 L175.3 186.9 L174.8 192.9 L174.9 199.9 L168.3 206.1 L162.1 207.8 L156.5 204.3 L150.6 202.9 L144.2 201.2 L138.9 198.4 L135.8 192.2 L133.0 187.4 L138.8 189.0 L144.6 190.4 L149.6 189.2 L155.6 188.8 L155.0 187.1 L153.5 181.1 L153.9 175.1 L153.6 169.1 L153.6 163.1 L153.7 157.1 L153.7 151.1 L152.2 145.1 L155.2 139.1 L155.2 133.1 L156.0 127.1 L153.9 121.1 L155.6 120.6 L149.6 120.3 L143.6 120.0 L137.7 118.1 L131.6 119.2 L125.7 117.5 L119.5 120.4 L115.5 110.8 L114.6 104.9 L116.0 98.8 L114.0 92.9 L113.9 86.9 L114.8 80.8 L115.8 74.8 L114.1 68.9 L115.0 62.8 L114.4 56.8 L113.9 50.9 L112.0 44.6 L119.1 36.3 Z",
  "M119.2 40.3 L125.2 41.0 L131.2 41.2 L137.2 39.9 L143.2 39.3 L149.2 40.1 L155.2 39.2 L161.2 40.6 L167.2 42.4 L167.6 42.9 L166.7 48.9 L167.9 54.9 L169.5 60.9 L169.8 66.9 L170.9 72.9 L172.1 78.9 L172.9 84.9 L172.9 90.9 L172.9 96.9 L172.9 102.9 L172.9 108.9 L172.3 114.9 L169.6 120.9 L172.3 126.9 L173.0 132.9 L172.0 138.9 L172.8 144.9 L173.0 150.9 L171.4 156.9 L170.7 162.9 L174.0 168.9 L171.1 174.9 L170.3 180.9 L170.3 186.9 L167.7 192.9 L170.6 198.6 L168.9 200.7 L163.0 199.9 L157.1 198.2 L151.1 197.6 L146.3 197.0 L141.8 192.6 L136.9 191.1 L132.8 188.2 L138.0 192.0 L143.5 194.6 L150.4 196.5 L156.5 197.4 L160.8 187.2 L160.1 181.2 L162.5 175.2 L160.1 169.2 L161.0 163.2 L161.0 157.2 L159.5 151.2 L161.1 145.2 L161.2 139.2 L159.6 133.2 L161.2 127.2 L161.3 121.2 L155.8 116.4 L149.9 114.4 L143.8 116.3 L137.7 117.3 L131.7 116.5 L125.7 116.9 L119.7 116.6 L117.1 110.8 L118.2 104.8 L117.8 98.8 L117.8 92.8 L114.5 86.9 L115.3 80.8 L117.6 74.8 L116.9 68.8 L117.8 62.8 L117.3 56.8 L115.7 50.8 L116.8 44.8 L119.1 40.2 Z",
  "M130.4 53.8 L136.4 54.6 L142.4 54.9 L148.4 53.9 L154.4 54.4 L157.8 54.7 L156.5 60.7 L158.3 66.6 L157.3 68.6 L151.3 69.4 L145.3 70.7 L139.3 67.8 L133.3 69.3 L132.3 67.2 L131.7 61.2 L129.9 55.3 Z",
  "M130.4 53.7 L136.4 54.9 L142.5 57.0 L148.5 55.7 L154.4 54.7 L157.0 54.7 L157.4 60.7 L158.7 66.6 L157.4 70.6 L151.3 69.5 L145.3 68.2 L139.3 68.0 L133.3 69.9 L133.4 67.1 L134.5 61.1 L130.2 55.3 Z",
  "M132.5 83.1 L138.5 81.7 L144.5 81.3 L150.5 81.4 L156.5 83.2 L161.2 88.5 L161.9 94.5 L160.6 100.5 L155.1 102.8 L149.1 102.1 L143.1 101.6 L137.1 99.3 L131.1 101.7 L128.7 96.8 L129.9 90.7 L130.3 84.0 Z",
  "M132.5 84.9 L138.5 84.5 L144.5 85.5 L150.5 83.9 L156.5 82.4 L160.2 88.6 L159.3 94.6 L161.1 100.5 L155.1 102.6 L149.1 101.2 L143.1 99.2 L137.1 102.1 L131.0 98.4 L132.1 96.5 L133.9 90.4 L134.3 88.0 Z",
  "M74.8 56.3 L80.8 54.1 L86.8 55.0 L92.8 55.8 L98.8 56.4 L99.7 61.4 L100.6 67.4 L94.1 69.9 L88.0 68.5 L82.0 67.6 L76.0 69.4 L75.0 63.6 L71.7 57.7 Z",
  "M74.8 58.0 L80.8 57.0 L86.8 56.8 L92.8 56.6 L98.8 56.7 L96.6 61.5 L100.1 67.4 L94.0 69.6 L88.0 68.5 L81.9 65.3 L76.0 68.1 L77.5 63.5 L74.8 57.6 Z",
  "M75.8 85.3 L81.8 85.9 L87.8 88.3 L93.8 86.7 L101.1 88.2 L101.1 94.2 L99.0 103.6 L93.0 103.7 L87.0 103.7 L81.0 102.8 L75.0 100.5 L71.3 94.0 L71.7 88.0 Z",
  "M75.8 86.4 L81.8 85.9 L87.8 86.8 L93.8 87.1 L98.2 88.2 L97.7 94.2 L99.0 101.5 L93.0 100.3 L87.0 98.7 L81.0 97.9 L75.0 99.3 L76.4 94.0 L75.7 88.0 Z",
];
/* Cabang pendek yang menempel di kontur pintu besar (ci 0,1):
   filamen kecil yang menyembul dari tepi tabung, seperti di NHC. */
const CABANG = [
  "M122.6 38.0 L121.2 35.9 L123.3 34.5 L122.4 33.3",
  "M164.6 38.0 L163.1 40.3 L164.9 41.9 L164.2 43.1",
  "M172.7 72.0 L170.2 72.5 L168.6 71.6 L167.2 71.5",
  "M172.8 114.0 L175.1 114.6 L176.7 113.1 L178.0 113.9",
  "M172.9 156.0 L175.4 154.8 L177.1 154.7 L178.5 156.5",
  "M173.0 198.0 L170.2 198.7 L168.3 197.7 L166.7 198.6",
  "M139.5 198.5 L136.8 200.4 L135.8 201.7 L136.2 204.3",
  "M147.4 190.8 L148.3 193.5 L146.5 195.1 L146.5 196.7",
  "M74.9 170.0 L77.7 168.6 L79.5 170.1 L81.0 170.7",
  "M67.1 204.2 L66.8 207.0 L65.9 208.9 L66.3 210.4",
  "M56.2 131.6 L58.8 130.8 L60.6 132.5 L62.1 131.1",
  "M56.3 89.6 L58.5 88.3 L60.0 88.6 L61.3 88.7",
  "M171.4 96.9 L173.6 98.1 L175.0 97.9 L176.2 96.0",
  "M171.6 180.9 L173.8 181.1 L175.3 182.2 L176.5 180.6",
  "M150.8 201.3 L150.1 199.3 L150.8 198.3 L151.6 197.2",
  "M150.0 192.8 L151.4 194.9 L151.1 196.0 L149.9 197.3",
  "M157.3 157.2 L155.2 156.5 L153.8 156.2 L152.7 157.5",
];

function LogoListrik({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 230 230"
      fill="none"
      role="img"
      aria-label="Logo PT Pintu Tiga Raharja"
      className={className}
    >
      <defs>
        <linearGradient id="listrik-emas" x1="0" y1="0" x2="230" y2="230" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF3B0" />
          <stop offset="30%" stopColor="#FFC93C" />
          <stop offset="60%" stopColor="#FF7A00" />
          <stop offset="85%" stopColor="#F43F00" />
          <stop offset="100%" stopColor="#D92E00" />
        </linearGradient>
        {/* Tekstur kasar/bergerigi seperti listrik menyala: noise menggeser
            tepi stroke. SENGAJA STATIS (tidak dianimasikan): animasi
            baseFrequency/seed dulu membuat seluruh garis ikut bergoyang;
            sekarang posisi/bentuk garis stabil, gerakannya hanya dari
            serabutan yang berlarian + kilau halus pada kepang. */}
        <filter id="listrik-kasar" x="-25%" y="-25%" width="150%" height="150%">
          <feTurbulence type="fractalNoise" baseFrequency="0.08" numOctaves="3" seed="7" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="4" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
      {/* Lapisan tabung + kepang + energi yang berlarian: semuanya lewat
          filter kasar (statis) supaya semua lapisan mengikuti retakan
          yang sama dan garis TIDAK bergoyang. */}
      <g filter="url(#listrik-kasar)">
        {/* Tabung berapi berlapis (meniru NHC): pinggir merah rapat di
            garis + tabung oranye + zona panas emas. KARAKTER NHC ADALAH
            KAWAT TIPIS, BUKAN TABUNG TEBAL (perbandingan close-up 9 Des
            2026, 23:10 WIB): stroke NHC ~1% dari tinggi huruf — garis
            tipis bergerigi seperti kawat petir dengan anyaman putih di
            dalamnya; tabung tebal 14px dulu terbaca seperti neon padat.
            Jadi lapisan ditipiskan ~setengahnya: fringe 7, tabung 5.5,
            zona panas 3. Kepang zigzag putih tetap 1.5-1.8px sehingga
            kini lebih dominan — seperti NHC yang anyamannya adalah
            garisnya. Tanpa blob glow/halo/percik, sesuai koreksi Zan. */}
        {KONTOUR.map((d, i) => (
          <g key={`tabung-${i}`}>
            <path d={d} stroke="#C22E00" strokeWidth="7" opacity="0.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d={d} stroke="url(#listrik-emas)" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d={d} stroke="#FF8C1A" strokeWidth="3" opacity="0.9" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        ))}
        {/* Kepang: anyaman 2 filamen petir zigzag putih-panas di dalam
            tabung + cabang pendek yang menempel di tepi tabung — inilah
            karakter listrik NHC (garisnya SENDIRI adalah listriknya).
            Kilau halus (class .kepang) membuat retakan berkilau tanpa
            menggeser posisi garis. */}
        <g className="kepang">
          {KEPANG.map((d, i) => (
            <path key={`kepang-${i}`} d={d} stroke={i % 2 === 0 ? "#FFFDF0" : "#FFE9A8"} strokeWidth={i % 2 === 0 ? 1.8 : 1.5} strokeLinecap="round" strokeLinejoin="round" />
          ))}
          {CABANG.map((d, i) => (
            <path key={`cabang-${i}`} d={d} stroke="#FFD9A0" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </g>
        {/* Energi yang berlarian maju memutar: dash oranye di tabung + dash
            putih di sepanjang kepang (menyatu dengan anyaman, bukan dash
            terpisah di atas neon). */}
        {KONTOUR.map((d, i) => (
          <g key={`arus-${i}`} style={{ opacity: `calc(0.75 + var(--glow, 0) * 0.25)` }}>
            <path d={d} className="arus-laju" pathLength={1000} stroke="#FF8C00" strokeWidth="3.5" opacity="0.55" strokeLinecap="round" strokeLinejoin="round" style={{ animationDelay: `${-i * 0.45}s` }} />
          </g>
        ))}
        {KEPANG.map((d, i) => (
          <path key={`arus-kepang-${i}`} d={d} className="arus-laju-inti" pathLength={1000} stroke="#FFFDF0" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" style={{ animationDelay: `${-i * 0.35}s` }} />
        ))}
        {/* Segmen terang kedua di tiap kontur, hanya muncul saat kursor
            dekat (--glow > 0): garis terlihat lebih "hidup" saat didekati,
            tanpa cahaya yang menyebar ke luar. */}
        {KONTOUR.map((d, i) => (
          <g key={`dekat-${i}`} style={{ opacity: "var(--glow, 0)" }}>
            <path d={d} className="arus-laju" pathLength={1000} stroke="#FFFDF0" strokeWidth="2" opacity="0.9" strokeLinecap="round" strokeLinejoin="round" style={{ animationDelay: `${-i * 0.45 - 1.2}s` }} />
          </g>
        ))}
      </g>
    </svg>
  );
}

function rupiah(n: number | null | undefined): string {
  if (n == null) return "—";
  return "Rp" + n.toLocaleString("id-ID");
}

function tanggalID(iso: string): string {
  const [y = 1970, m = 1, d = 1] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/* QR ASET (bukan QR Lokasi): isinya URL langsung ke halaman detail aset,
   "<origin>/scan/<id>" — dipindai kamera HP biasa, muncul link, pencet
   langsung ke detail (meniru NHC yang tidak punya menu scan). Memakai ID
   aset yang stabil dan tidak pernah berubah — bukan kode aset (kode bisa
   berubah kalau data aset diubah, QR yang sudah dicetak harus tetap
   berlaku) dan bukan info lokasi. QR ini tercetak di label aset. */
function qrPayload(asset: Asset): string {
  return `${window.location.origin}/scan/${asset.id}`;
}

function QrCodeImage({ kode, size = 180, payload }: { kode: string; size?: number; payload?: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(payload ?? kode, {
      width: size * 2,
      margin: 2,
      color: { dark: "#0f2a43", light: "#ffffff" },
      errorCorrectionLevel: "M",
    })
      .then((url) => { if (alive) setSrc(url); })
      .catch(() => { if (alive) setSrc(""); });
    return () => { alive = false; };
  }, [kode, size, payload]);
  if (!src) {
    return (
      <div
        role="img"
        aria-label={`QR aset ${kode}`}
        className="flex items-center justify-center rounded bg-white text-xs text-slate-500"
        style={{ width: size, height: size }}
      >
        Membuat QR…
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={`QR aset ${kode}`}
      width={size}
      height={size}
      className="rounded bg-white"
      style={{ width: size, height: size }}
    />
  );
}

/* Label cetak persegi panjang 58 × 40 mm (lebar kertas label thermal 58 mm).
   PNG dibuat pada 300 DPI: 685 × 472 px, lengkap dengan metadata DPI supaya
   aplikasi print membaca ukuran fisiknya tepat 58 × 40 mm. */
const LABEL_MM = { lebar: 58, tinggi: 40, dpi: 300 };
const LABEL_PX = {
  lebar: Math.round((LABEL_MM.lebar / 25.4) * LABEL_MM.dpi),
  tinggi: Math.round((LABEL_MM.tinggi / 25.4) * LABEL_MM.dpi),
};

function bungkusTeks(ctx: CanvasRenderingContext2D, teks: string, lebarMaks: number, maksBaris: number): string[] {
  const kata = teks.split(/\s+/).filter(Boolean);
  const baris: string[] = [];
  let sekarang = "";
  for (const k of kata) {
    const calon = sekarang ? `${sekarang} ${k}` : k;
    if (ctx.measureText(calon).width <= lebarMaks || !sekarang) {
      sekarang = calon;
    } else {
      baris.push(sekarang);
      sekarang = k;
      if (baris.length === maksBaris) break;
    }
  }
  if (baris.length < maksBaris && sekarang) baris.push(sekarang);
  return baris.slice(0, maksBaris);
}

/* Sisipkan chunk pHYs (resolusi fisik) ke PNG agar ukuran cetaknya terbaca 58 × 40 mm. */
async function pngDenganDpi(canvas: HTMLCanvasElement, dpi: number): Promise<Blob | null> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) return null;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  view.setUint32(8, ppm);
  view.setUint32(12, ppm);
  chunk[16] = 1; // satuan meter
  let crc = 0xffffffff;
  for (let i = 4; i < 17; i++) {
    crc ^= chunk[i] ?? 0;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  view.setUint32(17, (crc ^ 0xffffffff) >>> 0);
  const sisipDi = 8 + 25; // setelah signature PNG + chunk IHDR
  const hasil = new Uint8Array(bytes.length + chunk.length);
  hasil.set(bytes.subarray(0, sisipDi), 0);
  hasil.set(chunk, sisipDi);
  hasil.set(bytes.subarray(sisipDi), sisipDi + chunk.length);
  return new Blob([hasil], { type: "image/png" });
}

/* Jalur kotak dengan sudut beradius, untuk border garis label & barcode. */
function jalurRadius(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

async function buatCanvasLabel(asset: Asset): Promise<HTMLCanvasElement | null> {
  const canvas = document.createElement("canvas");
  canvas.width = LABEL_PX.lebar;
  canvas.height = LABEL_PX.tinggi;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const W = LABEL_PX.lebar;
  const H = LABEL_PX.tinggi;
  /* Border garis beradius mengelilingi label; isi label dipotong mengikuti radiusnya. */
  ctx.save();
  jalurRadius(ctx, 2, 2, W - 4, H - 4, 30);
  ctx.clip();
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  /* Kepala label */
  ctx.fillStyle = "#0f2a43";
  ctx.fillRect(0, 0, W, 54);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 27px sans-serif";
  ctx.fillText("PT PINTU TIGA RAHARJA", 24, 37);
  ctx.fillStyle = "#ea6a0a";
  ctx.fillRect(0, 54, W, 6);
  /* QR Aset di kiri (referensi scan stabil per aset) */
  try {
    const qrUrl = await QRCode.toDataURL(qrPayload(asset), {
      width: 640,
      margin: 1,
      color: { dark: "#000000", light: "#ffffff" },
      errorCorrectionLevel: "M",
    });
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("QR gagal dibuat"));
      img.src = qrUrl;
    });
    ctx.drawImage(img, 20, 78, 330, 330);
  } catch {
    /* QR gagal dibuat, label tetap diunduh dengan kode teks */
  }
  /* Border garis beradius mengelilingi barcode (QR), di luar zona putihnya. */
  ctx.strokeStyle = "#12263a";
  ctx.lineWidth = 4;
  jalurRadius(ctx, 12, 70, 346, 346, 26);
  ctx.stroke();
  ctx.fillStyle = "#12263a";
  ctx.font = "bold 21px monospace";
  ctx.textAlign = "center";
  ctx.fillText(asset.kode, 185, 442);
  ctx.textAlign = "left";
  /* Nama aset + kode aset di kanan */
  const x = 378;
  const lebarTeks = W - x - 24;
  ctx.fillStyle = "#64748b";
  ctx.font = "bold 19px sans-serif";
  ctx.fillText("NAMA ASET", x, 108);
  ctx.fillStyle = "#12263a";
  ctx.font = "bold 40px sans-serif";
  const barisNama = bungkusTeks(ctx, asset.nama, lebarTeks, 3);
  barisNama.forEach((baris, i) => ctx.fillText(baris, x, 152 + i * 46));
  const yKode = 152 + barisNama.length * 46 + 26;
  ctx.fillStyle = "#64748b";
  ctx.font = "bold 19px sans-serif";
  ctx.fillText("KODE ASET", x, yKode);
  ctx.fillStyle = "#12263a";
  ctx.font = "bold 30px monospace";
  bungkusTeks(ctx, asset.kode, lebarTeks, 2).forEach((baris, i) =>
    ctx.fillText(baris, x, yKode + 40 + i * 36),
  );
  ctx.fillStyle = "#475569";
  ctx.font = "21px sans-serif";
  ctx.fillText(
    `${asset.lokasi}${asset.ruangan ? " · " + asset.ruangan : ""}`,
    x,
    H - 28,
  );
  ctx.restore();
  ctx.strokeStyle = "#12263a";
  ctx.lineWidth = 4;
  jalurRadius(ctx, 2, 2, W - 4, H - 4, 30);
  ctx.stroke();
  return canvas;
}

function unduhBlob(blob: Blob, namaFile: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = namaFile;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* Unduh label sebagai PNG 300 DPI (685 × 472 px = 58 × 40 mm). */
async function unduhLabel(asset: Asset) {
  const canvas = await buatCanvasLabel(asset);
  if (!canvas) return;
  const blob = await pngDenganDpi(canvas, LABEL_MM.dpi);
  if (blob) {
    unduhBlob(blob, `label-58mm-${asset.kode}.png`);
  } else {
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `label-58mm-${asset.kode}.png`;
    a.click();
  }
}

/* Unduh label sebagai PDF satu halaman berukuran persis 58 × 40 mm,
   siap dicetak 100% di sticker label. */
async function unduhLabelPdf(asset: Asset) {
  const canvas = await buatCanvasLabel(asset);
  if (!canvas) return;
  const jpeg = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.95),
  );
  if (!jpeg) return;
  const pdf = buatPdfLabel(
    new Uint8Array(await jpeg.arrayBuffer()),
    canvas.width,
    canvas.height,
    LABEL_MM.lebar,
    LABEL_MM.tinggi,
    `Label ${LABEL_MM.lebar}x${LABEL_MM.tinggi}mm ${asset.kode}`,
  );
  unduhBlob(new Blob([pdf], { type: "application/pdf" }), `label-58mm-${asset.kode}.pdf`);
}

/* Print banyak label sekaligus sebagai satu PDF: satu halaman
   58 × 40 mm per aset, urut sesuai daftarnya. */
async function unduhLabelPdfBanyak(daftar: Asset[], namaFile: string): Promise<boolean> {
  const halaman: HalamanLabel[] = [];
  for (const asset of daftar) {
    const canvas = await buatCanvasLabel(asset);
    if (!canvas) continue;
    const jpeg = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.95),
    );
    if (!jpeg) continue;
    halaman.push({
      jpeg: new Uint8Array(await jpeg.arrayBuffer()),
      lebarPx: canvas.width,
      tinggiPx: canvas.height,
    });
  }
  if (halaman.length === 0) return false;
  const pdf = buatPdfLabelBanyak(
    halaman,
    LABEL_MM.lebar,
    LABEL_MM.tinggi,
    `Label ${LABEL_MM.lebar}x${LABEL_MM.tinggi}mm ${halaman.length} aset`,
  );
  unduhBlob(new Blob([pdf], { type: "application/pdf" }), namaFile);
  return true;
}

/* Pratinjau label persegi panjang 58 × 40 mm seperti hasil cetaknya. */
function Label58Preview({ asset }: { asset: Asset }) {
  return (
    <div
      role="img"
      aria-label={`Label cetak 58 kali 40 milimeter: ${asset.nama}, kode aset ${asset.kode}`}
      className="w-full max-w-[360px] overflow-hidden rounded-[18px] border-2 border-slate-800 bg-white text-left shadow-sm"
      style={{ aspectRatio: `${LABEL_MM.lebar} / ${LABEL_MM.tinggi}` }}
    >
      <div className="flex h-[13%] items-center bg-[#0f2a43] px-3">
        <p className="truncate text-[11px] font-extrabold tracking-wide text-white sm:text-xs">
          PT PINTU TIGA RAHARJA
        </p>
      </div>
      <div className="h-[1.5%] bg-[#ea6a0a]" />
      <div className="flex h-[85.5%] items-stretch gap-2 px-2.5 py-1.5">
        <div className="flex shrink-0 flex-col items-center justify-center">
          <div className="rounded-xl border-2 border-slate-800 bg-white p-1">
            <QrCodeImage kode={asset.kode} size={142} payload={qrPayload(asset)} />
          </div>
          <p className="mt-0.5 font-mono text-[10px] font-bold text-slate-800">{asset.kode}</p>
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center">
          <p className="text-[8px] font-bold tracking-widest text-slate-500">NAMA ASET</p>
          <p className="line-clamp-3 text-base font-extrabold leading-tight text-slate-900">{asset.nama}</p>
          <p className="mt-1.5 text-[8px] font-bold tracking-widest text-slate-500">KODE ASET</p>
          <p className="break-all font-mono text-[13px] font-bold leading-tight text-slate-900">{asset.kode}</p>
          <p className="mt-1 truncate text-[10px] text-slate-600">
            {asset.lokasi}{asset.ruangan ? ` · ${asset.ruangan}` : ""}
          </p>
        </div>
      </div>
    </div>
  );
}

/* Ekspor daftar aset ke CSV (tombolnya di Daftar Aset). */
function eksporCsvAset(assets: Asset[]) {
  const head = ["Kode Aset", "Group", "Jenis", "Nama Aset", "Lokasi", "Sub Lokasi", "Ruangan", "Pengguna", "Harga Beli", "Harga Pasar", "Tanggal Masuk", "Keterangan", "Status", "Catatan"];
  /* Cegah formula injection saat CSV dibuka di spreadsheet. */
  const esc = (v: string | number | null) => {
    let teks = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(teks)) teks = `'${teks}`;
    return `"${teks.replace(/"/g, '""')}"`;
  };
  const lines = assets.map((a) =>
    [a.kode, a.grup, a.jenis, a.nama, a.lokasi, a.subLokasi, a.ruangan, a.pengguna, a.hargaBeli, a.hargaPasar, a.tanggalMasuk, a.keterangan, a.status, a.catatan].map(esc).join(","),
  );
  downloadText("daftar-aset-ptr.csv", [head.map(esc).join(","), ...lines].join("\n"), "text/csv");
}

function downloadText(filename: string, text: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/* ---------------- Login & Register ---------------- */

function Login({ onLogin }: { onLogin: (nama: string, token: string) => void }) {
  const [mode, setMode] = useState<"masuk" | "daftar">("masuk");
  const [nama, setNama] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [konfirmasi, setKonfirmasi] = useState("");
  const [error, setError] = useState("");
  const daftar = mode === "daftar";

  const login = useMutation({
    mutationFn: () => api.login({ email: email.trim(), password }),
    onSuccess: (res) => {
      if (res.ok) onLogin(res.nama, res.token);
      else setError(res.pesan);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Login gagal, coba lagi"),
  });
  const register = useMutation({
    mutationFn: () => api.register({ nama: nama.trim(), email: email.trim(), password }),
    onSuccess: (res) => {
      if (res.ok) onLogin(res.nama, res.token);
      else setError(res.pesan);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Pendaftaran gagal, coba lagi"),
  });
  const pending = login.isPending || register.isPending;

  function gantiMode(m: "masuk" | "daftar") {
    setMode(m);
    setError("");
    setPassword("");
    setKonfirmasi("");
  }

  /* Aturan password (Zan, 9 Des 2026): minimal 8 karakter, wajib ada
     huruf besar, angka, dan simbol. */
  const passwordKuat = (p: string) =>
    p.length >= 8 && /[A-Z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9\s]/.test(p);

  function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (daftar && nama.trim().length < 2) return setError("Nama lengkap wajib diisi");
    if (!email.trim()) return setError("Email wajib diisi");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Email tidak valid");
    if (!password) return setError("Password wajib diisi");
    if (daftar && !passwordKuat(password)) return setError("Password minimal 8 karakter dan harus mengandung huruf besar, angka, dan simbol");
    if (daftar && password !== konfirmasi) return setError("Konfirmasi password tidak sama");
    if (daftar) register.mutate();
    else login.mutate();
  }

  const inputCls =
    "mt-1 min-w-0 w-full rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-3 py-2.5 text-[var(--text)] outline-none focus:border-[var(--accent)]";
  const labelCls = "mt-4 block text-sm font-semibold text-[var(--text)]";

  /* Terang garis logo login mengikuti jarak kursor (meniru NHC: didekati
     kursor langsung lebih nyala): intensitas dihitung kontinu dari jarak
     kursor ke tengah logo dan ditulis ke CSS var --glow di panel brand
     (0 = jauh, 1 = tepat di logo). Bedanya HANYA lewat garisnya (terang
     garis + kecepatan arus), tanpa cahaya yang menyebar. Zona proximity
     selebar panel brand, transisi cepat 120ms supaya terasa "langsung"
     nyala; tanpa re-render React (tulis langsung ke style). Hover tepat
     di atas logo tetap memberi --glow: 1 lewat CSS
     (.logo-listrik-wrap:hover). */
  const logoWrapRef = useRef<HTMLDivElement | null>(null);
  function logoDekat(e: { currentTarget: HTMLDivElement; clientX: number; clientY: number }) {
    const el = logoWrapRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const jarak = Math.hypot(e.clientX - cx, e.clientY - cy);
    const jangkau = Math.max(r.width, r.height) * 0.9 + 220;
    const p = Math.max(0, Math.min(1, 1 - jarak / jangkau));
    e.currentTarget.style.setProperty("--glow", p.toFixed(3));
  }
  function logoJauh(e: { currentTarget: HTMLDivElement }) {
    e.currentTarget.style.setProperty("--glow", "0");
  }

  return (
    /* Login DUA WARNA (Zan, 9 Des 2026): panel kiri biru PTR (#4E75C0,
       disample dari logo-ptr.jpg), panel kanan putih penuh — pembagian
       bersih tanpa gradasi. Class login-dua-warna di theme.css memaksa
       form tetap terang walau OS memakai dark mode. */
    <div className="login-dua-warna flex min-h-dvh flex-col bg-white lg:flex-row">
      {/* Panel brand: HANYA logo garis listrik besar (tanpa teks apa pun),
          seperti panel logo raksasa NHC. */}
      <div
        className="relative flex flex-1 items-center justify-center overflow-hidden bg-[#4E75C0] px-6 py-10 lg:px-10"
        onMouseMove={logoDekat}
        onMouseLeave={logoJauh}
      >
        <div ref={logoWrapRef} className="logo-listrik-wrap relative w-[240px] sm:w-[280px] lg:w-[min(72%,440px)]" title="PT Pintu Tiga Raharja">
          <div className="relative">
            <LogoListrik className="logo-listrik h-auto w-full" />
          </div>
        </div>
      </div>
      <div className="flex items-center justify-center bg-white px-4 pb-10 lg:w-[600px] lg:px-12 lg:pb-0 lg:pr-32">
        <form
          onSubmit={submit}
          className="w-full max-w-sm rounded-2xl border border-slate-200 bg-[var(--surface)] p-6 shadow-2xl"
        >
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--surface2)] p-1" role="tablist" aria-label="Masuk atau daftar">
            <button
              type="button"
              role="tab"
              aria-selected={!daftar}
              onClick={() => gantiMode("masuk")}
              className={`rounded-lg py-2.5 text-sm font-bold ${!daftar ? "bg-[var(--navy)] text-white shadow" : "text-[var(--dim)]"} ${btnAksi}`}
            >
              Masuk
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={daftar}
              onClick={() => gantiMode("daftar")}
              className={`rounded-lg py-2.5 text-sm font-bold ${daftar ? "bg-[var(--navy)] text-white shadow" : "text-[var(--dim)]"} ${btnAksi}`}
            >
              Daftar
            </button>
          </div>

          <h2 className="mt-5 text-xl font-bold text-[var(--text)]">
            {daftar ? "Buat Akun Baru" : "Masuk"}
          </h2>
          {!daftar && (
            <p className="mt-1 text-sm text-[var(--dim)]">
              Gunakan akun kamu untuk melanjutkan.
            </p>
          )}

          {daftar && (
            <>
              <label htmlFor="nama-lengkap" className={labelCls}>
                Nama Lengkap
              </label>
              <input
                {...FIELDS.register.nama}
                id="nama-lengkap"
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                autoComplete="name"
                placeholder="Nama lengkap kamu"
                className={inputCls}
              />
            </>
          )}

          <label htmlFor="email" className={labelCls}>
            Email
          </label>
          {daftar ? (
            <input
              {...FIELDS.register.email}
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              placeholder="nama@email.com"
              className={inputCls}
            />
          ) : (
            <input
              {...FIELDS.login.email}
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              placeholder="nama@email.com"
              className={inputCls}
            />
          )}

          <label htmlFor="password" className={labelCls}>
            Password
          </label>
          {daftar ? (
            <input
              {...FIELDS.register.password}
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              placeholder="Minimal 8 karakter"
              className={inputCls}
            />
          ) : (
            <input
              {...FIELDS.login.password}
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              placeholder="••••••••"
              className={inputCls}
            />
          )}
          {daftar && (
            <p className="mt-1 text-xs text-[var(--dim)]">
              Minimal 8 karakter, wajib ada huruf besar, angka, dan simbol.
            </p>
          )}

          {daftar && (
            <>
              <label htmlFor="konfirmasi-password" className={labelCls}>
                Konfirmasi Password
              </label>
              <input
                {...FIELDS.register.password}
                id="konfirmasi-password"
                type="password"
                value={konfirmasi}
                onChange={(e) => setKonfirmasi(e.target.value)}
                autoComplete="new-password"
                placeholder="Ulangi password"
                className={inputCls}
              />
            </>
          )}

          {error && (
            <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={pending}
            className={`mt-5 w-full rounded-lg bg-[var(--accent)] py-3 font-bold text-white disabled:opacity-60 ${btnAksi}`}
          >
            {pending
              ? daftar ? "Membuat akun…" : "Memeriksa…"
              : daftar ? "Daftar & Masuk" : "Masuk"}
          </button>

          <p className="mt-4 text-center text-sm text-[var(--dim)]">
            {daftar ? "Sudah punya akun? " : "Belum punya akun? "}
            <button
              type="button"
              onClick={() => gantiMode(daftar ? "masuk" : "daftar")}
              className={`font-bold text-[var(--accent)] ${btnTeks}`}
            >
              {daftar ? "Masuk di sini" : "Daftar di sini"}
            </button>
          </p>

        </form>
      </div>
    </div>
  );
}

/* ---------------- Komponen kecil ---------------- */

function Badge({ text }: { text: string }) {
  const color =
    text === "TERJUAL"
      ? "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300"
      : text === "BAIK" || text === "DI LOKASI"
      ? "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300"
      : text.includes("RUSAK BERAT") || text === "DIHAPUSKAN"
        ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
        : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300";
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${color}`}>
      {text}
    </span>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    /* min-w-0: item grid boleh menyusut di bawah lebar intrinsik isinya
       (khususnya input date iOS yang lebar min-content-nya besar) supaya
       field tidak meluber ke kanan di HP. */
    <div className="min-w-0">
      <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">
        {label}
      </span>
      {children}
    </div>
  );
}

const inputCls =
  "min-w-0 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--text)] outline-none focus:border-[var(--accent)]";
/* Kelas tombol bersama (Zan, 9 Des 2026): semua tombol terasa hidup saat
   hover/aktif. Tailwind v4 preflight membuat kursor tombol jadi default,
   jadi cursor-pointer ditulis eksplisit. */
const btnAksi =
  "cursor-pointer transition-all duration-150 hover:brightness-110 hover:scale-[1.02] hover:shadow-md active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2";
const btnOutline =
  "cursor-pointer transition-all duration-150 hover:border-[var(--accent)] hover:bg-[var(--surface2)] hover:scale-[1.02] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2";
const btnTeks =
  "cursor-pointer transition-all duration-150 hover:opacity-80 hover:scale-[1.03] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]";


/* ---------------- Form Aset ---------------- */

interface FormState {
  grup: string;
  jenis: string;
  nama: string;
  lokasi: string;
  subLokasi: string;
  ruangan: string;
  pengguna: string;
  hargaBeli: string;
  hargaPasar: string;
  tanggalMasuk: string;
  keterangan: string;
  status: string;
  catatan: string;
  jumlah: string;
}

function AssetForm({
  masters,
  editing,
  onDone,
  onCancel,
}: {
  masters: Master[];
  editing: Asset | null;
  onDone: (msg: string) => void;
  onCancel: () => void;
}) {
  const queryClient = useQueryClient();
  const byCat = (c: Category) => masters.filter((m) => m.category === c);
  const [form, setForm] = useState<FormState>(() =>
    editing
      ? {
          grup: GRUP_DEFAULT,
          jenis: editing.jenis,
          nama: editing.nama,
          lokasi: editing.lokasi,
          subLokasi: editing.subLokasi ?? "",
          ruangan: editing.ruangan ?? "",
          pengguna: editing.pengguna ?? "",
          hargaBeli: String(editing.hargaBeli),
          hargaPasar: editing.hargaPasar != null ? String(editing.hargaPasar) : "",
          tanggalMasuk: editing.tanggalMasuk,
          keterangan: editing.keterangan,
          status: editing.status,
          catatan: editing.catatan ?? "",
          jumlah: "1",
        }
      : {
          grup: GRUP_DEFAULT,
          jenis: "",
          nama: "",
          lokasi: "",
          subLokasi: "",
          ruangan: "",
          pengguna: "",
          hargaBeli: "",
          hargaPasar: "",
          tanggalMasuk: new Date().toISOString().slice(0, 10),
          keterangan: "BAIK",
          status: "DI LOKASI",
          catatan: "",
          jumlah: "1",
        },
  );
  const [foto, setFoto] = useState<{ dataBase64: string; mimeType: string } | null>(null);
  const [fotoPreview, setFotoPreview] = useState<string | null>(editing?.fotoUrl ?? null);
  const [error, setError] = useState("");
  const [quickAdd, setQuickAdd] = useState<Category | null>(null);
  const [quickName, setQuickName] = useState("");

  const set = (k: keyof FormState) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const namaOptions = byCat("nama_aset").filter(
    (m) => !form.jenis || !m.extra || m.extra === form.jenis,
  );

  function pilihNama(nama: string) {
    const master = byCat("nama_aset").find((m) => m.name === nama);
    setForm((f) => ({
      ...f,
      nama,
      jenis: master?.extra ?? f.jenis,
      hargaBeli: master?.harga != null ? String(master.harga) : f.hargaBeli,
    }));
  }

  const addMaster = useMutation({
    mutationFn: (args: { category: Category; name: string }) => api.addMaster({ token: sesiToken(), ...args }),
    onSuccess: (_res, args) => {
      queryClient.invalidateQueries({ queryKey: ["data"] });
      if (args.category === "jenis") set("jenis")(args.name);
      if (args.category === "nama_aset") set("nama")(args.name);
      if (args.category === "lokasi") set("lokasi")(args.name);
      if (args.category === "sub_lokasi") set("subLokasi")(args.name);
      if (args.category === "ruangan") set("ruangan")(args.name);
      if (args.category === "pengguna") set("pengguna")(args.name);
      setQuickAdd(null);
      setQuickName("");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Gagal menambah data master"),
  });

  const save = useMutation({
    mutationFn: async () => {
      const base = {
        grup: GRUP_DEFAULT,
        jenis: form.jenis,
        nama: form.nama,
        lokasi: form.lokasi,
        subLokasi: form.subLokasi || undefined,
        ruangan: form.ruangan || undefined,
        pengguna: form.pengguna || undefined,
        hargaBeli: Number(form.hargaBeli || 0),
        hargaPasar: form.hargaPasar === "" ? null : Number(form.hargaPasar),
        tanggalMasuk: form.tanggalMasuk,
        keterangan: form.keterangan,
        status: form.status,
        catatan: form.catatan || undefined,
        foto: foto ?? undefined,
      };
      if (editing) {
        await api.updateAsset({ token: sesiToken(), id: editing.id, ...base });
        return [editing.kode];
      }
      const res = await api.createAsset({ token: sesiToken(), ...base, jumlah: Number(form.jumlah || 1) });
      return res.kodes;
    },
    onSuccess: (kodes) => {
      queryClient.invalidateQueries({ queryKey: ["data"] });
      onDone(
        editing
          ? `Aset ${editing.kode} berhasil diubah`
          : `${kodes.length} aset berhasil dibuat: ${kodes.join(", ")}`,
      );
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Gagal menyimpan aset"),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!form.jenis) return setError("Jenis wajib dipilih");
    if (!form.nama) return setError("Nama aset wajib dipilih");
    if (!form.lokasi) return setError("Lokasi wajib dipilih");
    if (!form.tanggalMasuk) return setError("Tanggal masuk wajib diisi");
    save.mutate();
  }

  async function pilihFoto(file: File | undefined) {
    if (!file) return;
    setFotoPreview(URL.createObjectURL(file));
    const res = await fileToBase64(file);
    setFoto({ dataBase64: res.dataBase64, mimeType: res.mimeType });
  }

  function masterSelect(
    category: Category,
    value: string,
    onChange: (v: string) => void,
    placeholder: string,
    options?: Master[],
  ) {
    const opts = options ?? byCat(category);
    return (
      <div className="flex gap-1.5">
        <select
          aria-label={CATEGORY_LABEL[category]}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={inputCls}
        >
          <option value="">{placeholder}</option>
          {value && !opts.some((o) => o.name === value) && <option value={value}>{value}</option>}
          {opts.map((o) => (
            <option key={o.id} value={o.name}>
              {o.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          aria-label={`Tambah ${CATEGORY_LABEL[category]} baru`}
          title={`Tambah ${CATEGORY_LABEL[category]} baru`}
          onClick={() => {
            setQuickAdd(category);
            setQuickName("");
          }}
          className={`shrink-0 rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-2.5 text-[var(--accent)] ${btnOutline}`}
        >
          <Plus size={18} />
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-6">
      <h2 className="text-lg font-extrabold text-[var(--text)]">
        {editing ? `Edit Aset ${editing.kode}` : "Tambah Aset Baru"}
      </h2>
      <p className="mt-0.5 text-sm text-[var(--dim)]">
        {editing
          ? "Kode aset tidak berubah saat data diubah."
          : "Kode aset dibuat otomatis setelah disimpan, lengkap dengan QR aset-nya."}
      </p>

      {quickAdd && (
        <div className="mt-4 flex flex-wrap items-end gap-2 rounded-xl border border-dashed border-[var(--accent)] bg-[var(--surface2)] p-3">
          <div className="min-w-48 flex-1">
            <Field label={`${CATEGORY_LABEL[quickAdd]} baru`}>
              <input
                {...FIELDS.addMaster.name}
                aria-label={`Nama ${CATEGORY_LABEL[quickAdd]} baru`}
                value={quickName}
                onChange={(e) => setQuickName(e.target.value)}
                placeholder={`Tulis ${CATEGORY_LABEL[quickAdd].toLowerCase()} baru…`}
                className={inputCls}
                autoFocus
              />
            </Field>
          </div>
          <button
            type="button"
            disabled={!quickName.trim() || addMaster.isPending}
            onClick={() => addMaster.mutate({ category: quickAdd, name: quickName.trim() })}
            className={`rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50 ${btnAksi}`}
          >
            Simpan ke Master
          </button>
          <button
            type="button"
            onClick={() => setQuickAdd(null)}
            className={`rounded-lg border border-[var(--border)] px-4 py-2.5 text-sm font-semibold text-[var(--text)] ${btnOutline}`}
          >
            Batal
          </button>
        </div>
      )}

      {/* Kolom tunggal HP memakai minmax(0,1fr): lebar intrinsik input
          (khususnya date picker iOS) tidak boleh mendorong grid meluber
          ke kanan. */}
      <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Group">
          {/* Grup tetap "General Affair" (Zan, 9 Des 2026) — tampil saja,
              tidak bisa diubah; server juga memaksanya. */}
          <input aria-label="Group" value={GRUP_DEFAULT} readOnly className={`${inputCls} opacity-70`} />
        </Field>
        <Field label="Jenis *">{masterSelect("jenis", form.jenis, set("jenis"), "— Pilih jenis —")}</Field>
        <Field label="Nama Aset *">
          {masterSelect("nama_aset", form.nama, pilihNama, "— Pilih nama aset —", namaOptions)}
        </Field>
        <Field label="Lokasi *">{masterSelect("lokasi", form.lokasi, set("lokasi"), "— Pilih lokasi —")}</Field>
        <Field label="Sub Lokasi">{masterSelect("sub_lokasi", form.subLokasi, set("subLokasi"), "— Kosongkan bila tidak ada —")}</Field>
        <Field label="Ruangan">{masterSelect("ruangan", form.ruangan, set("ruangan"), "— Kosongkan bila tidak ada —")}</Field>
        <Field label="Pengguna">{masterSelect("pengguna", form.pengguna, set("pengguna"), "— Kosongkan bila tidak ada —")}</Field>
        <Field label="Harga Beli (Rp)">
          <input {...FIELDS.createAsset.hargaBeli} aria-label="Harga Beli" type="number" inputMode="numeric" value={form.hargaBeli} onChange={(e) => set("hargaBeli")(e.target.value)} placeholder="0" className={inputCls} />
        </Field>
        <Field label="Harga Pasar (Rp, boleh kosong)">
          <input {...FIELDS.createAsset.hargaPasar} aria-label="Harga Pasar" type="number" inputMode="numeric" value={form.hargaPasar} onChange={(e) => set("hargaPasar")(e.target.value)} placeholder="Kosongkan bila belum tahu" className={inputCls} />
        </Field>
        <Field label="Tanggal Masuk *">
          <input aria-label="Tanggal Masuk" type="date" value={form.tanggalMasuk} onChange={(e) => set("tanggalMasuk")(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Keterangan (Kondisi)">
          <select aria-label="Keterangan kondisi" value={form.keterangan} onChange={(e) => set("keterangan")(e.target.value)} className={inputCls}>
            {KONDISI.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </Field>
        <Field label="Status">
          <select aria-label="Status" value={form.status} onChange={(e) => set("status")(e.target.value)} className={inputCls}>
            {STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </Field>
        {!editing && (
          <Field label="Jumlah Unit">
            <input {...FIELDS.createAsset.jumlah} aria-label="Jumlah unit" type="number" inputMode="numeric" value={form.jumlah} onChange={(e) => set("jumlah")(e.target.value)} className={inputCls} />
          </Field>
        )}
        <Field label="Catatan">
          <input {...FIELDS.createAsset.catatan} aria-label="Catatan" value={form.catatan} onChange={(e) => set("catatan")(e.target.value)} placeholder="Boleh kosong" className={inputCls} />
        </Field>
        <Field label="Foto Barang">
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface2)] px-3 py-2.5 text-sm font-semibold text-[var(--dim)]">
            <Camera size={18} className="text-[var(--accent)]" />
            {fotoPreview ? "Ganti foto" : "Pilih foto (boleh kosong)"}
            <input
              aria-label="Foto barang"
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => pilihFoto(e.target.files?.[0])}
            />
          </label>
        </Field>
      </div>

      {fotoPreview && (
        <img src={fotoPreview} alt="Pratinjau foto aset" className="mt-4 h-40 w-40 rounded-xl border border-[var(--border)] object-cover" />
      )}
      {form.hargaBeli !== "" && Number(form.hargaBeli) > 0 && (
        <p className="mt-3 text-sm text-[var(--dim)]">
          Harga beli: <strong className="text-[var(--text)]">{rupiah(Number(form.hargaBeli))}</strong>
          {form.hargaPasar !== "" && <> · Harga pasar: <strong className="text-[var(--text)]">{rupiah(Number(form.hargaPasar))}</strong></>}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700 dark:bg-red-950 dark:text-red-300">
          {error}
        </p>
      )}
      <div className="mt-6 flex flex-wrap gap-2">
        <button type="submit" disabled={save.isPending} className={`rounded-lg bg-[var(--accent)] px-6 py-3 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
          {save.isPending ? "Menyimpan…" : editing ? "Simpan Perubahan" : "Simpan Aset"}
        </button>
        <button type="button" onClick={onCancel} className={`rounded-lg border border-[var(--border)] px-6 py-3 font-semibold text-[var(--text)] ${btnOutline}`}>
          Batal
        </button>
      </div>
    </form>
  );
}

/* ---------------- Detail Aset ---------------- */

function AssetDetail({
  asset,
  onClose,
  onEdit,
  onDeleted,
  onNotify,
}: {
  asset: Asset;
  onClose: () => void;
  onEdit: () => void;
  onDeleted: (msg: string) => void;
  onNotify: (msg: string) => void;
}) {
  const queryClient = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [bukaJual, setBukaJual] = useState(false);
  const [hargaJual, setHargaJual] = useState("");
  const [tanggalJual, setTanggalJual] = useState(() => new Date().toISOString().slice(0, 10));
  const [pembeli, setPembeli] = useState("");
  const [errorJual, setErrorJual] = useState("");
  const [pesanJual, setPesanJual] = useState("");
  const [confirmBatalJual, setConfirmBatalJual] = useState(false);
  const del = useMutation({
    mutationFn: () => api.deleteAsset({ token: sesiToken(), id: asset.id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["data"] });
      onDeleted(`Aset ${asset.kode} dihapus`);
    },
  });
  const jual = useMutation({
    mutationFn: () =>
      api.jualAsset({
        token: sesiToken(),
        id: asset.id,
        hargaJual: Number(hargaJual || 0),
        tanggalJual,
        pembeli: pembeli.trim() || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["data"] });
      const msg = `${asset.nama} (${asset.kode}) terjual ${rupiah(Number(hargaJual || 0))}`;
      setPesanJual(msg);
      onNotify(msg);
      setBukaJual(false);
      setHargaJual("");
      setPembeli("");
      setErrorJual("");
    },
    onError: (e) => setErrorJual(e instanceof Error ? e.message : "Gagal mencatat penjualan"),
  });
  const batalJual = useMutation({
    mutationFn: () => api.batalJualAsset({ token: sesiToken(), id: asset.id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["data"] });
      const msg = `Penjualan ${asset.nama} (${asset.kode}) dibatalkan`;
      setPesanJual(msg);
      onNotify(msg);
      setConfirmBatalJual(false);
    },
    onError: (e) => setErrorJual(e instanceof Error ? e.message : "Gagal membatalkan penjualan"),
  });
  const bisaDijual = asset.keterangan.includes("RUSAK") && asset.status !== "TERJUAL";
  const rows: Array<[string, ReactNode]> = [
    ["Kode Aset", <span className="font-mono font-bold">{asset.kode}</span>],
    ["Group", asset.grup],
    ["Jenis", asset.jenis],
    ["Nama Aset", asset.nama],
    ["Lokasi", asset.lokasi],
    ["Sub Lokasi", asset.subLokasi ?? "—"],
    ["Ruangan", asset.ruangan ?? "—"],
    ["Pengguna", asset.pengguna ?? "—"],
    ["Harga Beli", rupiah(asset.hargaBeli)],
    ["Harga Pasar", rupiah(asset.hargaPasar)],
    ["Tanggal Masuk", tanggalID(asset.tanggalMasuk)],
    ["Keterangan", <Badge text={asset.keterangan} />],
    ["Status", <Badge text={asset.status} />],
    ["Catatan", asset.catatan ?? "—"],
    ...(asset.status === "TERJUAL"
      ? ([
          ["Harga Jual", rupiah(asset.hargaJual)],
          ["Pembeli", asset.pembeli ?? "—"],
          ["Tanggal Jual", asset.tanggalJual ? tanggalID(asset.tanggalJual) : "—"],
        ] as Array<[string, ReactNode]>)
      : []),
  ];
  return (
    <div className="fixed inset-0 z-40 flex items-end bg-black/50 sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-label={`Detail aset ${asset.kode}`}>
      <div className="max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-5 pb-safe sm:max-w-lg sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1.5 rounded-full bg-[var(--navy)] px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-white">
              <ClipboardList size={12} aria-hidden /> Detail Admin
            </p>
            <h2 className="mt-2 text-lg font-extrabold text-[var(--text)]">{asset.nama}</h2>
            <p className="font-mono text-sm text-[var(--dim)]">{asset.kode}</p>
          </div>
          <button type="button" aria-label="Tutup detail" onClick={onClose} className={`rounded-lg border border-[var(--border)] p-2 text-[var(--dim)] ${btnOutline}`}>
            <X size={18} />
          </button>
        </div>

        {asset.fotoUrl ? (
          <img src={asset.fotoUrl} alt={`Foto ${asset.nama}`} className="mt-4 h-52 w-full rounded-xl border border-[var(--border)] object-cover" />
        ) : (
          <p className="mt-4 rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface2)] px-3 py-6 text-center text-sm text-[var(--dim)]">
            Belum ada foto.
          </p>
        )}

        <div className="mt-4 flex flex-col items-center rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-3">
          <Label58Preview asset={asset} />
          <p className="mt-2 text-xs font-semibold text-[var(--dim)]">
            Ukuran cetak label: {LABEL_MM.lebar} × {LABEL_MM.tinggi} mm (persegi panjang)
          </p>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => void unduhLabel(asset)}
              className={`flex items-center gap-2 rounded-lg bg-[var(--navy)] px-4 py-2.5 text-sm font-bold text-white ${btnAksi}`}
            >
              <Download size={16} /> Unduh Label {LABEL_MM.lebar} × {LABEL_MM.tinggi} mm (PNG)
            </button>
            <button
              type="button"
              onClick={() => void unduhLabelPdf(asset)}
              className={`flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white ${btnAksi}`}
            >
              <FileDown size={16} /> Unduh Label {LABEL_MM.lebar} × {LABEL_MM.tinggi} mm (PDF)
            </button>
          </div>
          <p className="mt-2 text-center text-xs text-[var(--dim)]">
            PDF-nya berukuran halaman persis {LABEL_MM.lebar} × {LABEL_MM.tinggi} mm — print pada 100% (ukuran sebenarnya) biar pas di sticker label.
          </p>
        </div>

        <dl className="mt-4 divide-y divide-[var(--border)]">
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-center justify-between gap-4 py-2 text-sm">
              <dt className="font-semibold text-[var(--dim)]">{label}</dt>
              <dd className="text-right font-medium text-[var(--text)]">{value}</dd>
            </div>
          ))}
        </dl>

        {/* Menu jual: hanya di detail aset, bukan di menu utama */}
        <section aria-label="Menu jual aset" className="mt-5 rounded-2xl border border-orange-200 bg-orange-50 p-4 dark:border-orange-900 dark:bg-orange-950/40">
          <h3 className="flex items-center gap-2 font-extrabold text-[var(--text)]">
            <HandCoins size={18} className="text-[var(--accent)]" /> Jual Aset
          </h3>
          {pesanJual && (
            <p role="status" className="mt-2 rounded-lg bg-emerald-100 px-3 py-2 text-sm font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
              {pesanJual}
            </p>
          )}
          {asset.status === "TERJUAL" ? (
            <>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
                Aset ini sudah terjual seharga <strong className="text-[var(--text)]">{rupiah(asset.hargaJual)}</strong>
                {asset.pembeli ? <> ke <strong className="text-[var(--text)]">{asset.pembeli}</strong></> : null}
                {asset.tanggalJual ? <> pada {tanggalID(asset.tanggalJual)}</> : null}.
              </p>
              {confirmBatalJual ? (
                <div className="mt-3 rounded-xl bg-[var(--surface)] p-3 ring-1 ring-[var(--border)]">
                  <p className="text-sm font-semibold text-[var(--text)]">
                    Batalkan penjualan aset ini? Statusnya kembali ke DI LOKASI.
                  </p>
                  <div className="mt-3 flex gap-2">
                    <button type="button" disabled={batalJual.isPending} onClick={() => batalJual.mutate()} className={`flex-1 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60 ${btnAksi}`}>
                      {batalJual.isPending ? "Membatalkan…" : "Ya, Batalkan Penjualan"}
                    </button>
                    <button type="button" onClick={() => setConfirmBatalJual(false)} className={`rounded-lg border border-[var(--border)] px-4 py-2.5 text-sm font-semibold text-[var(--text)] ${btnOutline}`}>
                      Batal
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" aria-label={`Batalkan penjualan ${asset.kode}`} onClick={() => { setErrorJual(""); setConfirmBatalJual(true); }} className={`mt-3 w-full rounded-lg border border-red-300 bg-[var(--surface)] px-4 py-2.5 text-sm font-bold text-red-600 dark:border-red-800 ${btnOutline}`}>
                  Batalkan Penjualan
                </button>
              )}
            </>
          ) : bisaDijual ? (
            bukaJual ? (
              <form
                className="mt-3 space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  setErrorJual("");
                  if (!hargaJual || Number(hargaJual) <= 0) return setErrorJual("Harga jual wajib diisi lebih dari Rp0");
                  if (!tanggalJual) return setErrorJual("Tanggal jual wajib diisi");
                  jual.mutate();
                }}
              >
                <Field label="Harga Jual (Rp) *">
                  <input {...FIELDS.jualAsset.hargaJual} aria-label="Harga jual" type="number" inputMode="numeric" value={hargaJual} onChange={(e) => setHargaJual(e.target.value)} placeholder="Contoh: 150000" className={inputCls} autoFocus />
                </Field>
                {hargaJual !== "" && Number(hargaJual) > 0 && (
                  <p className="text-sm text-[var(--dim)]">Terjual seharga <strong className="text-[var(--text)]">{rupiah(Number(hargaJual))}</strong></p>
                )}
                <Field label="Tanggal Jual *">
                  <input aria-label="Tanggal jual" type="date" value={tanggalJual} onChange={(e) => setTanggalJual(e.target.value)} className={inputCls} />
                </Field>
                <Field label="Pembeli (boleh kosong)">
                  <input {...FIELDS.jualAsset.pembeli} aria-label="Nama pembeli" value={pembeli} onChange={(e) => setPembeli(e.target.value)} placeholder="Nama pembeli / pengepul" className={inputCls} />
                </Field>
                <div className="flex gap-2">
                  <button type="submit" disabled={jual.isPending} className={`flex flex-1 items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-3 text-sm font-bold text-white disabled:opacity-60 ${btnAksi}`}>
                    <Wallet size={16} /> {jual.isPending ? "Mencatat…" : "Catat Penjualan"}
                  </button>
                  <button type="button" onClick={() => setBukaJual(false)} className={`rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm font-semibold text-[var(--text)] ${btnOutline}`}>
                    Batal
                  </button>
                </div>
              </form>
            ) : (
              <>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
                  Kondisi aset ini {asset.keterangan.toLowerCase()}. Jual dari sini — harga jual, pembeli, dan tanggalnya tercatat, statusnya otomatis jadi TERJUAL.
                </p>
                <button
                  type="button"
                  aria-label={`Jual aset ${asset.nama} ${asset.kode}`}
                  onClick={() => {
                    setHargaJual(asset.hargaPasar != null ? String(asset.hargaPasar) : "");
                    setTanggalJual(new Date().toISOString().slice(0, 10));
                    setPembeli("");
                    setErrorJual("");
                    setPesanJual("");
                    setBukaJual(true);
                  }}
                  className={`mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-3 text-sm font-bold text-white ${btnAksi}`}
                >
                  <Wallet size={16} /> Jual Aset Ini
                </button>
              </>
            )
          ) : (
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
              Menu jual hanya untuk aset berkondisi rusak. Kalau aset ini rusak, ubah kondisinya jadi RUSAK RINGAN atau RUSAK BERAT lewat Edit Aset, lalu jual dari sini.
            </p>
          )}
          {errorJual && (
            <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700 dark:bg-red-950 dark:text-red-300">
              {errorJual}
            </p>
          )}
        </section>

        {confirmDelete ? (
          <div className="mt-5 rounded-xl bg-red-50 p-3 dark:bg-red-950">
            <p className="text-sm font-semibold text-red-800 dark:text-red-200">
              Hapus aset {asset.kode}? Data yang dihapus tidak bisa dikembalikan.
            </p>
            <div className="mt-3 flex gap-2">
              <button type="button" disabled={del.isPending} onClick={() => del.mutate()} className={`rounded-lg bg-red-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60 ${btnAksi}`}>
                Ya, Hapus
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)} className={`rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm font-semibold text-[var(--text)] ${btnOutline}`}>
                Batal
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 flex gap-2 pb-2">
            <button type="button" onClick={onEdit} className={`flex flex-1 items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-3 font-bold text-white ${btnAksi}`}>
              <Pencil size={16} /> Edit Aset
            </button>
            <button type="button" onClick={() => setConfirmDelete(true)} className={`flex items-center justify-center gap-2 rounded-lg border border-red-300 px-4 py-3 font-bold text-red-600 dark:border-red-800 ${btnOutline}`}>
              <Trash2 size={16} /> Hapus
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- Data Master ---------------- */

function MasterView({ masters, notify }: { masters: Master[]; notify: (m: string) => void }) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Category>("nama_aset");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [extra, setExtra] = useState("");
  const [harga, setHarga] = useState("");
  const [editing, setEditing] = useState<Master | null>(null);
  const [error, setError] = useState("");
  const items = masters.filter((m) => m.category === tab);
  const jenisList = masters.filter((m) => m.category === "jenis");

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["data"] });
  const add = useMutation({
    mutationFn: () =>
      api.addMaster({
        token: sesiToken(),
        category: tab,
        name: name.trim(),
        code: tab === "lokasi" && code.trim() ? code.trim() : undefined,
        extra: tab === "nama_aset" && extra ? extra : undefined,
        harga: tab === "nama_aset" && harga !== "" ? Number(harga) : null,
      }),
    onSuccess: () => {
      invalidate();
      notify(`${CATEGORY_LABEL[tab]} "${name.trim()}" ditambahkan`);
      setName(""); setCode(""); setHarga("");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Gagal menambah data master"),
  });
  const update = useMutation({
    mutationFn: () =>
      api.updateMaster({
        token: sesiToken(),
        id: editing?.id ?? 0,
        name: name.trim(),
        code: tab === "lokasi" && code.trim() ? code.trim() : undefined,
        extra: tab === "nama_aset" && extra ? extra : undefined,
        harga: tab === "nama_aset" && harga !== "" ? Number(harga) : null,
      }),
    onSuccess: () => {
      invalidate();
      notify("Data master diperbarui");
      setEditing(null); setName(""); setCode(""); setHarga("");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Gagal mengubah data master"),
  });
  const del = useMutation({
    mutationFn: (id: number) => api.deleteMaster({ token: sesiToken(), id }),
    onSuccess: () => { invalidate(); notify("Data master dihapus"); },
  });

  function mulaiEdit(m: Master) {
    setEditing(m);
    setName(m.name);
    setCode(m.code ?? "");
    setExtra(m.extra ?? "");
    setHarga(m.harga != null ? String(m.harga) : "");
  }

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-6">
      <h2 className="text-lg font-extrabold text-[var(--text)]">Data Master</h2>
      <p className="mt-0.5 text-sm text-[var(--dim)]">
        Pilihan pada form aset diambil dari sini. Nama aset bisa punya harga beli bawaan yang terisi otomatis.
      </p>
      <div className="mt-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Kategori data master">
        {(Object.keys(CATEGORY_LABEL) as Category[]).map((c) => (
          <button
            key={c}
            role="tab"
            aria-selected={tab === c}
            onClick={() => { setTab(c); setEditing(null); setName(""); setError(""); }}
            className={`rounded-full px-3.5 py-2 text-sm font-bold ${
              tab === c ? "bg-[var(--navy)] text-white" : "bg-[var(--surface2)] text-[var(--dim)] border border-[var(--border)]"
            } ${btnAksi}`}
          >
            {CATEGORY_LABEL[c]} ({masters.filter((m) => m.category === c).length})
          </button>
        ))}
      </div>

      <form
        className="mt-4 grid gap-3 rounded-xl bg-[var(--surface2)] p-3 sm:grid-cols-[1fr_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          setError("");
          if (!name.trim()) return setError(`Nama ${CATEGORY_LABEL[tab].toLowerCase()} wajib diisi`);
          if (editing) update.mutate(); else add.mutate();
        }}
      >
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-3">
          <Field label={editing ? `Edit ${CATEGORY_LABEL[tab]}` : `${CATEGORY_LABEL[tab]} baru`}>
            <input {...FIELDS.addMaster.name} aria-label={`Nama ${CATEGORY_LABEL[tab]}`} value={name} onChange={(e) => setName(e.target.value)} placeholder={`Tulis ${CATEGORY_LABEL[tab].toLowerCase()}…`} className={inputCls} />
          </Field>
          {tab === "lokasi" && (
            <Field label="Kode Lokasi (utk kode aset)">
              <input {...FIELDS.addMaster.code} aria-label="Kode lokasi" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="cth: KPS" className={inputCls} />
            </Field>
          )}
          {tab === "nama_aset" && (
            <>
              <Field label="Jenis">
                <select aria-label="Jenis nama aset" value={extra} onChange={(e) => setExtra(e.target.value)} className={inputCls}>
                  <option value="">— Pilih jenis —</option>
                  {jenisList.map((j) => <option key={j.id} value={j.name}>{j.name}</option>)}
                </select>
              </Field>
              <Field label="Harga Beli Bawaan (Rp)">
                <input {...FIELDS.addMaster.harga} aria-label="Harga beli bawaan" type="number" inputMode="numeric" value={harga} onChange={(e) => setHarga(e.target.value)} placeholder="Boleh kosong" className={inputCls} />
              </Field>
            </>
          )}
        </div>
        <div className="flex gap-2">
          <button type="submit" disabled={add.isPending || update.isPending} className={`rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60 ${btnAksi}`}>
            {editing ? "Simpan" : "Tambah"}
          </button>
          {editing && (
            <button type="button" onClick={() => { setEditing(null); setName(""); }} className={`rounded-lg border border-[var(--border)] px-4 py-2.5 text-sm font-semibold text-[var(--text)] ${btnOutline}`}>
              Batal
            </button>
          )}
        </div>
      </form>
      {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}

      <ul className="mt-4 divide-y divide-[var(--border)]">
        {items.length === 0 && (
          <li className="py-6 text-center text-sm text-[var(--dim)]">Belum ada data {CATEGORY_LABEL[tab].toLowerCase()}. Tambahkan lewat form di atas.</li>
        )}
        {items.map((m) => (
          <li key={m.id} className="flex items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate font-semibold text-[var(--text)]">{m.name}</p>
              <p className="text-xs text-[var(--dim)]">
                {m.code && <>Kode: {m.code} · </>}
                {m.extra && <>Jenis: {m.extra} · </>}
                {m.harga != null && <>Harga bawaan: {rupiah(m.harga)}</>}
              </p>
            </div>
            <div className="flex shrink-0 gap-1.5">
              <button type="button" aria-label={`Edit ${m.name}`} onClick={() => mulaiEdit(m)} className={`rounded-lg border border-[var(--border)] p-2 text-[var(--dim)] ${btnOutline}`}>
                <Pencil size={15} />
              </button>
              <button type="button" aria-label={`Hapus ${m.name}`} onClick={() => del.mutate(m.id)} className={`rounded-lg border border-[var(--border)] p-2 text-red-600 ${btnOutline}`}>
                <Trash2 size={15} />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------- Dashboard (ala NHC) ---------------- */

function countBy(assets: Asset[], key: (a: Asset) => string) {
  const map = new Map<string, number>();
  for (const a of assets) map.set(key(a), (map.get(key(a)) ?? 0) + 1);
  return [...map.entries()]
    .map(([name, value]) => ({ name, value }))
    .sort((x, y) => y.value - x.value);
}

const KONDISI_COLORS: Record<string, string> = {
  BAIK: "#16a34a",
  "RUSAK RINGAN": "#f59e0b",
  "RUSAK BERAT": "#dc2626",
  "DALAM PERBAIKAN": "#2563eb",
};

function DashboardView({
  assets,
  stats,
  user,
  onGo,
  onDetail,
  onFilterLokasi,
}: {
  assets: Asset[];
  stats: Data["stats"] | undefined;
  user: string;
  onGo: (v: View) => void;
  onDetail: (a: Asset) => void;
  onFilterLokasi: (lokasi: string) => void;
}) {
  const perLokasi = countBy(assets, (a) => a.lokasi);
  const perKondisi = countBy(assets, (a) => a.keterangan);
  const perJenis = countBy(assets, (a) => a.jenis);
  const perhatian = assets.filter((a) => a.keterangan !== "BAIK" || a.status === "DALAM PERBAIKAN");
  const terbaru = assets.slice(0, 5);
  const hariIni = new Date().toLocaleDateString("id-ID", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
  const cards = [
    { icon: <Boxes size={22} />, label: "Total Unit Aset", value: String(stats?.totalUnit ?? 0), sub: `${stats?.jumlahLokasi ?? 0} lokasi terdaftar`, chip: "bg-orange-100 text-orange-600 dark:bg-orange-950" },
    { icon: <Wallet size={22} />, label: "Total Harga Beli", value: rupiah(stats?.totalHargaBeli ?? 0), sub: `Harga pasar ${rupiah(stats?.totalHargaPasar ?? 0)}`, chip: "bg-emerald-100 text-emerald-600 dark:bg-emerald-950" },
    { icon: <CheckCircle2 size={22} />, label: "Kondisi Baik", value: String(stats?.kondisiBaik ?? 0), sub: assets.length ? `${Math.round(((stats?.kondisiBaik ?? 0) / assets.length) * 100)}% dari semua aset` : "Belum ada aset", chip: "bg-green-100 text-green-600 dark:bg-green-950" },
    { icon: <AlertTriangle size={22} />, label: "Perlu Perhatian", value: String(perhatian.length), sub: `${stats?.kondisiRusak ?? 0} unit rusak`, chip: "bg-red-100 text-red-600 dark:bg-red-950" },
  ];
  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-[var(--navy)] via-[var(--navy2)] to-[#1d4e79] p-5 text-white shadow-lg sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-orange-300">{hariIni}</p>
          <LogoPtr className="h-14 w-14 sm:h-16 sm:w-16" />
        </div>
        <h2 className="mt-1 text-2xl font-extrabold leading-tight sm:text-3xl">Halo, {user} 👋</h2>
        <p className="mt-1 max-w-xl text-sm leading-relaxed text-slate-200">
          Ini ringkasan aset PT Pintu Tiga Raharja hari ini — {stats?.totalUnit ?? 0} unit di{" "}
          {stats?.jumlahLokasi ?? 0} lokasi, {stats?.berfoto ?? 0} unit sudah berfoto.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button onClick={() => onGo("tambah")} className={`flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[var(--navy)] shadow ${btnAksi}`}>
            <Plus size={17} /> Tambah Aset
          </button>
          <button onClick={() => onGo("aset")} className={`flex items-center gap-2 rounded-xl border border-white/40 px-4 py-2.5 text-sm font-bold text-white ${btnOutline}`}>
            <ClipboardList size={17} /> Daftar Aset
          </button>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="min-w-0 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
            <span className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl ${c.chip}`}>{c.icon}</span>
            {/* text-lg di HP: "Rp19.300.000" muat tanpa terpotong jadi "Rp19.300.0…" */}
            <p className="mt-2.5 truncate text-lg font-extrabold text-[var(--text)] sm:text-2xl">{c.value}</p>
            <p className="text-xs font-bold text-[var(--text)]">{c.label}</p>
            <p className="truncate text-xs text-[var(--dim)]">{c.sub}</p>
          </div>
        ))}
      </div>

      {assets.length === 0 ? (
        <section className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-8 text-center">
          <Boxes size={40} className="mx-auto text-[var(--accent)]" />
          <h3 className="mt-3 text-lg font-extrabold text-[var(--text)]">Belum ada aset terdaftar</h3>
          <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--dim)]">
            Mulai dengan menambah aset pertama.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button onClick={() => onGo("tambah")} className={`rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white ${btnAksi}`}>Tambah Aset Pertama</button>
          </div>
        </section>
      ) : (
        <>
          {/* Kolom tunggal HP memakai minmax(0,1fr) + min-w-0 pada section:
              min-content isi (mis. teks truncate "PTRKPS… · Kantor Pusat ·
              Office" di Aset Terbaru) tidak boleh mendorong grid melewati
              lebar layar — penyebab dashboard kepotong di kanan di HP. */}
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-5">
            <section className="min-w-0 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-5 lg:col-span-3" aria-label="Grafik aset per lokasi">
              <h3 className="font-extrabold text-[var(--text)]">Aset per Lokasi</h3>
              <p className="text-xs text-[var(--dim)]">Ketuk nama lokasi di bawah grafik untuk melihat daftarnya.</p>
              <div className="mt-3 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={perLokasi} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} domain={[0, "dataMax"]} tick={{ fontSize: 12 }} />
                    <Tooltip formatter={(v) => [`${v} unit`, "Jumlah"]} />
                    <Bar dataKey="value" fill="#ea6a0a" radius={[8, 8, 0, 0]} maxBarSize={96} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {perLokasi.map((l) => (
                  <button key={l.name} onClick={() => onFilterLokasi(l.name)} aria-label={`Lihat aset di ${l.name}`}
                    className={`rounded-full bg-[var(--surface2)] px-3 py-1.5 text-xs font-bold text-[var(--text)] ring-1 ring-[var(--border)] ${btnOutline}`}>
                    {l.name} · {l.value} unit
                  </button>
                ))}
              </div>
            </section>

            <section className="min-w-0 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-5 lg:col-span-2" aria-label="Grafik kondisi aset">
              <h3 className="font-extrabold text-[var(--text)]">Kondisi Aset</h3>
              <p className="text-xs text-[var(--dim)]">Dari {assets.length} unit terdaftar.</p>
              <div className="relative mx-auto mt-2 h-44 w-44">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={perKondisi} dataKey="value" nameKey="name" innerRadius={52} outerRadius={78} paddingAngle={2} strokeWidth={0} isAnimationActive={false}>
                      {perKondisi.map((k) => (
                        <Cell key={k.name} fill={KONDISI_COLORS[k.name] ?? "#64748b"} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v, name) => [`${v} unit`, name]} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-extrabold text-[var(--text)]">{assets.length}</span>
                  <span className="text-[11px] font-semibold text-[var(--dim)]">total unit</span>
                </div>
              </div>
              <ul className="mt-2 space-y-1.5">
                {perKondisi.map((k) => (
                  <li key={k.name} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 font-medium text-[var(--text)]">
                      <span className="h-3 w-3 rounded" style={{ background: KONDISI_COLORS[k.name] ?? "#64748b" }} />
                      {k.name}
                    </span>
                    <span className="font-bold text-[var(--text)]">{k.value} unit · {Math.round((k.value / assets.length) * 100)}%</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-5">
            <section className="min-w-0 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-5 lg:col-span-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-extrabold text-[var(--text)]">Aset Terbaru</h3>
                <button onClick={() => onGo("aset")} className={`flex items-center gap-1 text-sm font-bold text-[var(--accent)] ${btnTeks}`}>
                  Lihat semua <ArrowRight size={15} />
                </button>
              </div>
              <ul className="mt-3 divide-y divide-[var(--border)]">
                {terbaru.map((a) => (
                  <li key={a.id}>
                    <button onClick={() => onDetail(a)} aria-label={`Lihat detail ${a.nama} ${a.kode}`}
                      className={`flex w-full items-center gap-3 py-2.5 text-left ${btnTeks}`}>
                      {a.fotoUrl ? (
                        <img src={a.fotoUrl} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover" />
                      ) : (
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--navy)] text-white"><Boxes size={19} /></span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold text-[var(--text)]">{a.nama}</span>
                        <span className="block truncate text-xs text-[var(--dim)]">
                          <span className="font-mono font-bold text-[var(--accent)]">{a.kode}</span> · {a.lokasi}{a.ruangan ? ` · ${a.ruangan}` : ""}
                        </span>
                      </span>
                      <Badge text={a.keterangan} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            <section className="min-w-0 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-5 lg:col-span-2">
              <h3 className="font-extrabold text-[var(--text)]">Jenis Aset</h3>
              <ul className="mt-3 space-y-2.5">
                {perJenis.map((j) => (
                  <li key={j.name}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-[var(--text)]">{j.name}</span>
                      <span className="font-bold text-[var(--text)]">{j.value} unit</span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--surface2)]">
                      <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${Math.round((j.value / assets.length) * 100)}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
              {perhatian.length > 0 && (
                <div className="mt-4 rounded-2xl bg-red-50 p-3 dark:bg-red-950">
                  <p className="flex items-center gap-1.5 text-sm font-bold text-red-800 dark:text-red-200">
                    <AlertTriangle size={15} /> {perhatian.length} aset perlu perhatian
                  </p>
                  <ul className="mt-1.5 space-y-1">
                    {perhatian.slice(0, 3).map((a) => (
                      <li key={a.id}>
                        <button onClick={() => onDetail(a)} aria-label={`Lihat aset bermasalah ${a.nama} ${a.kode}`}
                          className={`text-left text-sm font-medium text-red-700 underline-offset-2 hover:underline dark:text-red-300 ${btnTeks}`}>
                          {a.nama} ({a.kode}) — {a.keterangan}
                        </button>
                      </li>
                    ))}
                  </ul>
                  {(() => {
                    const rusakPertama = assets.find(
                      (a) => a.keterangan.includes("RUSAK") && a.status !== "TERJUAL",
                    );
                    return rusakPertama ? (
                      <button onClick={() => onDetail(rusakPertama)} className={`mt-2.5 flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white ${btnAksi}`}>
                        <HandCoins size={14} /> Jual aset rusak ({stats?.rusakSiapJual}) — buka detailnya
                      </button>
                    ) : null;
                  })()}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

/* Label kecil abu-abu di lembar putih halaman hasil scan. */
function LabelScan({ children }: { children: ReactNode }) {
  return (
    <span className="text-[13px] font-medium uppercase tracking-[0.18em] text-slate-400">
      {children}
    </span>
  );
}

/* Pill STATUS / KETERANGAN di lembar putih hasil scan (selalu tema terang,
   mengikuti halaman scan NHC). */
function PillScan({ text }: { text: string }) {
  const color =
    text === "BAIK" || text === "DI LOKASI"
      ? "border-emerald-600/50 bg-emerald-50 text-emerald-700"
      : text === "TERJUAL"
        ? "border-blue-600/40 bg-blue-50 text-blue-700"
        : text.includes("RUSAK BERAT") || text === "DIHAPUSKAN"
          ? "border-red-600/40 bg-red-50 text-red-700"
          : "border-amber-600/40 bg-amber-50 text-amber-700";
  return (
    <span className={`inline-block rounded-lg border px-3 py-1 text-sm font-semibold tracking-wide ${color}`}>
      {text}
    </span>
  );
}

/* Format harga halaman scan NHC: "Rp.550.000", kosong tampil "-". */
function hargaScan(n: number | null): string {
  return n == null || n === 0 ? "-" : `Rp.${n.toLocaleString("id-ID")}`;
}

/* Animasi kode aset di halaman hasil scan (meniru NHC): saat halaman
   pertama muncul, tiap karakter berubah-ubah cepat (huruf lewat A-Z,
   angka lewat 0-9) lalu menetap satu per satu dari kiri ke kanan ke kode
   asli (~0,9 dtk, hanya sekali saat mount / saat kode berganti, bukan
   tiap render ulang). Teks akhir persis kode asli; pembaca layar membaca
   kode asli lewat span sr-only. */
const HURUF_ACAK = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const ANGKA_ACAK = "0123456789";
function acakKarakter(ch: string): string {
  if (/[0-9]/.test(ch)) return ANGKA_ACAK[Math.floor(Math.random() * 10)];
  if (/[A-Z]/.test(ch)) return HURUF_ACAK[Math.floor(Math.random() * 26)];
  return ch;
}
function KodeAnimasi({ kode }: { kode: string }) {
  const [tampil, setTampil] = useState(() => kode.split("").map(acakKarakter).join(""));
  useEffect(() => {
    const durasi = 900;
    const mulai = performance.now();
    let raf = 0;
    const putar = (t: number) => {
      const p = Math.min(1, (t - mulai) / durasi);
      const menetap = Math.floor(p * kode.length);
      let s = "";
      for (let i = 0; i < kode.length; i++) {
        s += i < menetap ? kode[i] : acakKarakter(kode[i]);
      }
      setTampil(s);
      if (p < 1) raf = requestAnimationFrame(putar);
      else setTampil(kode);
    };
    raf = requestAnimationFrame(putar);
    return () => cancelAnimationFrame(raf);
  }, [kode]);
  return (
    <span>
      <span aria-hidden="true">{tampil}</span>
      <span className="sr-only">{kode}</span>
    </span>
  );
}

/* Lembar hasil scan per-aset (gaya halaman scan NHC): header hitam, logo
   besar menyala, foto aset besar, lalu lembar putih Informasi Asset —
   termasuk HARGA BELI dan HARGA PASAR. Dipakai menu Scan QR (login) dan
   halaman publik /scan/<id> (tanpa login). Tidak ada tombol
   Edit/Delete/Jual di sini; itu tetap di Detail Admin. */
function HasilScanView({ hasil, onDetail, onKeDaftar, sectionRef }: {
  hasil: Asset;
  onDetail: (a: Asset) => void;
  onKeDaftar: () => void;
  sectionRef?: RefObject<HTMLElement | null>;
}) {
  return (
    <section
      ref={sectionRef}
      aria-label={`Hasil scan QR aset ${hasil.kode}`}
      className="mx-auto w-full max-w-xl scroll-mt-24 overflow-hidden rounded-[2rem] bg-[#0a0a0c] shadow-xl ring-1 ring-black/50 lg:scroll-mt-6"
    >
      {/* Header hitam: logo + nama perusahaan (tombol SCAN QR dihapus
          bersama menu scanner in-app, 9 Des 2026 — scan cukup lewat
          kamera HP biasa ke QR label yang membuka halaman ini) */}
      <div className="flex items-center gap-3 px-5 pt-5 sm:px-6">
        <img
          src={logoPtr}
          alt="Logo PT Pintu Tiga Raharja"
          className="h-10 w-10 shrink-0 object-contain"
        />
        <p className="min-w-0 flex-1 text-[15px] font-semibold leading-tight text-white">
          PT Pintu Tiga Raharja
        </p>
      </div>

      {/* Logo besar menyala di tengah area hitam (logo emas, transparan,
          tanpa kotak putih; glow ikut berkedip seperti listrik) */}
      <div className="relative flex justify-center px-6 pb-9 pt-8">
        <div
          aria-hidden
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
        >
          <div className="listrik-kedip h-36 w-36 rounded-full bg-[#f7941d]/45 blur-3xl" />
        </div>
        <img
          src={logoPtrEmas}
          alt=""
          aria-hidden
          className="relative h-32 w-32 object-contain drop-shadow-[0_0_35px_rgba(255,180,0,0.7)] sm:h-36 sm:w-36"
        />
      </div>

      {/* Foto aset besar + lembar putih Informasi Asset */}
      <div className="px-4 sm:px-5">
        <div className="overflow-hidden rounded-[1.75rem] bg-white text-slate-900 shadow-lg">
          {/* Garis scan emas bergerak naik-turun di atas foto (meniru NHC).
              Kartu sudah overflow-hidden, jadi garis tetap di area foto. */}
          <div className="relative">
            {hasil.fotoUrl ? (
              <img
                src={hasil.fotoUrl}
                alt={`Foto ${hasil.nama}`}
                className="aspect-[8/5] w-full object-cover"
              />
            ) : (
              <div
                role="img"
                aria-label={`Belum ada foto ${hasil.nama}`}
                className="flex aspect-[8/5] w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#16395c] to-[#0f2a43] text-white"
              >
                <Boxes size={56} aria-hidden />
                <p className="text-sm font-semibold text-slate-200">Belum ada foto barang</p>
              </div>
            )}
            <span
              aria-hidden
              className="garis-scan pointer-events-none absolute left-0 right-0 top-0 h-1 bg-gradient-to-r from-transparent via-[#FFD700] to-transparent shadow-[0_0_14px_2px_rgba(255,215,0,0.8)]"
            />
          </div>

          <div className="px-6 pb-6 pt-6">
            <div className="flex items-center justify-between gap-3">
              <p className="flex items-center gap-2.5 font-semibold text-emerald-700">
                <span
                  aria-hidden
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100"
                >
                  <span className="h-3 w-3 rounded-full bg-emerald-600" />
                </span>
                Informasi Asset
              </p>
              <span className="shrink-0 rounded-full bg-[#fdf1de] px-4 py-1.5 text-sm font-medium text-[#a15c07]">
                {hasil.jenis}
              </span>
            </div>

            <p className="mt-7">
              <LabelScan>NAMA ASSET</LabelScan>
            </p>
            <h3 className="mt-1 break-words text-[30px] font-extrabold leading-tight tracking-tight">
              {hasil.nama}
            </h3>

            <p className="mt-5">
              <LabelScan>KODE</LabelScan>
            </p>
            <p className="mt-1 break-all text-[27px] font-extrabold leading-tight tracking-tight sm:text-[30px]">
              <KodeAnimasi kode={hasil.kode} />
            </p>
          </div>

          <div aria-hidden className="border-t border-dashed border-slate-200" />

          <div className="flex items-start gap-3.5 px-6 py-5">
            <span
              aria-hidden
              className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-orange-100"
            >
              <span className="h-3.5 w-3.5 rounded-full bg-[#f59e0b]" />
            </span>
            <div className="min-w-0">
              <LabelScan>LOKASI</LabelScan>
              <p className="mt-1 break-words text-lg font-semibold leading-snug">{hasil.lokasi}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 divide-x divide-slate-200 border-t border-slate-200">
            <div className="min-w-0 px-6 py-5">
              <LabelScan>PENGGUNA</LabelScan>
              <p className="mt-1.5 break-words text-lg font-medium leading-snug">
                {hasil.pengguna ?? "-"}
              </p>
            </div>
            <div className="min-w-0 px-6 py-5">
              <LabelScan>STATUS</LabelScan>
              <p className="mt-2">
                <PillScan text={hasil.status} />
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-6 py-5">
            <LabelScan>KETERANGAN</LabelScan>
            <PillScan text={hasil.keterangan} />
          </div>

          <div className="grid grid-cols-2 divide-x divide-slate-200 border-t border-slate-200">
            <div className="min-w-0 px-6 py-5">
              <LabelScan>HARGA BELI</LabelScan>
              <p className="mt-1.5 text-lg font-semibold leading-snug">{hargaScan(hasil.hargaBeli)}</p>
            </div>
            <div className="min-w-0 px-6 py-5">
              <LabelScan>HARGA PASAR</LabelScan>
              <p className="mt-1.5 text-lg font-semibold leading-snug">{hargaScan(hasil.hargaPasar)}</p>
            </div>
          </div>

          <div className="space-y-3 px-6 pb-7 pt-6">
            <button
              type="button"
              onClick={() => onDetail(hasil)}
              className={`w-full rounded-2xl bg-[#f7941d] px-4 py-4 text-[17px] font-semibold text-slate-900 shadow-sm ${btnAksi}`}
            >
              Buka detail asset
            </button>
            <button
              type="button"
              onClick={onKeDaftar}
              className={`w-full rounded-2xl border border-slate-200 bg-white px-4 py-4 text-[17px] font-medium text-slate-900 shadow-sm ${btnAksi}`}
            >
              Ke daftar Assets
            </button>
          </div>
        </div>
      </div>

      <p className="px-6 py-6 text-center text-sm text-white/45">
        QR <span className="font-semibold text-white/70">{hasil.kode}</span> · PT Pintu Tiga Raharja
      </p>
    </section>
  );
}

/* Halaman publik /scan/<id> — dibuka dari QR label lewat kamera HP biasa,
   tanpa login. Mengambil satu aset lewat endpoint publik getAsetPublik,
   tampilannya sama persis dengan halaman hasil scan publik. */
function ScanPublikPage({ id, onBukaDetail, onKeDaftar }: {
  id: number;
  onBukaDetail: (a: Asset) => void;
  onKeDaftar: () => void;
}) {
  const [asset, setAsset] = useState<Asset | null>(null);
  const [status, setStatus] = useState<"memuat" | "ketemu" | "tidak-ada" | "gagal">("memuat");
  const [coba, setCoba] = useState(0);

  /* Judul tab mengikuti aset yang dibuka (meniru NHC): begitu aset ketemu,
     tab menampilkan nama asetnya; sebelumnya "Scan QR | ...". */
  useEffect(() => {
    document.title = asset ? `${asset.nama} | PT Pintu Tiga Raharja` : "Scan QR | PT Pintu Tiga Raharja";
  }, [asset]);

  useEffect(() => {
    let hidup = true;
    setStatus("memuat");
    /* getAsetPublik belum ada di tipe Actions demo, jadi dipanggil lewat
       cast — runtime-nya proxy generik ke Netlify Function. */
    (api as unknown as { getAsetPublik: (args: { id: number }) => Promise<{ asset: Asset | null }> })
      .getAsetPublik({ id })
      .then((res) => {
        if (!hidup) return;
        setAsset(res.asset);
        setStatus(res.asset ? "ketemu" : "tidak-ada");
      })
      .catch(() => { if (hidup) setStatus("gagal"); });
    return () => { hidup = false; };
  }, [id, coba]);

  if (status === "ketemu" && asset) {
    return (
      <div className="min-h-dvh overflow-x-clip bg-[#0a0a0c] px-3 py-4 sm:px-4">
        <HasilScanView hasil={asset} onDetail={onBukaDetail} onKeDaftar={onKeDaftar} />
      </div>
    );
  }
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#0a0a0c] px-6 py-10 text-center text-white">
      <img src={logoPtr} alt="Logo PT Pintu Tiga Raharja" className="h-20 w-20 object-contain" />
      {status === "memuat" && <p className="mt-6 text-sm font-semibold text-slate-300">Memuat detail aset…</p>}
      {status === "tidak-ada" && (
        <>
          <h1 className="mt-6 text-xl font-extrabold">Aset tidak ditemukan</h1>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-300">QR ini mengarah ke aset yang sudah dihapus atau tidak ada. Cek lagi labelnya.</p>
          <button type="button" onClick={onKeDaftar} className={`mt-6 rounded-2xl bg-[#f7941d] px-5 py-3 text-sm font-bold text-slate-900 ${btnAksi}`}>Ke halaman utama</button>
        </>
      )}
      {status === "gagal" && (
        <>
          <h1 className="mt-6 text-xl font-extrabold">Gagal memuat detail aset</h1>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-300">Periksa koneksi lalu coba lagi.</p>
          <button type="button" onClick={() => setCoba((c) => c + 1)} className={`mt-6 rounded-2xl bg-[#f7941d] px-5 py-3 text-sm font-bold text-slate-900 ${btnAksi}`}>Coba Lagi</button>
        </>
      )}
      <p className="mt-8 text-xs text-white/40">PT Pintu Tiga Raharja</p>
    </div>
  );
}

/* ---------------- App utama ---------------- */

export function App() {
  const [user, setUser] = useState<string | null>(() =>
    localStorage.getItem("ptr-token") ? localStorage.getItem("ptr-user") : null,
  );
  const [view, setView] = useState<View>("dashboard");
  const [editing, setEditing] = useState<Asset | null>(null);
  const [detail, setDetail] = useState<Asset | null>(null);
  const [hapusTarget, setHapusTarget] = useState<Asset | null>(null);
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [filterLokasi, setFilterLokasi] = useState("");
  const [filterJenis, setFilterJenis] = useState("");
  const [filterKondisi, setFilterKondisi] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  /* Pagination Daftar Aset: 10 aset per halaman (Zan, 9 Des 2026). */
  const [halaman, setHalaman] = useState(1);
  /* Rute publik /scan/<id> dari QR label (tanpa login). */
  const [scanId, setScanId] = useState<number | null>(() => {
    const m = window.location.pathname.match(/^\/scan\/(\d+)\/?$/);
    return m ? Number(m[1]) : null;
  });
  /* Detail yang diminta dari halaman scan publik saat belum login: dibuka
     otomatis sebagai Detail Admin begitu login + data termuat. */
  const [scanDetailTunda, setScanDetailTunda] = useState<number | null>(null);
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortArah, setSortArah] = useState<"asc" | "desc">("asc");
  const [terpilihPrint, setTerpilihPrint] = useState<number[]>([]);
  const [printPending, setPrintPending] = useState<"" | "terpilih" | "all">("");
  const [konfirmasiHapusTerpilih, setKonfirmasiHapusTerpilih] = useState(false);
  const queryClient = useQueryClient();

  const data = useQuery({ queryKey: ["data"], queryFn: () => api.getData({ token: sesiToken() }), enabled: !!user });

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  /* Pencarian/filter/urutan berubah → kembali ke halaman 1. */
  useEffect(() => {
    setHalaman(1);
  }, [search, filterLokasi, filterJenis, filterKondisi, filterStatus, sortKey, sortArah]);

  /* Detail yang ditunda dari halaman scan publik: buka begitu login dan
     data aset sudah termuat. */
  useEffect(() => {
    if (user && scanDetailTunda != null && data.data) {
      const a = data.data.assets.find((x) => x.id === scanDetailTunda);
      if (a) {
        setDetail(a);
        setView("aset");
      }
      setScanDetailTunda(null);
    }
  }, [user, scanDetailTunda, data.data]);

  /* Judul tab browser mengikuti menu (meniru NHC: "Aset | NHC Enterprise"):
     SPA ini ganti view lewat state (bukan route URL), jadi document.title
     di-set lewat effect setiap kali view/detail/editing berubah — tanpa
     reload. Prioritas: detail aset > edit aset > view > login. */
  useEffect(() => {
    const BRAND = "PT Pintu Tiga Raharja";
    if (scanId != null) { document.title = `Scan QR | ${BRAND}`; return; }
    if (!user) { document.title = `Masuk | ${BRAND}`; return; }
    if (detail) { document.title = `${detail.nama} | ${BRAND}`; return; }
    if (editing) { document.title = `Edit Aset | ${BRAND}`; return; }
    const judul: Record<View, string> = {
      dashboard: "Dashboard",
      aset: "Aset",
      tambah: "Tambah Aset",
      master: "Master Data",
    };
    document.title = `${judul[view]} | ${BRAND}`;
  }, [scanId, user, detail, editing, view]);

  const hapusAset = useMutation({
    mutationFn: (id: number) => api.deleteAsset({ token: sesiToken(), id }),
    onSuccess: (_res, id) => {
      queryClient.invalidateQueries({ queryKey: ["data"] });
      setNotice(`Aset ${hapusTarget?.kode ?? id} dihapus`);
      setTerpilihPrint((prev) => prev.filter((x) => x !== id));
      setHapusTarget(null);
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "Gagal menghapus aset"),
  });

  const hapusTerpilih = useMutation({
    mutationFn: (ids: number[]) => api.deleteAssets({ token: sesiToken(), ids }),
    onSuccess: (res, ids) => {
      queryClient.invalidateQueries({ queryKey: ["data"] });
      setNotice(`${res.dihapus} aset terpilih dihapus`);
      setTerpilihPrint((prev) => prev.filter((id) => !ids.includes(id)));
      setKonfirmasiHapusTerpilih(false);
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "Gagal menghapus aset terpilih"),
  });

  const assets = useMemo(() => data.data?.assets ?? [], [data.data]);
  const masters = data.data?.masters ?? [];
  const stats = data.data?.stats;
  const filtered = assets.filter((a) => {
    const q = search.trim().toLowerCase();
    const matchQ =
      !q ||
      [a.kode, a.nama, a.jenis, a.lokasi, a.ruangan ?? "", a.pengguna ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(q);
    return (
      matchQ &&
      (!filterLokasi || a.lokasi === filterLokasi) &&
      (!filterJenis || a.jenis === filterJenis) &&
      (!filterKondisi || a.keterangan === filterKondisi) &&
      (!filterStatus || a.status === filterStatus)
    );
  });
  const terurut = useMemo(
    () => urutkanAset(filtered, sortKey, sortArah),
    [filtered, sortKey, sortArah],
  );
  /* Pagination: 10 aset per halaman. "Pilih Semua"/Print All tetap memakai
     `filtered`/`terurut` utuh (bukan halaman aktif), jadi pilihan tidak
     hilang saat pindah halaman. */
  const totalHalaman = Math.max(1, Math.ceil(terurut.length / PER_HALAMAN));
  const halamanAktif = Math.min(halaman, totalHalaman);
  const asetHalaman = terurut.slice(
    (halamanAktif - 1) * PER_HALAMAN,
    halamanAktif * PER_HALAMAN,
  );
  const tampilDari = terurut.length === 0 ? 0 : (halamanAktif - 1) * PER_HALAMAN + 1;
  const tampilSampai = Math.min(halamanAktif * PER_HALAMAN, terurut.length);

  function klikHeaderUrut(key: SortKey) {
    if (sortKey === key) {
      setSortArah((a) => (a === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortArah("asc");
    }
  }

  /* Centang aset: pilihan disimpan per id aset, dipakai untuk print label
     dan hapus massal. Yang di-print mengikuti urutan tabel. Print All =
     semua yang sedang tampil (sesuai pencarian/filter). */
  const asetTerpilih = terurut.filter((a) => terpilihPrint.includes(a.id));
  const semuaTerpilih =
    filtered.length > 0 && filtered.every((a) => terpilihPrint.includes(a.id));
  const sebagianTerpilih = asetTerpilih.length > 0 && !semuaTerpilih;

  function toggleTerpilih(id: number) {
    setTerpilihPrint((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function togglePilihSemua() {
    if (semuaTerpilih) {
      const idTampil = new Set(filtered.map((a) => a.id));
      setTerpilihPrint((prev) => prev.filter((id) => !idTampil.has(id)));
    } else {
      setTerpilihPrint((prev) => [...new Set([...prev, ...filtered.map((a) => a.id)])]);
    }
  }

  async function printLabel(daftar: Asset[], mode: "terpilih" | "all") {
    if (daftar.length === 0 || printPending) return;
    setPrintPending(mode);
    try {
      const ok = await unduhLabelPdfBanyak(
        daftar,
        mode === "all"
          ? `label-58mm-print-all-${daftar.length}-aset.pdf`
          : `label-58mm-terpilih-${daftar.length}-aset.pdf`,
      );
      setNotice(
        ok
          ? `PDF label ${daftar.length} aset diunduh — print pada 100% di sticker label 58 mm`
          : "Label gagal dibuat, coba lagi ya",
      );
    } catch {
      setNotice("Label gagal dibuat, coba lagi ya");
    } finally {
      setPrintPending("");
    }
  }

  /* Rute publik /scan/<id> (dari QR label): tampil tanpa login, sebelum
     gerbang login di bawah. */
  if (scanId != null) {
    return (
      <ScanPublikPage
        id={scanId}
        onBukaDetail={(a) => {
          setScanId(null);
          if (user) {
            setDetail(a);
            setView("aset");
          } else {
            /* Belum login: ingat dulu, Detail Admin dibuka begitu login. */
            setScanDetailTunda(a.id);
          }
        }}
        onKeDaftar={() => {
          setScanId(null);
          if (user) setView("aset");
        }}
      />
    );
  }

  if (!user) {
    return (
      <Login
        onLogin={(nama, token) => {
          localStorage.setItem("ptr-user", nama);
          localStorage.setItem("ptr-token", token);
          setUser(nama);
          setView("dashboard");
        }}
      />
    );
  }

  const nav: Array<{ view: View; label: string; short: string; icon: ReactNode }> = [
    { view: "dashboard", label: "Dashboard", short: "Dash", icon: <LayoutDashboard size={18} /> },
    { view: "aset", label: "Daftar Aset", short: "Aset", icon: <ClipboardList size={18} /> },
    { view: "tambah", label: "Tambah Aset", short: "Tambah", icon: <Plus size={18} /> },
    { view: "master", label: "Data Master", short: "Master", icon: <Database size={18} /> },
  ];

  function keluar() {
    const token = sesiToken();
    if (token) void api.logout({ token }).catch(() => undefined);
    localStorage.removeItem("ptr-user");
    localStorage.removeItem("ptr-token");
    setUser(null);
  }

  function go(v: View) {
    if (v !== "tambah") setEditing(null);
    setView(v);
  }

  return (
    /* overflow-x-clip: pengaman terakhir supaya sisa konten yang meluber
       tidak memperlebar viewport layout HP (gejala "kepotong di kanan").
       clip (bukan hidden) supaya sticky header tetap jalan. */
    <div className="min-h-dvh overflow-x-clip bg-[var(--bg)] lg:flex">
      {/* Sidebar desktop */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-slate-200 bg-white text-[#12263a] lg:flex">
        <div className="flex items-center gap-3 px-6 py-5">
          <LogoPtr className="h-11 w-11" />
          <div>
            <p className="text-sm font-extrabold leading-tight">Sistem Aset</p>
            <p className="text-xs text-slate-500">PT Pintu Tiga Raharja</p>
          </div>
        </div>
        <nav className="flex-1 space-y-1 px-3" aria-label="Menu utama">
          {nav.map((n) => (
            <button
              key={n.view}
              onClick={() => go(n.view)}
              aria-current={view === n.view ? "page" : undefined}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-bold ${
                view === n.view ? "bg-[var(--accent)] text-white" : "text-slate-700 hover:bg-slate-100"
              } ${btnAksi}`}
            >
              {n.icon} {n.label}
            </button>
          ))}
        </nav>
        <div className="border-t border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-sm font-extrabold text-white">
              {user.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("")}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">Halo, {user}</p>
              <p className="text-xs text-slate-500">Pengguna terdaftar</p>
            </div>
          </div>
          <button
            onClick={keluar}
            className={`mt-1 flex items-center gap-2 text-sm font-semibold text-slate-700 ${btnTeks}`}
          >
            <LogOut size={15} /> Keluar
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* Header mobile: pt minimal 12px + safe-area (pt-safe saja = 0 di
            Safari iPhone biasa, sehingga logo/judul mepet ke tepi atas). */}
        <header className="sticky top-0 z-30 bg-[var(--navy)] text-white lg:hidden">
          <div className="flex items-center justify-between px-4 pb-3 pt-[max(12px,env(safe-area-inset-top))]">
            <div className="flex items-center gap-2.5 pt-2">
              <LogoPtr className="h-10 w-10" />
              <div>
                <p className="text-sm font-extrabold leading-tight">Sistem Aset</p>
                <p className="text-[11px] text-slate-300">PT Pintu Tiga Raharja · {user}</p>
              </div>
            </div>
            <button
              aria-label="Keluar"
              onClick={keluar}
              className={`mt-2 rounded-lg border border-white/20 p-2 ${btnOutline}`}
            >
              <LogOut size={17} />
            </button>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 pb-28 pt-4 sm:px-6 lg:pb-10 lg:pt-6">
          {notice && (
            <p role="status" className="mb-4 rounded-xl bg-green-100 px-4 py-3 text-sm font-semibold text-green-900 dark:bg-green-950 dark:text-green-200">
              {notice}
            </p>
          )}

          {data.isPending && <p className="py-16 text-center text-slate-500">Memuat data aset…</p>}
          {data.error && (
            <div className="py-16 text-center">
              <p className="font-semibold text-red-600">Gagal memuat data.</p>
              <button onClick={() => data.refetch()} className={`mt-3 rounded-lg bg-[var(--accent)] px-4 py-2.5 font-bold text-white ${btnAksi}`}>
                Coba Lagi
              </button>
            </div>
          )}

                    {data.data && view === "dashboard" && (
            <DashboardView
              assets={assets}
              stats={stats}
              user={user}
              onGo={go}
              onDetail={setDetail}
              onFilterLokasi={(lokasi) => { setFilterLokasi(lokasi); setView("aset"); }}
            />
          )}

          {data.data && view === "aset" && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[
                  { icon: <Boxes size={20} />, label: "Total Unit Aset", value: String(stats?.totalUnit ?? 0) },
                  { icon: <Wallet size={20} />, label: "Total Harga Beli", value: rupiah(stats?.totalHargaBeli ?? 0) },
                  { icon: <MapPin size={20} />, label: "Lokasi Terdaftar", value: String(stats?.jumlahLokasi ?? 0) },
                  { icon: <Wrench size={20} />, label: "Kondisi Rusak", value: String(stats?.kondisiRusak ?? 0) },
                ].map((s) => (
                  <div key={s.label} className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                    <div className="text-[var(--accent)]">{s.icon}</div>
                    <p className="mt-2 truncate text-lg font-extrabold text-[var(--text)] sm:text-2xl">{s.value}</p>
                    <p className="text-xs font-semibold text-[var(--dim)]">{s.label}</p>
                  </div>
                ))}
              </div>

              <div className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-extrabold text-[var(--text)]">
                    Daftar Aset <span className="text-sm font-semibold text-[var(--dim)]">({filtered.length} dari {assets.length} unit)</span>
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => eksporCsvAset(assets)} disabled={assets.length === 0} className={`flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3.5 py-2.5 text-sm font-bold text-[var(--text)] disabled:opacity-60 ${btnOutline}`}>
                      <Download size={16} /> Ekspor CSV
                    </button>
                    <button onClick={() => go("tambah")} className={`flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white ${btnAksi}`}>
                      <Plus size={16} /> Tambah Aset
                    </button>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2 lg:grid-cols-5">
                  <div className="relative">
                    <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
                    <input
                      aria-label="Cari aset"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Cari kode, nama, ruangan…"
                      className={`${inputCls} pl-9`}
                    />
                  </div>
                  <select aria-label="Filter lokasi" value={filterLokasi} onChange={(e) => setFilterLokasi(e.target.value)} className={inputCls}>
                    <option value="">Semua Lokasi</option>
                    {masters.filter((m) => m.category === "lokasi").map((m) => (
                      <option key={m.id} value={m.name}>{m.name}</option>
                    ))}
                  </select>
                  <select aria-label="Filter jenis" value={filterJenis} onChange={(e) => setFilterJenis(e.target.value)} className={inputCls}>
                    <option value="">Semua Jenis</option>
                    {masters.filter((m) => m.category === "jenis").map((m) => (
                      <option key={m.id} value={m.name}>{m.name}</option>
                    ))}
                  </select>
                  <select aria-label="Filter kondisi" value={filterKondisi} onChange={(e) => setFilterKondisi(e.target.value)} className={inputCls}>
                    <option value="">Semua Kondisi</option>
                    {KONDISI.map((k) => <option key={k} value={k}>{k}</option>)}
                  </select>
                  <select aria-label="Filter status" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className={inputCls}>
                    <option value="">Semua Status</option>
                    {STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>

                {/* Urutan di HP: pilihan yang sama dengan header tabel desktop */}
                <div className="mt-2 flex items-center gap-2 md:hidden">
                  <label htmlFor="urut-aset" className="shrink-0 text-sm font-bold text-[var(--text)]">
                    Urutkan
                  </label>
                  <select
                    id="urut-aset"
                    aria-label="Urutkan daftar aset"
                    value={sortKey ?? ""}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (!v) {
                        setSortKey(null);
                      } else {
                        setSortKey(v as SortKey);
                        setSortArah("asc");
                      }
                    }}
                    className={inputCls}
                  >
                    <option value="">Terbaru</option>
                    {SORT_COLUMNS.map((c) => (
                      <option key={c.key} value={c.key}>{c.label}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-label={sortArah === "asc" ? "Urutan naik, ketuk untuk turun" : "Urutan turun, ketuk untuk naik"}
                    disabled={!sortKey}
                    onClick={() => setSortArah((a) => (a === "asc" ? "desc" : "asc"))}
                    className={`flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm font-bold text-[var(--text)] disabled:opacity-40 ${btnOutline}`}
                  >
                    {sortArah === "asc" ? <ArrowUp size={15} aria-hidden /> : <ArrowDown size={15} aria-hidden />}
                    {sortArah === "asc" ? "Naik" : "Turun"}
                  </button>
                </div>
                {sortKey && (
                  <p className="mt-2 hidden text-xs font-semibold text-[var(--dim)] md:block" role="status">
                    Diurutkan berdasarkan {SORT_COLUMNS.find((c) => c.key === sortKey)?.label}{" "}
                    ({sortArah === "asc" ? "naik" : "turun"}) — klik lagi headernya untuk membalik urutan.
                  </p>
                )}

                {filtered.length > 0 && asetTerpilih.length > 0 && (
                  <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-[var(--surface2)] px-3 py-2.5 ring-1 ring-[var(--border)]">
                    <label className="flex cursor-pointer items-center gap-2 text-sm font-bold text-[var(--text)]">
                      <input
                        type="checkbox"
                        aria-label="Pilih semua aset untuk di-print atau dihapus"
                        checked={semuaTerpilih}
                        ref={(el) => { if (el) el.indeterminate = sebagianTerpilih; }}
                        onChange={togglePilihSemua}
                        className="h-5 w-5 shrink-0 accent-[var(--accent)]"
                      />
                      Pilih Semua
                    </label>
                    <span className="text-sm font-semibold text-[var(--dim)]" role="status">
                      {asetTerpilih.length} terpilih
                    </span>
                    <div className="ms-auto flex flex-wrap gap-2">
                      {terpilihPrint.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setTerpilihPrint([])}
                          className={`rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-bold text-[var(--dim)] ${btnOutline}`}
                        >
                          Batal Pilih
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label="Print terpilih"
                        disabled={asetTerpilih.length === 0 || printPending !== ""}
                        onClick={() => void printLabel(asetTerpilih, "terpilih")}
                        className={`flex items-center gap-1.5 rounded-lg bg-[var(--navy)] px-3.5 py-2 text-sm font-bold text-white disabled:opacity-50 ${btnAksi}`}
                      >
                        <Printer size={15} />
                        {printPending === "terpilih" ? "Membuat PDF…" : `Print Terpilih (${asetTerpilih.length})`}
                      </button>
                      <button
                        type="button"
                        aria-label="Hapus terpilih"
                        disabled={asetTerpilih.length === 0 || hapusTerpilih.isPending}
                        onClick={() => setKonfirmasiHapusTerpilih(true)}
                        className={`flex items-center gap-1.5 rounded-lg border border-red-300 bg-[var(--surface)] px-3.5 py-2 text-sm font-bold text-red-600 disabled:opacity-50 dark:border-red-800 ${btnOutline}`}
                      >
                        <Trash2 size={15} />
                        {`Hapus Terpilih (${asetTerpilih.length})`}
                      </button>
                      <button
                        type="button"
                        aria-label="Print all"
                        disabled={printPending !== ""}
                        onClick={() => void printLabel(terurut, "all")}
                        className={`flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-sm font-bold text-white disabled:opacity-50 ${btnAksi}`}
                      >
                        <Printer size={15} />
                        {printPending === "all" ? "Membuat PDF…" : `Print All (${filtered.length})`}
                      </button>
                    </div>
                    <p className="w-full text-xs text-[var(--dim)]">
                      Centang aset yang mau di-print atau dihapus, atau Print All untuk semua yang sedang tampil. Hasil print-nya satu PDF label 58 × 40 mm, satu halaman per aset.
                    </p>
                  </div>
                )}

                {filtered.length === 0 ? (
                  <div className="py-14 text-center">
                    <Building2 size={36} className="mx-auto text-[var(--dim)]" />
                    <p className="mt-3 font-bold text-[var(--text)]">
                      {assets.length === 0 ? "Belum ada aset terdaftar" : "Tidak ada aset yang cocok"}
                    </p>
                    <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--dim)]">
                      {assets.length === 0
                        ? "Mulai dengan menambah aset pertama."
                        : "Coba ubah kata kunci atau filter di atas."}
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Tabel desktop — klik header kolom untuk mengurutkan */}
                    <div className="mt-4 hidden overflow-x-auto md:block">
                      <table className="w-full min-w-[960px] text-left text-[13px]">
                        <thead>
                          <tr className="border-b border-[var(--border)] text-xs uppercase tracking-wide text-[var(--dim)]">
                            <th className="w-10 py-2 pr-2">
                              <input
                                type="checkbox"
                                aria-label="Pilih semua aset di tabel untuk di-print atau dihapus"
                                checked={semuaTerpilih}
                                ref={(el) => { if (el) el.indeterminate = sebagianTerpilih; }}
                                onChange={togglePilihSemua}
                                className="h-5 w-5 accent-[var(--accent)]"
                              />
                            </th>
                            {SORT_COLUMNS.map((col) => {
                              const aktif = sortKey === col.key;
                              return (
                                <th
                                  key={col.key}
                                  aria-sort={aktif ? (sortArah === "asc" ? "ascending" : "descending") : undefined}
                                  className="py-1 pr-2"
                                >
                                  <button
                                    type="button"
                                    onClick={() => klikHeaderUrut(col.key)}
                                    aria-label={`Urutkan berdasarkan ${col.label}${aktif ? (sortArah === "asc" ? ", sekarang naik" : ", sekarang turun") : ""}`}
                                    title={`Urutkan berdasarkan ${col.label}`}
                                    className={`flex items-center gap-1 rounded-md px-0.5 py-1.5 text-left text-[11px] font-bold uppercase leading-tight tracking-wide ${aktif ? "text-[var(--accent)]" : "text-[var(--dim)] hover:text-[var(--text)]"} ${btnTeks}`}
                                  >
                                    {col.label}
                                    {aktif ? (
                                      sortArah === "asc" ? <ArrowUp size={14} aria-hidden /> : <ArrowDown size={14} aria-hidden />
                                    ) : (
                                      <ArrowUpDown size={13} aria-hidden className="opacity-50" />
                                    )}
                                  </button>
                                </th>
                              );
                            })}
                            <th className="py-2 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border)]">
                          {asetHalaman.map((a) => (
                            <tr key={a.id} className={`cursor-pointer hover:bg-[var(--surface2)] ${terpilihPrint.includes(a.id) ? "bg-orange-50 dark:bg-orange-950/40" : ""}`} onClick={() => setDetail(a)}>
                              <td className="py-2.5 pr-2" onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  aria-label={`Pilih ${a.kode} untuk di-print atau dihapus`}
                                  checked={terpilihPrint.includes(a.id)}
                                  onChange={() => toggleTerpilih(a.id)}
                                  className="h-5 w-5 accent-[var(--accent)]"
                                />
                              </td>
                              <td className="whitespace-nowrap py-2.5 pr-2 font-mono text-xs font-bold text-[var(--accent)]">{a.kode}</td>
                              <td className="py-2.5 pr-2 font-semibold text-[var(--text)]">{a.nama}</td>
                              <td className="py-2.5 pr-2 text-[var(--text)]">{a.jenis}</td>
                              <td className="py-2.5 pr-2 text-[var(--text)]">
                                {a.lokasi}
                                {a.subLokasi && <span className="block text-xs text-[var(--dim)]">{a.subLokasi}</span>}
                              </td>
                              <td className="py-2.5 pr-2 text-[var(--text)]">{a.ruangan ?? "—"}</td>
                              <td className="py-2.5 pr-2 text-[var(--text)]">{a.pengguna ?? "—"}</td>
                              <td className="whitespace-nowrap py-2.5 pr-2 font-medium text-[var(--text)]">{rupiah(a.hargaBeli)}</td>
                              <td className="whitespace-nowrap py-2.5 pr-2 font-medium text-[var(--text)]">{rupiah(a.hargaPasar)}</td>
                              <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{tanggalID(a.tanggalMasuk)}</td>
                              <td className="whitespace-nowrap py-2.5 pr-2"><Badge text={a.keterangan} /></td>
                              <td className="whitespace-nowrap py-2.5 pr-2"><Badge text={a.status} /></td>
                              <td className="py-2.5">
                                <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                                  <button type="button" aria-label={`Lihat detail ${a.kode}`} title="Lihat detail" onClick={() => setDetail(a)} className={`rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1.5 text-[var(--navy)] dark:text-slate-200 ${btnOutline}`}><Search size={15} /></button>
                                  <button type="button" aria-label={`Edit aset ${a.kode}`} title="Edit aset" onClick={() => { setEditing(a); setView("tambah"); }} className={`rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1.5 text-[var(--accent)] ${btnOutline}`}><Pencil size={15} /></button>
                                  <button type="button" aria-label={`Hapus aset ${a.kode}`} title="Hapus aset" onClick={() => setHapusTarget(a)} className={`rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1.5 text-red-600 ${btnOutline}`}><Trash2 size={15} /></button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {/* Kartu mobile */}
                    <ul className="mt-4 space-y-2.5 md:hidden">
                      {asetHalaman.map((a) => (
                        <li key={a.id}>
                          <div className={`flex items-center gap-2 rounded-xl border p-3 ${terpilihPrint.includes(a.id) ? "border-[var(--accent)] bg-orange-50 dark:bg-orange-950/40" : "border-[var(--border)] bg-[var(--surface2)]"}`}>
                            <input
                              type="checkbox"
                              aria-label={`Pilih ${a.kode} untuk di-print atau dihapus`}
                              checked={terpilihPrint.includes(a.id)}
                              onChange={() => toggleTerpilih(a.id)}
                              className="h-6 w-6 shrink-0 accent-[var(--accent)]"
                            />
                          <button
                            onClick={() => setDetail(a)}
                            aria-label={`Lihat detail ${a.nama} ${a.kode}`}
                            className={`flex min-w-0 flex-1 items-center gap-3 text-left ${btnTeks}`}
                          >
                            {a.fotoUrl ? (
                              <img src={a.fotoUrl} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover" />
                            ) : (
                              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-[var(--navy)] text-white">
                                <Boxes size={22} />
                              </span>
                            )}
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-bold text-[var(--text)]">{a.nama}</span>
                              <span className="block font-mono text-xs font-bold text-[var(--accent)]">{a.kode}</span>
                              <span className="block truncate text-xs text-[var(--dim)]">
                                {a.lokasi}{a.ruangan ? ` · ${a.ruangan}` : ""} · {rupiah(a.hargaBeli)}
                              </span>
                            </span>
                            <Badge text={a.keterangan} />
                          </button>
                          </div>
                          <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                            <button type="button" aria-label={`Lihat detail ${a.kode}`} onClick={() => setDetail(a)} className={`flex items-center justify-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2 text-xs font-bold text-[var(--text)] ${btnOutline}`}><Search size={14} /> Detail</button>
                            <button type="button" aria-label={`Edit aset ${a.kode}`} onClick={() => { setEditing(a); setView("tambah"); }} className={`flex items-center justify-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2 text-xs font-bold text-[var(--accent)] ${btnOutline}`}><Pencil size={14} /> Edit</button>
                            <button type="button" aria-label={`Hapus aset ${a.kode}`} onClick={() => setHapusTarget(a)} className={`flex items-center justify-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2 text-xs font-bold text-red-600 ${btnOutline}`}><Trash2 size={14} /> Hapus</button>
                          </div>
                        </li>
                      ))}
                    </ul>

                    {/* Pagination: 10 aset per halaman, tabel desktop +
                        kartu HP menampilkan halaman yang sama. Bar selalu
                        tampil (walau 1 halaman, tombol prev/next disabled)
                        supaya user bisa melihatnya. */}
                    <div className="mt-4 flex flex-col gap-3 border-t border-[var(--border)] pt-4 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-sm font-semibold text-[var(--dim)]" role="status">
                        Menampilkan {tampilDari}–{tampilSampai} dari {terurut.length} aset · Halaman {halamanAktif} dari {totalHalaman}
                      </p>
                      <nav aria-label="Pagination daftar aset" className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setHalaman((h) => Math.max(1, h - 1))}
                          disabled={halamanAktif <= 1}
                          aria-label="Halaman sebelumnya"
                          className={`rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-bold text-[var(--text)] disabled:opacity-40 ${btnOutline}`}
                        >
                          ‹ Sebelumnya
                        </button>
                        {nomorHalaman(halamanAktif, totalHalaman).map((n, i) =>
                          n === "…" ? (
                            <span key={`elipsis-${i}`} className="px-1 text-sm font-bold text-[var(--dim)]">…</span>
                          ) : (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setHalaman(n)}
                              aria-label={`Halaman ${n}`}
                              aria-current={halamanAktif === n ? "page" : undefined}
                              className={`min-w-9 rounded-lg px-3 py-2 text-sm font-bold ${halamanAktif === n ? "bg-[var(--accent)] text-white" : "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"} ${btnAksi}`}
                            >
                              {n}
                            </button>
                          ),
                        )}
                        <button
                          type="button"
                          onClick={() => setHalaman((h) => Math.min(totalHalaman, h + 1))}
                          disabled={halamanAktif >= totalHalaman}
                          aria-label="Halaman berikutnya"
                          className={`rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-bold text-[var(--text)] disabled:opacity-40 ${btnOutline}`}
                        >
                          Berikutnya ›
                        </button>
                      </nav>
                    </div>
                  </>
                )}
              </div>
            </>
          )}

          {data.data && view === "tambah" && (
            <AssetForm
              key={editing ? `edit-${editing.id}` : "baru"}
              masters={masters}
              editing={editing}
              onDone={(msg) => { setNotice(msg); setEditing(null); setView("aset"); }}
              onCancel={() => { setEditing(null); setView("aset"); }}
            />
          )}
          {data.data && view === "master" && <MasterView masters={masters} notify={setNotice} />}
        </main>

        {/* Nav bawah mobile */}
        <nav
          aria-label="Menu utama"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--surface)] pb-safe lg:hidden"
        >
          <div className="grid grid-cols-5">
            {nav.map((n) => (
              <button
                key={n.view}
                onClick={() => go(n.view)}
                aria-current={view === n.view ? "page" : undefined}
                className={`flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-bold ${
                  view === n.view ? "text-[var(--accent)]" : "text-[var(--dim)]"
                } ${btnTeks}`}
              >
                {n.icon}
                {n.short}
              </button>
            ))}
          </div>
        </nav>
      </div>

      {hapusTarget && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/50 sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-label={`Konfirmasi hapus ${hapusTarget.kode}`}>
          <div className="w-full rounded-t-3xl bg-[var(--surface)] p-5 pb-safe sm:max-w-sm sm:rounded-3xl">
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-[var(--text)]">
              <Trash2 size={19} className="text-red-600" /> Hapus Aset?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
              <strong className="text-[var(--text)]">{hapusTarget.nama}</strong> ({hapusTarget.kode}) akan dihapus permanen dari daftar aset.
            </p>
            <div className="mt-5 flex gap-2">
              <button type="button" disabled={hapusAset.isPending} onClick={() => hapusAset.mutate(hapusTarget.id)} className={`flex-1 rounded-xl bg-red-600 px-4 py-3 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
                {hapusAset.isPending ? "Menghapus…" : "Ya, Hapus"}
              </button>
              <button type="button" onClick={() => setHapusTarget(null)} className={`flex-1 rounded-xl border border-[var(--border)] px-4 py-3 font-bold text-[var(--text)] ${btnOutline}`}>Batal</button>
            </div>
          </div>
        </div>
      )}

      {konfirmasiHapusTerpilih && asetTerpilih.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/50 sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-label={`Konfirmasi hapus ${asetTerpilih.length} aset terpilih`}>
          <div className="w-full rounded-t-3xl bg-[var(--surface)] p-5 pb-safe sm:max-w-sm sm:rounded-3xl">
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-[var(--text)]">
              <Trash2 size={19} className="text-red-600" /> Hapus {asetTerpilih.length} Aset Terpilih?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
              Aset yang tercentang akan dihapus permanen dari daftar aset dan tidak bisa dikembalikan.
            </p>
            <ul className="mt-3 max-h-40 space-y-1 overflow-y-auto rounded-xl bg-[var(--surface2)] p-3 text-sm ring-1 ring-[var(--border)]">
              {asetTerpilih.slice(0, 8).map((a) => (
                <li key={a.id} className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate font-semibold text-[var(--text)]">{a.nama}</span>
                  <span className="shrink-0 font-mono text-xs font-bold text-[var(--accent)]">{a.kode}</span>
                </li>
              ))}
              {asetTerpilih.length > 8 && (
                <li className="text-xs font-semibold text-[var(--dim)]">…dan {asetTerpilih.length - 8} aset lainnya</li>
              )}
            </ul>
            <div className="mt-5 flex gap-2">
              <button type="button" disabled={hapusTerpilih.isPending} onClick={() => hapusTerpilih.mutate(asetTerpilih.map((a) => a.id))} className={`flex-1 rounded-xl bg-red-600 px-4 py-3 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
                {hapusTerpilih.isPending ? "Menghapus…" : `Ya, Hapus ${asetTerpilih.length} Aset`}
              </button>
              <button type="button" disabled={hapusTerpilih.isPending} onClick={() => setKonfirmasiHapusTerpilih(false)} className={`flex-1 rounded-xl border border-[var(--border)] px-4 py-3 font-bold text-[var(--text)] disabled:opacity-60 ${btnOutline}`}>Batal</button>
            </div>
          </div>
        </div>
      )}

      {detail && (
        <AssetDetail
          asset={assets.find((a) => a.id === detail.id) ?? detail}
          onClose={() => setDetail(null)}
          onEdit={() => { setEditing(detail); setDetail(null); setView("tambah"); }}
          onDeleted={(msg) => { setDetail(null); setNotice(msg); }}
          onNotify={setNotice}
        />
      )}
    </div>
  );
}

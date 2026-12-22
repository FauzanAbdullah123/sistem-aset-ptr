import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
/* ExcelJS (±925KB) + recharts (±330KB) dimuat lazy (latency, Zan
   11 Des 2026): bundle awal hanya kode yang dibutuhkan login +
   menu; ExcelJS baru diunduh saat ekspor diklik, recharts saat
   dashboard tampil (di-preload sesudah login, paralel getData). */
type Recharts = typeof import("recharts");
let rechartsPromise: Promise<Recharts> | null = null;
function muatRecharts(): Promise<Recharts> {
  rechartsPromise ??= import("recharts");
  return rechartsPromise;
}
function useRecharts(): Recharts | null {
  const [mod, setMod] = useState<Recharts | null>(null);
  useEffect(() => {
    let hidup = true;
    void muatRecharts().then((m) => { if (hidup) setMod(m); });
    return () => { hidup = false; };
  }, []);
  return mod;
}
/* Kolom Aksi sticky hanya saat tabel benar-benar overflow horizontal
   (Zan, 17 Des 2026: "kalo yg kejangkau mah gausah dipindah" — mis.
   Daftar Aset tetap seperti semula). Tabel yang muat di wadahnya
   tampil normal; yang lebih lebar dari wadah aksinya menempel kanan.
   Begitu scroll mentok ke kanan, aksi berhenti menempel dan duduk di
   posisi alaminya (Zan, 17 Des 2026: "pada saat scrollingnya mentok
   ke kanan baru si aksi nya jangan nempel lagi, tapi dibikin animasi
   halus kyk apple"): bayangan + latar kaca sticky memudar bertahap
   mengikuti sisa scroll (--aksi-tempel 1→0), jadi saat sticky lepas
   di ujung tidak ada lompatan; scroll balik ke kiri menempel lagi. */
function useAksiStickyOverflow() {
  useEffect(() => {
    let raf = 0;
    const teramati = new Set<Element>();
    const scrollbarAtas = new WeakMap<Element, HTMLElement>();
    const tutupScrollbar = new WeakMap<Element, HTMLElement>();
    const tutupScrollbarBawah = new WeakMap<Element, HTMLElement>();
    /* Overlay scrollbar tabel rincian bersarang, dikunci per tabel
       (beberapa rincian bisa terbuka sekaligus dalam satu wadah). */
    const scrollbarRincianAtas = new WeakMap<Element, HTMLElement>();
    const scrollbarRincianBawah = new WeakMap<Element, HTMLElement>();
    const tutupRincian = new WeakMap<Element, HTMLElement>();
    const tutupRincianBawah = new WeakMap<Element, HTMLElement>();
    const tabelRincianOverlay = new Set<Element>();
    /* Salinan judul kolom yang menempel di bawah navbar saat tabel
       panjang digulir vertikal (Zan, 17 Des 2026: baris 50, Status
       harus tetap kejangkau). Wadah tabel overflow-x adalah
       scrollport sendiri, jadi sticky thead biasa tidak bisa
       mengikuti guliran halaman; salinan fixed ini yang menempel,
       tersinkron posisi horizontalnya dengan wadah. */
    const headerTempel = new WeakMap<Element, HTMLElement>();
    const tabelHeaderTempel = new Set<Element>();
    /* Sinkronisasi LANGSUNG di event scroll, sebelum paint (Zan,
       17 Des 2026 17:03: judul kolom detail Permintaan yang
       menempel "nge bug" saat scroll ke bawah lalu scrollbar ke
       kanan). Penyebabnya terukur di render headless: posisi
       salinan judul hanya diperbarui di requestAnimationFrame
       sesudah scroll, jadi nama kolom selalu tertinggal satu
       frame dari isi tabelnya lalu menyusul melompat — makin
       cepat menyeret scrollbar, makin jauh tertinggalnya.
       Registry di bawah diisi periksa(); handler scroll memakainya
       untuk menggeser salinan judul, scrollbar overlay, dan pudar
       panel Aksi pada frame yang sama dengan isi tabel. */
    const kurangiGerak = window.matchMedia("(prefers-reduced-motion: reduce)");
    let tempelAktif: {
      tabel: HTMLTableElement; wadahScroll: HTMLElement;
      salinan: HTMLTableElement; overlay: HTMLElement; geserAwal: number;
    } | null = null;
    /* Struktur DOM berubah (mutasi React) vs sekadar scroll/resize:
       penandaan sel Status per baris hanya perlu saat struktur
       berubah, bukan tiap periksa. */
    let strukturBerubah = true;
    const scrollTopTerakhir = new WeakMap<HTMLElement, number>();
    const cacheBisaScroll = new WeakMap<HTMLElement, boolean>();
    const bisaScrollDari = (el: HTMLElement) => {
      let v = cacheBisaScroll.get(el);
      if (v === undefined) {
        v = ["auto", "scroll"].includes(getComputedStyle(el).overflowX);
        cacheBisaScroll.set(el, v);
      }
      return v;
    };
    const sinkronScrollbar = new Map<HTMLElement, Set<HTMLElement>>();
    const sinkronAksi = new Map<HTMLElement, Set<HTMLTableElement>>();
    const tutupSinkron = new Map<HTMLTableElement, Set<HTMLElement>>();
    const daftarSinkron = <T,>(peta: Map<HTMLElement, Set<T>>, wadah: HTMLElement, el: T) => {
      let set = peta.get(wadah);
      if (!set) { set = new Set(); peta.set(wadah, set); }
      set.add(el);
    };
    const daftarTutup = (tabel: HTMLTableElement, el: HTMLElement) => {
      let set = tutupSinkron.get(tabel);
      if (!set) { set = new Set(); tutupSinkron.set(tabel, set); }
      set.add(el);
    };
    /* Tulis gaya hanya bila berubah: periksa() jalan tiap frame
       scroll, menulis nilai yang sama memicu mutasi + layout
       ulang yang bikin geseran terasa berat/patah. */
    const aturGaya = (el: HTMLElement, prop: string, nilai: string) => {
      if (el.style.getPropertyValue(prop) !== nilai) el.style.setProperty(prop, nilai);
    };
    /* Pudar panel Aksi mengikuti sisa scroll (penuh jauh dari
       ujung kanan, menyatu di 220px terakhir, mentok = lepas).
       Dipakai periksa() dan handler scroll supaya panelnya ikut
       halus pada frame yang sama, bukan tertinggal. */
    const aturTempelAksi = (tabel: HTMLTableElement, wadahAksi: HTMLElement) => {
      const overflow = wadahAksi.scrollWidth > wadahAksi.clientWidth + 1;
      const sisa = wadahAksi.scrollWidth - wadahAksi.clientWidth - wadahAksi.scrollLeft;
      const mentok = overflow && sisa <= 1;
      if (tabel.classList.contains("aksi-mentok") !== mentok) {
        tabel.classList.toggle("aksi-mentok", mentok);
      }
      const tempel = !overflow || mentok ? 0
        : kurangiGerak.matches ? 1
        : Math.min(1, Math.max(0, sisa / 220));
      aturGaya(tabel, "--aksi-tempel", tempel.toFixed(2));
      tutupSinkron.get(tabel)?.forEach((tutup) => {
        if (tutup.isConnected) aturGaya(tutup, "--aksi-tempel", tempel.toFixed(2));
      });
      return tempel;
    };
    const wadahOverlay = new Set<Element>();
    const ro = new ResizeObserver(() => jadwalkan());
    let mo: MutationObserver;
    function periksa() {
      mo.disconnect();
      try { periksaInti(); } finally {
        strukturBerubah = false;
        mo.observe(document.body, { childList: true, subtree: true });
      }
    }
    function periksaInti() {
      /* Registry sinkron-scroll dibangun ulang tiap periksa dari
         tabel/overlay yang benar-benar ada sekarang. */
      sinkronScrollbar.clear();
      sinkronAksi.clear();
      tutupSinkron.clear();
      /* Overlay yatim: wadah tabel yang sudah lepas dari DOM
         (pindah menu) scrollbar atasnya dibuang, jangan sampai
         tertinggal melayang di menu berikutnya. */
      wadahOverlay.forEach((w) => {
        if (!w.isConnected) {
          scrollbarAtas.get(w)?.remove();
          scrollbarAtas.delete(w);
          tutupScrollbar.get(w)?.remove();
          tutupScrollbar.delete(w);
          tutupScrollbarBawah.get(w)?.remove();
          tutupScrollbarBawah.delete(w);
          wadahOverlay.delete(w);
        }
      });
      tabelRincianOverlay.forEach((t) => {
        if (!t.isConnected) {
          scrollbarRincianAtas.get(t)?.remove();
          scrollbarRincianAtas.delete(t);
          scrollbarRincianBawah.get(t)?.remove();
          scrollbarRincianBawah.delete(t);
          tutupRincian.get(t)?.remove();
          tutupRincian.delete(t);
          tutupRincianBawah.get(t)?.remove();
          tutupRincianBawah.delete(t);
          tabelRincianOverlay.delete(t);
        }
      });
      tabelHeaderTempel.forEach((t) => {
        if (!t.isConnected) {
          headerTempel.get(t)?.remove();
          headerTempel.delete(t);
          tabelHeaderTempel.delete(t);
        }
      });
      const navbar = document.querySelector(".kaca-navbar");
      const atasTempel = Math.max(8, (navbar?.getBoundingClientRect().bottom ?? 0) + 8);
      type InfoHeader = {
        tabel: HTMLTableElement; wadahScroll: HTMLElement;
        layak: boolean; atasHeader: number;
        scrollbarAtasEl: HTMLElement | null; tutupEl: HTMLElement | null;
      };
      const infoHeader: InfoHeader[] = [];
      document.querySelectorAll<HTMLTableElement>("table").forEach((tabel) => {
        /* Salinan judul tempel BUKAN tabel data: jangan diproses.
           Kemarin salinan ini ikut loop, wadah overlay-nya kena
           kelas tabel-overflow-scroll (overflow-x scroll
           !important) sehingga overlay judul punya scrollbar
           native sendiri tepat di atas scrollbar atas detail —
           itulah "2 scroll yg saling menimpa" (Zan, 17 Des 2026). */
        if (tabel.closest(".tabel-header-tempel")) return;
        const wadah = tabel.parentElement;
        if (!wadah) return;
        if (!teramati.has(wadah)) { teramati.add(wadah); ro.observe(wadah); }
        if (!teramati.has(tabel)) { teramati.add(tabel); ro.observe(tabel); }
        const overflow = wadah.scrollWidth > wadah.clientWidth + 1;
        if (tabel.classList.contains("tabel-aksi-sticky")) {
          /* Aturan umum Zan (17 Des 2026): pokoknya kalau tabel
             meleber ke kanan, kolom Aksinya otomatis melayang
             menempel — semua datatable, bukan per menu. Tabel
             bersarang (rincian Permintaan/Aset di dalam sel)
             wadah scroll-nya leluhur terdekat yang overflow-x
             auto/scroll, bukan sel induknya; ukur overflow +
             sisa scroll dari wadah itu supaya panel melayangnya
             ikut menyala. */
          let wadahAksi: HTMLElement | null = wadah;
          while (wadahAksi && !bisaScrollDari(wadahAksi)) {
            wadahAksi = wadahAksi.parentElement;
          }
          wadahAksi = wadahAksi ?? wadah;
          if (!teramati.has(wadahAksi)) { teramati.add(wadahAksi); ro.observe(wadahAksi); }
          const overflowAksi = wadahAksi.scrollWidth > wadahAksi.clientWidth + 1;
          if (tabel.classList.contains("aksi-overflow") !== overflowAksi) {
            tabel.classList.toggle("aksi-overflow", overflowAksi);
          }
          daftarSinkron(sinkronAksi, wadahAksi, tabel);
          aturTempelAksi(tabel, wadahAksi);
          /* Status Permintaan nempel lagi bareng Aksi (Zan,
             17 Des 2026 17:43: "statusnya dibikin nempel lagi").
             Hanya tabel bertanda data-status-nempel (detail
             Permintaan); Status tabel lain tampil normal.
             Lebar Aksi jadi offset kanan Status. */
          const kepala = Array.from(tabel.tHead?.rows[0]?.cells ?? []);
          const idxStatus = kepala.findIndex((th) => /^status$/i.test((th.textContent ?? "").trim()));
          const adaStatus = tabel.hasAttribute("data-status-nempel")
            && idxStatus >= 0 && idxStatus < kepala.length - 1;
          tabel.classList.toggle("ada-kolom-status", adaStatus);
          if (!adaStatus) {
            tabel.querySelectorAll(".kolom-status").forEach((el) => el.classList.remove("kolom-status"));
          }
          if (adaStatus) {
            aturGaya(tabel, "--lebar-aksi", `${kepala[kepala.length - 1].offsetWidth}px`);
            kepala[idxStatus].classList.add("kolom-status");
            if (strukturBerubah) {
              tabel.querySelectorAll<HTMLTableRowElement>("tbody > tr").forEach((baris) => {
                const sel = Array.from(baris.cells).find((c) => c.cellIndex === idxStatus && !c.hasAttribute("colspan"));
                sel?.classList.add("kolom-status");
              });
            }
          }
        }
        /* Scrollbar horizontal dibuat jelas (Zan, 17 Des 2026:
           bukan tombol Geser, scrolling-nya yang diperjelas):
           kelas pada wadah overflow mengaktifkan scrollbar tebal
           kontras di theme.css; tabel yang muat tampil normal. */
        wadah.classList.toggle("tabel-overflow-scroll", overflow);
        /* Scrollbar yang sama juga tepat DI BAWAH judul kolom
           (Zan, 17 Des 2026: "scrollbar atas harusnya di bawah
           judul kolom, bukan di atasnya" + "langsung ngilang,
           harusnya stay"): overlay fixed menempel di shell (di
           luar pohon React tabel, jadi tidak terhapus re-render
           dan tetap tampil menetap selama tabel overflow),
           posisinya dihitung dari wadah + tinggi header tiap
           periksa (scroll/resize/mutasi), lebar isinya sama
           dengan lebar tabel, tersinkron dua arah. Ruang stripnya
           dicadangkan padding atas baris pertama (theme.css).
           Hanya tabel overflow; yang muat tidak dapat. Menu Aset
           dikecualikan (Zan, 17 Des 2026: "di menu Aset jangan ada
           scrollbar atas" — tabel utamanya bukan tabel Aksi-sticky,
           stripnya menutupi baris pertama; scrollbar bawah tetap).
           Tabel bersarang di dalam sel (rincian unit/permintaan)
           wadahnya bukan kontainer scroll, jadi tidak dapat overlay
           yang posisinya/sinkronnya salah. */
        const bisaScroll = bisaScrollDari(wadah);
        /* Tabel detail/rincian bersarang di dalam sel datatable;
           tabel utama wadahnya sendiri yang bisa scroll. */
        const bersarang = !bisaScroll;
        /* Isi kurang dari 5 baris: jangan ada scrollbar atas
           (Zan, 17 Des 2026); scrollbar bawah tetap bila overflow. */
        const jumlahBaris = tabel.tBodies[0]?.rows.length ?? 0;
        const barisCukup = jumlahBaris >= 5;
        const tanpaAtas = tabel.hasAttribute("data-tanpa-scrollbar-atas") || !barisCukup;
        /* Judul kolom menempel di bawah navbar HANYA untuk tabel
           detail/rincian berdata banyak (Zan, 17 Des 2026 16:20:
           "judul table yg paling atas jangan ikut2 an nempel juga,
           yg nempel cuman detail tabel aja" + "judul tabel detail
           nempel kalau datanya banyak saja; data sedikit tidak
           nempel"). Data banyak = >= 20 baris DAN tinggi tabel
           melebihi layar (scroll vertikalnya memang panjang).
           Judul tabel utama tidak pernah menempel. Salinannya
           dibuat sesudah loop, hanya satu yang tampil. */
        const dataBanyak = jumlahBaris >= 20
          && tabel.getBoundingClientRect().height > window.innerHeight;
        let wadahScrollHeader: HTMLElement | null = bisaScroll ? wadah : wadah.parentElement;
        while (wadahScrollHeader && !bisaScrollDari(wadahScrollHeader)) {
          wadahScrollHeader = wadahScrollHeader.parentElement;
        }
        wadahScrollHeader = wadahScrollHeader ?? wadah;
        const kotakHeader = tabel.tHead?.getBoundingClientRect();
        const kotakTabelHeader = tabel.getBoundingClientRect();
        const tinggiHeaderAwal = tabel.tHead?.offsetHeight ?? 0;
        const layakHeader = bersarang && dataBanyak && !!kotakHeader && tinggiHeaderAwal > 0
          && kotakTabelHeader.width > 0 && wadahScrollHeader.clientWidth > 0
          && !tabel.closest(".area-cetak") && !tabel.closest('[role="dialog"]')
          && kotakHeader.bottom <= atasTempel + 1
          && kotakTabelHeader.bottom > atasTempel + tinggiHeaderAwal + 40;
        const info: InfoHeader = {
          tabel, wadahScroll: wadahScrollHeader, layak: layakHeader,
          atasHeader: kotakHeader?.top ?? 0, scrollbarAtasEl: null, tutupEl: null,
        };
        infoHeader.push(info);
        let atas = scrollbarAtas.get(wadah) ?? null;
        tabel.classList.toggle("ada-scrollbar-atas", overflow && bisaScroll && !tanpaAtas);
        if (overflow && bisaScroll && !tanpaAtas && wadah.clientWidth > 0) {
          if (!atas) {
            atas = document.createElement("div");
            atas.className = "tabel-scrollbar-atas";
            atas.setAttribute("aria-hidden", "true");
            const isi = document.createElement("div");
            isi.className = "tabel-scrollbar-atas-isi";
            atas.appendChild(isi);
            (document.querySelector(".ga-shell") ?? document.body).appendChild(atas);
            scrollbarAtas.set(wadah, atas);
            wadahOverlay.add(wadah);
            atas.addEventListener("scroll", () => {
              if (Math.abs(wadah.scrollLeft - atas!.scrollLeft) > 0.5) {
                wadah.scrollLeft = atas!.scrollLeft;
              }
            }, { passive: true });
          }
          const isi = atas.firstElementChild as HTMLElement;
          const lebar = `${wadah.scrollWidth}px`;
          if (isi.style.width !== lebar) isi.style.width = lebar;
          const kotak = wadah.getBoundingClientRect();
          const tinggiHeader = tabel.tHead?.offsetHeight ?? 0;
          atas.style.left = `${kotak.left}px`;
          atas.style.top = `${layakHeader ? atasTempel + tinggiHeader : kotak.top + tinggiHeader}px`;
          info.scrollbarAtasEl = atas;
          daftarSinkron(sinkronScrollbar, wadah, atas);
          atas.style.width = `${wadah.clientWidth}px`;
          /* Judul tabel utama tidak menempel (Zan, 17 Des 2026):
             begitu judul aslinya lewat di atas navbar, scrollbar
             atasnya ikut hilang — jangan melayang menimpa judul/
             scrollbar tabel detail yang sedang menempel (itu "2
             scroll yg saling menimpa" di screenshot Zan). Scrollbar
             bawah native tetap stay. */
          const judulLewat = !!kotakHeader && kotakHeader.bottom <= atasTempel + 1;
          atas.style.display = kotak.bottom < 0 || kotak.top > window.innerHeight || judulLewat ? "none" : "";
          if (Math.abs(atas.scrollLeft - wadah.scrollLeft) > 0.5) {
            atas.scrollLeft = wadah.scrollLeft;
          }
          /* Scrollbar lewat DI BELAKANG kolom Aksi (Zan, 17 Des
             2026: "jangan nembus ke aksi gini, harus di belakangnya
             dibikin kedalaman"): overlay fixed z-20 tadinya
             mengecat trek/thumb oranye menembus area Aksi sticky.
             Penutup sewarna sel baris pertama + bayangan pemisah
             (memudar mengikuti --aksi-tempel, halus saat mentok
             kanan) duduk di lapisan atas scrollbar, jadi garisnya
             berhenti tertutup di belakang Aksi seperti ada
             kedalaman. */
          const kolomAksi = tabel.classList.contains("tabel-aksi-sticky")
            ? tabel.tHead?.rows[0]?.lastElementChild as HTMLElement | undefined
            : undefined;
          let tutup = tutupScrollbar.get(wadah) ?? null;
          if (kolomAksi) {
            if (!tutup) {
              tutup = document.createElement("div");
              tutup.className = "tabel-scrollbar-atas-tutup";
              tutup.setAttribute("aria-hidden", "true");
              (document.querySelector(".ga-shell") ?? document.body).appendChild(tutup);
              tutupScrollbar.set(wadah, tutup);
            }
            const lebarPanel = kolomAksi.offsetWidth + (tabel.classList.contains("ada-kolom-status")
              ? (tabel.tHead?.querySelector<HTMLElement>("th.kolom-status")?.offsetWidth ?? 0) : 0);
            tutup.style.left = `${kotak.left + wadah.clientWidth - lebarPanel}px`;
            tutup.style.top = `${layakHeader ? atasTempel + tinggiHeader : kotak.top + tinggiHeader}px`;
            info.tutupEl = tutup;
            daftarTutup(tabel, tutup);
            tutup.style.width = `${lebarPanel}px`;
            tutup.style.display = atas.style.display;
            tutup.style.setProperty("--aksi-tempel", tabel.style.getPropertyValue("--aksi-tempel") || "1");
            /* Cover tidak ikut hover baris pertama: scrollbar tidak
               boleh berpengaruh ke cover belakangnya (Zan, 17 Des
               2026 17:26) — warnanya tetap solid sewarna tetangga,
               tidak terbelah strip navy muda. */
          } else if (tutup) {
            tutup.remove();
            tutupScrollbar.delete(wadah);
          }
        } else if (atas) {
          atas.remove();
          scrollbarAtas.delete(wadah);
          tutupScrollbar.get(wadah)?.remove();
          tutupScrollbar.delete(wadah);
          wadahOverlay.delete(wadah);
        }
        /* Penutup scrollbar BAWAH di area kolom Aksi (Zan, 17 Des
           2026 17:20 screenshot: "nah dibagian bawahnya juga
           dibikin solid menutupi kolom aksi itu jadi navy nya
           disamakan sama bawahnya"). Scrollbar native bawah tadinya
           menembus selebar wadah termasuk di bawah panel Aksi, dan
           bayangan panel di strip itu belang dari navy di bawahnya.
           Penutup solid --aksi-baris (token yang sama dengan trek
           dan baris tetangga/bawahnya) selebar panel Aksi duduk di
           atas strip scrollbar bawah, bayangan kedalaman memudar
           mengikuti --aksi-tempel; mentok kanan menyatu. Berlaku
           walau tanpa scrollbar atas (<5 baris/menu Aset/rekap). */
        const kolomAksiBawah = tabel.classList.contains("tabel-aksi-sticky")
          ? tabel.tHead?.rows[0]?.lastElementChild as HTMLElement | undefined
          : undefined;
        let tutupBawah = tutupScrollbarBawah.get(wadah) ?? null;
        if (overflow && bisaScroll && kolomAksiBawah && wadah.clientWidth > 0) {
          if (!tutupBawah) {
            tutupBawah = document.createElement("div");
            tutupBawah.className = "tabel-scrollbar-atas-tutup tabel-scrollbar-bawah-tutup";
            tutupBawah.setAttribute("aria-hidden", "true");
            (document.querySelector(".ga-shell") ?? document.body).appendChild(tutupBawah);
            tutupScrollbarBawah.set(wadah, tutupBawah);
            wadahOverlay.add(wadah);
          }
          const kotakBawah = wadah.getBoundingClientRect();
          const lebarPanelBawah = kolomAksiBawah.offsetWidth;
          tutupBawah.style.left = `${kotakBawah.left + wadah.clientWidth - lebarPanelBawah}px`;
          /* Penutup mulai PERSIS di bawah tabel, tidak pernah naik
             menutupi baris terakhir (Zan, 17 Des 2026 17:33
             screenshot Kelola Pengguna: bawah tombol edit/Reset/
             Nonaktifkan/hapus kepotong strip ini). Rumus lama
             bottom-29 mengasumsikan padding bawah wadah 14px +
             scrollbar 15px; di perangkat Zan asumsinya meleset
             sehingga stripnya naik menimpa tombol baris terakhir.
             Sekarang tingginya diukur nyata dari bawah tabel ke
             bawah wadah (celah padding + strip scrollbar berapa
             pun tingginya), jadi tombol tampil penuh dan strip
             tetap solid sewarna bawahnya. */
          const atasTutupBawah = Math.ceil(kotakTabelHeader.bottom);
          tutupBawah.style.top = `${atasTutupBawah}px`;
          tutupBawah.style.height = `${Math.max(0, Math.ceil(kotakBawah.bottom) - atasTutupBawah)}px`;
          tutupBawah.style.width = `${lebarPanelBawah}px`;
          tutupBawah.style.display = kotakBawah.bottom < 0 || kotakBawah.top > window.innerHeight ? "none" : "";
          tutupBawah.style.setProperty("--aksi-tempel", tabel.style.getPropertyValue("--aksi-tempel") || "1");
          daftarTutup(tabel, tutupBawah);
        } else if (tutupBawah) {
          tutupBawah.remove();
          tutupScrollbarBawah.delete(wadah);
        }
        /* Tabel rincian yang dibuka DI DALAM datatable (Zan, 17 Des
           2026: "ketika dibuka table di dalam data table juga
           harusnya ada scrollbar" + "scrollbar tabel rincian atas
           bawah ya, sinkron" + "kecuali yang di bawah 5 baris"):
           induknya sel, bukan wadah scroll, jadi scrollbar native
           wadah luar ada jauh di bawah tabel utama dan tidak
           terlihat dari rincian. Rincian yang meleber dapat overlay
           scrollbar sendiri yang stay: BAWAH selalu, ATAS tepat di
           bawah judul kolomnya hanya bila isi >= 5 baris (dan menu
           Aset tetap tanpa atas). Keduanya tersinkron dua arah
           dengan wadah scroll luar, lebar terlihatnya selebar wadah,
           panel Aksi melayang + mentok kanan menyatu tetap dari
           aturan umum di atas, scrollbar lewat di belakang Aksi. */
        let wadahRincian: HTMLElement | null = null;
        if (bersarang) {
          wadahRincian = wadah.parentElement;
          while (wadahRincian && !bisaScrollDari(wadahRincian)) {
            wadahRincian = wadahRincian.parentElement;
          }
        }
        const overflowRincian = !!wadahRincian
          && wadahRincian.scrollWidth > wadahRincian.clientWidth + 1
          && tabel.getBoundingClientRect().width > wadahRincian.clientWidth - 24;
        const buatOverlayRincian = (peta: WeakMap<Element, HTMLElement>) => {
          let el = peta.get(tabel) ?? null;
          if (!el) {
            el = document.createElement("div");
            el.className = "tabel-scrollbar-atas tabel-scrollbar-rincian";
            el.setAttribute("aria-hidden", "true");
            const isi = document.createElement("div");
            isi.className = "tabel-scrollbar-atas-isi";
            el.appendChild(isi);
            (document.querySelector(".ga-shell") ?? document.body).appendChild(el);
            peta.set(tabel, el);
            tabelRincianOverlay.add(tabel);
            const wadahScroll = wadahRincian!;
            el.addEventListener("scroll", () => {
              if (Math.abs(wadahScroll.scrollLeft - el!.scrollLeft) > 0.5) {
                wadahScroll.scrollLeft = el!.scrollLeft;
              }
            }, { passive: true });
          }
          return el;
        };
        const hapusOverlayRincian = (peta: WeakMap<Element, HTMLElement>) => {
          peta.get(tabel)?.remove();
          peta.delete(tabel);
        };
        if (overflowRincian && wadahRincian && wadahRincian.clientWidth > 0) {
          const kotakWadah = wadahRincian.getBoundingClientRect();
          const kotakTabel = tabel.getBoundingClientRect();
          const terlihat = kotakTabel.bottom > 0 && kotakTabel.top < window.innerHeight;
          /* Section scrollbar detail di DALAM detailnya, bukan di
             luar (Zan, 17 Des 2026 18:10: "section scrollbar
             harusnya di dalam detailnya bukan di luar jadi kayak
             ketimpa" + navy mudanya terlalu muda dibanding cover).
             Strip lama selebar wadah luar mulai di tepi wadah,
             menjorok keluar kartu/sel detail di sisi kiri sehingga
             band navy muda --aksi-header terlihat menimpa latar
             luar dan terasa lebih muda dari cover header detail.
             Sekarang strip mulai persis di inset kiri tabel detail
             dan berakhir rata panel Status+Aksi di kanan; tokennya
             tetap --aksi-header persis cover header detail. Lebar
             isi dikurangi inset yang sama supaya scrollLeft maksimum
             strip = wadah luar (thumb mentok kanan tetap pas). */
          const insetTabel = Math.max(0, kotakTabel.left - kotakWadah.left + wadahRincian.scrollLeft);
          /* Inset kanan detail sama seperti kiri (sel induk px-3):
             strip/penutup berakhir rata tepi kanan detail, tidak
             offside keluar selebar wadah luar (Zan, 17 Des 2026
             18:15 pinggir kanan AKSI navy muda offside). Isi strip
             dikurangi kedua inset supaya scrollLeft maksimum strip
             tetap sama dengan wadah luar. */
          const insetKanan = Math.max(12, wadahRincian.scrollWidth - insetTabel - tabel.offsetWidth);
          const aturOverlay = (el: HTMLElement, atasPx: number) => {
            daftarSinkron(sinkronScrollbar, wadahRincian!, el);
            const isi = el.firstElementChild as HTMLElement;
            const lebar = `${Math.max(0, wadahRincian!.scrollWidth - insetTabel - insetKanan)}px`;
            if (isi.style.width !== lebar) isi.style.width = lebar;
            el.style.left = `${kotakWadah.left + insetTabel}px`;
            el.style.top = `${atasPx}px`;
            el.style.width = `${Math.max(0, wadahRincian!.clientWidth - insetTabel - insetKanan)}px`;
            el.style.display = terlihat ? "" : "none";
            if (Math.abs(el.scrollLeft - wadahRincian!.scrollLeft) > 0.5) {
              el.scrollLeft = wadahRincian!.scrollLeft;
            }
          };
          /* Bawah: selalu, PERSIS di bawah rincian, tidak pernah
             naik menimpa baris/tombol terakhir (Zan, 17 Des 2026
             17:37 screenshot Permintaan: stripnya masih ngaco
             menimpa bawah baris Materai + tombol edit/hapus).
             Rumus lama (bawah tabel dikurangi 15) menaruh strip DI
             DALAM bawah tabel mengandalkan padding cadangan baris
             terakhir; kotakTabel diukur sebelum kelas cadangan
             ditambah, jadi saat tabel memanjang stripnya tertinggal
             di posisi lama menimpa tombol — beda dengan tabel
             utama yang penutupnya sudah dipindah ke bawah tabel
             (17:33 Kelola Pengguna). Sekarang strip di bawah tabel
             sepenuhnya dan ruangnya dicadangkan margin bawah tabel
             (theme.css), yang tidak mengubah rect tabel, jadi
             posisinya benar sejak frame pertama. */
          tabel.classList.add("ada-scrollbar-bawah");
          /* Strip bawah rincian SEKARANG DI ALUR DOKUMEN, bukan
             overlay fixed (Zan, 17 Des 2026 17:43 screenshot
             Penjepit Pita: tombol masih kepotong strip walau
             overlay fixed sudah di bawah tabel + margin cadangan
             dan bundle live terverifikasi versi itu; QA headless
             tidak menangkap kondisi perangkat Windows-nya).
             Overlay fixed bergantung posisi viewport yang dihitung
             ulang per frame — di perangkat Zan stripnya tetap
             menimpa baris terakhir. Strip di alur sesudah tabel
             secara fisik tidak bisa menimpa baris/tombol: ruangnya
             sendiri di bawah tabel, ikut gulir vertikal halaman,
             sticky kiri supaya tetap terlihat saat wadah luar
             digeser horizontal, tersinkron dua arah. */
          let bungkusBawah = scrollbarRincianBawah.get(tabel) ?? null;
          if (!bungkusBawah || !bungkusBawah.isConnected) {
            bungkusBawah = document.createElement("div");
            bungkusBawah.className = "tabel-scrollbar-rincian-bawah-wrap";
            bungkusBawah.setAttribute("aria-hidden", "true");
            const strip = document.createElement("div");
            strip.className = "tabel-scrollbar-atas tabel-scrollbar-rincian-flow";
            const isiStrip = document.createElement("div");
            isiStrip.className = "tabel-scrollbar-atas-isi";
            strip.appendChild(isiStrip);
            const tutupFlow = document.createElement("div");
            tutupFlow.className = "tabel-scrollbar-rincian-bawah-tutup-flow";
            bungkusBawah.appendChild(strip);
            bungkusBawah.appendChild(tutupFlow);
            tabel.after(bungkusBawah);
            scrollbarRincianBawah.set(tabel, bungkusBawah);
            tabelRincianOverlay.add(tabel);
            const wadahScrollBawah = wadahRincian;
            strip.addEventListener("scroll", () => {
              if (Math.abs(wadahScrollBawah.scrollLeft - strip.scrollLeft) > 0.5) {
                wadahScrollBawah.scrollLeft = strip.scrollLeft;
              }
            }, { passive: true });
          }
          if (bungkusBawah.previousElementSibling !== tabel) tabel.after(bungkusBawah);
          const stripBawah = bungkusBawah.firstElementChild as HTMLElement;
          const tutupFlowEl = bungkusBawah.lastElementChild as HTMLElement;
          daftarSinkron(sinkronScrollbar, wadahRincian, stripBawah);
          const isiBawah = stripBawah.firstElementChild as HTMLElement;
          const lebarIsiBawah = `${Math.max(0, wadahRincian.scrollWidth - insetTabel - insetKanan)}px`;
          if (isiBawah.style.width !== lebarIsiBawah) isiBawah.style.width = lebarIsiBawah;
          /* Strip bawah juga di dalam detail: mulai di inset kiri
             tabel (posisi alaminya sesudah tabel, tanpa margin
             negatif keluar kartu), sticky pada inset yang sama
             saat wadah luar digeser, lebar sampai tepi kanan panel
             Status+Aksi. */
          bungkusBawah.style.width = `${Math.max(0, wadahRincian.clientWidth - insetTabel - insetKanan)}px`;
          bungkusBawah.style.marginLeft = "0px";
          bungkusBawah.style.left = `${insetTabel}px`;
          if (Math.abs(stripBawah.scrollLeft - wadahRincian.scrollLeft) > 0.5) {
            stripBawah.scrollLeft = wadahRincian.scrollLeft;
          }
          /* Penutup solid di area panel Status+Aksi, sewarna navy
             bawahnya, di dalam strip alur (bukan fixed). */
          const kolomAksiRincianBawah = tabel.classList.contains("tabel-aksi-sticky")
            ? tabel.tHead?.rows[0]?.lastElementChild as HTMLElement | undefined
            : undefined;
          if (kolomAksiRincianBawah) {
            const lebarPanelRincianBawah = kolomAksiRincianBawah.offsetWidth
              + (tabel.classList.contains("ada-kolom-status")
                ? (tabel.tHead?.querySelector<HTMLElement>("th.kolom-status")?.offsetWidth ?? 0) : 0);
            tutupFlowEl.style.width = `${lebarPanelRincianBawah}px`;
            tutupFlowEl.style.display = "";
            tutupFlowEl.style.setProperty("--aksi-tempel", tabel.style.getPropertyValue("--aksi-tempel") || "1");
            daftarTutup(tabel, tutupFlowEl);
          } else {
            tutupFlowEl.style.display = "none";
          }
          /* Overlay fixed lama (bila sisa dari versi sebelumnya
             di sesi yang sama) dibuang. */
          hapusOverlayRincian(tutupRincianBawah);
          /* Atas: di bawah judul kolom, hanya isi >= 5 baris. */
          if (!tanpaAtas) {
            tabel.classList.add("ada-scrollbar-atas");
            const atasRincian = buatOverlayRincian(scrollbarRincianAtas);
            const bawahHeader = layakHeader ? atasTempel + tinggiHeaderAwal
              : tabel.tHead?.getBoundingClientRect().bottom ?? kotakTabel.top;
            aturOverlay(atasRincian, bawahHeader);
            info.scrollbarAtasEl = atasRincian;
            const kolomAksi = tabel.classList.contains("tabel-aksi-sticky")
              ? tabel.tHead?.rows[0]?.lastElementChild as HTMLElement | undefined
              : undefined;
            let tutup = tutupRincian.get(tabel) ?? null;
            if (kolomAksi) {
              if (!tutup) {
                tutup = document.createElement("div");
                tutup.className = "tabel-scrollbar-atas-tutup tabel-scrollbar-rincian-tutup";
                tutup.setAttribute("aria-hidden", "true");
                (document.querySelector(".ga-shell") ?? document.body).appendChild(tutup);
                tutupRincian.set(tabel, tutup);
              }
              const lebarPanel = kolomAksi.offsetWidth + (tabel.classList.contains("ada-kolom-status")
                ? (tabel.tHead?.querySelector<HTMLElement>("th.kolom-status")?.offsetWidth ?? 0) : 0);
              tutup.style.left = `${kotakWadah.left + wadahRincian.clientWidth - insetKanan - lebarPanel}px`;
              tutup.style.top = `${bawahHeader}px`;
              info.tutupEl = tutup;
              daftarTutup(tabel, tutup);
              tutup.style.width = `${lebarPanel}px`;
              tutup.style.display = atasRincian.style.display;
              tutup.style.setProperty("--aksi-tempel", tabel.style.getPropertyValue("--aksi-tempel") || "1");
            } else if (tutup) {
              tutup.remove();
              tutupRincian.delete(tabel);
            }
          } else {
            hapusOverlayRincian(scrollbarRincianAtas);
            hapusOverlayRincian(tutupRincian);
          }
        } else if (bersarang) {
          tabel.classList.remove("ada-scrollbar-bawah");
          hapusOverlayRincian(scrollbarRincianAtas);
          hapusOverlayRincian(scrollbarRincianBawah);
          hapusOverlayRincian(tutupRincian);
          hapusOverlayRincian(tutupRincianBawah);
        }
      });
      /* Salinan judul kolom menempel di bawah navbar: hanya satu
         yang tampil (yang judul aslinya paling akhir lewat, mis.
         rincian di dalam tabel induk), scrollbar atas tabel lain
         yang judulnya juga lewat disembunyikan supaya tidak
         bertumpuk. Klik judul salinan diteruskan ke tombol urut
         aslinya. */
      const pemenang = infoHeader.filter((i) => i.layak)
        .sort((a, b) => b.atasHeader - a.atasHeader)[0] ?? null;
      infoHeader.forEach((info) => {
        const { tabel, wadahScroll } = info;
        let overlay = headerTempel.get(tabel) ?? null;
        if (info !== pemenang) {
          if (overlay) overlay.style.display = "none";
          /* Saat judul detail menempel, hanya SATU scrollbar atas
             yang boleh tampil: punya detail itu, tepat di bawah
             judul tempelnya. Scrollbar atas tabel lain (utama/
             detail lain) disembunyikan supaya tidak ada 2 scroll
             saling menimpa (Zan, 17 Des 2026). */
          if (pemenang) {
            if (info.scrollbarAtasEl) info.scrollbarAtasEl.style.display = "none";
            if (info.tutupEl) info.tutupEl.style.display = "none";
          }
          return;
        }
        if (!overlay) {
          overlay = document.createElement("div");
          overlay.className = "tabel-header-tempel";
          overlay.setAttribute("aria-hidden", "true");
          const isiOverlay = document.createElement("div");
          isiOverlay.className = "tabel-header-tempel-isi";
          const salinan = document.createElement("table");
          isiOverlay.appendChild(salinan);
          overlay.appendChild(isiOverlay);
          (document.querySelector(".ga-shell") ?? document.body).appendChild(overlay);
          headerTempel.set(tabel, overlay);
          tabelHeaderTempel.add(tabel);
          overlay.addEventListener("click", (e) => {
            const th = (e.target as HTMLElement).closest("th");
            if (!th) return;
            const idx = Array.from(th.parentElement?.children ?? []).indexOf(th);
            tabel.tHead?.rows[0]?.cells[idx]?.querySelector("button")?.click();
          });
        }
        const salinan = overlay.querySelector("table") as HTMLTableElement;
        const tanda = tabel.tHead?.innerHTML ?? "";
        const tandaBaru = salinan.dataset.tanda !== tanda;
        if (tandaBaru) {
          salinan.dataset.tanda = tanda;
          salinan.innerHTML = "";
          if (tabel.tHead) salinan.appendChild(tabel.tHead.cloneNode(true));
          salinan.querySelectorAll("button").forEach((b) => b.setAttribute("tabindex", "-1"));
        }
        if (salinan.className !== tabel.className) salinan.className = tabel.className;
        aturGaya(salinan, "--aksi-tempel", tabel.style.getPropertyValue("--aksi-tempel") || "0");
        aturGaya(salinan, "--lebar-aksi", tabel.style.getPropertyValue("--lebar-aksi") || "0px");
        const kotakWadah = wadahScroll.getBoundingClientRect();
        const kotakTabel = tabel.getBoundingClientRect();
        const tinggiHeader = tabel.tHead?.offsetHeight ?? 0;
        /* Overlay judul tempel selebar detailnya saja, bukan selebar
           wadah luar (Zan, 17 Des 2026 18:15 pinggir kanan AKSI
           navy muda offside keluar): latar navy overlay lama
           menjorok melewati inset kiri-kanan detail (sel induk
           px-3). Sekarang overlay mulai di inset kiri dan berakhir
           rata tepi kanan detail; salinan di left 0 di dalam
           bungkus selebar tabel detail, panel STATUS/AKSI sticky
           right: 0 di dalamnya (theme.css) rata tepi overlay =
           rata panel bodi. ScrollLeft maksimum overlay tetap sama
           dengan wadah luar karena lebar isi dan viewport sama-sama
           dikurangi kedua inset. */
        const geserAwal = Math.max(12, kotakTabel.left - kotakWadah.left + wadahScroll.scrollLeft);
        const insetKananHeader = Math.max(12, wadahScroll.scrollWidth - geserAwal - tabel.offsetWidth);
        aturGaya(overlay, "left", `${kotakWadah.left + geserAwal}px`);
        aturGaya(overlay, "top", `${atasTempel}px`);
        aturGaya(overlay, "width", `${Math.max(0, wadahScroll.clientWidth - geserAwal - insetKananHeader)}px`);
        aturGaya(overlay, "height", `${tinggiHeader}px`);
        if (overlay.style.display !== "") overlay.style.display = "";
        aturGaya(salinan, "width", `${tabel.offsetWidth}px`);
        /* Salinan diam di left 0 di dalam bungkus selebar tabel
           detail; sinkron horizontalnya lewat overlay.scrollLeft
           (Zan, 17 Des 2026 17:56: STATUS/AKSI judul tempel
           geter-geter saat scroll kanan sesudah judul detail
           nempel). Cara lama menulis left salinan tiap event
           scroll + periksa() penuh tiap frame (terukur long
           task ratusan ms: semua tabel dihitung ulang, layout
           thrash) membuat salinan tertinggal dari panel bodi
           yang digerakkan compositor lalu menyusul melompat.
           Sekarang overlay adalah scrollport asli: STATUS/AKSI
           sticky di dalamnya stay native seperti panel bodi,
           dan scroll horizontal tidak lagi memicu periksa(). */
        aturGaya(salinan, "left", "0px");
        const isiOverlayEl = overlay.firstElementChild as HTMLElement;
        aturGaya(isiOverlayEl, "width", `${Math.max(0, wadahScroll.scrollWidth - geserAwal - insetKananHeader)}px`);
        if (Math.abs(overlay.scrollLeft - wadahScroll.scrollLeft) > 0.01) {
          overlay.scrollLeft = wadahScroll.scrollLeft;
        }
        tempelAktif = { tabel, wadahScroll, salinan, overlay, geserAwal };
        /* Lebar kolom salinan disamakan ulang tiap periksa, ditulis
           hanya bila benar-benar berubah (Zan, 17 Des 2026 17:52
           video: scroll bawah judul detail nempel, pas scroll ke
           kanan STATUS sama AKSI bergeser/terpotong, harusnya
           stay). Penyebabnya: lebar kolom salinan dulu hanya
           diukur bila judul berubah atau lebar tabel berubah,
           padahal tabel detail w-full lebar totalnya tetap
           sementara pembagian kolomnya berubah (isi/tombol Aksi
           grup lain lebih lebar, font/scrollbar berubah) — salinan
           STATUS/AKSI jadi lebih sempit dari panel bodi yang stay
           menempel kanan, batas panelnya bergeser ke kiri.
           Membaca offsetWidth judul asli di sini aman: periksa()
           sudah membaca rect tabel/wadah, dan handler scroll
           langsung (saatScroll) tidak ikut mengukur, jadi geseran
           horizontal tetap sinkron pada frame yang sama. */
        const thAsli = Array.from(tabel.tHead?.rows[0]?.cells ?? []);
        const lebarKolom = thAsli.map((th) => th.offsetWidth);
        const kunciLebar = lebarKolom.join(",");
        if (tandaBaru || salinan.dataset.lebarKolom !== kunciLebar) {
          salinan.dataset.lebarKolom = kunciLebar;
          const thSalinan = Array.from(salinan.tHead?.rows[0]?.cells ?? []);
          thSalinan.forEach((th, i) => {
            const lebar = lebarKolom[i] ?? 0;
            th.style.width = `${lebar}px`;
            th.style.minWidth = `${lebar}px`;
            th.style.maxWidth = `${lebar}px`;
          });
        }
      });
      if (!pemenang) tempelAktif = null;
    }
    function jadwalkan() {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(periksa);
    }
    mo = new MutationObserver(() => { strukturBerubah = true; jadwalkan(); });
    mo.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", jadwalkan);
    /* Scroll wadah tabel tidak bubble; tangkap di fase capture.
       Sinkronisasi judul tempel/scrollbar overlay/panel Aksi
       dilakukan LANGSUNG di sini, sebelum paint frame ini, supaya
       nama kolom tidak tertinggal satu frame dari isi tabelnya
       (bug Zan 17 Des 2026 17:03). periksa() penuh tetap jalan
       lewat rAF untuk posisi overlay dan perubahan struktur. */
    const saatScroll = (e: Event) => {
      const target = e.target;
      if (target instanceof HTMLElement) {
        sinkronAksi.get(target)?.forEach((tabel) => {
          if (tabel.isConnected) aturTempelAksi(tabel, target);
        });
        if (tempelAktif && tempelAktif.wadahScroll === target && tempelAktif.salinan.isConnected) {
          if (Math.abs(tempelAktif.overlay.scrollLeft - target.scrollLeft) > 0.01) {
            tempelAktif.overlay.scrollLeft = target.scrollLeft;
          }
          aturGaya(tempelAktif.salinan, "--aksi-tempel",
            tempelAktif.tabel.style.getPropertyValue("--aksi-tempel") || "0");
          if (tempelAktif.tabel.classList.contains("aksi-mentok")
            !== tempelAktif.salinan.classList.contains("aksi-mentok")) {
            tempelAktif.salinan.classList.toggle("aksi-mentok",
              tempelAktif.tabel.classList.contains("aksi-mentok"));
          }
        }
        sinkronScrollbar.get(target)?.forEach((el) => {
          if (el.isConnected && Math.abs(el.scrollLeft - target.scrollLeft) > 0.5) {
            el.scrollLeft = target.scrollLeft;
          }
        });
        /* Scroll horizontal wadah/overlay: sinkron di atas sudah
           cukup pada frame yang sama. periksa() penuh (semua
           tabel, rect + gaya + overlay) TIDAK dijalankan tiap
           frame scroll horizontal — itulah yang membuat judul
           tempel STATUS/AKSI geter di perangkat Zan (17 Des
           2026 17:56, data ~30 baris, scroll bawah judul nempel
           lalu scroll kanan): main thread sibuk periksa,
           salinan tertinggal dari panel bodi compositor lalu
           menyusul melompat. periksa tetap jalan untuk scroll
           vertikal (dokumen / scrollTop elemen berubah),
           resize, dan mutasi struktur. */
        if (scrollTopTerakhir.get(target) !== target.scrollTop) {
          scrollTopTerakhir.set(target, target.scrollTop);
          jadwalkan();
        }
        return;
      }
      jadwalkan();
    };
    document.addEventListener("scroll", saatScroll, { capture: true, passive: true });
    jadwalkan();
    return () => {
      cancelAnimationFrame(raf); mo.disconnect(); ro.disconnect();
      document.querySelectorAll(".tabel-scrollbar-atas, .tabel-scrollbar-atas-tutup, .tabel-header-tempel").forEach((el) => el.remove());
      window.removeEventListener("resize", jadwalkan);
      document.removeEventListener("scroll", saatScroll, { capture: true });
    };
  }, []);
}
import {
ArrowDown,
ArrowUp,
ArrowUpDown,
ChevronDown,
Menu,
QrCode,
Boxes,
Building2,
Camera,
Car,
Database,
Download,
FileDown,
Filter,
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
X,
Warehouse,
Package,
ArrowLeftRight,
CalendarDays,
CalendarRange,
ShoppingCart,
FileSpreadsheet,
Eye,
Users,
History,
User,
Sun,
Moon
} from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import { api, type ApiResponse } from "./api";
import logoPtr from "./assets/logo-ptr.png";
import logoPtrEmas from "./assets/logo-ptr-emas.png";
import { buatPdfLabel, buatPdfLabelBanyak, type HalamanLabel } from "./label-pdf";
import { PETA_REFRAKSI_LENSA } from "./lensaRefraksi";
import type { Actions } from "../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();

function sesiToken(): string {
  return localStorage.getItem("ptr-token") ?? "";
}

/* Epoch sesi: penanda unik per login, dipakai sebagai bagian kunci
   query React Query (["data", epoch], ["pengguna", epoch]). Token di
   localStorage hanya penanda "cookie-session" yang sama untuk semua
   akun (token asli di cookie HttpOnly), jadi kunci query tidak bisa
   memakai token/nama (nama pun tidak unik). Tanpa epoch, cache data
   admin sempat ter-render sekilas setelah login wakil di browser yang
   sama (temuan verifikasi live 11 Des 2026) — dengan epoch, data
   pengguna sebelumnya berada di kunci lain dan tidak pernah tampil
   untuk pengguna baru, termasuk bila fetch lama baru selesai belakangan. */
function sesiEpoch(): string {
  return localStorage.getItem("ptr-sesi-epoch") ?? "";
}

function epochBaru(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/* Sesi idle timeout (Zan, 11 Des 2026 14:54 WIB): akun yang lebih dari
   20 menit tidak dipakai logout sendiri — semua peran. Client mencatat
   aktivitas (klik/ketik/sentuh/scroll/gerak mouse), menampilkan
   peringatan 1 menit sebelum batas dengan tombol "Tetap masuk", lalu
   logout + purge cache seperti logout manual. Aktivitas juga di-ping
   ke server (sentuhSesi, ter-throttle) supaya last_seen_at server ikut
   segar saat pengguna aktif mengisi form tanpa request API lain;
   server tetap penegak akhir (sesi idle >20 menit ditolak di
   requireSession), jadi timer client yang dimatikan tidak membuka
   sesi lebih lama. Override localStorage ptr-idle-timeout-ms hanya
   boleh MEMPERPENDEK batas (untuk QA headless), tidak pernah
   memperpanjang melewati 20 menit. */
const SESI_IDLE_MAKS_MS = 20 * 60 * 1000;
const PESAN_SESI_IDLE =
  "Sesi berakhir karena tidak ada aktivitas selama lebih dari 20 menit. Silakan masuk lagi.";

function sesiIdleMaksMs(): number {
  const uji = Number(localStorage.getItem("ptr-idle-timeout-ms"));
  return uji > 0 && uji < SESI_IDLE_MAKS_MS ? uji : SESI_IDLE_MAKS_MS;
}

/* Action sentuhSesi belum ada di tipe Actions versi Muse; di deploy
   proxy API meneruskannya ke serverless function apa adanya. */
const apiSesi = api as unknown as {
  sentuhSesi: (args: { token: string }) => Promise<unknown>;
};

type Data = ApiResponse<typeof api, "getData">;
type Asset = Data["assets"][number];
type Kendaraan = Data["kendaraan"][number];
type Servis = Data["servis"][number];
type Master = Data["masters"][number];
type Category = Master["category"];
type View = "dashboard" | "aset" | "dashboard-kendaraan" | "kendaraan" | "monitoring-service" | "kartu-service" | "tambah" | "master" | "stok-barang" | "stok-transaksi" | "stok-permintaan" | "stok-summary-bulanan" | "stok-summary-mingguan" | "stok-pengadaan" | "kelola-pengguna" | "riwayat-perubahan" | "profil";

/* ---------------- Manajemen Stok: tipe data ----------------
   Divisi modul Stok (file Excel HRGA): UFS, KINO GT, KINO MT, FFI,
   Head Office, Unilever. Bentuk tipe ini mengikuti apa yang dikembalikan
   getData (mapStok* di server); data baru diisi dari sana. */
type StokGudang = { id: number; kode: string; nama: string; lokasi: string | null; penanggungJawab: string | null; keterangan: string | null };
type StokBarang = { id: number; kodeBarang: string; jenisBarang: string | null; namaBarang: string; satuan: string | null; hargaSatuan: number | null; stokAwal: number; stokMinimum: number; keterangan: string | null };
type StokTransaksi = { id: number; tanggal: string; jenis: "MASUK" | "KELUAR"; barangId: number | null; namaBarang: string; noNota: string | null; jumlah: number; satuan: string | null; hargaSatuan: number | null; total: number | null; supplier: string | null; gudangId: number | null; divisi: string | null; dicatatOleh: string | null; permintaanId: number | null; keterangan: string | null };
type Permintaan = { id: number; tanggal: string; divisi: string; pemohon: string | null; diajukanOleh: string | null; userId: number | null; grupId: string | null; pengadaanId: number | null; statusSebelumGabung: "DIAJUKAN" | "DISETUJUI" | null; barangId: number | null; namaBarang: string; spesifikasi: string | null; jumlah: number | null; satuan: string | null; hargaSatuan: number | null; total: number | null; status: "MENUNGGU ANALISA" | "DIAJUKAN" | "DISETUJUI" | "DITOLAK" | "DALAM PENGADAAN" };
type PengadaanItem = { id: number; barangId: number | null; namaBarang: string; merkSpesifikasi: string | null; satuan: string | null; qty: number; qtyDiterima: number; sisaBelumDiterima: number; hargaSatuan: number | null; keterangan: string | null };
type PenerimaanPengadaan = { id: number | string; pengadaanItemId: number; namaBarang: string; qty: number; tanggal: string; oleh: string | null; catatan: string | null };
type StatusPenerimaan = "BELUM_DITERIMA" | "SEBAGIAN" | "LENGKAP";
type Pengadaan = { id: number; tanggalPengajuan: string; periodeKebutuhan: string; divisi: string; pemohon: string; status: "DIAJUKAN" | "DISETUJUI" | "DITOLAK"; keterangan: string | null; items: PengadaanItem[]; subtotal: number; grandTotal: number; fotoTtdUrl: string | null; verifikasiFoto: "MENUNGGU" | "VALID" | "TIDAK_VALID" | null; alasanVerifikasi: string | null; statusPenerimaan: StatusPenerimaan; penerimaan: PenerimaanPengadaan[] };
/* Pengguna Sistem Manajemen GA (Kelola Pengguna, Zan 11 Des 2026):
   SUPER_ADMIN = Super Admin (Zan — akses penuh + kelola akun semua
   peran); OWNER = Pak Yudha (sejak 12 Des 2026 haknya SAMA seperti
   Super Admin, bedanya hanya label); ADMIN = HRGA (akses
   penuh, kelola pengguna hanya untuk Wakil Divisi); WAKIL_DIVISI =
   wakil satu divisi (hanya Permintaan Divisi milik divisinya; divisi
   kosong = akun daftar sendiri yang belum diaktifkan Super Admin). */
type Peran = "SUPER_ADMIN" | "OWNER" | "ADMIN" | "WAKIL_DIVISI";
type Pengguna = { id: number; nama: string; email: string; role: Peran; divisi: string | null; aktif: boolean; dibuat: string;
  /* Status online + terakhir aktif (Zan, 12 Des 2026): server hanya
     mengirim field ini ke Super Admin/Owner; peran lain tidak. */
  last_seen_at?: string | null; online?: boolean };
/* Divisi modul Stok — Title Case (sama persis dengan DIVISI_STOK di API
   dan check constraint migrasi 202612110001). JANGAN tulis KINO GT /
   KINO MT capslock: data permintaan di DB sudah Title Case ("Kino GT")
   sejak migrasi 0006, jadi label capslock membuat rekap selalu 0 dan
   create wakil Kino GT/MT ditolak server. */
const DIVISI_STOK = ["UFS", "Kino GT", "Kino MT", "FFI", "Head Office", "Unilever"];
const SATUAN_STOK = ["Pcs", "Box", "Rim", "Pak", "Botol", "Buku", "Lembar", "Sachet", "Strip", "Roll", "Lusin", "Pouch", "Set", "Dus", "Slong"];

/* Jenis barang stok + prefix kode (Zan, 11 Des 2026): kode baru
   PREFIX-001.. per jenis, di-generate server saat tambah barang. */
const JENIS_BARANG: { kode: string; nama: string }[] = [
  { kode: "ATK", nama: "Alat Tulis Kantor" },
  { kode: "AKB", nama: "Alat Kebersihan" },
  { kode: "OBT", nama: "Obat & P3K" },
  { kode: "ELK", nama: "Elektronik & Komputer" },
  { kode: "KMN", nama: "Kemasan & Plastik" },
  { kode: "AUL", nama: "Alat Umum & Lainnya" },
];
const labelJenis = (kode: string | null | undefined) => {
  const j = JENIS_BARANG.find((x) => x.kode === kode);
  return j ? `${j.kode} — ${j.nama}` : (kode ?? "—");
};
/* Tampilan tabel/kartu: singkatan saja (Zan, 17 Des 2026). */
const kodeJenis = (kode: string | null | undefined) => kode ?? "—";

const CATEGORY_LABEL: Record<Category, string> = {
  jenis: "Jenis",
  nama_aset: "Nama Aset",
  divisi: "Divisi",
  lokasi: "Lokasi",
  ruangan: "Ruangan",
  pengguna: "Pengguna",
};

const KONDISI = ["Baik", "Rusak Ringan", "Rusak Berat", "Dalam Perbaikan"];
const STATUS = ["DI LOKASI", "DIPINJAM", "DALAM PERBAIKAN", "TERJUAL", "DIHAPUSKAN"];
const GRUP_DEFAULT = "General Affair";

/* Kolom Daftar Aset yang bisa diurutkan (klik header tabel di desktop,
   pilihan urutan di HP — urutan yang sama berlaku untuk kartu HP). */
type SortKey =
  | "kode" | "nama" | "spesifikasi" | "jenis" | "divisi" | "ruangan" | "pengguna"
  | "hargaBeli" | "hargaPasar" | "tanggalMasuk" | "tahunPerolehan" | "keterangan" | "status";

const SORT_COLUMNS: Array<{ key: SortKey; label: string }> = [
  { key: "kode", label: "Kode" },
  { key: "nama", label: "Nama" },
  { key: "spesifikasi", label: "Spesifikasi" },
  { key: "jenis", label: "Jenis" },
  { key: "divisi", label: "Divisi" },
  { key: "ruangan", label: "Ruangan" },
  { key: "pengguna", label: "Pengguna" },
  { key: "hargaBeli", label: "Harga Beli" },
  { key: "hargaPasar", label: "Harga Pasar" },
  { key: "tanggalMasuk", label: "Tanggal Masuk" },
  { key: "tahunPerolehan", label: "Tahun Perolehan" },
  { key: "keterangan", label: "Keterangan" },
  { key: "status", label: "Status" },
];

function nilaiUrut(a: Asset, key: SortKey): string | number | null {
  switch (key) {
    case "kode": return a.kode;
    case "nama": return a.nama;
    case "spesifikasi": return a.spesifikasi;
    case "jenis": return a.jenis;
    case "divisi": return a.divisi;
    case "ruangan": return a.ruangan;
    case "pengguna": return a.pengguna;
    case "hargaBeli": return a.hargaBeli;
    case "hargaPasar": return a.hargaPasar;
    case "tanggalMasuk": return a.tanggalMasuk;
    case "tahunPerolehan": return a.tahunPerolehan;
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

/* Pengelompokan Daftar Aset per item (Zan, 10 Des 2026): unit-unit yang
   identik tampil sebagai SATU baris grup dengan QTY-nya; klik grup →
   daftar unit-unitnya (tiap unit tetap berkode sendiri). Kunci: nama +
   jenis + spesifikasi + harga beli + harga pasar + divisi + lokasi +
   ruangan. Sengaja TIDAK masuk kunci: pengguna & tanggal masuk (unit
   dari batch/pengguna berbeda tetap segrup — terlihat di daftar unit),
   keterangan & status (diringkas di baris grup). Baris grup menampilkan
   HARGA TOTAL (satuan × QTY); tiap unit menampilkan harga satuannya. */
function kunciGrup(a: Asset): string {
  return JSON.stringify([
    a.nama,
    a.jenis,
    a.spesifikasi ?? "",
    a.hargaBeli,
    a.hargaPasar ?? null,
    a.divisi,
    a.lokasi ?? "",
    a.ruangan ?? "",
  ]);
}

interface GrupAset {
  kunci: string;
  units: Asset[];
}

function kelompokkanAset(daftar: Asset[]): GrupAset[] {
  const map = new Map<string, Asset[]>();
  for (const a of daftar) {
    const k = kunciGrup(a);
    const arr = map.get(k);
    if (arr) arr.push(a);
    else map.set(k, [a]);
  }
  return [...map.values()].map((units) => ({ kunci: kunciGrup(units[0]), units }));
}

/* Ringkasan nilai di baris grup: bila seragam, tampilkan nilai itu
   (dipakai Badge); bila campur, tampilkan hitungan per nilai,
   mis. "249 Baik · 1 Rusak". */
function ringkasanNilai(units: Asset[], ambil: (a: Asset) => string): { seragam: string | null; teks: string } {
  const hitung = new Map<string, number>();
  for (const u of units) hitung.set(ambil(u), (hitung.get(ambil(u)) ?? 0) + 1);
  if (hitung.size === 1) return { seragam: units[0] ? ambil(units[0]) : null, teks: "" };
  const judul = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
  return { seragam: null, teks: [...hitung.entries()].map(([k, v]) => `${v} ${judul(k)}`).join(" · ") };
}

/* Pagination Daftar Aset: default 10 grup per halaman (bisa diubah
   10/25/50/100 lewat pemilih di bar pagination, Zan 10 Des 2026). */
const PER_HALAMAN = 10;

/* Opsi dropdown filter yang saling menyesuaikan (cascading, Zan 10 Des
   2026): nilai unik sebuah dimensi di antara baris yang cocok dengan
   pencarian + semua filter AKTIF KECUALI dimensi itu sendiri — jadi opsi
   yang tampil hanya yang masih ada datanya, bukan semua pilihan. */
function opsiFilter<T>(baris: T[], ambil: (r: T) => string | number | null | undefined): string[] {
  const set = new Set<string>();
  for (const r of baris) {
    const v = ambil(r);
    if (v == null || v === "") continue;
    set.add(String(v));
  }
  return [...set].sort((a, b) => a.localeCompare(b, "id", { numeric: true }));
}

/* Jumlah baris per halaman (Zan, 10 Des 2026): semua tabel data bisa
   menampilkan sampai 100 baris per halaman, default tetap 10. */
const OPSI_BARIS_PER_HALAMAN = [10, 25, 50, 100] as const;

/* Bar pagination + pemilih jumlah baris — dipakai semua tabel data
   (Daftar Aset, Data Kendaraan, Monitoring Service, Kartu Service).
   Mengubah jumlah baris kembali ke halaman 1 (ditangani pemanggil
   lewat onPerHalaman). */
function BarPaginasi({
  ringkasan,
  label,
  halamanAktif,
  totalHalaman,
  perHalaman,
  onHalaman,
  onPerHalaman,
  opsiBaris = OPSI_BARIS_PER_HALAMAN,
}: {
  ringkasan: ReactNode;
  label: string;
  halamanAktif: number;
  totalHalaman: number;
  perHalaman: number;
  onHalaman: (n: number) => void;
  onPerHalaman: (n: number) => void;
  opsiBaris?: readonly number[];
}) {
  return (
    <div className="mt-4 flex flex-col gap-3 border-t border-[var(--border)] pt-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm font-semibold text-[var(--dim)]" role="status">
        {ringkasan}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
          Tampilkan
          <select
            aria-label={`Jumlah ${label} per halaman`}
            value={perHalaman}
            onChange={(e) => onPerHalaman(Number(e.target.value))}
            className={`${inputCls} mt-0 w-auto py-2`}
          >
            {opsiBaris.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
          baris
        </label>
        <nav aria-label={`Pagination ${label}`} className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onHalaman(Math.max(1, halamanAktif - 1))}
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
                onClick={() => onHalaman(n)}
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
            onClick={() => onHalaman(Math.min(totalHalaman, halamanAktif + 1))}
            disabled={halamanAktif >= totalHalaman}
            aria-label="Halaman berikutnya"
            className={`rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-bold text-[var(--text)] disabled:opacity-40 ${btnOutline}`}
          >
            Berikutnya ›
          </button>
        </nav>
      </div>
    </div>
  );
}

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

/* Logo PTR sebagai SVG "listrik" gaya NHC — desain yang DISETUJUI Zan,
   9 Des 2026, 23:37 WIB (~/workspace/ptr-logo-design/index.html):
   inti garis PUTIH MURNI #ffffff, glow ORANYE #f59000 (falloff #b05010
   -> #603010), garis DOUBLE (glow ~4.5px + inti ~1.7px), jagged lewat
   filter feTurbulence + feDisplacementMap STATIS (scale 3 — bentuk
   pintu stabil, TIDAK goyang; scale dinaikkan dari 2.2 pada 10 Des
   2026 supaya tiap ganti seed menggeser tepi cukup jauh dan tidak
   ada interval yang tampak diam — data terukur NHC). Animasi
   jitter/flicker TERUS-MENERUS:
   seed turbulence diacak tiap interval acak 150-350 ms (garis digambar ulang, layout
   tetap), opasitas inti/petir/glow berfluktuasi acak dengan sesekali
   frame redup (kedip listrik), 8 garis retak tipis muncul-hilang acak.
   TANPA denyut lambat, tanpa pola X,
   tanpa blob glow/halo, tanpa percik di luar logo, tanpa merah/kuning/
   biru. PENGGANTI ALIR (Zan, 9 Des 2026, 23:50 WIB: "yg muter itu bak
   serabut benang benang sutra ... plek ketiplekin"): segmen arus
   tunggal 9ed0f6e TIDAK TERLIHAT bergerak (warnanya sama dengan garis
   dasar) — diganti SERABUT BENANG SUTRA (lapis-sutra di bawah): 5
   filamen SANGAT TIPIS (0.35-0.5px) putih terang yang MELILIT outline
   pintu dan fase gelombangnya BERJALAN TERUS (rAF) sehingga benang
   tampak berputar/mengelilingi pintu — jelas beda dari garis dasar
   (lebih tipis, offset dari garis, bergerak). RAMBUT NENEK (Zan,
   10 Des 2026, 00:16 WIB): offset BUKAN lagi satu sinusoid teratur
   (hasilnya zigzag rapi seperti tali digulung) — melainkan gabungan
   4 harmonik tak berkelipatan + amplop gumpal bernapas + jambul
   Gaussian yang menjuntai keluar kontur, jadi kesannya pintu
   diselimuti kabut serat halus yang mengembang kayak awan kapas
   gula. Batasan Zan 23:46 + 23:53 WIB: tetap RAPI (jangan ramijud),
   jangan PERIH DI MATA (glow tipis terkontrol, tidak menyilaukan —
   keluhan "terlalu silau" dulu), harus terlihat MANTEP.
   (marching squares + Douglas-Peucker): kontur luar + dalam pintu,
   kait bawah, dan 4 jendela. Dipakai hanya di halaman login. */
const PINTU_LUAR = "M56.6 38.0 L172.6 38.0 L173.0 205.0 L156.0 205.1 L145.0 202.2 L132.6 194.0 L126.4 186.0 L128.0 183.6 L145.0 190.6 L153.0 191.3 L154.9 190.0 L155.0 119.3 L139.0 118.2 L74.7 119.0 L75.1 204.0 L56.0 204.5 L56.4 39.0 Z";
const PINTU_DALAM = "M119.2 40.0 L171.3 41.0 L171.6 198.0 L170.0 203.3 L149.0 201.1 L139.0 196.2 L131.7 189.0 L147.0 193.1 L157.1 192.0 L157.6 117.0 L118.0 115.0 L117.0 47.0 L117.2 41.0 L119.0 40.0 Z";
const JENDELA_KANAN_ATAS = "M130.4 54.0 L159.0 53.2 L159.9 70.0 L131.0 70.9 L130.2 55.0 Z";
const JENDELA_KANAN_BAWAH = "M132.5 85.0 L159.0 85.1 L159.7 102.0 L131.0 102.5 L130.0 87.0 L132.0 85.0 Z";
const JENDELA_KIRI_ATAS = "M74.8 56.0 L99.0 55.6 L99.4 68.0 L75.0 68.6 L74.6 57.0 Z";
const JENDELA_KIRI_BAWAH = "M75.8 87.0 L99.0 87.4 L99.2 100.0 L75.0 100.0 L75.0 87.2 Z";
const KONTOUR = [PINTU_LUAR, PINTU_DALAM, JENDELA_KANAN_ATAS, JENDELA_KANAN_BAWAH, JENDELA_KIRI_ATAS, JENDELA_KIRI_BAWAH];
/* Filamen PETIR tidak beraturan — digenerate programatik dari kontur
   trace (gen-petir.mjs): 1 pasang filamen per kontur yang mengikuti
   garis kontur dengan random walk tegak-lurus (seeded, deterministik):
   panjang segmen bervariasi, sudut bervariasi, sesekali lonjakan dan
   cabang — seperti sambaran petir asli. SENGAJA BUKAN anyaman zigzag
   yang teratur: 2 zigzag yang saling melilit membentuk deretan huruf X
   yang berulang (koreksi Zan 9 Des 2026, 23:17 WIB: "listrik woyy
   bukan tipe x"). Filamen ke-2 dibias ke satu sisi supaya persilangan
   antar-filamen jarang dan tidak beraturan. */
const PETIR = [
  "M56.6 38.0 L62.9 39.1 L68.8 38.1 L77.5 38.9 L86.3 38.1 L93.4 38.2 L101.9 37.8 L108.6 36.5 L117.6 37.1 L126.5 36.9 L132.0 37.0 L138.3 37.2 L147.1 36.9 L153.6 37.9 L159.3 38.3 L168.1 38.7 L173.5 42.5 L174.2 48.2 L173.9 54.8 L174.3 60.4 L173.9 66.8 L173.2 73.1 L173.9 81.6 L174.1 88.9 L174.5 96.9 L174.6 105.9 L173.8 111.6 L173.7 118.8 L174.4 126.5 L174.6 135.0 L173.6 143.6 L173.3 148.7 L172.5 157.6 L173.0 165.2 L172.2 171.4 L171.4 179.9 L171.1 186.7 L168.9 194.0 L169.6 200.4 L172.3 201.6 L165.3 203.2 L160.2 203.0 L152.1 202.2 L145.6 200.9 L139.9 198.4 L132.7 194.6 L128.2 187.5 L128.6 184.1 L132.7 186.0 L139.9 188.5 L145.4 191.4 L152.0 190.3 L154.7 185.2 L155.6 179.7 L155.0 172.8 L155.3 166.0 L154.5 157.4 L153.9 149.4 L154.7 140.6 L154.5 134.7 L155.3 126.3 L155.1 119.7 L149.3 118.9 L140.6 118.9 L132.2 119.4 L125.5 119.2 L118.9 118.4 L113.1 118.1 L107.6 117.7 L100.6 118.0 L94.5 118.5 L89.3 116.1 L80.5 116.5 L74.7 116.4 L72.1 124.3 L72.5 129.8 L72.9 137.4 L72.8 143.4 L73.9 150.5 L73.5 159.1 L71.7 165.6 L71.5 171.2 L72.2 177.9 L73.1 185.8 L74.2 192.9 L74.4 201.2 L69.1 203.1 L61.7 203.4 L56.5 204.3 L56.0 197.7 L55.6 189.3 L53.2 182.1 L54.4 176.6 L55.1 170.5 L55.5 162.9 L56.4 157.2 L57.0 149.1 L55.2 142.2 L56.3 133.8 L56.6 126.1 L58.2 118.1 L57.0 110.8 L55.4 101.9 L56.0 93.0 L55.7 87.5 L56.0 82.0 L55.5 73.6 L55.6 67.4 L55.1 59.4 L55.3 54.0 L56.1 48.1 L55.5 40.8 Z",
  "M56.6 38.6 L65.5 38.5 L73.9 37.8 L82.6 39.1 L89.6 38.2 L98.4 38.5 L106.3 39.1 L112.6 39.6 L118.4 38.8 L127.1 38.8 L132.9 39.8 L138.2 38.7 L145.7 38.8 L154.5 39.4 L160.1 41.3 L168.6 40.8 L169.9 42.1 L170.7 48.2 L169.0 55.4 L169.6 62.8 L167.7 68.0 L167.2 73.6 L168.0 81.9 L168.1 88.9 L169.6 94.6 L169.5 101.7 L170.5 108.3 L170.0 115.7 L169.1 122.6 L170.5 130.5 L170.3 139.4 L170.2 145.0 L171.5 152.6 L170.7 161.4 L169.5 169.2 L170.6 175.2 L171.4 181.8 L172.3 187.3 L171.4 194.7 L172.3 200.1 L171.2 204.5 L166.1 204.2 L159.2 203.7 L151.6 202.3 L145.1 200.2 L139.9 197.6 L136.1 194.2 L132.3 188.5 L129.9 184.9 L132.5 188.2 L137.8 189.8 L142.9 191.1 L150.7 193.2 L157.1 187.8 L157.0 180.6 L157.4 173.6 L157.0 166.8 L156.3 160.6 L157.1 155.4 L156.2 149.1 L156.2 144.0 L157.1 137.7 L157.0 128.7 L156.3 122.5 L151.2 117.2 L142.7 115.5 L136.1 115.4 L130.7 115.8 L124.8 116.8 L119.1 117.0 L111.2 117.2 L103.5 117.1 L96.8 117.3 L88.0 117.2 L80.5 118.8 L74.7 119.3 L74.7 127.8 L74.6 135.1 L74.4 143.8 L75.3 150.7 L75.2 158.2 L75.2 163.4 L74.4 170.6 L74.3 176.8 L73.6 184.8 L72.8 192.3 L73.2 200.1 L73.9 202.1 L65.4 202.2 L57.0 202.1 L59.0 197.2 L58.6 188.8 L58.0 182.3 L57.8 173.5 L57.8 166.1 L59.5 159.1 L59.3 152.3 L59.8 145.1 L57.8 138.1 L58.4 131.1 L57.5 123.9 L57.1 118.4 L57.6 111.6 L57.5 103.1 L57.9 95.6 L58.5 88.2 L57.5 81.9 L58.2 73.6 L57.5 66.7 L58.2 60.5 L57.8 53.1 L58.2 45.1 Z",
  "M119.2 40.4 L124.7 40.1 L133.5 40.0 L140.7 40.5 L145.9 40.6 L151.3 43.2 L159.5 42.4 L164.7 43.1 L169.5 43.0 L169.7 51.1 L169.2 57.8 L171.7 65.7 L171.9 74.0 L171.1 81.2 L172.5 89.2 L171.7 96.8 L172.4 103.0 L171.3 110.4 L172.1 119.1 L171.8 127.4 L172.2 133.1 L172.9 138.3 L173.2 144.2 L172.4 151.4 L171.8 158.3 L172.0 167.1 L172.6 172.4 L171.9 179.2 L171.2 187.2 L171.6 195.4 L170.2 200.8 L162.4 200.9 L154.6 201.3 L147.8 199.7 L141.3 196.5 L135.5 193.0 L133.1 188.6 L140.1 191.5 L148.5 192.2 L155.3 191.5 L156.1 186.5 L156.7 178.7 L156.1 170.6 L156.3 162.9 L156.2 156.1 L155.6 147.4 L155.3 141.9 L155.8 136.5 L156.9 128.2 L156.3 119.6 L151.9 118.6 L146.1 117.9 L137.9 116.6 L130.7 116.7 L122.6 116.0 L117.8 112.3 L118.1 104.3 L117.8 96.5 L117.2 91.0 L116.7 82.2 L116.1 74.7 L116.1 67.4 L117.1 59.1 L116.5 53.6 L115.8 44.6 Z",
  "M119.1 43.0 L125.8 43.3 L132.2 43.7 L137.3 42.7 L146.3 42.0 L154.5 41.9 L162.9 42.8 L168.9 43.4 L169.6 45.0 L170.0 53.9 L170.9 60.8 L170.9 66.3 L170.6 71.6 L171.5 77.2 L172.0 86.1 L172.1 92.2 L170.8 100.3 L170.7 108.4 L170.4 116.5 L170.0 123.0 L169.4 129.8 L169.7 138.7 L169.6 146.3 L169.9 155.0 L169.9 161.7 L169.8 168.9 L170.7 177.6 L171.2 184.7 L170.6 192.2 L172.1 201.3 L164.2 203.0 L158.8 202.5 L152.5 202.1 L145.1 198.1 L138.4 195.1 L134.8 190.3 L136.7 190.7 L141.6 192.0 L147.5 194.0 L155.9 192.4 L157.4 186.4 L157.0 178.2 L156.5 172.2 L156.7 164.2 L156.3 156.1 L156.8 148.1 L156.4 141.4 L157.6 136.3 L158.1 128.2 L157.5 120.4 L155.8 117.1 L147.8 116.0 L142.2 115.5 L135.8 115.8 L130.2 114.6 L122.9 112.2 L121.5 113.1 L120.3 105.3 L119.4 96.3 L119.2 91.3 L119.3 82.6 L118.9 74.1 L118.6 67.5 L118.3 62.3 L118.1 54.9 L118.2 48.9 L118.3 41.2 Z",
  "M130.4 54.2 L137.7 53.6 L144.2 53.3 L150.8 53.1 L159.4 53.6 L159.4 60.1 L159.9 65.6 L157.5 70.0 L148.9 69.3 L143.7 70.1 L138.4 69.8 L131.6 70.2 L131.3 61.3 Z",
  "M130.4 54.5 L139.0 54.6 L145.0 55.0 L153.2 54.1 L158.4 55.1 L158.4 61.5 L158.7 67.9 L154.5 69.2 L148.2 69.2 L141.0 69.3 L133.5 69.4 L131.8 68.1 L131.7 62.0 L131.3 54.6 Z",
  "M132.5 85.9 L140.7 86.6 L148.2 86.5 L156.5 85.9 L157.8 88.8 L158.7 94.6 L158.7 101.9 L153.3 101.1 L145.0 101.3 L138.5 101.6 L130.9 102.1 L130.1 95.5 L130.1 88.7 Z",
  "M132.5 86.2 L137.9 85.7 L145.6 86.0 L152.9 86.1 L158.9 88.0 L159.2 93.3 L159.5 99.5 L155.2 101.9 L148.7 101.4 L142.6 101.0 L136.3 101.5 L131.8 101.9 L131.6 94.3 L131.1 88.8 Z",
  "M74.8 55.1 L82.5 54.9 L89.5 54.6 L94.8 55.2 L99.0 58.1 L99.1 67.0 L93.1 68.5 L84.8 69.0 L76.0 69.1 L75.6 64.3 L75.2 57.7 Z",
  "M74.8 56.8 L81.9 56.7 L89.6 56.1 L96.0 56.1 L98.1 60.4 L98.4 67.0 L90.3 67.8 L82.0 67.8 L76.6 68.3 L75.1 65.0 L75.0 60.0 Z",
  "M75.8 86.4 L80.9 86.2 L87.6 86.0 L95.7 86.6 L99.0 89.6 L99.4 95.5 L98.3 100.1 L92.2 100.5 L84.9 99.9 L76.0 99.9 L75.6 94.3 Z",
  "M75.8 87.5 L83.5 87.2 L90.5 87.3 L97.8 87.4 L98.9 92.0 L99.2 97.7 L94.0 99.9 L85.8 99.7 L77.1 99.7 L75.4 94.6 L75.3 88.0 Z",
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

/* 8 garis retak tipis yang muncul-hilang acak di dalam area logo
   (bagian dari desain yang disetujui). */
const RETAK = [
  "M88 44 L96 52 L92 60 L100 66",
  "M150 120 L158 128 L154 136 L162 142",
  "M60 150 L68 156 L64 164 L72 170",
  "M140 60 L146 68 L142 76",
  "M110 180 L116 186 L112 194 L120 198",
  "M170 90 L176 96 L172 104",
  "M70 100 L78 106 L74 114",
  "M130 200 L136 194 L132 188",
];

/* --- Serabut benang sutra ala RAMBUT NENEK (pengganti lapis-alir,
   9 Des 2026; dirombak 10 Des 2026) ---
   Rambut nenek = gula dipintal jadi serat super halus, lembut,
   berbulu, digumpal jadi awan kapas gula yang ringan dan mengembang.
   Maka filamen TIDAK LAGI satu sinusoid teratur (hasilnya zigzag
   rapi seperti tali digulung) — offset tiap titik sekarang gabungan:
   - 4 harmonik sinus dengan lambda TIDAK berkelipatan (4-53 satuan)
     + kecepatan/phase beda: lilitan tidak pernah berulang teratur;
   - amplop "gumpal" (puff): 12 simpul acak di sekeliling kontur yang
     diinterpolasi melingkar + bernapas pelan (periode 5-9 dtk) — ada
     bagian yang mengembang seperti awan, ada yang merapat;
   - jambul "menjuntai" (stray): beberapa tonjolan Gaussian di posisi
     acak yang menjulur keluar kontur dan melayang pelan — helai yang
     lepas dari gumpalan, seperti serat kapas gula yang menjuntai.
   Semua komponen MELINGKAR (kontinu di seam) dan fasenya berjalan
   terus via rAF sehingga gumpalan tampak berputar/mengelilingi
   pintu. Serat LEBIH TIPIS (0.35-0.5px) dan lebih banyak (5 filamen)
   supaya kesannya kabut serat halus, bukan pita. Glow SUTRA
   dilembutkan lagi (1px/0.25 + 2px/0.15) — lembut kayak kapas,
   tidak silau. RNG seeded (mulberry32) supaya bentuknya
   deterministik di tiap load, hanya fasenya yang berjalan. */
type SutraSample = { points: Array<{ x: number; y: number; nx: number; ny: number; s: number }>; total: number; step: number };

function sampleKontur(d: string, step = 2.5): SutraSample {
  const toks = d.match(/[MLZ]|-?\d+\.?\d*/g) || [];
  const pts: Array<[number, number]> = [];
  let i = 0;
  while (i < toks.length) {
    const t = toks[i++];
    if (t === "M" || t === "L") pts.push([parseFloat(toks[i++]), parseFloat(toks[i++])]);
  }
  const closed = [...pts, pts[0]];
  const segs: Array<{ x1: number; y1: number; x2: number; y2: number; len: number; start: number }> = [];
  let total = 0;
  for (let k = 0; k < closed.length - 1; k++) {
    const [x1, y1] = closed[k];
    const [x2, y2] = closed[k + 1];
    const len = Math.hypot(x2 - x1, y2 - y1);
    segs.push({ x1, y1, x2, y2, len, start: total });
    total += len;
  }
  const n = Math.max(8, Math.round(total / step));
  const actualStep = total / n;
  const raw: Array<{ x: number; y: number; s: number }> = [];
  for (let k = 0; k < n; k++) {
    const s = k * actualStep;
    let seg = segs[segs.length - 1];
    for (const sg of segs) {
      if (s >= sg.start && s <= sg.start + sg.len) { seg = sg; break; }
    }
    const t = seg.len === 0 ? 0 : (s - seg.start) / seg.len;
    raw.push({ x: seg.x1 + (seg.x2 - seg.x1) * t, y: seg.y1 + (seg.y2 - seg.y1) * t, s });
  }
  const smoothNormals = (arr: Array<[number, number]>) =>
    arr.map((v, idx) => {
      const a = arr[(idx - 1 + n) % n];
      const b = arr[(idx + 1) % n];
      const x = v[0] + a[0] + b[0];
      const y = v[1] + a[1] + b[1];
      const l = Math.hypot(x, y) || 1;
      return [x / l, y / l] as [number, number];
    });
  let normals = smoothNormals(
    raw.map((p, idx) => {
      const a = raw[(idx - 1 + n) % n];
      const b = raw[(idx + 1) % n];
      let tx = b.x - a.x;
      let ty = b.y - a.y;
      const l = Math.hypot(tx, ty) || 1;
      return [-ty / l, tx / l] as [number, number];
    })
  );
  normals = smoothNormals(normals);
  return {
    points: raw.map((p, idx) => ({ ...p, nx: normals[idx][0], ny: normals[idx][1] })),
    total,
    step: actualStep,
  };
}

/* RNG seeded kecil (deterministik per load — bentuk serat stabil,
   hanya fase yang berjalan). */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type SutraHarmonic = { amp: number; lambda: number; period: number; phase: number };
/* Jambul menjuntai: tonjolan Gaussian di posisi s0 (melingkar), lebar
   width, amplitudo amp (positif = keluar kontur, negatif = ke dalam),
   pusatnya melayang pelan (drift satuan/dtk) + bernapas (period). */
type SutraBump = { s0: number; width: number; amp: number; drift: number; period: number; phase: number };
type SutraConfig = {
  sample: SutraSample;
  stroke: string;
  width: number;
  opacity: number;
  harmonics: SutraHarmonic[];
  puffKnots: number[];
  puffPhase: number[];
  puffPeriod: number[];
  bumps: SutraBump[];
};

function makeSutraConfig(
  sample: SutraSample,
  opts: {
    seed: number;
    stroke: string;
    width: number;
    opacity: number;
    harmonics: Array<{ amp: number; lambda: number; period: number }>;
    bumpCount: number;
  },
): SutraConfig {
  const rng = mulberry32(opts.seed);
  const total = sample.total;
  /* Lambda disesuaikan supaya keliling kontur = kelipatan bulat
     lambda (lilitan nyambung mulus di seam). */
  const harmonics: SutraHarmonic[] = opts.harmonics.map((h) => ({
    amp: h.amp,
    lambda: total / Math.max(1, Math.round(total / h.lambda)),
    period: h.period,
    phase: rng() * Math.PI * 2,
  }));
  const nKnots = 12;
  const puffKnots = Array.from({ length: nKnots }, () => 0.6 + rng() * 0.7);
  const puffPhase = Array.from({ length: nKnots }, () => rng() * Math.PI * 2);
  const puffPeriod = Array.from({ length: nKnots }, () => 5 + rng() * 4);
  const bumps: SutraBump[] = Array.from({ length: opts.bumpCount }, () => ({
    s0: rng() * total,
    width: 3 + rng() * 6,
    amp: (1.5 + rng() * 2) * (rng() < 0.75 ? 1 : -1),
    drift: (rng() - 0.5) * 4,
    period: 3 + rng() * 4,
    phase: rng() * Math.PI * 2,
  }));
  return { sample, stroke: opts.stroke, width: opts.width, opacity: opts.opacity, harmonics, puffKnots, puffPhase, puffPeriod, bumps };
}

/* Jarak melingkar terpendek di sepanjang kontur (untuk tonjolan). */
function circDist(a: number, b: number, total: number): number {
  let d = (a - b) % total;
  if (d < 0) d += total;
  return Math.min(d, total - d);
}

/* Offset tegak lurus kontur di posisi s (satuan) pada waktu t (detik):
   amplop gumpal * jumlah harmonik + tonjolan menjuntai. */
function sutraOffset(cfg: SutraConfig, total: number, s: number, t: number): number {
  /* Amplop gumpal: interpolasi kosinus melingkar antar simpul acak,
     tiap simpul bernapas pelan dengan phase/periode sendiri. */
  const n = cfg.puffKnots.length;
  const u = (s / total) * n;
  const i0 = Math.floor(u) % n;
  const i1 = (i0 + 1) % n;
  const f = u - Math.floor(u);
  const w = (1 - Math.cos(f * Math.PI)) / 2;
  const knot = (k: number) => cfg.puffKnots[k] * (1 + 0.16 * Math.sin((2 * Math.PI * t) / cfg.puffPeriod[k] + cfg.puffPhase[k]));
  const puff = knot(i0) * (1 - w) + knot(i1) * w;
  let off = puff * cfg.harmonics.reduce((acc, h) => acc + h.amp * Math.sin((2 * Math.PI * s) / h.lambda + h.phase + (2 * Math.PI * t) / h.period), 0);
  for (const b of cfg.bumps) {
    const center = (((b.s0 + b.drift * t) % total) + total) % total;
    const breathe = 0.7 + 0.3 * Math.sin((2 * Math.PI * t) / b.period + b.phase);
    const d = circDist(s, center, total) / b.width;
    off += b.amp * breathe * Math.exp(-d * d);
  }
  return off;
}

function buildSutraPath(sample: SutraSample, cfg: SutraConfig, t: number): string {
  const { points, total } = sample;
  const coords = points.map((p) => {
    const off = sutraOffset(cfg, total, p.s, t);
    return [p.x + p.nx * off, p.y + p.ny * off] as [number, number];
  });
  // Titik seam (s = total) = titik awal — lilitan nyambung mulus.
  coords.push(coords[0]);
  let d = "M" + coords[0][0].toFixed(1) + " " + coords[0][1].toFixed(1);
  for (let k = 1; k < coords.length; k++) d += " L" + coords[k][0].toFixed(1) + " " + coords[k][1].toFixed(1);
  return d + " Z";
}

/* Sample kontur sekali di load module (bukan per render). */
const SUTRA_LUAR = sampleKontur(PINTU_LUAR);
const SUTRA_DALAM = sampleKontur(PINTU_DALAM);
/* Konfigurasi 5 filamen rambut nenek: LEBIH TIPIS (0.35-0.5px),
   lambda/amplitudo/periode/phase BERBEDA + amplop gumpal dan jambul
   menjuntai sendiri-sendiri (seed beda) — persilangan tidak
   beraturan, tidak membentuk pola X, kesannya kabut serat halus
   yang mengembang, bukan pita yang dililit. */
const SUTRA_CONFIG: SutraConfig[] = [
  /* A — filamen utama, kontur luar, putih. */
  makeSutraConfig(SUTRA_LUAR, {
    seed: 11, stroke: "#ffffff", width: 0.5, opacity: 0.9, bumpCount: 5,
    harmonics: [
      { amp: 1.6, lambda: 23, period: 2.2 },
      { amp: 1.0, lambda: 11, period: 3.4 },
      { amp: 0.7, lambda: 41, period: 5.1 },
      { amp: 0.35, lambda: 5, period: 1.7 },
    ],
  }),
  /* B — kontur luar, krem pucat, lebih tipis. */
  makeSutraConfig(SUTRA_LUAR, {
    seed: 29, stroke: "#fff0e3", width: 0.4, opacity: 0.7, bumpCount: 4,
    harmonics: [
      { amp: 1.1, lambda: 17, period: 3.1 },
      { amp: 0.8, lambda: 29, period: 2.5 },
      { amp: 0.5, lambda: 7, period: 4.3 },
      { amp: 0.3, lambda: 4, period: 1.9 },
    ],
  }),
  /* C — kontur dalam, putih. */
  makeSutraConfig(SUTRA_DALAM, {
    seed: 47, stroke: "#ffffff", width: 0.45, opacity: 0.85, bumpCount: 4,
    harmonics: [
      { amp: 1.3, lambda: 19, period: 2.8 },
      { amp: 0.9, lambda: 13, period: 3.9 },
      { amp: 0.6, lambda: 37, period: 4.7 },
      { amp: 0.3, lambda: 5, period: 2.1 },
    ],
  }),
  /* D — helai luar paling halus, amplitudo besar: kabut yang
     mengembang di sekeliling pintu. */
  makeSutraConfig(SUTRA_LUAR, {
    seed: 83, stroke: "#ffffff", width: 0.35, opacity: 0.55, bumpCount: 6,
    harmonics: [
      { amp: 2.4, lambda: 31, period: 4.6 },
      { amp: 1.2, lambda: 13, period: 2.9 },
      { amp: 0.6, lambda: 53, period: 6.2 },
      { amp: 0.3, lambda: 6, period: 2.4 },
    ],
  }),
  /* E — kontur dalam, krem, paling redup. */
  makeSutraConfig(SUTRA_DALAM, {
    seed: 131, stroke: "#ffe9d6", width: 0.35, opacity: 0.6, bumpCount: 3,
    harmonics: [
      { amp: 1.8, lambda: 27, period: 3.7 },
      { amp: 1.0, lambda: 9, period: 2.3 },
      { amp: 0.5, lambda: 43, period: 5.8 },
      { amp: 0.3, lambda: 4, period: 1.6 },
    ],
  }),
];

function LogoListrik({ className = "" }: { className?: string }) {
  const turbRef = useRef<SVGFETurbulenceElement | null>(null);
  const glowRef = useRef<SVGGElement | null>(null);
  const intiRef = useRef<SVGGElement | null>(null);
  const petirRef = useRef<SVGGElement | null>(null);
  const retakRefs = useRef<Array<SVGPathElement | null>>([]);
  const sutraRefs = useRef<Array<SVGPathElement | null>>([]);

  useEffect(() => {
    /* Jitter/flicker listrik gaya NHC (desain yang disetujui): seed
       turbulence diacak tiap interval ACAK 150-350 ms — tepi jagged
       garis digambar ulang, bentuk pintu tetap. Opasitas inti/petir/
       glow berfluktuasi acak, sesekali ada frame redup (kedip
       listrik). Retak muncul-hilang acak. Tulis langsung ke DOM
       (tanpa re-render React). Berhenti kalau pengguna minta
       reduced motion — logo tampil statis. */
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    /* Jitter/flicker ORGANIK ala NHC (Zan, 10 Des 2026, 00:03 WIB +
       koreksi 00:05 WIB dari DATA TERUKUR NHC: ~16% area logo
       berubah nyata tiap ~1,3 dtk, SEMUA interval >10%, TIDAK ADA
       jeda tenang, tidak ada siklus berulang) — BUKAN metronom 90 ms
       dan TANPA jeda tenang / tanpa burst-lalu-tenang: tiap
       pergantian seed dijadwalkan ulang dengan interval ACAK 150-350
       ms yang berubah tiap kali, dan BESAR perubahannya bervariasi
       tiap pengacakan (kadang redup tipis 0.7-0.9, kadang dalam
       0.3-0.55) tapi TIDAK PERNAH diam. Tiap lapis (inti/petir/glow)
       berfluktuasi sendiri-sendiri — tidak sinkron satu sama lain. */
    let timerJitter = 0;
    const tick = () => {
      turbRef.current?.setAttribute("seed", String(Math.floor(rnd(1, 100))));
      const r = Math.random();
      const dip = r < 0.2 ? rnd(0.3, 0.55) : r < 0.5 ? rnd(0.7, 0.9) : 1;
      if (intiRef.current) intiRef.current.style.opacity = (rnd(0.82, 1) * dip).toFixed(2);
      if (petirRef.current) petirRef.current.style.opacity = (rnd(0.7, 1) * dip).toFixed(2);
      if (glowRef.current) glowRef.current.style.opacity = (rnd(0.55, 0.95) * dip).toFixed(2);
      retakRefs.current.forEach((el) => {
        if (el) el.style.opacity = Math.random() < 0.15 ? rnd(0.5, 1).toFixed(2) : "0";
      });
      timerJitter = window.setTimeout(tick, rnd(150, 350));
    };
    tick();
    /* Benang sutra: fase lilitan berjalan terus (rAF, 60fps) — benang
       tampak berputar mengelilingi pintu. Tulis langsung ke DOM
       (tanpa re-render React). AMAN DARI RE-RENDER React: prop `d`
       di JSX selalu path fase awal (t = 0, konstan) sehingga React
       tidak pernah menulis ulang atribut `d` saat re-render — update
       DOM via setAttribute di sini bertahan. PENGAMAN rAF MACET
       (10 Des 2026 — live d967c81 tampak diam: rAF berhenti total
       kalau tab background / throttled, dan guard reduced-motion di
       atas mematikan SEMUA animasi sekaligus): interval watchdog
       tiap 250 ms — kalau rAF tidak tick >500 ms, fase tetap
       dimajukan dari wall-clock, jadi benang TIDAK PERNAH tampak
       diam di kondisi normal. Guard reduced-motion sendiri sudah
       benar (matchMedia "(prefers-reduced-motion: reduce)" —
       terverifikasi: headless default = no-preference, animasi
       jalan; hanya true kalau user/OS benar-benar mengaktifkannya). */
    let raf = 0;
    const t0 = performance.now();
    let lastRaf = 0;
    const renderSutra = (now: number) => {
      const t = (now - t0) / 1000;
      SUTRA_CONFIG.forEach((cfg, idx) => {
        const el = sutraRefs.current[idx];
        if (el) el.setAttribute("d", buildSutraPath(cfg.sample, cfg, t));
      });
    };
    const animateSutra = (now: number) => {
      lastRaf = now;
      renderSutra(now);
      raf = requestAnimationFrame(animateSutra);
    };
    raf = requestAnimationFrame(animateSutra);
    const watchdog = window.setInterval(() => {
      if (performance.now() - lastRaf > 500) renderSutra(performance.now());
    }, 250);
    return () => {
      window.clearTimeout(timerJitter);
      window.clearInterval(watchdog);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <svg
      viewBox="0 0 230 230"
      fill="none"
      role="img"
      aria-label="Logo PT Pintu Tiga Raharja"
      className={className}
    >
      <defs>
        <filter id="kasar" x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence ref={turbRef} type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="7" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="3" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
      <g filter="url(#kasar)">
        {/* Lapis glow oranye (#f59000, falloff #b05010 -> #603010) di
            bawah inti putih — garis DOUBLE, bukan gradasi berapi. */}
        <g ref={glowRef} id="lapis-glow" style={{ filter: "drop-shadow(0 0 4px #f59000) drop-shadow(0 0 10px #b05010) drop-shadow(0 0 18px #603010)" }}>
          {KONTOUR.map((d, i) => (
            <path key={`glow-${i}`} d={d} fill="none" stroke="#f59000" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </g>
        {/* Lapis inti: putih murni, tipis. */}
        <g ref={intiRef} id="lapis-inti">
          {KONTOUR.map((d, i) => (
            <path key={`inti-${i}`} d={d} fill="none" stroke="#ffffff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </g>
        {/* Filamen petir acak di dalam garis (12) + cabang kecil yang
            menempel di tepi kontur (17) — SENGAJA BUKAN anyaman zigzag
            yang teratur (koreksi Zan 9 Des 2026, 23:17 WIB: "listrik
            woyy bukan tipe x"). */}
        <g ref={petirRef} id="lapis-petir">
          {PETIR.map((d, i) => (
            <path key={`petir-${i}`} d={d} fill="none" stroke={i % 2 === 0 ? "#ffffff" : "#fff0e3"} strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
          ))}
          {CABANG.map((d, i) => (
            <path key={`cabang-${i}`} d={d} fill="none" stroke="#f59000" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </g>
        {/* Garis retak tipis, muncul-hilang acak (diatur JS di atas). */}
        <g id="lapis-retak">
          {RETAK.map((d, i) => (
            <path
              key={`retak-${i}`}
              ref={(el) => {
                retakRefs.current[i] = el;
              }}
              d={d}
              fill="none"
              stroke="#ffffff"
              strokeWidth="1"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0"
            />
          ))}
        </g>
        {/* Lapisan SERABUT BENANG SUTRA ala RAMBUT NENEK (pengganti
            lapis-alir — segmen arus 9ed0f6e tidak terlihat karena
            warnanya sama dengan garis dasar): 5 filamen SANGAT TIPIS
            (0.35-0.5px) yang MELILIT outline pintu — offsetnya
            gabungan 4 harmonik tak berkelipatan + amplop gumpal
            bernapas + jambul Gaussian yang menjuntai keluar kontur,
            jadi BUKAN zigzag teratur melainkan kabut serat halus
            yang mengembang kayak awan kapas gula. Fase lilitan
            BERJALAN TERUS via rAF sehingga mata langsung melihat
            gumpalan berputar mengelilingi pintu. Glow SUTRA LEMBUT
            kayak kapas (1px/0.25 + 2px/0.15 — Zan 23:53 WIB: "jangan
            bikin perih di mata ... harus terlihat mantep"), bukan
            halo menyilaukan. Rapi: 5 filamen tipis, pintu tetap
            terbaca jelas. */}
        <g id="lapis-sutra" style={{ filter: "drop-shadow(0 0 1px rgba(255,255,255,0.25)) drop-shadow(0 0 2px rgba(245,144,0,0.15))" }}>
          {SUTRA_CONFIG.map((cfg, idx) => (
            <path
              key={`sutra-${idx}`}
              ref={(el) => {
                sutraRefs.current[idx] = el;
              }}
              d={buildSutraPath(cfg.sample, cfg, 0)}
              fill="none"
              stroke={cfg.stroke}
              strokeWidth={cfg.width}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={cfg.opacity}
            />
          ))}
        </g>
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

/* Terakhir aktif pengguna format Indonesia WIB, mis.
   "12 Des 2026, 20.15 WIB" (khusus tampilan Super Admin). */
function terakhirAktifID(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const tgl = d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" });
  const jam = d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Jakarta" }).replace(":", ".");
  return `${tgl}, ${jam} WIB`;
}

/* Indikator online/terakhir aktif — hanya dirender untuk Super Admin. */
function StatusOnlinePengguna({ u }: { u: Pengguna }) {
  if (u.online) {
    return (
      <span className="inline-flex items-center gap-1.5 font-semibold text-green-700 dark:text-green-400">
        <span className="inline-block h-2 w-2 rounded-full bg-green-500" aria-hidden />
        Online
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[var(--dim)]">
      <span className="inline-block h-2 w-2 rounded-full bg-gray-400" aria-hidden />
      {u.last_seen_at ? `Terakhir aktif: ${terakhirAktifID(u.last_seen_at)}` : "Belum pernah aktif"}
    </span>
  );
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
    `${asset.divisi}${asset.ruangan ? " · " + asset.ruangan : ""}`,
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
            {asset.divisi}{asset.ruangan ? ` · ${asset.ruangan}` : ""}
          </p>
        </div>
      </div>
    </div>
  );
}

/* Ekspor daftar aset ke CSV (tombolnya di Daftar Aset). */
function eksporCsvAset(assets: Asset[]) {
  const head = ["Kode Aset", "Group", "Jenis", "Nama Aset", "Spesifikasi", "Divisi", "Lokasi", "Ruangan", "Pengguna", "Harga Beli", "Harga Pasar", "Tanggal Masuk", "Tahun Perolehan", "Keterangan", "Status", "Catatan"];
  /* Cegah formula injection saat CSV dibuka di spreadsheet. */
  const esc = (v: string | number | null) => {
    let teks = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(teks)) teks = `'${teks}`;
    return `"${teks.replace(/"/g, '""')}"`;
  };
  const lines = assets.map((a) =>
    [a.kode, a.grup, a.jenis, a.nama, a.spesifikasi, a.divisi, a.lokasi, a.ruangan, a.pengguna, a.hargaBeli, a.hargaPasar, a.tanggalMasuk, a.tahunPerolehan, a.keterangan, a.status, a.catatan].map(esc).join(","),
  );
  downloadText("daftar-aset-ptr.csv", [head.map(esc).join(","), ...lines].join("\n"), "text/csv");
}

/* Ekspor SELURUH daftar aset semua periode ke .xlsx (Zan, 17 Des 2026:
   ekspor Excel selalu semua periode, bukan filter yang sedang tampil). */
async function eksporExcelAset(list: Asset[]) {
  const kolom: KolomExcel[] = [
    { header: "Kode", lebar: 16, kunci: "kode" },
    { header: "Grup", lebar: 14, kunci: "grup" },
    { header: "Jenis", lebar: 16, kunci: "jenis" },
    { header: "Nama", lebar: 24, kunci: "nama" },
    { header: "Spesifikasi", lebar: 20, kunci: "spesifikasi" },
    { header: "Divisi", lebar: 14, kunci: "divisi" },
    { header: "Lokasi", lebar: 12, kunci: "lokasi" },
    { header: "Ruangan", lebar: 12, kunci: "ruangan" },
    { header: "Pengguna", lebar: 14, kunci: "pengguna" },
    { header: "Harga Beli (Rp)", lebar: 16, kunci: "hargaBeli", tipe: "rupiah" },
    { header: "Harga Pasar (Rp)", lebar: 16, kunci: "hargaPasar", tipe: "rupiah" },
    { header: "Tanggal Masuk", lebar: 13, kunci: "tanggalMasuk", tipe: "tanggal" },
    { header: "Tahun Perolehan", lebar: 12, kunci: "tahunPerolehan", tipe: "angka" },
    { header: "Kondisi", lebar: 14, kunci: "keterangan" },
    { header: "Status", lebar: 10, kunci: "status" },
    { header: "Catatan", lebar: 24, kunci: "catatan" },
  ];
  await eksporExcel({
    namaFile: `daftar-aset-semua-periode-${tanggalFile()}.xlsx`,
    judul: "Daftar Aset — Sistem Manajemen GA",
    subjudul: `PT Pintu Tiga Raharja · Semua periode · ${list.length} unit · Diunduh ${tanggalFile()}`,
    namaSheet: "Daftar Aset",
    kolom,
    baris: list.map((a) => ({
      kode: a.kode, grup: a.grup, jenis: a.jenis, nama: a.nama, spesifikasi: a.spesifikasi,
      divisi: a.divisi, lokasi: a.lokasi, ruangan: a.ruangan, pengguna: a.pengguna,
      hargaBeli: a.hargaBeli, hargaPasar: a.hargaPasar, tanggalMasuk: a.tanggalMasuk,
      tahunPerolehan: a.tahunPerolehan, keterangan: a.keterangan, status: a.status, catatan: a.catatan,
    })),
    total: {
      hargaBeli: list.reduce((s, a) => s + (a.hargaBeli ?? 0), 0),
      hargaPasar: list.reduce((s, a) => s + (a.hargaPasar ?? 0), 0),
    },
  });
}

/* Ekspor SELURUH data kendaraan semua periode ke .xlsx. */
async function eksporExcelKendaraan(list: Kendaraan[]) {
  const kolom: KolomExcel[] = [
    { header: "Nomor Polisi", lebar: 13, kunci: "nomorPolisi" },
    { header: "Merk", lebar: 14, kunci: "merk" },
    { header: "Jenis Kendaraan", lebar: 16, kunci: "jenisKendaraan" },
    { header: "Kategori", lebar: 12, kunci: "kategori" },
    { header: "Divisi", lebar: 13, kunci: "divisi" },
    { header: "Tahun", lebar: 8, kunci: "tahun", tipe: "angka" },
    { header: "PIC", lebar: 12, kunci: "pic" },
    { header: "No KIR", lebar: 12, kunci: "noKir" },
    { header: "Jatuh Tempo KIR", lebar: 13, kunci: "tglKir", tipe: "tanggal" },
    { header: "Kondisi", lebar: 10, kunci: "kondisi" },
    { header: "Tanggal Beli", lebar: 13, kunci: "tanggalBeli", tipe: "tanggal" },
    { header: "Harga (Rp)", lebar: 16, kunci: "harga", tipe: "rupiah" },
    { header: "Catatan", lebar: 24, kunci: "catatan" },
  ];
  await eksporExcel({
    namaFile: `data-kendaraan-semua-periode-${tanggalFile()}.xlsx`,
    judul: "Data Kendaraan — Sistem Manajemen GA",
    subjudul: `PT Pintu Tiga Raharja · Semua periode · ${list.length} unit · Diunduh ${tanggalFile()}`,
    namaSheet: "Data Kendaraan",
    kolom,
    baris: list.map((k) => ({
      nomorPolisi: k.nomorPolisi, merk: k.merk, jenisKendaraan: k.jenisKendaraan, kategori: k.kategori,
      divisi: k.divisi, tahun: k.tahun, pic: k.pic, noKir: k.noKir, tglKir: k.tglKir,
      kondisi: k.kondisi, tanggalBeli: k.tanggalBeli, harga: k.harga, catatan: k.catatan,
    })),
    total: { harga: list.reduce((s, k) => s + (k.harga ?? 0), 0) },
  });
}

/* Ekspor rekap monitoring service SEMUA periode ke .xlsx (satu baris per
   unit, ringkasan dihitung dari seluruh baris servis). */
async function eksporExcelMonitoring(unit: Array<{ plat: string; ken: Kendaraan | undefined; rows: Servis[] }>) {
  const kolom: KolomExcel[] = [
    { header: "Nomor Polisi", lebar: 13, kunci: "plat" },
    { header: "Merk", lebar: 14, kunci: "merk" },
    { header: "Jenis", lebar: 14, kunci: "jenis" },
    { header: "Tahun", lebar: 8, kunci: "tahun", tipe: "angka" },
    { header: "PIC", lebar: 12, kunci: "pic" },
    { header: "No KIR", lebar: 12, kunci: "noKir" },
    { header: "Jatuh Tempo KIR", lebar: 13, kunci: "tglKir", tipe: "tanggal" },
    { header: "Kondisi", lebar: 10, kunci: "kondisi" },
    { header: "KM Terakhir", lebar: 12, kunci: "kmTerakhir", tipe: "angka" },
    { header: "KM Ganti Oli", lebar: 12, kunci: "kmOli", tipe: "angka" },
    { header: "Target Oli", lebar: 12, kunci: "targetOli", tipe: "angka" },
    { header: "Jml Item", lebar: 9, kunci: "jmlItem", tipe: "angka" },
    { header: "Total Biaya (Rp)", lebar: 16, kunci: "totalBiaya", tipe: "rupiah" },
  ];
  const baris = unit.map((u) => {
    const ring = ringkasanServisUnit(u.rows);
    return {
      plat: u.plat, merk: u.ken?.merk ?? "—", jenis: u.ken?.jenisKendaraan ?? "—",
      tahun: u.ken?.tahun ?? null, pic: u.ken?.pic ?? "—", noKir: u.ken?.noKir ?? "—",
      tglKir: u.ken?.tglKir ?? null, kondisi: u.ken?.kondisi ?? "Belum di Data Kendaraan",
      kmTerakhir: ring.kmTerakhir, kmOli: ring.kmOliTerakhir, targetOli: ring.targetOli,
      jmlItem: ring.jmlItem, totalBiaya: ring.totalBiaya,
    };
  });
  await eksporExcel({
    namaFile: `monitoring-service-semua-periode-${tanggalFile()}.xlsx`,
    judul: "Monitoring Service Kendaraan — Sistem Manajemen GA",
    subjudul: `PT Pintu Tiga Raharja · Semua periode · ${unit.length} unit · Diunduh ${tanggalFile()}`,
    namaSheet: "Monitoring Service",
    kolom,
    baris,
    total: { totalBiaya: baris.reduce((s, b) => s + (b.totalBiaya ?? 0), 0) },
  });
}

function downloadText(filename: string, text: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/* ---------------- Ekspor Excel (.xlsx) ----------------
   Satu helper untuk semua halaman (Daftar Aset, Data Kendaraan, Monitoring
   Service, dan semua halaman Stok). Format laporan ke atasan: baris judul
   (nama laporan + periode/filter aktif), header tebal berlatar navy, lebar
   kolom pas, rupiah & tanggal terformat, baris TOTAL bila ada nilai uang,
   dan header dibekukan (freeze panes — baris 1–4 tetap terlihat saat
   scroll). Dipakai ExcelJS (bukan SheetJS): SheetJS edisi komunitas tidak
   menulis gaya sel (bold/fill) maupun freeze panes — keduanya sudah diuji
   dan tidak muncul di file hasil; ExcelJS menulis semuanya. */
interface KolomExcel {
  header: string;
  lebar: number;
  kunci: string;
  tipe?: "teks" | "angka" | "rupiah" | "tanggal";
}
interface LembarExcel {
  namaSheet: string;
  kolom: KolomExcel[];
  baris: Array<Record<string, string | number | null | undefined>>;
  total?: Record<string, number> | null;
}
async function eksporExcel(opts: {
  namaFile: string;
  judul: string;
  subjudul: string;
  namaSheet: string;
  kolom: KolomExcel[];
  baris: Array<Record<string, string | number | null | undefined>>;
  total?: Record<string, number> | null;
  lembarKedua?: LembarExcel | null;
}) {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  wb.creator = "Sistem Manajemen GA — PT Pintu Tiga Raharja";
  const isiLembar = (judul: string, subjudul: string, lembar: LembarExcel) => {
    const ws = wb.addWorksheet(lembar.namaSheet);
    const n = lembar.kolom.length;
    ws.mergeCells(1, 1, 1, n);
    const judulCell = ws.getCell(1, 1);
    judulCell.value = judul;
    judulCell.font = { bold: true, size: 14, color: { argb: "FF0F2A43" } };
    ws.mergeCells(2, 1, 2, n);
    const subCell = ws.getCell(2, 1);
    subCell.value = subjudul;
    subCell.font = { size: 11, color: { argb: "FF64748B" } };
    const headerRow = ws.getRow(4);
    headerRow.values = lembar.kolom.map((k) => k.header);
    headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
    headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F2A43" } };
    headerRow.alignment = { vertical: "middle" };
    lembar.baris.forEach((b, i) => {
      const row = ws.getRow(5 + i);
      row.values = lembar.kolom.map((k) => {
        const v = b[k.kunci];
        if (v == null || v === "") return null;
        if (k.tipe === "tanggal") {
          const [y, m, d] = String(v).split("-").map(Number);
          if (!y || !m || !d) return String(v);
          return new Date(y, m - 1, d);
        }
        return v;
      });
      lembar.kolom.forEach((k, ci) => {
        const cell = row.getCell(ci + 1);
        if (k.tipe === "rupiah") cell.numFmt = '"Rp"#,##0';
        else if (k.tipe === "tanggal") cell.numFmt = "dd/mm/yyyy";
        else if (k.tipe === "angka") cell.numFmt = "#,##0";
      });
    });
    if (lembar.total) {
      const row = ws.getRow(5 + lembar.baris.length);
      row.values = lembar.kolom.map((k, ci) => (ci === 0 ? "TOTAL" : (lembar.total?.[k.kunci] ?? null)));
      row.font = { bold: true };
      row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF3E0" } };
      lembar.kolom.forEach((k, ci) => {
        const cell = row.getCell(ci + 1);
        if (k.tipe === "rupiah") cell.numFmt = '"Rp"#,##0';
        else if (k.tipe === "angka") cell.numFmt = "#,##0";
      });
    }
    ws.columns = lembar.kolom.map((k) => ({ width: k.lebar }));
    ws.views = [{ state: "frozen", ySplit: 4 }];
  };
  isiLembar(opts.judul, opts.subjudul, { namaSheet: opts.namaSheet, kolom: opts.kolom, baris: opts.baris, total: opts.total });
  if (opts.lembarKedua) isiLembar(`${opts.judul} — Detail`, opts.subjudul, opts.lembarKedua);
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = opts.namaFile;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/* Tanggal hari ini (YYYY-MM-DD) untuk nama file export. */
function tanggalFile(): string {
  return new Date().toISOString().slice(0, 10);
}

/* ---------------- Login ---------------- */

/* Registrasi dibuka (Zan, 22 Des 2026): menu Daftar tampil di UI
   login. Akun hasil daftar sendiri selalu Wakil Divisi tanpa
   divisi dan belum bisa melihat data apa pun sampai diaktifkan
   Super Admin lewat Kelola Pengguna (ditegakkan di server). */

function Login({ onLogin, pesanAwal = "" }: { onLogin: (nama: string, token: string) => void; pesanAwal?: string }) {
  const [mode, setMode] = useState<"masuk" | "daftar">("masuk");
  const [nama, setNama] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  /* Mobile + keyboard (Zan, 17 Des 2026 17:12 WIB): form jangan
     ketutup keyboard saat field diisi. Tinggi wadah login mengikuti
     visual viewport selama keyboard terbuka (selisih besar dari
     layout viewport), area logo menyusut lewat kelas
     login-keyboard, dan field aktif digulir ke tengah area terlihat. */
  const [tinggiKeyboard, setTinggiKeyboard] = useState<number | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const perbarui = () => {
      const selisih = window.innerHeight - vv.height;
      setTinggiKeyboard(window.innerWidth < 1024 && selisih > 120 ? Math.round(vv.height) : null);
    };
    perbarui();
    vv.addEventListener("resize", perbarui);
    vv.addEventListener("scroll", perbarui);
    window.addEventListener("resize", perbarui);
    return () => {
      vv.removeEventListener("resize", perbarui);
      vv.removeEventListener("scroll", perbarui);
      window.removeEventListener("resize", perbarui);
    };
  }, []);
  function fieldFokus(e: { currentTarget: HTMLInputElement }) {
    const el = e.currentTarget;
    window.setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 320);
  }

  const login = useMutation({
    mutationFn: () =>
      mode === "daftar"
        ? api.register({ nama: nama.trim(), email: email.trim(), password })
        : api.login({ email: email.trim(), password }),
    onSuccess: (res) => {
      if (res.ok) onLogin(res.nama, res.token);
      else setError(res.pesan);
    },
    onError: (e) => setError(e instanceof Error ? e.message : mode === "daftar" ? "Pendaftaran gagal, coba lagi" : "Login gagal, coba lagi"),
  });
  const pending = login.isPending;

  function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (mode === "daftar" && nama.trim().length < 2) return setError("Nama lengkap wajib diisi");
    if (!email.trim()) return setError("Email wajib diisi");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Email tidak valid");
    if (!password) return setError("Password wajib diisi");
    if (mode === "daftar" && (password.length < 8 || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)))
      return setError("Password minimal 8 karakter, wajib ada huruf besar, angka, dan simbol");
    login.mutate();
  }

  const inputCls =
    "mt-1 min-w-0 w-full rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-3 py-2.5 text-[var(--text)] outline-none focus:border-[var(--accent)]";
  const labelCls = "mt-4 block text-sm font-semibold text-[var(--text)]";

  return (
    <div
      className={`login-kaca flex min-h-dvh flex-col lg:flex-row ${tinggiKeyboard ? "login-keyboard" : ""}`}
      style={tinggiKeyboard ? { height: tinggiKeyboard, minHeight: 0 } : undefined}
    >
      {/* Tata semula (Zan, 17 Des 2026 13:20 WIB: "logo PTR mah
          tetep gede di pinggir"): logo PTR listrik tetap gede di
          panel kiri seperti login lama, judul di bawahnya, panel
          form kaca halus di kanan. Latar polos gradasi tipis di
          atas saja, tanpa bola warna. Simbol tidak diganti/dihapus. */}
      <div className="login-logo-area relative flex flex-1 flex-col items-center justify-center overflow-hidden px-6 pb-4 pt-10 lg:px-10 lg:py-10">
        <div className="relative w-[min(62vw,240px)] sm:w-[280px] lg:w-[min(72%,440px)]" title="PT Pintu Tiga Raharja">
          <LogoListrik className="h-auto w-full" />
        </div>
        <p className="login-judul mt-7 text-center text-2xl font-extrabold tracking-tight text-white">
          Sistem Manajemen GA
        </p>
        <div className="login-subjudul mt-1.5 text-center text-[15px] uppercase tracking-[0.14em] text-[#bcd2e8]">
          PT Pintu Tiga Raharja
        </div>
      </div>
      <div className="login-form-area flex items-center justify-center px-4 pb-10 pt-6 lg:w-[600px] lg:px-12 lg:pb-0 lg:pr-32 lg:pt-0">
      <form
        onSubmit={submit}
        className="kaca-login animasi-panel-modal w-full max-w-sm rounded-3xl bg-[var(--surface)] p-6 shadow-2xl sm:p-7"
      >
        <div className="mt-1 grid grid-cols-2 gap-1 rounded-xl bg-[var(--surface2)] p-1" role="tablist" aria-label="Masuk atau daftar">
          {(["masuk", "daftar"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => { setMode(m); setError(""); }}
              className={`rounded-lg py-2 text-sm font-bold ${mode === m ? "bg-[var(--surface)] text-[var(--text)] shadow-sm" : "text-[var(--dim)]"}`}
            >
              {m === "masuk" ? "Masuk" : "Daftar"}
            </button>
          ))}
        </div>
        <h2 className="mt-4 text-xl font-bold text-[var(--text)]">{mode === "masuk" ? "Masuk" : "Daftar akun"}</h2>
        <p className="mt-1 text-sm text-[var(--dim)]">
          {mode === "masuk"
            ? "Gunakan akun kamu untuk melanjutkan."
            : "Buat akun baru. Setelah daftar, akun menunggu diaktifkan admin sebelum bisa melihat data."}
        </p>
        {mode === "daftar" && (
          <>
            <label htmlFor="nama" className={labelCls}>
              Nama lengkap
            </label>
            <input
              {...FIELDS.register.nama}
              id="nama"
              type="text"
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              autoComplete="name"
              onFocus={fieldFokus}
              placeholder="Nama lengkap"
              className={inputCls}
            />
          </>
        )}
        {pesanAwal && (
          <p role="status" className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-200">
            {pesanAwal}
          </p>
        )}

        <label htmlFor="email" className={labelCls}>
          Email
        </label>
        <input
          {...FIELDS.login.email}
          id="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          onFocus={fieldFokus}
          placeholder="nama@email.com"
          className={inputCls}
        />

        <label htmlFor="password" className={labelCls}>
          Password
        </label>
        <input
          {...FIELDS.login.password}
          id="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === "daftar" ? "new-password" : "current-password"}
          onFocus={fieldFokus}
          placeholder="••••••••"
          className={inputCls}
        />
        {mode === "daftar" && (
          <p className="mt-1.5 text-xs text-[var(--dim)]">Minimal 8 karakter, ada huruf besar, angka, dan simbol.</p>
        )}

        {error && (
          <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700 dark:bg-red-950 dark:text-red-300">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className={`mt-5 w-full rounded-lg bg-[var(--accent)] py-3 font-bold text-white disabled:opacity-60 ${btnAksi}`}
        >
          {pending ? "Memeriksa…" : mode === "masuk" ? "Masuk" : "Daftar"}
        </button>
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
      : text.toUpperCase() === "BAIK" || text === "DI LOKASI"
      ? "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300"
      : text.toUpperCase().includes("RUSAK BERAT") || text === "DIHAPUSKAN"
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
      {/* Tinggi area label disamakan dua baris di layar >=sm (Zan, 13 Des
          2026): label panjang yang membungkus dua baris (mis. "Kode Barang
          (otomatis dari jenis)") tidak lagi mendorong inputnya turun
          dibanding tetangga sebaris — semua input mulai di garis yang
          sama, label satu baris menempel di bawah area label (items-end).
          Di HP satu kolom tidak perlu, label tampil natural. */}
      <span className="mb-1 flex items-end text-xs font-bold uppercase tracking-wide text-[var(--dim)] sm:min-h-8">
        {label}
      </span>
      {children}
    </div>
  );
}

/* h-11: tinggi input/select/date seragam di semua form supaya kolom
   pengisian sejajar lurus sebaris (Zan, 13 Des 2026). */
const inputCls =
  "h-11 min-w-0 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--text)] outline-none focus:border-[var(--accent)]";
/* Kelas tombol bersama (Zan, 9 Des 2026): semua tombol terasa hidup saat
   hover/aktif. Tailwind v4 preflight membuat kursor tombol jadi default,
   jadi cursor-pointer ditulis eksplisit. */
/* Hover profesional (Zan, 17 Des 2026): semua tombol terangkat sangat
   tipis (-1px) + bayangan lembut 180-200ms, ditekan kembali turun.
   Tanpa bounce/scale/glow. Aturan globalnya di theme.css (.ga-shell
   button) supaya tombol tanpa kelas bersama ini pun ikut; kelas di
   sini menambah warna hover yang berpasangan aman kontrasnya. */
const btnAksi =
  "cursor-pointer transition duration-200 ease-out hover:-translate-y-px hover:shadow-lg active:translate-y-0 active:shadow-sm active:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:shadow-none";
const btnOutline =
  "cursor-pointer transition duration-200 ease-out hover:-translate-y-px hover:border-[var(--accent)] hover:bg-[var(--surface2)] hover:shadow-lg active:translate-y-0 active:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:shadow-none";
/* Varian outline di latar navy (header halaman, drawer): hover TIDAK
   boleh memakai --surface2 yang terang — teks putih di atasnya hilang
   (laporan Zan, 17 Des 2026). Hover cukup putih transparan di atas
   navy, teks tetap putih. */
const btnOutlineNavy =
  "cursor-pointer transition duration-200 ease-out hover:-translate-y-px hover:border-white/60 hover:bg-white/10 hover:text-white hover:shadow-lg active:translate-y-0 active:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:shadow-none";
const btnTeks =
  "cursor-pointer transition duration-200 ease-out hover:-translate-y-px active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-not-allowed disabled:hover:translate-y-0";
/* Panel modal konfirmasi hapus bersama (Zan, 13 Des 2026): padding dalam
   lega supaya judul, teks, dan tombol tidak mepet tepi. Padding bawah
   memakai max() agar safe-area HP tidak menimpa ruang bawah panel. */
const panelKonfirmasiHapus =
  "animasi-panel-modal w-full rounded-t-3xl bg-[var(--surface)] px-6 pt-6 pb-[max(1.75rem,env(safe-area-inset-bottom))] shadow-2xl sm:max-w-sm sm:rounded-3xl sm:px-7 sm:pt-7";


/* ---------------- Form Aset ---------------- */

/* Form aset multi-item (Zan, 11 Des 2026 13:54–13:58 WIB): bagian ATAS
   sekali isi bersama untuk semua item (Group, Divisi, Lokasi, Ruangan,
   Tanggal Masuk, Tahun Perolehan), bagian BAWAH daftar item yang bisa
   ditambah/dihapus (Jenis, Nama Aset, Spesifikasi, Pengguna, Harga Beli,
   Harga Pasar, Keterangan, Status, Qty, Catatan, Foto). Edit aset tetap
   satu item (tanpa tambah/hapus item, tanpa Qty) dengan perilaku simpan
   yang sama seperti sebelumnya. */
interface AsetHeaderState {
  divisi: string;
  lokasi: string;
  ruangan: string;
  tanggalMasuk: string;
  tahunPerolehan: string;
}

interface AsetItemState {
  kunci: number;
  jenis: string;
  nama: string;
  spesifikasi: string;
  pengguna: string;
  hargaBeli: string;
  hargaPasar: string;
  keterangan: string;
  status: string;
  catatan: string;
  jumlah: string;
  foto: { dataBase64: string; mimeType: string } | null;
  fotoPreview: string | null;
  /* Terisi setelah item ini berhasil tersimpan pada simpan multi-item:
     item bertanda ini TIDAK dikirim ulang saat mencoba lagi, supaya
     kegagalan sebagian tidak menduplikasi yang sudah masuk. */
  tersimpanKodes: string[] | null;
  errorSimpan: string;
}

function itemAsetBaru(kunci: number): AsetItemState {
  return {
    kunci,
    jenis: "",
    nama: "",
    spesifikasi: "",
    pengguna: "",
    hargaBeli: "",
    hargaPasar: "",
    keterangan: "Baik",
    status: "DI LOKASI",
    catatan: "",
    jumlah: "1",
    foto: null,
    fotoPreview: null,
    tersimpanKodes: null,
    errorSimpan: "",
  };
}

/* Pilih nama aset dari standar master: Jenis + Harga Beli terisi otomatis
   dari master (extra = jenis, harga = harga standar). Spesifikasi + Harga
   Pasar tidak punya standar di master, tetap isi manual per item. */
function terapkanStandarMaster(item: AsetItemState, master: Master | undefined, nama: string): AsetItemState {
  return {
    ...item,
    nama,
    jenis: master?.extra ?? item.jenis,
    hargaBeli: master?.harga != null ? String(master.harga) : item.hargaBeli,
  };
}

interface HasilSimpanAsetItem { kunci: number; nama: string; kodes: string[] }
interface GagalSimpanAsetItem { kunci: number; nama: string; pesan: string }

/* Simpan multi-item: kirim BERURUTAN satu request createAsset per item
   (bukan satu request raksasa) supaya foto base64 per item tidak menembus
   batas body Vercel 4.5 MB dan kegagalan sebagian bisa dilaporkan per
   item. Item yang sudah tersimpan (tersimpanKodes terisi) dilewati —
   mencoba lagi hanya mengirim item yang gagal, tanpa duplikasi. */
async function simpanAsetMulti(
  items: AsetItemState[],
  kirim: (item: AsetItemState) => Promise<string[]>,
  onProgress: (items: AsetItemState[]) => void,
): Promise<{ berhasil: HasilSimpanAsetItem[]; gagal: GagalSimpanAsetItem[] }> {
  /* Item dikirim PARALEL (latency, Zan 11 Des 2026) — sebelumnya
     berurutan, jadi 5 item = 5× waktu satu create. Hasil tetap
     dilaporkan per item dengan urutan yang sama; item yang sudah
     tersimpan tidak dikirim ulang. */
  const hasil = await Promise.all(
    items.map(async (item): Promise<HasilSimpanAsetItem | GagalSimpanAsetItem> => {
      if (item.tersimpanKodes) {
        return { kunci: item.kunci, nama: item.nama, kodes: item.tersimpanKodes };
      }
      try {
        const kodes = await kirim(item);
        item.tersimpanKodes = kodes;
        item.errorSimpan = "";
        return { kunci: item.kunci, nama: item.nama, kodes };
      } catch (e) {
        item.errorSimpan = e instanceof Error ? e.message : "Gagal menyimpan aset";
        return { kunci: item.kunci, nama: item.nama, pesan: item.errorSimpan };
      } finally {
        onProgress([...items]);
      }
    }),
  );
  return {
    berhasil: hasil.filter((h): h is HasilSimpanAsetItem => "kodes" in h),
    gagal: hasil.filter((h): h is GagalSimpanAsetItem => "pesan" in h),
  };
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
  const kunciBerikut = useRef(1);
  const [header, setHeader] = useState<AsetHeaderState>(() =>
    editing
      ? {
          divisi: editing.divisi,
          lokasi: editing.lokasi ?? "",
          ruangan: editing.ruangan ?? "",
          tanggalMasuk: editing.tanggalMasuk,
          tahunPerolehan: editing.tahunPerolehan != null ? String(editing.tahunPerolehan) : "",
        }
      : {
          divisi: "",
          lokasi: "",
          ruangan: "",
          tanggalMasuk: new Date().toISOString().slice(0, 10),
          tahunPerolehan: "",
        },
  );
  const [items, setItems] = useState<AsetItemState[]>(() =>
    editing
      ? [{
          ...itemAsetBaru(0),
          jenis: editing.jenis,
          nama: editing.nama,
          spesifikasi: editing.spesifikasi ?? "",
          pengguna: editing.pengguna ?? "",
          hargaBeli: String(editing.hargaBeli),
          hargaPasar: editing.hargaPasar != null ? String(editing.hargaPasar) : "",
          keterangan: editing.keterangan,
          status: editing.status,
          catatan: editing.catatan ?? "",
          fotoPreview: editing.fotoUrl ?? null,
        }]
      : [itemAsetBaru(0)],
  );
  const [hapusFoto, setHapusFoto] = useState(false);
  const [confirmHapusFoto, setConfirmHapusFoto] = useState(false);
  const [error, setError] = useState("");
  const [menyimpan, setMenyimpan] = useState(false);
  /* Quick-add master: itemKunci null = kolom bagian atas (divisi/lokasi/
     ruangan); terisi = kolom item itu (jenis/nama aset/pengguna). */
  const [quickAdd, setQuickAdd] = useState<{ category: Category; itemKunci: number | null } | null>(null);
  const [quickName, setQuickName] = useState("");

  const setHeaderField = (k: keyof AsetHeaderState) => (v: string) =>
    setHeader((h) => ({ ...h, [k]: v }));
  const ubahItem = (kunci: number, patch: Partial<AsetItemState>) =>
    setItems((list) => list.map((it) => (it.kunci === kunci ? { ...it, ...patch } : it)));
  const setItemField = (kunci: number, k: keyof AsetItemState) => (v: string) =>
    ubahItem(kunci, { [k]: v } as Partial<AsetItemState>);

  function pilihNamaItem(kunci: number, nama: string) {
    const master = byCat("nama_aset").find((m) => m.name === nama);
    setItems((list) =>
      list.map((it) => (it.kunci === kunci ? terapkanStandarMaster(it, master, nama) : it)),
    );
  }

  const addMaster = useMutation({
    mutationFn: (args: { category: Category; name: string }) => api.addMaster({ token: sesiToken(), ...args }),
    onSuccess: (_res, args) => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
      const target = quickAdd;
      if (target && target.itemKunci != null) {
        if (args.category === "jenis") ubahItem(target.itemKunci, { jenis: args.name });
        if (args.category === "nama_aset") ubahItem(target.itemKunci, { nama: args.name });
        if (args.category === "pengguna") ubahItem(target.itemKunci, { pengguna: args.name });
      } else {
        if (args.category === "divisi") setHeaderField("divisi")(args.name);
        if (args.category === "lokasi") setHeaderField("lokasi")(args.name);
        if (args.category === "ruangan") setHeaderField("ruangan")(args.name);
      }
      setQuickAdd(null);
      setQuickName("");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Gagal menambah data master"),
  });

  function payloadItem(item: AsetItemState) {
    return {
      grup: GRUP_DEFAULT,
      jenis: item.jenis,
      nama: item.nama,
      spesifikasi: item.spesifikasi.trim() || undefined,
      divisi: header.divisi,
      lokasi: header.lokasi || undefined,
      ruangan: header.ruangan || undefined,
      pengguna: item.pengguna || undefined,
      hargaBeli: Number(item.hargaBeli || 0),
      hargaPasar: item.hargaPasar === "" ? null : Number(item.hargaPasar),
      tanggalMasuk: header.tanggalMasuk,
      tahunPerolehan: header.tahunPerolehan === "" ? null : Number(header.tahunPerolehan),
      keterangan: item.keterangan,
      status: item.status,
      catatan: item.catatan || undefined,
      foto: item.foto ?? undefined,
    };
  }

  async function simpan() {
    setMenyimpan(true);
    try {
      if (editing) {
        await api.updateAsset({
          token: sesiToken(),
          id: editing.id,
          ...payloadItem(items[0]),
          ...(hapusFoto ? { hapusFoto: true } : {}),
        });
        queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
        onDone(`Aset ${editing.kode} berhasil diubah`);
        return;
      }
      const { berhasil, gagal } = await simpanAsetMulti(
        items,
        async (item) => {
          const res = await api.createAsset({
            token: sesiToken(),
            ...payloadItem(item),
            jumlah: Number(item.jumlah || 1),
          });
          return res.kodes;
        },
        (list) => setItems(list),
      );
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
      const semuaKodes = berhasil.flatMap((b) => b.kodes);
      if (gagal.length === 0) {
        onDone(`${semuaKodes.length} aset berhasil dibuat: ${semuaKodes.join(", ")}`);
        return;
      }
      /* Kegagalan sebagian: jangan tutup form. Item yang sudah tersimpan
         ditandai di kartunya dan tidak dikirim ulang; yang gagal tetap
         bisa diperbaiki lalu dicoba lagi. */
      const rincianGagal = gagal
        .map((g) => {
          const idx = items.findIndex((it) => it.kunci === g.kunci);
          return `Item ${idx + 1} (${g.nama || "tanpa nama"}): ${g.pesan}`;
        })
        .join("; ");
      setError(
        `${semuaKodes.length} aset sudah tersimpan (${semuaKodes.join(", ") || "belum ada"}), ` +
          `${gagal.length} item gagal — ${rincianGagal}. ` +
          `Perbaiki item yang gagal lalu simpan lagi; item yang sudah tersimpan tidak akan dibuat ulang.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan aset");
    } finally {
      setMenyimpan(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!header.divisi) return setError("Divisi wajib dipilih");
    if (!header.tanggalMasuk) return setError("Tanggal masuk wajib diisi");
    if (header.tahunPerolehan !== "") {
      const tahun = Number(header.tahunPerolehan);
      if (!Number.isInteger(tahun) || tahun < 1950 || tahun > 2100) {
        return setError("Tahun perolehan harus antara 1950–2100, atau kosongkan");
      }
    }
    for (const [idx, item] of items.entries()) {
      if (item.tersimpanKodes) continue;
      const label = `Item ${idx + 1}${item.nama ? ` (${item.nama})` : ""}`;
      if (!item.jenis) return setError(`${label}: Jenis wajib dipilih`);
      if (!item.nama) return setError(`${label}: Nama aset wajib dipilih`);
      if (!editing) {
        const qty = Number(item.jumlah);
        if (!Number.isInteger(qty) || qty < 1 || qty > 100) {
          return setError(`${label}: Qty harus bilangan bulat 1–100`);
        }
      }
      if (item.hargaBeli !== "" && !(Number(item.hargaBeli) >= 0)) {
        return setError(`${label}: Harga beli tidak valid`);
      }
      if (item.hargaPasar !== "" && !(Number(item.hargaPasar) >= 0)) {
        return setError(`${label}: Harga pasar tidak valid`);
      }
    }
    void simpan();
  }

  async function pilihFotoItem(kunci: number, file: File | undefined) {
    if (!file) return;
    // Foto baru menang atas perintah hapus foto sebelumnya.
    setHapusFoto(false);
    setConfirmHapusFoto(false);
    ubahItem(kunci, { fotoPreview: URL.createObjectURL(file) });
    try {
      /* Dikompres (sisi terpanjang 1600 px, JPEG) supaya satu request per
         item tetap jauh di bawah batas body Vercel 4.5 MB. */
      const foto = await kompresFoto(file);
      ubahItem(kunci, { foto });
    } catch (e) {
      ubahItem(kunci, { foto: null, fotoPreview: editing?.fotoUrl ?? null });
      setError(e instanceof Error ? e.message : "Foto tidak bisa dibaca, coba foto lain");
    }
  }

  function masterSelect(
    category: Category,
    value: string,
    onChange: (v: string) => void,
    placeholder: string,
    options?: Master[],
    itemKunci: number | null = null,
    labelItem?: string,
  ) {
    const opts = options ?? byCat(category);
    return (
      <div className="flex gap-1.5">
        <select
          aria-label={labelItem ?? CATEGORY_LABEL[category]}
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
          aria-label={`Tambah ${CATEGORY_LABEL[category]} baru${labelItem ? ` (${labelItem})` : ""}`}
          title={`Tambah ${CATEGORY_LABEL[category]} baru`}
          onClick={() => {
            setQuickAdd({ category, itemKunci });
            setQuickName("");
          }}
          className={`shrink-0 rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-2.5 text-[var(--accent)] ${btnOutline}`}
        >
          <Plus size={18} />
        </button>
      </div>
    );
  }

  const adaTersimpan = items.some((it) => it.tersimpanKodes);
  const totalUnit = items.reduce((s, it) => s + (Number(it.jumlah) || 0), 0);
  const totalHargaBeli = items.reduce(
    (s, it) => s + (Number(it.hargaBeli) || 0) * (Number(it.jumlah) || 0),
    0,
  );

  return (
    <form onSubmit={submit}>
      <p className="mt-0.5 text-sm text-[var(--dim)]">
        {editing
          ? "Kode aset tidak berubah saat data diubah."
          : "Isi data bersama sekali di atas, lalu tambahkan item sebanyak yang dibutuhkan. Kode aset dibuat otomatis setelah disimpan, lengkap dengan QR aset-nya."}
      </p>

      {quickAdd && (
        <div className="mt-4 flex flex-wrap items-end gap-2 rounded-xl border border-dashed border-[var(--accent)] bg-[var(--surface2)] p-3">
          <div className="min-w-48 flex-1">
            <Field label={`${CATEGORY_LABEL[quickAdd.category]} baru`}>
              <input
                {...FIELDS.addMaster.name}
                aria-label={`Nama ${CATEGORY_LABEL[quickAdd.category]} baru`}
                value={quickName}
                onChange={(e) => setQuickName(e.target.value)}
                placeholder={`Tulis ${CATEGORY_LABEL[quickAdd.category].toLowerCase()} baru…`}
                className={inputCls}
                autoFocus
              />
            </Field>
          </div>
          <button
            type="button"
            disabled={!quickName.trim() || addMaster.isPending}
            onClick={() => addMaster.mutate({ category: quickAdd.category, name: quickName.trim() })}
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

      {/* Bagian ATAS: sekali isi, bersama untuk semua item (Zan, 11 Des
          2026). Kolom tunggal HP memakai minmax(0,1fr) supaya lebar
          intrinsik input (khususnya date picker iOS) tidak mendorong
          grid meluber ke kanan. */}
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* Kolom Group tidak ditampilkan (Zan, 11 Des 2026); grup tetap
            "General Affair" dari GRUP_DEFAULT di payload, server juga
            memaksanya. */}
        <Field label="Divisi *">{masterSelect("divisi", header.divisi, setHeaderField("divisi"), "— Pilih divisi —")}</Field>
        <Field label="Lokasi">{masterSelect("lokasi", header.lokasi, setHeaderField("lokasi"), "— Kosongkan bila tidak ada —")}</Field>
        <Field label="Ruangan">{masterSelect("ruangan", header.ruangan, setHeaderField("ruangan"), "— Kosongkan bila tidak ada —")}</Field>
        <Field label="Tanggal Masuk *">
          <input aria-label="Tanggal Masuk" type="date" value={header.tanggalMasuk} onChange={(e) => setHeaderField("tanggalMasuk")(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Tahun Perolehan">
          <input {...FIELDS.createAsset.tahunPerolehan} aria-label="Tahun perolehan" type="number" inputMode="numeric" value={header.tahunPerolehan} onChange={(e) => setHeaderField("tahunPerolehan")(e.target.value)} placeholder="Kosongkan = ikut tanggal masuk" className={inputCls} />
        </Field>
      </div>

      {/* Bagian BAWAH: daftar item, bisa ditambah/dihapus (buat baru).
          Nama sama di beberapa baris DIBOLEHKAN (spesifikasi/pengguna/
          qty bisa beda). */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-extrabold uppercase tracking-wide text-[var(--text)]">
          {editing ? "Item Aset" : `Daftar Item (${items.length})`}
        </h3>
        {!editing && (
          <button
            type="button"
            onClick={() => setItems((list) => [...list, itemAsetBaru(kunciBerikut.current++)])}
            className={`flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-3 py-2 text-sm font-bold text-[var(--accent)] ${btnOutline}`}
          >
            <Plus size={16} /> Tambah Item
          </button>
        )}
      </div>

      <div className="mt-3 space-y-4">
        {items.map((item, idx) => {
          const namaOptions = byCat("nama_aset").filter(
            (m) => !item.jenis || !m.extra || m.extra === item.jenis,
          );
          const terkunci = item.tersimpanKodes != null;
          return (
            <fieldset
              key={item.kunci}
              disabled={terkunci || menyimpan}
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-extrabold text-[var(--text)]">
                  Item {idx + 1}
                  {item.nama ? <span className="font-semibold text-[var(--dim)]"> — {item.nama}</span> : null}
                </p>
                {terkunci ? (
                  <span className="rounded-full bg-green-100 px-2.5 py-1 text-xs font-bold text-green-800 dark:bg-green-950 dark:text-green-300">
                    Sudah tersimpan: {item.tersimpanKodes?.join(", ")}
                  </span>
                ) : (
                  !editing && items.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Hapus item ${idx + 1}`}
                      title={`Hapus item ${idx + 1}`}
                      onClick={() => setItems((list) => list.filter((it) => it.kunci !== item.kunci))}
                      className={`flex items-center gap-1.5 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-bold text-red-600 dark:border-red-900 dark:text-red-400 ${btnOutline}`}
                    >
                      <Trash2 size={14} /> Hapus Item
                    </button>
                  )
                )}
              </div>

              <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Jenis *">
                  {masterSelect("jenis", item.jenis, setItemField(item.kunci, "jenis"), "— Pilih jenis —", undefined, item.kunci, `Jenis item ${idx + 1}`)}
                </Field>
                <Field label="Nama Aset *">
                  {masterSelect("nama_aset", item.nama, (v) => pilihNamaItem(item.kunci, v), "— Pilih nama aset —", namaOptions, item.kunci, `Nama Aset item ${idx + 1}`)}
                </Field>
                <Field label="Spesifikasi">
                  <input {...FIELDS.createAsset.spesifikasi} aria-label={`Spesifikasi item ${idx + 1}`} value={item.spesifikasi} onChange={(e) => setItemField(item.kunci, "spesifikasi")(e.target.value)} placeholder="Merk / type / no. seri, boleh kosong" className={inputCls} />
                </Field>
                <Field label="Pengguna">
                  {masterSelect("pengguna", item.pengguna, setItemField(item.kunci, "pengguna"), "— Kosongkan bila tidak ada —", undefined, item.kunci, `Pengguna item ${idx + 1}`)}
                </Field>
                <Field label="Harga Beli (Rp)">
                  <input {...FIELDS.createAsset.hargaBeli} aria-label={`Harga Beli item ${idx + 1}`} type="number" inputMode="numeric" value={item.hargaBeli} onChange={(e) => setItemField(item.kunci, "hargaBeli")(e.target.value)} placeholder="0" className={inputCls} />
                </Field>
                <Field label="Harga Pasar (Rp, boleh kosong)">
                  <input {...FIELDS.createAsset.hargaPasar} aria-label={`Harga Pasar item ${idx + 1}`} type="number" inputMode="numeric" value={item.hargaPasar} onChange={(e) => setItemField(item.kunci, "hargaPasar")(e.target.value)} placeholder="Kosongkan bila belum tahu" className={inputCls} />
                </Field>
                <Field label="Keterangan (Kondisi)">
                  <select aria-label={`Keterangan kondisi item ${idx + 1}`} value={item.keterangan} onChange={(e) => setItemField(item.kunci, "keterangan")(e.target.value)} className={inputCls}>
                    {KONDISI.map((k) => <option key={k} value={k}>{k}</option>)}
                  </select>
                </Field>
                <Field label="Status">
                  <select aria-label={`Status item ${idx + 1}`} value={item.status} onChange={(e) => setItemField(item.kunci, "status")(e.target.value)} className={inputCls}>
                    {STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </Field>
                {!editing && (
                  <Field label="Qty (Jumlah Unit)">
                    <input {...FIELDS.createAsset.jumlah} aria-label={`Qty jumlah unit item ${idx + 1}`} type="number" inputMode="numeric" value={item.jumlah} onChange={(e) => setItemField(item.kunci, "jumlah")(e.target.value)} className={inputCls} />
                    <span className="mt-1 block text-xs text-[var(--dim)]">
                      Qty lebih dari 1 dibuat jadi unit terpisah, masing-masing nomor asetnya beda.
                    </span>
                  </Field>
                )}
                <Field label="Catatan">
                  <input {...FIELDS.createAsset.catatan} aria-label={`Catatan item ${idx + 1}`} value={item.catatan} onChange={(e) => setItemField(item.kunci, "catatan")(e.target.value)} placeholder="Boleh kosong" className={inputCls} />
                </Field>
                <Field label="Foto Barang">
                  <label className="flex h-11 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm font-semibold text-[var(--dim)]">
                    <Camera size={18} className="text-[var(--accent)]" />
                    {item.fotoPreview ? "Ganti foto" : "Pilih foto (boleh kosong)"}
                    <input
                      aria-label={`Foto barang item ${idx + 1}`}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void pilihFotoItem(item.kunci, e.target.files?.[0])}
                    />
                  </label>
                </Field>
              </div>

              {item.fotoPreview && (
                <img src={item.fotoPreview} alt={`Pratinjau foto aset item ${idx + 1}`} className="mt-4 h-32 w-32 rounded-xl border border-[var(--border)] object-cover" />
              )}
              {item.hargaBeli !== "" && Number(item.hargaBeli) > 0 && (
                <p className="mt-3 text-sm text-[var(--dim)]">
                  Harga beli: <strong className="text-[var(--text)]">{rupiah(Number(item.hargaBeli))}</strong>
                  {item.hargaPasar !== "" && <> · Harga pasar: <strong className="text-[var(--text)]">{rupiah(Number(item.hargaPasar))}</strong></>}
                </p>
              )}
              {item.errorSimpan && !terkunci && (
                <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700 dark:bg-red-950 dark:text-red-300">
                  Item {idx + 1} gagal disimpan: {item.errorSimpan}
                </p>
              )}
            </fieldset>
          );
        })}
      </div>

      {!editing && items.length > 1 && (
        <p className="mt-4 text-sm text-[var(--dim)]">
          Total: <strong className="text-[var(--text)]">{items.length} item · {totalUnit} unit</strong>
          {totalHargaBeli > 0 && <> · nilai harga beli <strong className="text-[var(--text)]">{rupiah(totalHargaBeli)}</strong></>}
        </p>
      )}

      {editing?.fotoUrl && items[0]?.fotoPreview && !items[0]?.foto && !hapusFoto && !confirmHapusFoto && (
        <button type="button" onClick={() => setConfirmHapusFoto(true)} className={`mt-4 flex items-center gap-2 rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-600 dark:border-red-800 ${btnOutline}`}>
          <Trash2 size={15} /> Hapus foto
        </button>
      )}
      {confirmHapusFoto && (
        <div className="mt-4 rounded-xl bg-red-50 p-3 dark:bg-red-950">
          <p className="text-sm font-semibold text-red-800 dark:text-red-200">
            Hapus foto aset ini? Foto akan dihapus saat perubahan disimpan.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => {
                ubahItem(items[0].kunci, { fotoPreview: null });
                setHapusFoto(true);
                setConfirmHapusFoto(false);
              }}
              className={`rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white ${btnAksi}`}
            >
              Ya, Hapus Foto
            </button>
            <button type="button" onClick={() => setConfirmHapusFoto(false)} className={`rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-semibold text-[var(--text)] ${btnOutline}`}>
              Batal
            </button>
          </div>
        </div>
      )}
      {hapusFoto && (
        <p className="mt-2 text-sm font-medium text-red-600 dark:text-red-400">Foto akan dihapus saat perubahan disimpan.</p>
      )}
      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700 dark:bg-red-950 dark:text-red-300">
          {error}
        </p>
      )}
      {/* Tombol tetap terlihat saat daftar item panjang di-scroll.
          Footer melebar penuh selebar panel (-mx-5 meniadakan padding
          wadah scroll) + latar solid + garis atas, supaya isi form
          tidak mengintip di samping/bawah tombol (Zan, 17 Des 2026). */}
      <div className="sticky bottom-0 z-10 -mx-5 mt-6 flex flex-wrap gap-2 border-t border-[var(--border)] bg-[var(--surface)] px-5 py-3">
        <button type="submit" disabled={menyimpan} className={`rounded-lg bg-[var(--accent)] px-6 py-3 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
          {menyimpan
            ? "Menyimpan…"
            : editing
              ? "Simpan Perubahan"
              : adaTersimpan
                ? "Simpan Lagi Item yang Gagal"
                : items.length > 1
                  ? `Simpan ${items.length} Item`
                  : "Simpan Aset"}
        </button>
        <button type="button" onClick={onCancel} disabled={menyimpan} className={`rounded-lg border border-[var(--border)] px-6 py-3 font-semibold text-[var(--text)] disabled:opacity-60 ${btnOutline}`}>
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
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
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
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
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
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
      const msg = `Penjualan ${asset.nama} (${asset.kode}) dibatalkan`;
      setPesanJual(msg);
      onNotify(msg);
      setConfirmBatalJual(false);
    },
    onError: (e) => setErrorJual(e instanceof Error ? e.message : "Gagal membatalkan penjualan"),
  });
  const bisaDijual = (asset.keterangan || "").toUpperCase().includes("RUSAK") && asset.status !== "TERJUAL";
  const rows: Array<[string, ReactNode]> = [
    ["Kode Aset", <span className="font-mono font-bold">{asset.kode}</span>],
    ["Group", asset.grup],
    ["Jenis", asset.jenis],
    ["Nama Aset", asset.nama],
    ["Spesifikasi", asset.spesifikasi ?? "—"],
    ["Divisi", asset.divisi],
    ["Lokasi", asset.lokasi ?? "—"],
    ["Ruangan", asset.ruangan ?? "—"],
    ["Pengguna", asset.pengguna ?? "—"],
    ["Harga Beli", rupiah(asset.hargaBeli)],
    ["Harga Pasar", rupiah(asset.hargaPasar)],
    ["Tanggal Masuk", tanggalID(asset.tanggalMasuk)],
    ["Tahun Perolehan", asset.tahunPerolehan != null ? String(asset.tahunPerolehan) : "—"],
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
    <PortalKeShell>
    <div className="animasi-backdrop fixed inset-0 z-40 flex items-end bg-black/50 sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-label={`Detail aset ${asset.kode}`}>
      <div className="animasi-panel-modal max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-5 pb-safe sm:max-w-lg sm:rounded-3xl">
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
              Menu jual hanya untuk aset berkondisi rusak. Kalau aset ini rusak, ubah kondisinya jadi Rusak Ringan atau Rusak Berat lewat Edit Aset, lalu jual dari sini.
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
    </PortalKeShell>
  );
}

/* ---------------- Data Master ---------------- */

/* ---------------- Data Kendaraan ----------------
   Port dari demo artifact (10 Des 2026). Perbedaan dari artifact:
   - Tombol "Impor Data FFI HORECA - KOPO" TIDAK ikut: data FFI masuk
     lewat seed SQL (supabase/seed-ffi-horeca-kopo.sql), bukan impor in-app.
   - KendaraanView menerima onGo supaya tombol "Dashboard" bisa membuka
     Dashboard Kendaraan di HP (menu bawah hanya memuat Data Kendaraan). */

interface KendaraanFormState {
  pic: string;
  nomorPolisi: string;
  merk: string;
  jenisKendaraan: string;
  kategori: string;
  divisi: string;
  tahun: string;
  noRangka: string;
  noMesin: string;
  noBpkb: string;
  tglPerpanjangStnk: string;
  tglPajak: string;
  noKir: string;
  tglKir: string;
  kondisi: string;
  tanggalBeli: string;
  harga: string;
  catatan: string;
}

const KENDARAAN_KOSONG: KendaraanFormState = {
  pic: "",
  nomorPolisi: "",
  merk: "",
  jenisKendaraan: "",
  kategori: "Pengiriman",
  divisi: "",
  tahun: "",
  noRangka: "",
  noMesin: "",
  noBpkb: "",
  tglPerpanjangStnk: "",
  tglPajak: "",
  noKir: "",
  tglKir: "",
  kondisi: "Baik",
  tanggalBeli: "",
  harga: "",
  catatan: "",
};

function statusTanggal(iso: string | null): { teks: string; kelas: string } | null {
  if (!iso) return null;
  const hariIni = new Date();
  hariIni.setHours(0, 0, 0, 0);
  const [y = 1970, m = 1, d = 1] = iso.split("-").map(Number);
  const selisih = Math.round((new Date(y, m - 1, d).getTime() - hariIni.getTime()) / 86400000);
  if (selisih < 0)
    return { teks: `Lewat ${-selisih} hari`, kelas: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300" };
  if (selisih <= 30)
    return { teks: selisih === 0 ? "Hari ini" : `${selisih} hari lagi`, kelas: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" };
  return null;
}

function KendaraanView({ kendaraan, servis, onGo, onKartuService, notify }: { kendaraan: Kendaraan[]; servis: Servis[]; onGo: (v: View) => void; onKartuService: (plat: string) => void; notify: (m: string) => void }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [filterKategori, setFilterKategori] = useState("");
  const [filterDivisi, setFilterDivisi] = useState("");
  const [filterMerk, setFilterMerk] = useState("");
  const [filterJenisKendaraan, setFilterJenisKendaraan] = useState("");
  const [filterKondisi, setFilterKondisi] = useState("");
  const [filterTahun, setFilterTahun] = useState("");
  /* Rentang harga + tanggal beli (panel filter NHC, Zan 10 Des 2026). */
  const [filterHargaDari, setFilterHargaDari] = useState("");
  const [filterHargaSampai, setFilterHargaSampai] = useState("");
  const [filterTglBeliDari, setFilterTglBeliDari] = useState("");
  const [filterTglBeliSampai, setFilterTglBeliSampai] = useState("");
  /* Panel filter collapsible (default tertutup, gaya NHC). */
  const [panelFilterTerbuka, setPanelFilterTerbuka] = useState(false);
  /* Paginasi Data Kendaraan: default 12 baris per halaman, bukan 10
     (Zan, 18 Des 2026) — pas grid kartu 3 kolom x 4 baris di desktop
     dan 2 kolom x 6 baris di tablet. Opsi lain tetap 25/50/100. */
  const [halaman, setHalaman] = useState(1);
  const [perHalaman, setPerHalaman] = useState(12);
  /* Pencarian/filter berubah → kembali ke halaman 1. */
  useEffect(() => { setHalaman(1); }, [search, filterKategori, filterDivisi, filterMerk, filterJenisKendaraan, filterKondisi, filterTahun, filterHargaDari, filterHargaSampai, filterTglBeliDari, filterTglBeliSampai]);
  const [form, setForm] = useState<KendaraanFormState | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [hapusTarget, setHapusTarget] = useState<Kendaraan | null>(null);

  const set = (k: keyof KendaraanFormState) => (v: string) =>
    setForm((f) => (f ? { ...f, [k]: v } : f));

  const simpan = useMutation({
    mutationFn: async () => {
      if (!form) return;
      const base = {
        pic: form.pic.trim() || undefined,
        nomorPolisi: form.nomorPolisi.trim(),
        merk: form.merk.trim(),
        jenisKendaraan: form.jenisKendaraan.trim(),
        kategori: form.kategori || undefined,
        divisi: form.divisi.trim() || undefined,
        tahun: form.tahun === "" ? null : Number(form.tahun),
        noRangka: form.noRangka.trim() || undefined,
        noMesin: form.noMesin.trim() || undefined,
        noBpkb: form.noBpkb.trim() || undefined,
        tglPerpanjangStnk: form.tglPerpanjangStnk || null,
        tglPajak: form.tglPajak || null,
        noKir: form.noKir.trim() || undefined,
        tglKir: form.tglKir || null,
        kondisi: form.kondisi.trim(),
        tanggalBeli: form.tanggalBeli || null,
        harga: form.harga === "" ? null : Number(form.harga),
        catatan: form.catatan.trim() || undefined,
      };
      if (editingId != null) {
        await api.updateKendaraan({ token: sesiToken(), id: editingId, ...base });
      } else {
        await api.createKendaraan({ token: sesiToken(), ...base });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
      notify(editingId != null ? "Data kendaraan berhasil diubah" : "Kendaraan berhasil ditambahkan");
      setForm(null);
      setEditingId(null);
      setError("");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Gagal menyimpan kendaraan"),
  });

  const hapus = useMutation({
    mutationFn: (id: number) => api.deleteKendaraan({ token: sesiToken(), id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
      notify(`Kendaraan ${hapusTarget?.nomorPolisi ?? ""} dihapus`);
      setHapusTarget(null);
    },
    onError: (e) => notify(e instanceof Error ? e.message : "Gagal menghapus kendaraan"),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setError("");
    if (!form.nomorPolisi.trim()) return setError("Nomor polisi wajib diisi");
    if (!form.merk.trim()) return setError("Merk wajib diisi");
    if (!form.jenisKendaraan.trim()) return setError("Jenis kendaraan wajib diisi");
    if (!form.kondisi.trim()) return setError("Kondisi wajib diisi");
    simpan.mutate();
  }

  function bukaEdit(k: Kendaraan) {
    setEditingId(k.id);
    setError("");
    setForm({
      pic: k.pic ?? "",
      nomorPolisi: k.nomorPolisi,
      merk: k.merk,
      jenisKendaraan: k.jenisKendaraan,
      kategori: k.kategori ?? "Pengiriman",
      divisi: k.divisi ?? "",
      tahun: k.tahun != null ? String(k.tahun) : "",
      noRangka: k.noRangka ?? "",
      noMesin: k.noMesin ?? "",
      noBpkb: k.noBpkb ?? "",
      tglPerpanjangStnk: k.tglPerpanjangStnk ?? "",
      tglPajak: k.tglPajak ?? "",
      noKir: k.noKir ?? "",
      tglKir: k.tglKir ?? "",
      kondisi: k.kondisi,
      tanggalBeli: k.tanggalBeli ?? "",
      harga: k.harga != null ? String(k.harga) : "",
      catatan: k.catatan ?? "",
    });
  }

  const q = search.trim().toLowerCase();
  /* Filter cascading (Zan, 10 Des 2026): opsi tiap dropdown dihitung dari
     kendaraan yang cocok dengan pencarian + filter lain yang aktif. */
  const cocokCariKendaraan = (k: Kendaraan) =>
    !q ||
    [k.nomorPolisi, k.merk, k.jenisKendaraan, k.kategori ?? "", k.divisi ?? "", k.pic ?? "", k.noRangka ?? "", k.noMesin ?? ""]
      .join(" ")
      .toLowerCase()
      .includes(q);
  function cocokFilterKendaraan(
    k: Kendaraan,
    kecuali?: "kategori" | "divisi" | "merk" | "jenis" | "kondisi" | "tahun",
  ) {
    if (kecuali !== "kategori" && filterKategori && k.kategori !== filterKategori) return false;
    if (kecuali !== "divisi" && filterDivisi && k.divisi !== filterDivisi) return false;
    if (kecuali !== "merk" && filterMerk && k.merk !== filterMerk) return false;
    if (kecuali !== "jenis" && filterJenisKendaraan && k.jenisKendaraan !== filterJenisKendaraan) return false;
    if (kecuali !== "kondisi" && filterKondisi && k.kondisi !== filterKondisi) return false;
    if (kecuali !== "tahun" && filterTahun && String(k.tahun ?? "") !== filterTahun) return false;
    /* Rentang harga + tanggal beli (bukan dropdown — selalu ikut
       menyempitkan opsi dropdown lain, tapi tidak punya opsi sendiri).
       Harga/tanggal kosong tidak memenuhi rentang yang sedang aktif. */
    const dari = filterHargaDari === "" ? null : Number(filterHargaDari);
    const sampai = filterHargaSampai === "" ? null : Number(filterHargaSampai);
    if (dari != null && (k.harga == null || k.harga < dari)) return false;
    if (sampai != null && (k.harga == null || k.harga > sampai)) return false;
    if (filterTglBeliDari && (k.tanggalBeli == null || k.tanggalBeli < filterTglBeliDari)) return false;
    if (filterTglBeliSampai && (k.tanggalBeli == null || k.tanggalBeli > filterTglBeliSampai)) return false;
    return true;
  }
  const dasarCariKendaraan = kendaraan.filter(cocokCariKendaraan);
  const tampil = dasarCariKendaraan.filter((k) => cocokFilterKendaraan(k));
  const opsiKategori = opsiFilter(dasarCariKendaraan.filter((k) => cocokFilterKendaraan(k, "kategori")), (k) => k.kategori);
  const opsiDivisiKendaraan = opsiFilter(dasarCariKendaraan.filter((k) => cocokFilterKendaraan(k, "divisi")), (k) => k.divisi);
  const opsiMerk = opsiFilter(dasarCariKendaraan.filter((k) => cocokFilterKendaraan(k, "merk")), (k) => k.merk);
  const opsiJenisKendaraan = opsiFilter(dasarCariKendaraan.filter((k) => cocokFilterKendaraan(k, "jenis")), (k) => k.jenisKendaraan);
  const opsiKondisiKendaraan = opsiFilter(dasarCariKendaraan.filter((k) => cocokFilterKendaraan(k, "kondisi")), (k) => k.kondisi);
  const opsiTahun = opsiFilter(dasarCariKendaraan.filter((k) => cocokFilterKendaraan(k, "tahun")), (k) => k.tahun);

  /* Pilihan filter yang jadi tidak valid karena filter lain berubah
     dibersihkan otomatis — jangan biarkan keadaan buntu 0 baris. */
  useEffect(() => {
    if (filterKategori && !opsiKategori.includes(filterKategori)) setFilterKategori("");
    if (filterDivisi && !opsiDivisiKendaraan.includes(filterDivisi)) setFilterDivisi("");
    if (filterMerk && !opsiMerk.includes(filterMerk)) setFilterMerk("");
    if (filterJenisKendaraan && !opsiJenisKendaraan.includes(filterJenisKendaraan)) setFilterJenisKendaraan("");
    if (filterKondisi && !opsiKondisiKendaraan.includes(filterKondisi)) setFilterKondisi("");
    if (filterTahun && !opsiTahun.includes(filterTahun)) setFilterTahun("");
  }, [search, filterKategori, filterDivisi, filterMerk, filterJenisKendaraan, filterKondisi, filterTahun, filterHargaDari, filterHargaSampai, filterTglBeliDari, filterTglBeliSampai]);

  /* Jumlah filter aktif di panel (untuk badge tombol filter). */
  const jumlahFilterAktif = [
    filterKategori, filterDivisi, filterMerk, filterJenisKendaraan, filterKondisi,
    filterTahun, filterHargaDari, filterHargaSampai, filterTglBeliDari, filterTglBeliSampai,
  ].filter(Boolean).length;
  function resetFilterKendaraan() {
    setFilterKategori("");
    setFilterDivisi("");
    setFilterMerk("");
    setFilterJenisKendaraan("");
    setFilterKondisi("");
    setFilterTahun("");
    setFilterHargaDari("");
    setFilterHargaSampai("");
    setFilterTglBeliDari("");
    setFilterTglBeliSampai("");
  }
  /* Paginasi kartu kendaraan (jumlah baris = kartu yang tampil). */
  const totalHalaman = Math.max(1, Math.ceil(tampil.length / perHalaman));
  const halamanAktif = Math.min(halaman, totalHalaman);
  const tampilHalaman = tampil.slice(
    (halamanAktif - 1) * perHalaman,
    halamanAktif * perHalaman,
  );
  const tampilDari = tampil.length === 0 ? 0 : (halamanAktif - 1) * perHalaman + 1;
  const tampilSampai = Math.min(halamanAktif * perHalaman, tampil.length);
  const perluPerhatian = kendaraan.filter((k) =>
    [k.tglPerpanjangStnk, k.tglPajak, k.tglKir].some((t) => statusTanggal(t) != null),
  ).length;
  /* Riwayat servis per plat (untuk cuplikan di kartu kendaraan). */
  const riwayatPerPlat = useMemo(() => {
    const map = new Map<string, Servis[]>();
    for (const s of servis) {
      const arr = map.get(s.nomorPolisi);
      if (arr) arr.push(s);
      else map.set(s.nomorPolisi, [s]);
    }
    return map;
  }, [servis]);

  const barisTanggal = (label: string, iso: string | null, tampilStatus = true) => {
    const st = tampilStatus ? statusTanggal(iso) : null;
    return (
      <div className="flex items-center justify-between gap-2 py-1">
        <span className="text-xs font-semibold text-[var(--dim)]">{label}</span>
        <span className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text)]">
          {iso ? tanggalID(iso) : "—"}
          {st && <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${st.kelas}`}>{st.teks}</span>}
        </span>
      </div>
    );
  };
  const barisTeks = (label: string, nilai: string | null) => (
    <div className="flex items-center justify-between gap-2 py-1">
      <span className="shrink-0 text-xs font-semibold text-[var(--dim)]">{label}</span>
      <span className="break-all text-right text-sm font-semibold text-[var(--text)]">{nilai ?? "—"}</span>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="text-[var(--accent)]"><Car size={20} /></div>
          <p className="mt-2 text-xl font-extrabold text-[var(--text)]">{kendaraan.length}</p>
          <p className="text-xs font-semibold text-[var(--dim)]">Total Kendaraan</p>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="text-[var(--accent)]"><AlertTriangle size={20} /></div>
          <p className="mt-2 text-xl font-extrabold text-[var(--text)]">{perluPerhatian}</p>
          <p className="text-xs font-semibold text-[var(--dim)]">STNK / Pajak / KIR Lewat atau ≤ 30 Hari</p>
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-[var(--text)]">
            Data Kendaraan <span className="text-sm font-semibold text-[var(--dim)]">({tampil.length} dari {kendaraan.length} unit)</span>
          </h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onGo("dashboard-kendaraan")}
              className={`flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-4 py-2.5 text-sm font-bold text-[var(--text)] ${btnOutline}`}
            >
              <LayoutDashboard size={16} /> Dashboard
            </button>
            <button
              type="button"
              onClick={() => void eksporExcelKendaraan(kendaraan)}
              disabled={kendaraan.length === 0}
              className={`flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-4 py-2.5 text-sm font-bold text-[var(--text)] disabled:opacity-60 ${btnOutline}`}
            >
              <FileSpreadsheet size={16} /> Ekspor Excel
            </button>
            <button
              type="button"
              onClick={() => { setEditingId(null); setError(""); setForm({ ...KENDARAAN_KOSONG }); }}
              className={`flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white ${btnAksi}`}
            >
              <Plus size={16} /> Tambah Kendaraan
            </button>
          </div>
        </div>

        {/* Baris pencarian + tombol filter (panel gaya NHC,
            default tertutup supaya daftar tetap ringkas). */}
        <div className="mt-4 flex items-start gap-2">
          <div className="relative min-w-0 flex-1">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
            <input
              aria-label="Cari kendaraan"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nomor polisi, merk, rangka, mesin…"
              className={`${inputCls} pl-9`}
            />
          </div>
          <button
            type="button"
            onClick={() => setPanelFilterTerbuka((v) => !v)}
            aria-expanded={panelFilterTerbuka}
            aria-label={`${panelFilterTerbuka ? "Tutup" : "Buka"} panel filter${jumlahFilterAktif > 0 ? `, ${jumlahFilterAktif} filter aktif` : ""}`}
            title="Filter"
            className={`relative mt-1 shrink-0 rounded-lg border p-2.5 ${jumlahFilterAktif > 0 ? "border-[var(--accent)] bg-[var(--surface)] text-[var(--accent)]" : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"} ${btnOutline}`}
          >
            <Filter size={17} />
            {jumlahFilterAktif > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[11px] font-extrabold text-white ring-2 ring-[var(--surface)]">
                {jumlahFilterAktif}
              </span>
            )}
          </button>
        </div>
        {panelFilterTerbuka && (
          <div className="animasi-buka mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3 sm:p-4">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <select aria-label="Filter kategori kendaraan" value={filterKategori} onChange={(e) => setFilterKategori(e.target.value)} className={inputCls}>
                <option value="">Semua Kategori</option>
                {opsiKategori.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
              <select aria-label="Filter divisi kendaraan" value={filterDivisi} onChange={(e) => setFilterDivisi(e.target.value)} className={inputCls}>
                <option value="">Semua Divisi</option>
                {opsiDivisiKendaraan.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              <select aria-label="Filter merk kendaraan" value={filterMerk} onChange={(e) => setFilterMerk(e.target.value)} className={inputCls}>
                <option value="">Semua Merk</option>
                {opsiMerk.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
              <select aria-label="Filter jenis kendaraan" value={filterJenisKendaraan} onChange={(e) => setFilterJenisKendaraan(e.target.value)} className={inputCls}>
                <option value="">Semua Jenis Kendaraan</option>
                {opsiJenisKendaraan.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
              <select aria-label="Filter kondisi kendaraan" value={filterKondisi} onChange={(e) => setFilterKondisi(e.target.value)} className={inputCls}>
                <option value="">Semua Kondisi</option>
                {opsiKondisiKendaraan.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
              <select aria-label="Filter tahun kendaraan" value={filterTahun} onChange={(e) => setFilterTahun(e.target.value)} className={inputCls}>
                <option value="">Semua Tahun</option>
                {opsiTahun.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
              <label className="block text-xs font-bold text-[var(--text)]">
                Harga Dari
                <input type="number" inputMode="numeric" min={0} aria-label="Harga kendaraan dari" value={filterHargaDari} onChange={(e) => setFilterHargaDari(e.target.value)} placeholder="Rp" className={inputCls} />
              </label>
              <label className="block text-xs font-bold text-[var(--text)]">
                Harga Sampai
                <input type="number" inputMode="numeric" min={0} aria-label="Harga kendaraan sampai" value={filterHargaSampai} onChange={(e) => setFilterHargaSampai(e.target.value)} placeholder="Rp" className={inputCls} />
              </label>
              <label className="block text-xs font-bold text-[var(--text)]">
                Tgl Beli Dari
                <input type="date" aria-label="Tanggal beli dari" value={filterTglBeliDari} onChange={(e) => setFilterTglBeliDari(e.target.value)} className={inputCls} />
              </label>
              <label className="block text-xs font-bold text-[var(--text)]">
                Tgl Beli Sampai
                <input type="date" aria-label="Tanggal beli sampai" value={filterTglBeliSampai} onChange={(e) => setFilterTglBeliSampai(e.target.value)} className={inputCls} />
              </label>
            </div>
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={resetFilterKendaraan}
                disabled={jumlahFilterAktif === 0}
                className={`flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-bold text-[var(--dim)] disabled:opacity-40 ${btnOutline}`}
              >
                <X size={15} /> Reset Filter
              </button>
            </div>
          </div>
        )}

        {form && (
          <ModalForm judul={editingId != null ? `Edit Kendaraan ${form.nomorPolisi}` : "Tambah Kendaraan Baru"} onClose={() => { setForm(null); setEditingId(null); }} lebar="lg">
          <form onSubmit={submit}>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Nomor Polisi *">
                <input {...FIELDS.createKendaraan.nomorPolisi} aria-label="Nomor polisi" value={form.nomorPolisi} onChange={(e) => set("nomorPolisi")(e.target.value)} placeholder="B 1234 ABC" className={inputCls} />
              </Field>
              <Field label="Merk *">
                <input {...FIELDS.createKendaraan.merk} aria-label="Merk kendaraan" value={form.merk} onChange={(e) => set("merk")(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Jenis Kendaraan *">
                <input {...FIELDS.createKendaraan.jenisKendaraan} aria-label="Jenis kendaraan" value={form.jenisKendaraan} onChange={(e) => set("jenisKendaraan")(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Kategori">
                <select aria-label="Kategori kendaraan" value={form.kategori} onChange={(e) => set("kategori")(e.target.value)} className={inputCls}>
                  <option value="Pengiriman">Pengiriman</option>
                  <option value="Operasional">Operasional</option>
                </select>
              </Field>
              <Field label="Divisi">
                <input {...FIELDS.createKendaraan.divisi} aria-label="Divisi kendaraan" value={form.divisi} onChange={(e) => set("divisi")(e.target.value)} placeholder="FFI, KOPO MIX, KINO GT… (boleh kosong)" className={inputCls} />
              </Field>
              <Field label="PIC">
                <input {...FIELDS.createKendaraan.pic} aria-label="PIC kendaraan" value={form.pic} onChange={(e) => set("pic")(e.target.value)} placeholder="Boleh kosong" className={inputCls} />
              </Field>
              <Field label="Tahun">
                <input {...FIELDS.createKendaraan.tahun} aria-label="Tahun kendaraan" type="number" inputMode="numeric" value={form.tahun} onChange={(e) => set("tahun")(e.target.value)} placeholder="Boleh kosong" className={inputCls} />
              </Field>
              <Field label="Kondisi *">
                <input {...FIELDS.createKendaraan.kondisi} aria-label="Kondisi kendaraan" value={form.kondisi} onChange={(e) => set("kondisi")(e.target.value)} className={inputCls} />
              </Field>
              <Field label="No Rangka">
                <input {...FIELDS.createKendaraan.noRangka} aria-label="Nomor rangka" value={form.noRangka} onChange={(e) => set("noRangka")(e.target.value)} placeholder="Boleh kosong" className={inputCls} />
              </Field>
              <Field label="No Mesin">
                <input {...FIELDS.createKendaraan.noMesin} aria-label="Nomor mesin" value={form.noMesin} onChange={(e) => set("noMesin")(e.target.value)} placeholder="Boleh kosong" className={inputCls} />
              </Field>
              <Field label="No BPKB">
                <input {...FIELDS.createKendaraan.noBpkb} aria-label="Nomor BPKB" value={form.noBpkb} onChange={(e) => set("noBpkb")(e.target.value)} placeholder="Boleh kosong" className={inputCls} />
              </Field>
              <Field label="Tanggal Perpanjang STNK">
                <input aria-label="Tanggal perpanjang STNK" type="date" value={form.tglPerpanjangStnk} onChange={(e) => set("tglPerpanjangStnk")(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Tanggal Pajak Kendaraan">
                <input aria-label="Tanggal pajak kendaraan" type="date" value={form.tglPajak} onChange={(e) => set("tglPajak")(e.target.value)} className={inputCls} />
              </Field>
              <Field label="No KIR">
                <input {...FIELDS.createKendaraan.noKir} aria-label="Nomor KIR" value={form.noKir} onChange={(e) => set("noKir")(e.target.value)} placeholder="Boleh kosong" className={inputCls} />
              </Field>
              <Field label="Tgl KIR">
                <input aria-label="Tanggal KIR" type="date" value={form.tglKir} onChange={(e) => set("tglKir")(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Tanggal Beli">
                <input aria-label="Tanggal beli kendaraan" type="date" value={form.tanggalBeli} onChange={(e) => set("tanggalBeli")(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Harga (Rp)">
                <input {...FIELDS.createKendaraan.harga} aria-label="Harga kendaraan" type="number" inputMode="numeric" value={form.harga} onChange={(e) => set("harga")(e.target.value)} placeholder="Boleh kosong" className={inputCls} />
              </Field>
              <Field label="Catatan">
                <input {...FIELDS.createKendaraan.catatan} aria-label="Catatan kendaraan" value={form.catatan} onChange={(e) => set("catatan")(e.target.value)} placeholder="Boleh kosong" className={inputCls} />
              </Field>
            </div>
            {error && (
              <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700 dark:bg-red-950 dark:text-red-300">
                {error}
              </p>
            )}
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="submit" disabled={simpan.isPending} className={`rounded-lg bg-[var(--accent)] px-6 py-3 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
                {simpan.isPending ? "Menyimpan…" : editingId != null ? "Simpan Perubahan" : "Simpan Kendaraan"}
              </button>
              <button type="button" onClick={() => { setForm(null); setEditingId(null); }} className={`rounded-lg border border-[var(--border)] px-6 py-3 font-semibold text-[var(--text)] ${btnOutline}`}>
                Batal
              </button>
            </div>
          </form>
          </ModalForm>
        )}

        {tampil.length === 0 ? (
          <div className="py-14 text-center">
            <Car size={36} className="mx-auto text-[var(--dim)]" />
            <p className="mt-3 font-bold text-[var(--text)]">
              {kendaraan.length === 0 ? "Belum ada data kendaraan" : "Tidak ada kendaraan yang cocok"}
            </p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--dim)]">
              {kendaraan.length === 0
                ? "Tambah kendaraan pertama."
                : "Coba ubah kata kunci pencarian di atas."}
            </p>
          </div>
        ) : (
          <>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {tampilHalaman.map((k) => (
              <li key={k.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-lg font-extrabold tracking-wide text-[var(--text)]">{k.nomorPolisi}</p>
                    <p className="truncate text-sm font-semibold text-[var(--dim)]">
                      {k.merk} {k.jenisKendaraan}{k.tahun != null ? ` · ${k.tahun}` : ""}
                    </p>
                  </div>
                  <Badge text={k.kondisi} />
                </div>
                <div className="mt-3 divide-y divide-[var(--border)]">
                  {barisTeks("Kategori", k.kategori)}
                  {barisTeks("Divisi", k.divisi)}
                  {barisTeks("PIC", k.pic)}
                  {barisTeks("No Rangka", k.noRangka)}
                  {barisTeks("No Mesin", k.noMesin)}
                  {barisTeks("No BPKB", k.noBpkb)}
                  {barisTanggal("Perpanjang STNK", k.tglPerpanjangStnk)}
                  {barisTanggal("Pajak Kendaraan", k.tglPajak)}
                  {barisTeks("No KIR", k.noKir)}
                  {barisTanggal("Tgl KIR", k.tglKir)}
                  {barisTanggal("Tanggal Beli", k.tanggalBeli, false)}
                  {barisTeks("Harga", k.harga != null ? rupiah(k.harga) : null)}
                  {k.catatan && barisTeks("Catatan", k.catatan)}
                </div>
                {(() => {
                  const riwayat = riwayatPerPlat.get(k.nomorPolisi) ?? [];
                  if (riwayat.length === 0) return null;
                  const terakhir = riwayat[0];
                  const totalBiaya = riwayat.reduce((s, r) => s + (r.total ?? 0), 0);
                  const jmlItem = riwayat.filter((r) => (r.item ?? "").trim() !== "").length;
                  return (
                    <div className="mt-3 rounded-xl bg-[var(--surface)] p-3 ring-1 ring-[var(--border)]">
                      <div className="flex items-center justify-between gap-2">
                        <p className="flex min-w-0 items-center gap-1.5 text-xs font-extrabold text-[var(--text)]">
                          <Wrench size={14} className="shrink-0 text-[var(--accent)]" />
                          <span className="truncate">Riwayat Service · {jmlItem} item</span>
                        </p>
                        <span className="shrink-0 text-xs font-bold text-[var(--dim)]">{rupiah(totalBiaya)}</span>
                      </div>
                      <p className="mt-1.5 truncate text-xs text-[var(--dim)]">
                        Terakhir: {terakhir.tanggal ? tanggalID(terakhir.tanggal) : "tanpa tanggal"} · {terakhir.jenisService ?? terakhir.item ?? "Service"}
                      </p>
                      <button
                        type="button"
                        onClick={() => onKartuService(k.nomorPolisi)}
                        className={`mt-2 flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-bold text-white ${btnAksi}`}
                      >
                        Lihat Kartu Service <ArrowRight size={14} />
                      </button>
                    </div>
                  );
                })()}
                <div className="mt-3 grid grid-cols-2 gap-1.5">
                  <button type="button" aria-label={`Edit kendaraan ${k.nomorPolisi}`} onClick={() => bukaEdit(k)} className={`flex items-center justify-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2 text-xs font-bold text-[var(--accent)] ${btnOutline}`}>
                    <Pencil size={14} /> Edit
                  </button>
                  <button type="button" aria-label={`Hapus kendaraan ${k.nomorPolisi}`} onClick={() => setHapusTarget(k)} className={`flex items-center justify-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2 text-xs font-bold text-red-600 ${btnOutline}`}>
                    <Trash2 size={14} /> Hapus
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <BarPaginasi
            ringkasan={
              <>
                Menampilkan {tampilDari}–{tampilSampai} dari {tampil.length} kendaraan · Halaman {halamanAktif} dari {totalHalaman}
              </>
            }
            label="data kendaraan"
            halamanAktif={halamanAktif}
            totalHalaman={totalHalaman}
            perHalaman={perHalaman}
            opsiBaris={[12, 25, 50, 100]}
            onHalaman={setHalaman}
            onPerHalaman={(n) => { setPerHalaman(n); setHalaman(1); }}
          />
          </>
        )}
      </div>

      {hapusTarget && (
        <PortalKeShell>
        <div className="animasi-backdrop fixed inset-0 z-50 flex items-end bg-black/50 sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-label={`Konfirmasi hapus kendaraan ${hapusTarget.nomorPolisi}`}>
          <div className={panelKonfirmasiHapus}>
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-[var(--text)]">
              <Trash2 size={19} className="text-red-600" /> Hapus Kendaraan?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
              <strong className="text-[var(--text)]">{hapusTarget.nomorPolisi}</strong> ({hapusTarget.merk} {hapusTarget.jenisKendaraan}) akan dihapus permanen dari data kendaraan.
            </p>
            <div className="mt-6 flex gap-3">
              <button type="button" disabled={hapus.isPending} onClick={() => hapus.mutate(hapusTarget.id)} className={`flex-1 rounded-xl bg-red-600 px-4 py-3 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
                {hapus.isPending ? "Menghapus…" : "Ya, Hapus"}
              </button>
              <button type="button" onClick={() => setHapusTarget(null)} className={`flex-1 rounded-xl border border-[var(--border)] px-4 py-3 font-bold text-[var(--text)] ${btnOutline}`}>Batal</button>
            </div>
          </div>
        </div>
        </PortalKeShell>
      )}
    </div>
  );
}

function DashboardKendaraanView({
  kendaraan,
  onGo,
  notify,
}: {
  kendaraan: Kendaraan[];
  onGo: (v: View) => void;
  notify: (m: string) => void;
}) {
  const baik = kendaraan.filter((k) => k.kondisi.toUpperCase() === "BAIK").length;
  const totalHarga = kendaraan.reduce((s, k) => s + (k.harga ?? 0), 0);
  const perhatian = kendaraan
    .flatMap((k) =>
      (
        [
          ["Perpanjang STNK", k.tglPerpanjangStnk],
          ["Pajak Kendaraan", k.tglPajak],
          ["Tgl KIR", k.tglKir],
        ] as Array<[string, string | null]>
      )
        .filter(([, t]) => statusTanggal(t) != null)
        .map(([label, t]) => ({ kendaraan: k, label, tanggal: t as string, status: statusTanggal(t) })),
    )
    .sort((a, b) => a.tanggal.localeCompare(b.tanggal));
  const perKondisi = [...kendaraan.reduce((map, k) => {
    map.set(k.kondisi, (map.get(k.kondisi) ?? 0) + 1);
    return map;
  }, new Map<string, number>())]
    .map(([name, value]) => ({ name, value }))
    .sort((x, y) => y.value - x.value);
  const perKategori = [...kendaraan.reduce((map, k) => {
    const kat = k.kategori ?? "Belum diisi";
    map.set(kat, (map.get(kat) ?? 0) + 1);
    return map;
  }, new Map<string, number>())]
    .map(([name, value]) => ({ name, value }))
    .sort((x, y) => y.value - x.value);
  const perDivisiKen = [...kendaraan.reduce((map, k) => {
    const d = k.divisi ?? "Belum diisi";
    map.set(d, (map.get(d) ?? 0) + 1);
    return map;
  }, new Map<string, number>())]
    .map(([name, value]) => ({ name, value }))
    .sort((x, y) => y.value - x.value);

  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-[var(--navy)] via-[var(--navy2)] to-[#1d4e79] p-5 text-white shadow-lg sm:p-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-orange-300">Dashboard Kendaraan</p>
        <h2 className="mt-1 text-2xl font-extrabold leading-tight sm:text-3xl">
          {kendaraan.length} unit kendaraan terdaftar
        </h2>
        <p className="mt-1 max-w-xl text-sm leading-relaxed text-slate-200">
          {baik} unit kondisi baik
          {perhatian.length > 0
            ? `, ${perhatian.length} dokumen STNK/pajak/KIR lewat atau jatuh tempo ≤ 30 hari.`
            : ", tidak ada dokumen STNK/pajak/KIR yang lewat atau jatuh tempo ≤ 30 hari."}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button onClick={() => onGo("kendaraan")} className={`flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white shadow ${btnAksi}`}>
            <Car size={17} /> Data Kendaraan
          </button>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { icon: <Car size={20} />, label: "Total Kendaraan", value: String(kendaraan.length) },
          { icon: <CheckCircle2 size={20} />, label: "Kondisi Baik", value: String(baik) },
          { icon: <AlertTriangle size={20} />, label: "Dokumen Perlu Perhatian", value: String(perhatian.length) },
          { icon: <Wallet size={20} />, label: "Total Harga Tercatat", value: rupiah(totalHarga) },
        ].map((c) => (
          <div key={c.label} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="text-[var(--accent)]">{c.icon}</div>
            <p className="mt-2 truncate text-xl font-extrabold text-[var(--text)]">{c.value}</p>
            <p className="text-xs font-semibold text-[var(--dim)]">{c.label}</p>
          </div>
        ))}
      </div>

      {kendaraan.length === 0 ? (
        <section className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-8 text-center">
          <Car size={40} className="mx-auto text-[var(--accent)]" />
          <h3 className="mt-3 text-lg font-extrabold text-[var(--text)]">Belum ada data kendaraan</h3>
          <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--dim)]">
            Tambah kendaraan manual di menu Data Kendaraan.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button onClick={() => onGo("kendaraan")} className={`rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white ${btnAksi}`}>
              Ke Data Kendaraan
            </button>
          </div>
        </section>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-5" aria-label="Dokumen kendaraan perlu perhatian">
            <h3 className="font-extrabold text-[var(--text)]">STNK / Pajak / KIR Perlu Perhatian</h3>
            {perhatian.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--dim)]">
                Tidak ada yang lewat atau jatuh tempo dalam 30 hari ke depan.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {perhatian.map((p, i) => (
                  <li key={`${p.kendaraan.id}-${p.label}-${i}`} className="flex items-center justify-between gap-2 rounded-xl bg-[var(--surface2)] px-3 py-2.5 ring-1 ring-[var(--border)]">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[var(--text)]">
                        {p.label} · {p.kendaraan.nomorPolisi}
                      </p>
                      <p className="text-xs text-[var(--dim)]">{tanggalID(p.tanggal)}</p>
                    </div>
                    {p.status && (
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${p.status.kelas}`}>
                        {p.status.teks}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <h3 className="mt-5 font-extrabold text-[var(--text)]">Kondisi Kendaraan</h3>
            <ul className="mt-2 space-y-1.5">
              {perKondisi.map((k) => (
                <li key={k.name} className="flex items-center justify-between text-sm">
                  <Badge text={k.name} />
                  <span className="font-bold text-[var(--text)]">{k.value} unit</span>
                </li>
              ))}
            </ul>
            <h3 className="mt-5 font-extrabold text-[var(--text)]">Kategori Kendaraan</h3>
            <ul className="mt-2 space-y-1.5">
              {perKategori.map((k) => (
                <li key={k.name} className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-[var(--text)]">{k.name}</span>
                  <span className="font-bold text-[var(--text)]">{k.value} unit</span>
                </li>
              ))}
            </ul>
            <h3 className="mt-5 font-extrabold text-[var(--text)]">Kendaraan per Divisi</h3>
            <ul className="mt-2 space-y-1.5">
              {perDivisiKen.map((k) => (
                <li key={k.name} className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-[var(--text)]">{k.name}</span>
                  <span className="font-bold text-[var(--text)]">{k.value} unit</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-5" aria-label="Daftar kendaraan">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-extrabold text-[var(--text)]">Daftar Kendaraan</h3>
              <button onClick={() => onGo("kendaraan")} className={`flex items-center gap-1 text-sm font-bold text-[var(--accent)] ${btnTeks}`}>
                Lihat semua <ArrowRight size={15} />
              </button>
            </div>
            <ul className="mt-3 space-y-2">
              {kendaraan.slice(0, 10).map((k) => (
                <li key={k.id}>
                  <button
                    type="button"
                    onClick={() => onGo("kendaraan")}
                    aria-label={`Lihat data kendaraan ${k.nomorPolisi}`}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl bg-[var(--surface2)] px-3 py-2.5 text-left ring-1 ring-[var(--border)] ${btnTeks}`}
                  >
                    <span className="min-w-0">
                      <span className="block font-mono text-sm font-extrabold text-[var(--text)]">{k.nomorPolisi}</span>
                      <span className="block truncate text-xs text-[var(--dim)]">
                        {k.merk} {k.jenisKendaraan}{k.tahun != null ? ` · ${k.tahun}` : ""}{k.pic ? ` · PIC ${k.pic}` : ""}
                      </span>
                    </span>
                    <Badge text={k.kondisi} />
                  </button>
                </li>
              ))}
            </ul>
            {kendaraan.length > 10 && (
              <p className="mt-3 text-xs text-[var(--dim)]">
                Menampilkan 10 dari {kendaraan.length} kendaraan
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

/* ---------------- Monitoring Service ----------------
   Rekap service kendaraan per divisi (10 Des 2026): data dari
   getData (servis + kendaraan). Semua angka DIHITUNG dari baris
   servis — tidak ada tabel ringkasan tersimpan.
   - KM terakhir = KM akhir terbesar (fallback KM awal).
   - KM ganti oli terakhir = KM terbesar pada baris yang jenisnya
     mengandung "Oli"; target oli = KM itu + 6.000 KM.
   - Kolom "KM Ganti Oli"/"Target Oli" di file Excel berisi error
     formula (#NAME?) sehingga TIDAK pernah diimpor. */

function kmServis(s: Servis): number | null {
  return s.kmAkhir ?? s.kmAwal ?? null;
}

/* ATURAN "Jml Item" (sesuai rumus file Excel): yang dihitung sebagai item
   adalah baris yang kolom Item-nya terisi. Baris yang hanya punya Jenis
   (tanpa Item) tetap tercatat dan masuk total biaya, tapi tidak dihitung
   sebagai item — D 8154 DN: 7 baris / 5 item; D 8826 EC: 6 baris / 5 item.
   jmlBaris = semua baris tercatat (untuk catatan kaki). */
function ringkasanServisUnit(rows: Servis[]) {
  const jmlBaris = rows.length;
  const jmlItem = rows.filter((r) => (r.item ?? "").trim() !== "").length;
  const totalBiaya = rows.reduce((s, r) => s + (r.total ?? 0), 0);
  const kmTerakhir = rows.reduce<number | null>((m, r) => {
    const km = kmServis(r);
    return km == null ? m : m == null ? km : Math.max(m, km);
  }, null);
  const kmOli = rows
    .filter((r) => (r.jenisService ?? "").toLowerCase().includes("oli"))
    .reduce<number | null>((m, r) => {
      const km = kmServis(r);
      return km == null ? m : m == null ? km : Math.max(m, km);
    }, null);
  return {
    jmlBaris,
    jmlItem,
    totalBiaya,
    kmTerakhir,
    kmOliTerakhir: kmOli,
    targetOli: kmOli == null ? null : kmOli + 6000,
  };
}

function MonitoringServiceView({
  kendaraan,
  servis,
  onKartuService,
}: {
  kendaraan: Kendaraan[];
  servis: Servis[];
  onKartuService: (plat: string) => void;
}) {
  const [filterDivisi, setFilterDivisi] = useState("");
  const [filterKondisi, setFilterKondisi] = useState("");
  const [filterMerk, setFilterMerk] = useState("");
  const [filterJenisKendaraan, setFilterJenisKendaraan] = useState("");
  const [search, setSearch] = useState("");
  /* Rentang tanggal service (panel filter NHC, Zan 10 Des 2026): unit
     yang tampil adalah yang punya ≥1 baris servis dalam rentang; ringkasan
     per unit + kartu dihitung dari baris dalam rentang itu. */
  const [filterTglDari, setFilterTglDari] = useState("");
  const [filterTglSampai, setFilterTglSampai] = useState("");
  /* Panel filter collapsible (default tertutup, gaya NHC). */
  const [panelFilterTerbuka, setPanelFilterTerbuka] = useState(false);
  /* Paginasi + jumlah baris per halaman (Zan, 10 Des 2026): 10/25/50/100. */
  const [halaman, setHalaman] = useState(1);
  const [perHalaman, setPerHalaman] = useState(10);
  /* Filter berubah → kembali ke halaman 1. */
  useEffect(() => { setHalaman(1); }, [filterDivisi, filterKondisi, filterMerk, filterJenisKendaraan, search, filterTglDari, filterTglSampai]);

  type UnitMonitoring = { plat: string; ken: Kendaraan | undefined; rows: Servis[] };
  const divisiUnit = (u: UnitMonitoring) => u.ken?.divisi ?? u.rows[0]?.divisi ?? null;
  /* Baris tabel = gabungan semua kendaraan + plat yatim yang punya riwayat
     servis tapi belum ada di Data Kendaraan. */
  const unitSemua: UnitMonitoring[] = (() => {
    const map = new Map<string, UnitMonitoring>();
    for (const k of kendaraan) map.set(k.nomorPolisi, { plat: k.nomorPolisi, ken: k, rows: [] });
    for (const s of servis) {
      const u = map.get(s.nomorPolisi);
      if (u) u.rows.push(s);
      else map.set(s.nomorPolisi, { plat: s.nomorPolisi, ken: undefined, rows: [s] });
    }
    return [...map.values()];
  })();
  /* Filter cascading (Zan, 10 Des 2026): opsi tiap dropdown dihitung dari
     unit yang cocok dengan pencarian + filter lain yang aktif. Rentang
     tanggal menyaring BARIS servis: unit tanpa baris dalam rentang tidak
     tampil (bila rentang aktif), dan ringkasannya dihitung dari baris itu. */
  const q = search.trim().toLowerCase();
  const rentangAktif = !!(filterTglDari || filterTglSampai);
  function barisDalamRentang(rows: Servis[]) {
    if (!rentangAktif) return rows;
    return rows.filter((s) => {
      if (s.tanggal == null) return false;
      if (filterTglDari && s.tanggal < filterTglDari) return false;
      if (filterTglSampai && s.tanggal > filterTglSampai) return false;
      return true;
    });
  }
  const cocokCariUnit = (u: UnitMonitoring) =>
    !q ||
    [u.plat, u.ken?.merk ?? "", u.ken?.jenisKendaraan ?? ""].join(" ").toLowerCase().includes(q);
  function cocokFilterUnit(u: UnitMonitoring, kecuali?: "divisi" | "kondisi" | "merk" | "jenis") {
    if (kecuali !== "divisi" && filterDivisi && divisiUnit(u) !== filterDivisi) return false;
    if (kecuali !== "kondisi" && filterKondisi && (u.ken?.kondisi ?? "") !== filterKondisi) return false;
    if (kecuali !== "merk" && filterMerk && (u.ken?.merk ?? "") !== filterMerk) return false;
    if (kecuali !== "jenis" && filterJenisKendaraan && (u.ken?.jenisKendaraan ?? "") !== filterJenisKendaraan) return false;
    return true;
  }
  /* Unit dasar untuk opsi: cocok cari + punya baris dalam rentang tanggal
     (bila rentang aktif; unit yang belum pernah diservis tetap tampil bila
     tidak ada rentang). */
  const dasarUnit = unitSemua.filter(
    (u) => cocokCariUnit(u) && (!rentangAktif || barisDalamRentang(u.rows).length > 0),
  );
  const opsiDivisi = opsiFilter(dasarUnit.filter((u) => cocokFilterUnit(u, "divisi")), divisiUnit);
  const opsiKondisi = opsiFilter(dasarUnit.filter((u) => cocokFilterUnit(u, "kondisi")), (u) => u.ken?.kondisi);
  const opsiMerk = opsiFilter(dasarUnit.filter((u) => cocokFilterUnit(u, "merk")), (u) => u.ken?.merk);
  const opsiJenisKendaraan = opsiFilter(dasarUnit.filter((u) => cocokFilterUnit(u, "jenis")), (u) => u.ken?.jenisKendaraan);

  /* Pilihan filter yang jadi tidak valid karena filter lain berubah
     dibersihkan otomatis — jangan biarkan keadaan buntu 0 baris. */
  useEffect(() => {
    if (filterDivisi && !opsiDivisi.includes(filterDivisi)) setFilterDivisi("");
    if (filterKondisi && !opsiKondisi.includes(filterKondisi)) setFilterKondisi("");
    if (filterMerk && !opsiMerk.includes(filterMerk)) setFilterMerk("");
    if (filterJenisKendaraan && !opsiJenisKendaraan.includes(filterJenisKendaraan)) setFilterJenisKendaraan("");
  }, [search, filterDivisi, filterKondisi, filterMerk, filterJenisKendaraan, filterTglDari, filterTglSampai]);

  /* Unit yang tampil: semua filter + pencarian + rentang tanggal. Baris
     tiap unit sudah disaring ke dalam rentang tanggal. */
  const unit = dasarUnit
    .filter((u) => cocokFilterUnit(u))
    .map((u) => ({ ...u, rows: barisDalamRentang(u.rows) }))
    .sort((a, b) => a.plat.localeCompare(b.plat));
  /* Kartu ringkasan dihitung dari unit + baris yang TAMPIL (bukan dari
     divisi mentah) supaya kartu dan tabel selalu konsisten. */
  const barisTampil = unit.flatMap((u) => u.rows);
  const totalPengeluaran = barisTampil.reduce((s, r) => s + (r.total ?? 0), 0);
  const totalArmada = unit.filter((u) => u.ken).length;
  const unitBaik = unit.filter((u) => u.ken?.kondisi.toUpperCase() === "BAIK").length;
  const totalItem = barisTampil.filter((s) => (s.item ?? "").trim() !== "").length;
  /* Paginasi tabel rekap per unit. */
  const totalHalaman = Math.max(1, Math.ceil(unit.length / perHalaman));
  const halamanAktif = Math.min(halaman, totalHalaman);
  const unitHalaman = unit.slice(
    (halamanAktif - 1) * perHalaman,
    halamanAktif * perHalaman,
  );
  const tampilDari = unit.length === 0 ? 0 : (halamanAktif - 1) * perHalaman + 1;
  const tampilSampai = Math.min(halamanAktif * perHalaman, unit.length);
  const kartu = [
    { icon: <Car size={20} />, label: "Total Armada", value: String(totalArmada) },
    { icon: <Wallet size={20} />, label: "Total Pengeluaran Service", value: rupiah(totalPengeluaran) },
    { icon: <Wrench size={20} />, label: "Total Item Service", value: String(totalItem) },
    { icon: <HandCoins size={20} />, label: "Rata-rata per Unit", value: rupiah(totalArmada ? Math.round(totalPengeluaran / totalArmada) : 0) },
    { icon: <CheckCircle2 size={20} />, label: "Unit Baik", value: `${unitBaik} dari ${totalArmada}` },
  ];

  /* Ringkasan per Divisi + per Periode (Zan, 10 Des 2026): dihitung dari
     baris yang SAMA dengan kartu ringkasan (barisTampil) supaya angkanya
     selalu cocok dengan kartu pada kondisi filter yang sama.
     - Per divisi: unit dikelompokkan menurut divisiUnit (sama seperti
       filter Divisi); urutan total biaya terbesar dulu.
     - Per periode: baris dikelompokkan YYYY-MM dari tanggal; baris tanpa
       tanggal masuk "Tanpa tanggal" (paling bawah); bulan terbaru dulu. */
  const NAMA_BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  const ringkasanDivisi = (() => {
    const map = new Map<string, { armada: number; baris: number; total: number }>();
    for (const u of unit) {
      const d = divisiUnit(u) ?? "Tanpa Divisi";
      const m = map.get(d) ?? { armada: 0, baris: 0, total: 0 };
      if (u.ken) m.armada += 1;
      m.baris += u.rows.length;
      m.total += u.rows.reduce((s, r) => s + (r.total ?? 0), 0);
      map.set(d, m);
    }
    return [...map.entries()]
      .map(([divisi, v]) => ({ divisi, ...v, rataRata: v.armada ? Math.round(v.total / v.armada) : 0 }))
      .sort((a, b) => b.total - a.total || a.divisi.localeCompare(b.divisi));
  })();
  const ringkasanPeriode = (() => {
    const map = new Map<string, { baris: number; total: number; plat: Set<string> }>();
    for (const u of unit) {
      for (const r of u.rows) {
        const kunci = r.tanggal ? r.tanggal.slice(0, 7) : "";
        const m = map.get(kunci) ?? { baris: 0, total: 0, plat: new Set<string>() };
        m.baris += 1;
        m.total += r.total ?? 0;
        m.plat.add(u.plat);
        map.set(kunci, m);
      }
    }
    return [...map.entries()]
      .map(([kunci, v]) => ({
        kunci,
        label: kunci === "" ? "Tanpa tanggal" : `${NAMA_BULAN[Number(kunci.slice(5, 7)) - 1]} ${kunci.slice(0, 4)}`,
        baris: v.baris,
        unit: v.plat.size,
        total: v.total,
      }))
      .sort((a, b) => (a.kunci === "" ? 1 : b.kunci === "" ? -1 : b.kunci.localeCompare(a.kunci)));
  })();
  const unitTampilUnik = new Set(barisTampil.map((r) => r.nomorPolisi)).size;
  /* Batas tanggal satu bulan (YYYY-MM) untuk klik-memfilter periode. */
  function batasBulan(kunci: string): [string, string] {
    const akhir = new Date(Number(kunci.slice(0, 4)), Number(kunci.slice(5, 7)), 0).getDate();
    return [`${kunci}-01`, `${kunci}-${String(akhir).padStart(2, "0")}`];
  }
  /* Klik baris ringkasan = memfilter (toggle): baris bulan mengatur rentang
     tanggal ke bulan itu (klik lagi untuk melepas). */
  function aturFilterBulan(kunci: string) {
    if (kunci === "") return;
    const [dari, sampai] = batasBulan(kunci);
    if (filterTglDari === dari && filterTglSampai === sampai) {
      setFilterTglDari("");
      setFilterTglSampai("");
    } else {
      setFilterTglDari(dari);
      setFilterTglSampai(sampai);
    }
  }

  /* Jumlah filter aktif di panel (untuk badge tombol filter). */
  const jumlahFilterAktif = [
    filterDivisi, filterKondisi, filterMerk, filterJenisKendaraan, filterTglDari, filterTglSampai,
  ].filter(Boolean).length;
  function resetFilterMonitoring() {
    setFilterDivisi("");
    setFilterKondisi("");
    setFilterMerk("");
    setFilterJenisKendaraan("");
    setFilterTglDari("");
    setFilterTglSampai("");
  }

  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-[var(--navy)] via-[var(--navy2)] to-[#1d4e79] p-5 text-white shadow-lg sm:p-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-orange-300">Monitoring Service</p>
        <h2 className="mt-1 text-2xl font-extrabold leading-tight sm:text-3xl">
          Service kendaraan{filterDivisi ? ` · ${filterDivisi}` : " semua divisi"}
        </h2>
        <p className="mt-1 max-w-xl text-sm leading-relaxed text-slate-200">
          {totalArmada} unit armada, {barisTampil.length} baris service, total {rupiah(totalPengeluaran)}.
          Klik plat untuk membuka Kartu Service unit itu.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button onClick={() => void eksporExcelMonitoring([...unitSemua].sort((a, b) => a.plat.localeCompare(b.plat)))} disabled={unitSemua.length === 0} className="flex items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-bold text-white transition duration-200 ease-out hover:-translate-y-px hover:border-white/60 hover:bg-white/20 hover:shadow-lg active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:shadow-none">
            <FileSpreadsheet size={16} /> Ekspor Excel
          </button>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {kartu.map((c) => (
          <div key={c.label} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="text-[var(--accent)]">{c.icon}</div>
            <p className="mt-2 truncate text-lg font-extrabold text-[var(--text)] sm:text-xl">{c.value}</p>
            <p className="text-xs font-semibold text-[var(--dim)]">{c.label}</p>
          </div>
        ))}
      </div>

      {unit.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Ringkasan per Divisi */}
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5" aria-label="Ringkasan service per divisi">
            <div className="flex items-center gap-2">
              <span className="text-[var(--accent)]"><Building2 size={18} /></span>
              <h2 className="text-lg font-extrabold text-[var(--text)]">Ringkasan per Divisi</h2>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
              Total biaya service tiap divisi pada filter yang aktif. Klik baris untuk memfilter divisi itu.
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[480px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                    <th className="py-2 pr-2">Divisi</th>
                    <th className="py-2 pr-2 text-right">Armada</th>
                    <th className="py-2 pr-2 text-right">Baris Service</th>
                    <th className="py-2 pr-2 text-right">Total Biaya Service</th>
                    <th className="py-2 text-right">Rata-rata / Unit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {ringkasanDivisi.map((r) => {
                    const bisaFilter = r.divisi !== "Tanpa Divisi";
                    const aktif = filterDivisi === r.divisi;
                    return (
                      <tr
                        key={r.divisi}
                        onClick={bisaFilter ? () => setFilterDivisi(aktif ? "" : r.divisi) : undefined}
                        title={bisaFilter ? "Klik untuk memfilter divisi ini" : undefined}
                        className={`${bisaFilter ? "cursor-pointer hover:bg-[var(--surface2)]" : ""} ${aktif ? "bg-[var(--surface2)]" : ""}`}
                      >
                        <td className="py-2.5 pr-2 font-bold text-[var(--text)]">{r.divisi}</td>
                        <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{r.armada}</td>
                        <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{r.baris}</td>
                        <td className="whitespace-nowrap py-2.5 pr-2 text-right font-bold text-[var(--text)]">{rupiah(r.total)}</td>
                        <td className="whitespace-nowrap py-2.5 text-right text-[var(--text)]">{r.armada ? rupiah(r.rataRata) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-[var(--border)] font-bold text-[var(--text)]">
                    <td className="py-2.5 pr-2">Total</td>
                    <td className="whitespace-nowrap py-2.5 pr-2 text-right">{totalArmada}</td>
                    <td className="whitespace-nowrap py-2.5 pr-2 text-right">{barisTampil.length}</td>
                    <td className="whitespace-nowrap py-2.5 pr-2 text-right">{rupiah(totalPengeluaran)}</td>
                    <td className="whitespace-nowrap py-2.5 text-right">{rupiah(totalArmada ? Math.round(totalPengeluaran / totalArmada) : 0)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          {/* Ringkasan per Periode */}
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5" aria-label="Ringkasan service per periode">
            <div className="flex items-center gap-2">
              <span className="text-[var(--accent)]"><ClipboardList size={18} /></span>
              <h2 className="text-lg font-extrabold text-[var(--text)]">Ringkasan per Periode</h2>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
              Total biaya service per bulan pada filter yang aktif. Klik baris untuk memfilter bulan itu.
            </p>
            {ringkasanPeriode.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--dim)]">Belum ada baris service pada filter ini.</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[420px] text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                      <th className="min-w-[230px] whitespace-nowrap py-2 pr-3">Periode</th>
                      <th className="py-2 pr-2 text-right">Baris Service</th>
                      <th className="py-2 pr-2 text-right">Unit Diservis</th>
                      <th className="py-2 text-right">Total Biaya</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {ringkasanPeriode.map((r) => {
                      const bisaFilter = r.kunci !== "";
                      const [dari, sampai] = bisaFilter ? batasBulan(r.kunci) : ["", ""];
                      const aktif = bisaFilter && filterTglDari === dari && filterTglSampai === sampai;
                      return (
                        <tr
                          key={r.kunci === "" ? "tanpa-tanggal" : r.kunci}
                          onClick={bisaFilter ? () => aturFilterBulan(r.kunci) : undefined}
                          title={bisaFilter ? "Klik untuk memfilter bulan ini" : undefined}
                          className={`${bisaFilter ? "cursor-pointer hover:bg-[var(--surface2)]" : ""} ${aktif ? "bg-[var(--surface2)]" : ""}`}
                        >
                          <td className="py-2.5 pr-2 font-bold text-[var(--text)]">{r.label}</td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{r.baris}</td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{r.unit}</td>
                          <td className="whitespace-nowrap py-2.5 text-right font-bold text-[var(--text)]">{rupiah(r.total)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-[var(--border)] font-bold text-[var(--text)]">
                      <td className="py-2.5 pr-2">Total</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-right">{barisTampil.length}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-right">{unitTampilUnik}</td>
                      <td className="whitespace-nowrap py-2.5 text-right">{rupiah(totalPengeluaran)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-[var(--text)]">
            Rekap per Unit <span className="text-sm font-semibold text-[var(--dim)]">({unit.length} unit)</span>
          </h2>
        </div>
        {/* Baris pencarian + tombol filter (panel gaya NHC,
            default tertutup supaya daftar tetap ringkas). */}
        <div className="mt-4 flex items-start gap-2">
          <div className="relative min-w-0 flex-1">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
            <input
              aria-label="Cari unit monitoring service"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari plat, merk, jenis…"
              className={`${inputCls} pl-9`}
            />
          </div>
          <button
            type="button"
            onClick={() => setPanelFilterTerbuka((v) => !v)}
            aria-expanded={panelFilterTerbuka}
            aria-label={`${panelFilterTerbuka ? "Tutup" : "Buka"} panel filter${jumlahFilterAktif > 0 ? `, ${jumlahFilterAktif} filter aktif` : ""}`}
            title="Filter"
            className={`relative mt-1 shrink-0 rounded-lg border p-2.5 ${jumlahFilterAktif > 0 ? "border-[var(--accent)] bg-[var(--surface)] text-[var(--accent)]" : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"} ${btnOutline}`}
          >
            <Filter size={17} />
            {jumlahFilterAktif > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[11px] font-extrabold text-white ring-2 ring-[var(--surface)]">
                {jumlahFilterAktif}
              </span>
            )}
          </button>
        </div>
        {panelFilterTerbuka && (
          <div className="animasi-buka mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3 sm:p-4">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <select aria-label="Filter divisi monitoring service" value={filterDivisi} onChange={(e) => setFilterDivisi(e.target.value)} className={inputCls}>
                <option value="">Semua Divisi</option>
                {opsiDivisi.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              <select aria-label="Filter kondisi monitoring service" value={filterKondisi} onChange={(e) => setFilterKondisi(e.target.value)} className={inputCls}>
                <option value="">Semua Kondisi</option>
                {opsiKondisi.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
              <select aria-label="Filter merk monitoring service" value={filterMerk} onChange={(e) => setFilterMerk(e.target.value)} className={inputCls}>
                <option value="">Semua Merk</option>
                {opsiMerk.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
              <select aria-label="Filter jenis kendaraan monitoring service" value={filterJenisKendaraan} onChange={(e) => setFilterJenisKendaraan(e.target.value)} className={inputCls}>
                <option value="">Semua Jenis Kendaraan</option>
                {opsiJenisKendaraan.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
              <label className="block text-xs font-bold text-[var(--text)]">
                Tgl Service Dari
                <input type="date" aria-label="Tanggal service dari" value={filterTglDari} onChange={(e) => setFilterTglDari(e.target.value)} className={inputCls} />
              </label>
              <label className="block text-xs font-bold text-[var(--text)]">
                Tgl Service Sampai
                <input type="date" aria-label="Tanggal service sampai" value={filterTglSampai} onChange={(e) => setFilterTglSampai(e.target.value)} className={inputCls} />
              </label>
            </div>
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={resetFilterMonitoring}
                disabled={jumlahFilterAktif === 0}
                className={`flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-bold text-[var(--dim)] disabled:opacity-40 ${btnOutline}`}
              >
                <X size={15} /> Reset Filter
              </button>
            </div>
          </div>
        )}

        {unit.length === 0 ? (
          <div className="py-14 text-center">
            <Wrench size={36} className="mx-auto text-[var(--dim)]" />
            <p className="mt-3 font-bold text-[var(--text)]">Tidak ada unit yang cocok</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--dim)]">
              Coba ubah divisi atau kata kunci pencarian di atas.
            </p>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[1080px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                  <th className="py-2 pr-2">Plat</th>
                  <th className="py-2 pr-2">Merk</th>
                  <th className="py-2 pr-2">Jenis</th>
                  <th className="py-2 pr-2">Tahun</th>
                  <th className="py-2 pr-2">PIC</th>
                  <th className="py-2 pr-2">No KIR</th>
                  <th className="py-2 pr-2">Jatuh Tempo KIR</th>
                  <th className="py-2 pr-2">Kondisi</th>
                  <th className="py-2 pr-2 text-right">KM Terakhir</th>
                  <th className="py-2 pr-2 text-right">KM Ganti Oli</th>
                  <th className="py-2 pr-2 text-right">Target Oli</th>
                  <th className="py-2 pr-2 text-right">Jml Item</th>
                  <th className="py-2 text-right">Total Biaya</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {unitHalaman.map((u) => {
                  const ring = ringkasanServisUnit(u.rows);
                  const stKir = u.ken ? statusTanggal(u.ken.tglKir) : null;
                  return (
                    <tr key={u.plat} className="cursor-pointer hover:bg-[var(--surface2)]" onClick={() => onKartuService(u.plat)}>
                      <td className="whitespace-nowrap py-2.5 pr-2 font-mono text-xs font-bold text-[var(--accent)]">
                        {u.plat}
                        {!u.ken && <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">belum di Data Kendaraan</span>}
                      </td>
                      <td className="py-2.5 pr-2 text-[var(--text)]">{u.ken?.merk ?? "—"}</td>
                      <td className="py-2.5 pr-2 text-[var(--text)]">{u.ken?.jenisKendaraan ?? "—"}</td>
                      <td className="py-2.5 pr-2 text-[var(--text)]">{u.ken?.tahun ?? "—"}</td>
                      <td className="py-2.5 pr-2 text-[var(--text)]">{u.ken?.pic ?? "—"}</td>
                      <td className="py-2.5 pr-2 text-[var(--text)]">{u.ken?.noKir ?? "—"}</td>
                      <td className="py-2.5 pr-2">
                        {!u.ken || !u.ken.tglKir ? (
                          <span className="text-[var(--dim)]">—</span>
                        ) : (
                          <span className="flex items-center gap-1.5 text-[var(--text)]">
                            {tanggalID(u.ken.tglKir)}
                            {stKir && <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${stKir.kelas}`}>{stKir.teks}</span>}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-2">{u.ken ? <Badge text={u.ken.kondisi} /> : <span className="text-[var(--dim)]">—</span>}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-right font-semibold text-[var(--text)]">{ring.kmTerakhir?.toLocaleString("id-ID") ?? "—"}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-right font-semibold text-[var(--text)]">{ring.kmOliTerakhir?.toLocaleString("id-ID") ?? "—"}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-right font-semibold text-[var(--text)]">{ring.targetOli?.toLocaleString("id-ID") ?? "—"}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-right font-semibold text-[var(--text)]">{ring.jmlItem}</td>
                      <td className="whitespace-nowrap py-2.5 text-right font-bold text-[var(--text)]">{rupiah(ring.totalBiaya)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <BarPaginasi
          ringkasan={
            <>
              Menampilkan {tampilDari}–{tampilSampai} dari {unit.length} unit · Halaman {halamanAktif} dari {totalHalaman}
            </>
          }
          label="monitoring service"
          halamanAktif={halamanAktif}
          totalHalaman={totalHalaman}
          perHalaman={perHalaman}
          onHalaman={setHalaman}
          onPerHalaman={(n) => { setPerHalaman(n); setHalaman(1); }}
        />
      </div>
    </div>
  );
}

interface ServisFormState {
  nomorPolisi: string;
  divisi: string;
  tanggal: string;
  kmAwal: string;
  kmAkhir: string;
  jenisService: string;
  item: string;
  qty: string;
  satuan: string;
  hargaSatuan: string;
  total: string;
  pic: string;
  remark: string;
}

function KartuServiceView({ plat, kendaraan, servis, onKembali, notify }: {
  plat: string;
  kendaraan: Kendaraan[];
  servis: Servis[];
  onKembali: () => void;
  notify: (m: string) => void;
}) {
  const queryClient = useQueryClient();
  const ken = kendaraan.find((k) => k.nomorPolisi === plat);
  const rows = servis.filter((s) => s.nomorPolisi === plat);
  const ring = ringkasanServisUnit(rows);
  const [form, setForm] = useState<ServisFormState | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [hapusTarget, setHapusTarget] = useState<Servis | null>(null);

  const set = (k: keyof ServisFormState) => (v: string) =>
    setForm((f) => (f ? { ...f, [k]: v } : f));

  const simpan = useMutation({
    mutationFn: async () => {
      if (!form) return;
      const qty = form.qty === "" ? null : Number(form.qty);
      const hargaSatuan = form.hargaSatuan === "" ? null : Number(form.hargaSatuan);
      const total =
        form.total === ""
          ? qty != null && hargaSatuan != null
            ? Math.round(qty * hargaSatuan)
            : null
          : Number(form.total);
      const base = {
        nomorPolisi: form.nomorPolisi.trim(),
        divisi: form.divisi.trim() || undefined,
        tanggal: form.tanggal || null,
        kmAwal: form.kmAwal === "" ? null : Number(form.kmAwal),
        kmAkhir: form.kmAkhir === "" ? null : Number(form.kmAkhir),
        jenisService: form.jenisService.trim() || undefined,
        item: form.item.trim() || undefined,
        qty,
        satuan: form.satuan.trim() || undefined,
        hargaSatuan,
        total,
        pic: form.pic.trim() || undefined,
        remark: form.remark.trim() || undefined,
      };
      if (editingId != null) {
        await api.updateServis({ token: sesiToken(), id: editingId, ...base });
      } else {
        await api.createServis({ token: sesiToken(), ...base });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
      notify(editingId != null ? "Item service berhasil diubah" : "Item service berhasil ditambahkan");
      setForm(null);
      setEditingId(null);
      setError("");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Gagal menyimpan item service"),
  });

  const hapus = useMutation({
    mutationFn: (id: number) => api.deleteServis({ token: sesiToken(), id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
      notify("Item service dihapus");
      setHapusTarget(null);
    },
    onError: (e) => notify(e instanceof Error ? e.message : "Gagal menghapus item service"),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setError("");
    if (!form.nomorPolisi.trim()) return setError("Nomor polisi wajib diisi");
    simpan.mutate();
  }

  function bukaTambah() {
    setEditingId(null);
    setError("");
    setForm({
      nomorPolisi: plat,
      divisi: ken?.divisi ?? rows[0]?.divisi ?? "",
      tanggal: "",
      kmAwal: "",
      kmAkhir: "",
      jenisService: "",
      item: "",
      qty: "",
      satuan: "",
      hargaSatuan: "",
      total: "",
      pic: ken?.pic ?? "",
      remark: "",
    });
  }

  function bukaEdit(s: Servis) {
    setEditingId(s.id);
    setError("");
    setForm({
      nomorPolisi: s.nomorPolisi,
      divisi: s.divisi ?? "",
      tanggal: s.tanggal ?? "",
      kmAwal: s.kmAwal != null ? String(s.kmAwal) : "",
      kmAkhir: s.kmAkhir != null ? String(s.kmAkhir) : "",
      jenisService: s.jenisService ?? "",
      item: s.item ?? "",
      qty: s.qty != null ? String(s.qty) : "",
      satuan: s.satuan ?? "",
      hargaSatuan: s.hargaSatuan != null ? String(s.hargaSatuan) : "",
      total: s.total != null ? String(s.total) : "",
      pic: s.pic ?? "",
      remark: s.remark ?? "",
    });
  }

  const stKir = ken ? statusTanggal(ken.tglKir) : null;
  const barisTeksKen = (label: string, nilai: string | null) => (
    <div className="flex items-center justify-between gap-2 py-1">
      <span className="shrink-0 text-xs font-semibold text-[var(--dim)]">{label}</span>
      <span className="break-all text-right text-sm font-semibold text-[var(--text)]">{nilai ?? "—"}</span>
    </div>
  );

  return (
    <div className="space-y-4">
      <button type="button" onClick={onKembali} className={`text-sm font-bold text-[var(--accent)] ${btnTeks}`}>
        ‹ Kembali ke Monitoring Service
      </button>

      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-[var(--navy)] via-[var(--navy2)] to-[#1d4e79] p-5 text-white shadow-lg sm:p-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-orange-300">Kartu Service</p>
        <h2 className="mt-1 font-mono text-2xl font-extrabold leading-tight sm:text-3xl">{plat}</h2>
        <p className="mt-1 max-w-xl text-sm leading-relaxed text-slate-200">
          {ken ? `${ken.merk} ${ken.jenisKendaraan}${ken.tahun != null ? ` · ${ken.tahun}` : ""}${ken.divisi ? ` · Divisi ${ken.divisi}` : ""}` : "Unit ini belum terdaftar di Data Kendaraan — riwayat servis tetap tercatat."}
        </p>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { icon: <Wrench size={20} />, label: "Jumlah Item", value: String(ring.jmlItem) },
          { icon: <Wallet size={20} />, label: "Total Biaya", value: rupiah(ring.totalBiaya) },
          { icon: <Car size={20} />, label: "KM Terakhir", value: ring.kmTerakhir?.toLocaleString("id-ID") ?? "—" },
          { icon: <CheckCircle2 size={20} />, label: "Target Ganti Oli", value: ring.targetOli?.toLocaleString("id-ID") ?? "—" },
        ].map((c) => (
          <div key={c.label} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="text-[var(--accent)]">{c.icon}</div>
            <p className="mt-2 truncate text-lg font-extrabold text-[var(--text)] sm:text-xl">{c.value}</p>
            <p className="text-xs font-semibold text-[var(--dim)]">{c.label}</p>
          </div>
        ))}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5" aria-label="Identitas kendaraan">
          <h3 className="font-extrabold text-[var(--text)]">Identitas &amp; Dokumen</h3>
          <div className="mt-3 divide-y divide-[var(--border)]">
            {barisTeksKen("Merk", ken?.merk ?? null)}
            {barisTeksKen("Jenis", ken?.jenisKendaraan ?? null)}
            {barisTeksKen("Tahun", ken?.tahun != null ? String(ken.tahun) : null)}
            {barisTeksKen("PIC", ken?.pic ?? null)}
            {barisTeksKen("No KIR", ken?.noKir ?? null)}
            {barisTeksKen("Kondisi", ken?.kondisi ?? null)}
            <div className="flex items-center justify-between gap-2 py-1">
              <span className="text-xs font-semibold text-[var(--dim)]">Jatuh Tempo KIR</span>
              <span className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text)]">
                {ken?.tglKir ? tanggalID(ken.tglKir) : "—"}
                {stKir && <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${stKir.kelas}`}>{stKir.teks}</span>}
              </span>
            </div>
            {barisTeksKen("KM Ganti Oli Terakhir", ring.kmOliTerakhir?.toLocaleString("id-ID") ?? null)}
            {barisTeksKen("Target Oli (+6.000 KM)", ring.targetOli?.toLocaleString("id-ID") ?? null)}
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5" aria-label="Ringkasan service">
          <h3 className="font-extrabold text-[var(--text)]">Ringkasan</h3>
          <div className="mt-3 divide-y divide-[var(--border)]">
            {barisTeksKen("Jumlah Item Service", String(ring.jmlItem))}
            {barisTeksKen("Total Biaya Service", rupiah(ring.totalBiaya))}
            {barisTeksKen("KM Terakhir", ring.kmTerakhir?.toLocaleString("id-ID") ?? null)}
            {barisTeksKen("Service Terakhir", rows[0]?.tanggal ? tanggalID(rows[0].tanggal) : null)}
            {barisTeksKen("Jenis Terakhir", rows[0]?.jenisService ?? rows[0]?.item ?? null)}
          </div>
          <button
            type="button"
            onClick={bukaTambah}
            className={`mt-4 flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white ${btnAksi}`}
          >
            <Plus size={16} /> Tambah Item Service
          </button>
        </section>
      </div>

      {form && (
        <ModalForm judul={editingId != null ? "Edit Item Service" : `Tambah Item Service · ${plat}`} onClose={() => { setForm(null); setEditingId(null); }} lebar="lg">
        <form onSubmit={submit}>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Nomor Polisi *">
              <input {...FIELDS.createServis.nomorPolisi} aria-label="Nomor polisi service" value={form.nomorPolisi} onChange={(e) => set("nomorPolisi")(e.target.value)} className={inputCls} />
            </Field>
            <Field label="Divisi">
              <input {...FIELDS.createServis.divisi} aria-label="Divisi service" value={form.divisi} onChange={(e) => set("divisi")(e.target.value)} placeholder="Boleh kosong" className={inputCls} />
            </Field>
            <Field label="Tanggal Pengajuan">
              <input aria-label="Tanggal pengajuan service" type="date" value={form.tanggal} onChange={(e) => set("tanggal")(e.target.value)} className={inputCls} />
            </Field>
            <Field label="KM Awal">
              <input aria-label="KM awal service" type="number" inputMode="decimal" value={form.kmAwal} onChange={(e) => set("kmAwal")(e.target.value)} placeholder="Boleh kosong" className={inputCls} />
            </Field>
            <Field label="KM Akhir">
              <input aria-label="KM akhir service" type="number" inputMode="decimal" value={form.kmAkhir} onChange={(e) => set("kmAkhir")(e.target.value)} placeholder="Boleh kosong" className={inputCls} />
            </Field>
            <Field label="Jenis Perawatan / Service">
              <input {...FIELDS.createServis.jenisService} aria-label="Jenis service" value={form.jenisService} onChange={(e) => set("jenisService")(e.target.value)} placeholder="cth: Ganti oli mesin" className={inputCls} />
            </Field>
            <Field label="Item yang Dibeli">
              <input {...FIELDS.createServis.item} aria-label="Item service" value={form.item} onChange={(e) => set("item")(e.target.value)} placeholder="cth: Meditrans" className={inputCls} />
            </Field>
            <Field label="Qty">
              <input aria-label="Qty item service" type="number" inputMode="decimal" step="any" min="0" value={form.qty} onChange={(e) => set("qty")(e.target.value)} placeholder="Boleh kosong" className={inputCls} />
            </Field>
            <Field label="Satuan">
              <input {...FIELDS.createServis.satuan} aria-label="Satuan item service" value={form.satuan} onChange={(e) => set("satuan")(e.target.value)} placeholder="pcs / Liter…" className={inputCls} />
            </Field>
            <Field label="Harga Satuan (Rp)">
              <input aria-label="Harga satuan service" type="number" inputMode="numeric" min="0" value={form.hargaSatuan} onChange={(e) => set("hargaSatuan")(e.target.value)} placeholder="Boleh kosong" className={inputCls} />
            </Field>
            <Field label="Total (Rp)">
              <input aria-label="Total biaya service" type="number" inputMode="numeric" min="0" value={form.total} onChange={(e) => set("total")(e.target.value)} placeholder="Kosong = Qty × Harga Satuan" className={inputCls} />
            </Field>
            <Field label="PIC">
              <input {...FIELDS.createServis.pic} aria-label="PIC service" value={form.pic} onChange={(e) => set("pic")(e.target.value)} placeholder="Boleh kosong" className={inputCls} />
            </Field>
            <Field label="Remark">
              <input {...FIELDS.createServis.remark} aria-label="Remark service" value={form.remark} onChange={(e) => set("remark")(e.target.value)} placeholder="Bengkel / catatan" className={inputCls} />
            </Field>
          </div>
          {error && (
            <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700 dark:bg-red-950 dark:text-red-300">
              {error}
            </p>
          )}
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="submit" disabled={simpan.isPending} className={`rounded-lg bg-[var(--accent)] px-6 py-3 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
              {simpan.isPending ? "Menyimpan…" : editingId != null ? "Simpan Perubahan" : "Simpan Item Service"}
            </button>
            <button type="button" onClick={() => { setForm(null); setEditingId(null); }} className={`rounded-lg border border-[var(--border)] px-6 py-3 font-semibold text-[var(--text)] ${btnOutline}`}>
              Batal
            </button>
          </div>
        </form>
        </ModalForm>
      )}

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
        <h2 className="text-lg font-extrabold text-[var(--text)]">
          Riwayat Item Service <span className="text-sm font-semibold text-[var(--dim)]">({ring.jmlItem} item · {rupiah(ring.totalBiaya)})</span>
        </h2>
        {ring.jmlBaris > ring.jmlItem && (
          <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
            Tercatat {ring.jmlBaris} baris service — {ring.jmlBaris - ring.jmlItem} baris hanya berisi jenis perawatan (tanpa item) sehingga tidak dihitung sebagai item, tapi biayanya tetap masuk total di atas.
          </p>
        )}
        {rows.length === 0 ? (
          <div className="py-14 text-center">
            <Wrench size={36} className="mx-auto text-[var(--dim)]" />
            <p className="mt-3 font-bold text-[var(--text)]">Belum ada riwayat service</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--dim)]">
              Tambah item service pertama untuk unit ini.
            </p>
          </div>
        ) : (
          <>
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="tabel-aksi-sticky w-full min-w-[960px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                    <th className="py-2 pr-2">Tanggal</th>
                    <th className="py-2 pr-2">KM</th>
                    <th className="py-2 pr-2">Jenis Service</th>
                    <th className="py-2 pr-2">Item</th>
                    <th className="py-2 pr-2 text-right">Qty</th>
                    <th className="py-2 pr-2">Satuan</th>
                    <th className="py-2 pr-2 text-right">Harga Satuan</th>
                    <th className="py-2 pr-2 text-right">Total</th>
                    <th className="py-2 pr-2">PIC</th>
                    <th className="py-2 pr-2">Remark</th>
                    <th className="py-2 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {rows.map((s) => (
                    <tr key={s.id} className="hover:bg-[var(--surface2)]">
                      <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{s.tanggal ? tanggalID(s.tanggal) : "—"}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">
                        {s.kmAwal != null || s.kmAkhir != null
                          ? `${s.kmAwal?.toLocaleString("id-ID") ?? "—"} → ${s.kmAkhir?.toLocaleString("id-ID") ?? "—"}`
                          : "—"}
                      </td>
                      <td className="py-2.5 pr-2 text-[var(--text)]">{s.jenisService ?? "—"}</td>
                      <td className="py-2.5 pr-2 text-[var(--text)]">{s.item ?? "—"}</td>
                      <td className="py-2.5 pr-2 text-right text-[var(--text)]">{s.qty ?? "—"}</td>
                      <td className="py-2.5 pr-2 text-[var(--text)]">{s.satuan ?? "—"}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{s.hargaSatuan != null ? rupiah(s.hargaSatuan) : "—"}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-right font-bold text-[var(--text)]">{s.total != null ? rupiah(s.total) : "—"}</td>
                      <td className="py-2.5 pr-2 text-[var(--text)]">{s.pic ?? "—"}</td>
                      <td className="py-2.5 pr-2 text-[var(--dim)]">{s.remark ?? "—"}</td>
                      <td className="py-2.5">
                        <div className="flex justify-end gap-1.5">
                          <button type="button" aria-label={`Edit item service ${s.id}`} title="Edit item" onClick={() => bukaEdit(s)} className={`rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1.5 text-[var(--accent)] ${btnOutline}`}><Pencil size={15} /></button>
                          <button type="button" aria-label={`Hapus item service ${s.id}`} title="Hapus item" onClick={() => setHapusTarget(s)} className={`rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1.5 text-red-600 ${btnOutline}`}><Trash2 size={15} /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="mt-4 space-y-2.5 md:hidden">
              {rows.map((s) => (
                <li key={s.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-[var(--text)]">{s.jenisService ?? s.item ?? "Service"}</p>
                      {s.item && s.jenisService && (
                        <p className="truncate text-xs text-[var(--dim)]">{s.item}</p>
                      )}
                      <p className="mt-0.5 text-xs text-[var(--dim)]">
                        {s.tanggal ? tanggalID(s.tanggal) : "Tanpa tanggal"}
                        {s.qty != null ? ` · ${s.qty} ${s.satuan ?? ""}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-bold text-[var(--text)]">{s.total != null ? rupiah(s.total) : "—"}</span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    <button type="button" aria-label={`Edit item service ${s.id}`} onClick={() => bukaEdit(s)} className={`flex items-center justify-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2 text-xs font-bold text-[var(--accent)] ${btnOutline}`}><Pencil size={14} /> Edit</button>
                    <button type="button" aria-label={`Hapus item service ${s.id}`} onClick={() => setHapusTarget(s)} className={`flex items-center justify-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2 text-xs font-bold text-red-600 ${btnOutline}`}><Trash2 size={14} /> Hapus</button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {hapusTarget && (
        <PortalKeShell>
        <div className="animasi-backdrop fixed inset-0 z-50 flex items-end bg-black/50 sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-label="Konfirmasi hapus item service">
          <div className={panelKonfirmasiHapus}>
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-[var(--text)]">
              <Trash2 size={19} className="text-red-600" /> Hapus Item Service?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
              <strong className="text-[var(--text)]">{hapusTarget.jenisService ?? hapusTarget.item ?? "Item service"}</strong>
              {hapusTarget.tanggal ? ` (${tanggalID(hapusTarget.tanggal)})` : ""} akan dihapus permanen dari riwayat service.
            </p>
            <div className="mt-6 flex gap-3">
              <button type="button" disabled={hapus.isPending} onClick={() => hapus.mutate(hapusTarget.id)} className={`flex-1 rounded-xl bg-red-600 px-4 py-3 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
                {hapus.isPending ? "Menghapus…" : "Ya, Hapus"}
              </button>
              <button type="button" onClick={() => setHapusTarget(null)} className={`flex-1 rounded-xl border border-[var(--border)] px-4 py-3 font-bold text-[var(--text)] ${btnOutline}`}>Batal</button>
            </div>
          </div>
        </div>
        </PortalKeShell>
      )}
    </div>
  );
}

/* Data Gudang pindah ke sini (Zan, 11 Des 2026): master gudang hidup di
   Data Master sebagai tab "Gudang", bukan lagi sub-menu grup Stok. */
function MasterView({ masters, gudang, barang, notify }: { masters: Master[]; gudang: StokGudang[]; barang: StokBarang[]; notify: (m: string) => void }) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Category | "gudang" | "barang-stok">("nama_aset");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [extra, setExtra] = useState("");
  const [harga, setHarga] = useState("");
  const [editing, setEditing] = useState<Master | null>(null);
  const [tambahTerbuka, setTambahTerbuka] = useState(false);
  const [error, setError] = useState("");
  const items = masters.filter((m) => m.category === tab);
  const jenisList = masters.filter((m) => m.category === "jenis");

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
  const add = useMutation({
    mutationFn: () =>
      api.addMaster({
        token: sesiToken(),
        category: tab,
        name: name.trim(),
        code: tab === "divisi" && code.trim() ? code.trim() : undefined,
        extra: tab === "nama_aset" && extra ? extra : undefined,
        harga: tab === "nama_aset" && harga !== "" ? Number(harga) : null,
      }),
    onSuccess: () => {
      invalidate();
      notify(`${CATEGORY_LABEL[tab]} "${name.trim()}" ditambahkan`);
      setName(""); setCode(""); setHarga("");
      setTambahTerbuka(false);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Gagal menambah data master"),
  });
  const update = useMutation({
    mutationFn: async () => {
      const hasil = await api.updateMaster({
        token: sesiToken(),
        id: editing?.id ?? 0,
        name: name.trim(),
        code: tab === "divisi" && code.trim() ? code.trim() : undefined,
        extra: tab === "nama_aset" && extra ? extra : undefined,
        harga: tab === "nama_aset" && harga !== "" ? Number(harga) : null,
      });
      return hasil as { ok: boolean; cascade?: Record<string, number> };
    },
    onSuccess: (hasil) => {
      invalidate();
      const labelCascade: Record<string, string> = {
        assets: "aset",
        master_items: "standar nama aset",
        kendaraan: "kendaraan",
        servis_kendaraan: "data servis",
      };
      const ikut = Object.entries(hasil.cascade ?? {})
        .filter(([, jumlah]) => jumlah > 0)
        .map(([tabel, jumlah]) => `${jumlah} ${labelCascade[tabel] ?? tabel}`);
      notify(ikut.length
        ? `Data master diperbarui (${ikut.join(", ")} ikut berubah)`
        : "Data master diperbarui");
      setEditing(null); setName(""); setCode(""); setHarga("");
      setTambahTerbuka(false);
    },
    onError: (e) => {
      /* Cascade bisa berhenti di tengah: refresh supaya daftar tidak
         menampilkan data lama, error server menjelaskan sisanya. */
      invalidate();
      setError(e instanceof Error ? e.message : "Gagal mengubah data master");
    },
  });
  const del = useMutation({
    mutationFn: (id: number) => api.deleteMaster({ token: sesiToken(), id }),
    onSuccess: () => { invalidate(); notify("Data master dihapus"); },
  });

  function mulaiEdit(m: Master) {
    setEditing(m);
    setTambahTerbuka(true);
    setName(m.name);
    setCode(m.code ?? "");
    setExtra(m.extra ?? "");
    setHarga(m.harga != null ? String(m.harga) : "");
  }

  /* Tutup modal form master (tambah/ubah) + bersihkan isian. */
  function tutupFormMaster() {
    setTambahTerbuka(false);
    setEditing(null);
    setName(""); setCode(""); setExtra(""); setHarga(""); setError("");
  }

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-6">
      <h2 className="text-lg font-extrabold text-[var(--text)]">Data Master</h2>
      <p className="mt-0.5 text-sm text-[var(--dim)]">
        Pilihan pada form aset diambil dari sini. Nama aset bisa punya harga beli bawaan yang terisi otomatis. Tab Gudang berisi master gudang tempat barang stok disimpan; tab Barang Stok berisi katalog barang stok yang bisa diedit di sini; jumlah stok dan transaksinya dikelola di menu Stok Gudang.
      </p>
      <div className="mt-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Kategori data master">
        {(Object.keys(CATEGORY_LABEL) as Category[]).map((c) => (
          <button
            key={c}
            role="tab"
            aria-selected={tab === c}
            onClick={() => { setTab(c); setTambahTerbuka(false); setEditing(null); setName(""); setError(""); }}
            className={`rounded-full px-3.5 py-2 text-sm font-bold ${
              tab === c ? "border border-[var(--accent)] bg-[var(--accent)] text-white shadow" : "bg-[var(--surface2)] text-[var(--dim)] border border-[var(--border)] hover:border-[var(--accent)] hover:text-[var(--text)]"
            } ${btnAksi}`}
          >
            {CATEGORY_LABEL[c]} ({masters.filter((m) => m.category === c).length})
          </button>
        ))}
        <button
          key="gudang"
          role="tab"
          aria-selected={tab === "gudang"}
          onClick={() => { setTab("gudang"); setTambahTerbuka(false); setEditing(null); setName(""); setError(""); }}
          className={`rounded-full px-3.5 py-2 text-sm font-bold ${
            tab === "gudang" ? "border border-[var(--accent)] bg-[var(--accent)] text-white shadow" : "bg-[var(--surface2)] text-[var(--dim)] border border-[var(--border)] hover:border-[var(--accent)] hover:text-[var(--text)]"
          } ${btnAksi}`}
        >
          Gudang ({gudang.length})
        </button>
        <button
          key="barang-stok"
          role="tab"
          aria-selected={tab === "barang-stok"}
          onClick={() => { setTab("barang-stok"); setTambahTerbuka(false); setEditing(null); setName(""); setError(""); }}
          className={`rounded-full px-3.5 py-2 text-sm font-bold ${
            tab === "barang-stok" ? "border border-[var(--accent)] bg-[var(--accent)] text-white shadow" : "bg-[var(--surface2)] text-[var(--dim)] border border-[var(--border)] hover:border-[var(--accent)] hover:text-[var(--text)]"
          } ${btnAksi}`}
        >
          Barang Stok ({barang.length})
        </button>
      </div>

      {tab === "gudang" ? (
        <div className="mt-4"><StokGudangView gudang={gudang} notify={notify} atas="Data Master" /></div>
      ) : tab === "barang-stok" ? (
        <div className="mt-4"><MasterBarangStokView barang={barang} notify={notify} /></div>
      ) : (
      <>
      <div className="mt-4">
        <button type="button" onClick={() => { setEditing(null); setName(""); setCode(""); setExtra(""); setHarga(""); setError(""); setTambahTerbuka(true); }} className={`flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white shadow ${btnAksi}`}>
          <Plus size={16} /> Tambah {CATEGORY_LABEL[tab]}
        </button>
      </div>
      {(tambahTerbuka || editing) && (
      <ModalForm judul={editing ? `Edit ${CATEGORY_LABEL[tab]}` : `${CATEGORY_LABEL[tab]} baru`} onClose={tutupFormMaster} lebar="sm">
      <form
        className="grid gap-3"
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
          {tab === "divisi" && (
            <Field label="Kode Divisi (utk kode aset)">
              <input {...FIELDS.addMaster.code} aria-label="Kode divisi" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="cth: KPS" className={inputCls} />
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
          <button type="button" onClick={tutupFormMaster} className={`rounded-lg border border-[var(--border)] px-4 py-2.5 text-sm font-semibold text-[var(--text)] ${btnOutline}`}>
            Batal
          </button>
        </div>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
      </form>
      </ModalForm>
      )}

      <ul className="mt-4 divide-y divide-[var(--border)]">
        {items.length === 0 && (
          <li className="py-6 text-center text-sm text-[var(--dim)]">Belum ada data {CATEGORY_LABEL[tab].toLowerCase()}. Tambahkan lewat tombol Tambah di atas.</li>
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
              <button type="button" aria-label={`Edit ${m.name}`} onClick={() => mulaiEdit(m)} className={`rounded-lg border border-[var(--border)] p-2 text-[var(--accent)] ${btnOutline}`}>
                <Pencil size={15} />
              </button>
              <button type="button" aria-label={`Hapus ${m.name}`} onClick={() => del.mutate(m.id)} className={`rounded-lg border border-[var(--border)] p-2 text-red-600 ${btnOutline}`}>
                <Trash2 size={15} />
              </button>
            </div>
          </li>
        ))}
      </ul>
      </>
      )}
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

/* Dua ejaan supaya grafik tetap berwarna sebelum DAN sesudah migrasi
   Title Case jalan (Zan, 11 Des 2026): data lama "BAIK", data baru "Baik". */
const KONDISI_COLORS: Record<string, string> = {
  BAIK: "#16a34a",
  Baik: "#16a34a",
  "RUSAK RINGAN": "#f59e0b",
  "Rusak Ringan": "#f59e0b",
  "RUSAK BERAT": "#dc2626",
  "Rusak Berat": "#dc2626",
  "DALAM PERBAIKAN": "#2563eb",
  "Dalam Perbaikan": "#2563eb",
};

function DashboardView({
  assets,
  stats,
  user,
  onGo,
  onDetail,
  onFilterDivisi,
}: {
  assets: Asset[];
  stats: Data["stats"] | undefined;
  user: string;
  onGo: (v: View) => void;
  onDetail: (a: Asset) => void;
  onFilterDivisi: (divisi: string) => void;
}) {
  const recharts = useRecharts();
  const perDivisi = countBy(assets, (a) => a.divisi);
  const perKondisi = countBy(assets, (a) => a.keterangan);
  const perJenis = countBy(assets, (a) => a.jenis);
  const perhatian = assets.filter((a) => (a.keterangan || "").toUpperCase() !== "BAIK" || a.status === "DALAM PERBAIKAN");
  const terbaru = assets.slice(0, 5);
  const hariIni = new Date().toLocaleDateString("id-ID", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
  const jam = new Date().getHours();
  const sapaan = jam < 11 ? "Selamat pagi" : jam < 15 ? "Selamat siang" : jam < 19 ? "Selamat sore" : "Selamat malam";
  const cards = [
    { icon: <Boxes size={22} />, label: "Total Unit Aset", value: String(stats?.totalUnit ?? 0), sub: `${stats?.jumlahDivisi ?? 0} divisi terdaftar`, chip: "bg-[#e8eef4] text-[#2c4a68] dark:bg-[#1b324a] dark:text-[#b9cbdd]" },
    { icon: <Wallet size={22} />, label: "Total Harga Beli", value: rupiah(stats?.totalHargaBeli ?? 0), sub: `Harga pasar ${rupiah(stats?.totalHargaPasar ?? 0)}`, chip: "bg-[#e8eef4] text-[#2c4a68] dark:bg-[#1b324a] dark:text-[#b9cbdd]" },
    { icon: <CheckCircle2 size={22} />, label: "Kondisi Baik", value: String(stats?.kondisiBaik ?? 0), sub: assets.length ? `${Math.round(((stats?.kondisiBaik ?? 0) / assets.length) * 100)}% dari semua aset` : "Belum ada aset", chip: "bg-[#e8eef4] text-[#2c4a68] dark:bg-[#1b324a] dark:text-[#b9cbdd]" },
    { icon: <AlertTriangle size={22} />, label: "Perlu Perhatian", value: String(perhatian.length), sub: `${stats?.kondisiRusak ?? 0} unit rusak`, chip: "bg-red-100 text-red-600 dark:bg-red-950" },
  ];
  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-[var(--navy)] via-[var(--navy2)] to-[#1d4e79] p-5 text-white shadow-lg sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-orange-300">{hariIni}</p>
          <LogoPtr className="h-14 w-14 sm:h-16 sm:w-16" />
        </div>
        <h2 className="mt-1 text-2xl font-extrabold leading-tight sm:text-3xl">{sapaan}, {user}</h2>
        <p className="mt-1 max-w-xl text-sm leading-relaxed text-slate-200">
          Ringkasan aset PT Pintu Tiga Raharja per hari ini: {stats?.totalUnit ?? 0} unit pada{" "}
          {stats?.jumlahDivisi ?? 0} divisi, {stats?.berfoto ?? 0} unit telah dilengkapi foto.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button onClick={() => onGo("tambah")} className={`flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[var(--navy)] shadow ${btnAksi}`}>
            <Plus size={17} /> Tambah Aset
          </button>
          <button onClick={() => onGo("aset")} className={`flex items-center gap-2 rounded-xl border border-white/40 px-4 py-2.5 text-sm font-bold text-white ${btnOutlineNavy}`}>
            <ClipboardList size={17} /> Daftar Aset
          </button>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="min-w-0 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
            <span className={`chip-ikon-kaca inline-flex h-11 w-11 items-center justify-center rounded-2xl ${c.chip}`}>{c.icon}</span>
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
            <section className="min-w-0 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-5 lg:col-span-3" aria-label="Grafik aset per divisi">
              <h3 className="font-extrabold text-[var(--text)]">Aset per Divisi</h3>
              <p className="text-xs text-[var(--dim)]">Ketuk nama divisi di bawah grafik untuk melihat daftarnya.</p>
              <div className="mt-3 h-56">
                {recharts ? (
                  <recharts.ResponsiveContainer width="100%" height="100%">
                    <recharts.BarChart data={perDivisi} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                      <recharts.CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <recharts.XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <recharts.YAxis allowDecimals={false} domain={[0, "dataMax"]} tick={{ fontSize: 12 }} />
                      <recharts.Tooltip formatter={(v) => [`${v} unit`, "Jumlah"]} />
                      <recharts.Bar dataKey="value" fill="#ea6a0a" radius={[8, 8, 0, 0]} maxBarSize={96} isAnimationActive={false} />
                    </recharts.BarChart>
                  </recharts.ResponsiveContainer>
                ) : (
                  <div className="h-full animate-pulse rounded-2xl bg-[var(--surface2)]" aria-hidden="true" />
                )}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {perDivisi.map((l) => (
                  <button key={l.name} onClick={() => onFilterDivisi(l.name)} aria-label={`Lihat aset di ${l.name}`}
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
                {recharts ? (
                  <recharts.ResponsiveContainer width="100%" height="100%">
                    <recharts.PieChart>
                      <recharts.Pie data={perKondisi} dataKey="value" nameKey="name" innerRadius={52} outerRadius={78} paddingAngle={2} strokeWidth={0} isAnimationActive={false}>
                        {perKondisi.map((k) => (
                          <recharts.Cell key={k.name} fill={KONDISI_COLORS[k.name] ?? "#64748b"} />
                        ))}
                      </recharts.Pie>
                      <recharts.Tooltip formatter={(v, name) => [`${v} unit`, name]} />
                    </recharts.PieChart>
                  </recharts.ResponsiveContainer>
                ) : (
                  <div className="h-full animate-pulse rounded-full bg-[var(--surface2)]" aria-hidden="true" />
                )}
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
                          <span className="font-mono font-bold text-[var(--accent)]">{a.kode}</span> · {a.divisi}{a.ruangan ? ` · ${a.ruangan}` : ""}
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
                      (a) => (a.keterangan || "").toUpperCase().includes("RUSAK") && a.status !== "TERJUAL",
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
    text.toUpperCase() === "BAIK" || text === "DI LOKASI"
      ? "border-emerald-600/50 bg-emerald-50 text-emerald-700"
      : text === "TERJUAL"
        ? "border-blue-600/40 bg-blue-50 text-blue-700"
        : text.toUpperCase().includes("RUSAK BERAT") || text === "DIHAPUSKAN"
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
   asli (~2,2 dtk, hanya sekali saat mount / saat kode berganti, bukan
   tiap render ulang). Kalau pengguna minta reduced motion, kode langsung
   tampil final tanpa scramble. Teks akhir persis kode asli; pembaca layar
   membaca kode asli lewat span sr-only. */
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
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTampil(kode);
      return;
    }
    const durasi = 2200;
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
          {/* Garis scan emas bergerak turun-naik satu kali lalu menghilang
              di atas foto (meniru NHC). Kartu sudah overflow-hidden, jadi
              garis tetap di area foto. */}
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

            {hasil.spesifikasi && (
              <>
                <p className="mt-5">
                  <LabelScan>SPESIFIKASI</LabelScan>
                </p>
                <p className="mt-1 break-words text-lg font-semibold leading-snug">{hasil.spesifikasi}</p>
              </>
            )}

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
              <LabelScan>DIVISI</LabelScan>
              <p className="mt-1 break-words text-lg font-semibold leading-snug">{hasil.divisi}</p>
            </div>
          </div>

          {hasil.lokasi && (
            <div className="flex items-start gap-3.5 border-t border-slate-200 px-6 py-5">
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
          )}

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

          {hasil.tahunPerolehan != null && (
            <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-6 py-5">
              <LabelScan>TAHUN PEROLEHAN</LabelScan>
              <p className="text-lg font-semibold leading-snug">{hasil.tahunPerolehan}</p>
            </div>
          )}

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
       cast — runtime-nya proxy generik ke serverless function. */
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

/* Grup sidebar tiap halaman — dipakai efek auto-buka grup (harus di level
   modul supaya efeknya bisa ditaruh SEBELUM early return login; hook
   tidak boleh ada setelah early return). */
const GRUP_VIEW: Record<View, string> = {
  dashboard: "Aset",
  aset: "Aset",
  tambah: "Aset",
  "dashboard-kendaraan": "Kendaraan",
  kendaraan: "Kendaraan",
  "monitoring-service": "Kendaraan",
  "kartu-service": "Kendaraan",
  master: "Lainnya",
  "kelola-pengguna": "Lainnya",
  "riwayat-perubahan": "Lainnya",
  profil: "Lainnya",
  "stok-barang": "Stok",
  "stok-transaksi": "Stok",
  "stok-permintaan": "Stok",
  "stok-summary-bulanan": "Stok",
  "stok-summary-mingguan": "Stok",
  "stok-pengadaan": "Stok",
};

/* Menu grup collapsible — dipakai sidebar desktop DAN drawer mobile.
   Grup halaman aktif otomatis terbuka; grup lain tertutup secara default.
   Klik header grup membuka/menutupnya; item aktif tetap ter-highlight
   oranye. Berlaku untuk SEMUA grup (Aset, Kendaraan, Lainnya, dan grup
   baru apa pun yang ditambahkan nanti, mis. Stok). */
function MenuGrup({
  nav,
  view,
  go,
  grupTerbuka,
  toggleGrup,
  onNavigasi,
}: {
  nav: Array<{ view: View; label: string; short: string; icon: ReactNode; grup: string; bawah?: boolean }>;
  view: View;
  go: (v: View) => void;
  grupTerbuka: Record<string, boolean>;
  toggleGrup: (g: string) => void;
  onNavigasi?: () => void;
}) {
  const grups = [...new Set(nav.map((n) => n.grup))];
  const grupAktif = nav.find((n) => n.view === view)?.grup;
  return (
    /* pb-8: ruang napas bawah sidebar/drawer (Zan, 17 Des 2026) supaya
       menu terakhir tidak mepet tepi bawah saat semua grup dibuka;
       ditaruh di isi scroll (bukan wadah overflow) supaya ikut
       ter-scroll sampai terlihat utuh dengan jarak. */
    <div className="space-y-1 pb-8">
      {grups.map((g) => {
        const items = nav.filter((n) => n.grup === g);
        const terbuka = grupTerbuka[g] ?? g === grupAktif;
        const aktifDiSini = items.some((n) => n.view === view);
        return (
          <div key={g}>
            <button
              type="button"
              onClick={() => toggleGrup(g)}
              aria-expanded={terbuka}
              aria-label={`${terbuka ? "Tutup" : "Buka"} grup ${g}`}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-[11px] font-extrabold uppercase tracking-wider ${aktifDiSini ? "text-slate-200" : "text-slate-400"} hover:bg-[var(--navy2)] hover:text-slate-200 ${btnTeks}`}
            >
              <span>{g}</span>
              <ChevronDown size={15} aria-hidden className={`shrink-0 transition-transform ${terbuka ? "" : "-rotate-90"}`} />
            </button>
            {terbuka && (
              <div className="animasi-buka space-y-1">
                {items.map((n) => (
                  <button
                    key={n.view}
                    onClick={() => { go(n.view); onNavigasi?.(); }}
                    aria-current={view === n.view ? "page" : undefined}
                    className={`group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-bold ${
                      view === n.view ? "bg-white/10 text-white shadow-[inset_3px_0_0_var(--accent)] hover:bg-white/15" : "text-slate-300 hover:bg-white/10 hover:text-white"
                    } ${btnAksi}`}
                  >
                    <span aria-hidden className="shrink-0 transition-transform duration-200 ease-out group-hover:translate-x-0.5">{n.icon}</span> {n.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- Manajemen Stok ----------------
   Menu Stok (Zan, 10 Des 2026): data asli dari file Sistem ATK 2026 admin
   GA (seed supabase/seed-stok.sql). Sisa stok DIHITUNG: stok_awal +
   total MASUK − total KELUAR; status restock DIHITUNG dari sisa <=
   stok_minimum, persis rumus Excel IF(sisa<=ambang,"Perlu Restock","Aman")
   (ambang umum 5; Tinta Epson 664 Cyan/Yellow 1). Divisi modul Stok: UFS, KINO GT,
   KINO MT, FFI, Head Office, Unilever. */

/* Sisa + nilai stok satu barang, dihitung dari transaksi yang ada. */
function hitungStok(barang: StokBarang, transaksi: StokTransaksi[]) {
  let masuk = 0;
  let keluar = 0;
  for (const t of transaksi) {
    const cocok = t.barangId === barang.id || (t.barangId == null && t.namaBarang.toLowerCase() === barang.namaBarang.toLowerCase());
    if (!cocok) continue;
    if (t.jenis === "MASUK") masuk += t.jumlah;
    else keluar += t.jumlah;
  }
  const sisa = barang.stokAwal + masuk - keluar;
  return { masuk, keluar, sisa, nilai: sisa * (barang.hargaSatuan ?? 0), perluRestock: sisa <= barang.stokMinimum };
}

/* Label status permintaan: stok cukup = Menunggu Analisa; stok tidak
   cukup = DIAJUKAN (Stok Kosong) otomatis sejak dibuat (Zan, 17 Des
   2026). Status pengadaan DIAJUKAN beda arti (diajukan ke Finance)
   jadi labelnya tetap "DIAJUKAN" — konteks permintaan diteruskan lewat
   prop `permintaan` di PillStatus. */
function labelStatusPermintaan(status: string): string {
  if (status === "MENUNGGU ANALISA") return "Menunggu Analisa";
  if (status === "DIAJUKAN") return "Diajukan (Stok Kosong)";
  if (status === "DISETUJUI") return "Disetujui";
  if (status === "DITOLAK") return "Ditolak";
  if (status === "DALAM PENGADAAN") return "Dalam Pengadaan";
  return status;
}

/* Pill status (warna konsisten di semua halaman Stok). */
function PillStatus({ status, permintaan }: { status: string; permintaan?: boolean }) {
  const kelas =
    status === "DISETUJUI" || status === "Aman"
      ? "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300"
      : status === "DITOLAK"
        ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
        : status === "DALAM PENGADAAN"
          ? "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300"
        : status === "MENUNGGU ANALISA" || status === "Perlu Restock"
          ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
          : permintaan && status === "DIAJUKAN"
            ? "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300"
            : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300";
  /* Badge Diajukan (Stok Kosong) dua baris biar rapat (Zan,
     17 Des 2026 18:04): "Diajukan" / "(Stok Kosong)". Isi kolom
     Status center (Zan, 17 Des 2026 18:14), judul STATUS juga
     center (theme.css). */
  if (permintaan && status === "DIAJUKAN") {
    return (
      <span className={`inline-block rounded-2xl px-2 py-1 text-center text-[11px] font-bold leading-tight ${kelas}`}>
        <span className="block">Diajukan</span>
        <span className="block">(Stok Kosong)</span>
      </span>
    );
  }
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${kelas}`}>{permintaan ? labelStatusPermintaan(status) : status}</span>;
}

/* Label status penerimaan barang pengadaan (Zan, 17 Des 2026). */
function PillPenerimaan({ status }: { status: StatusPenerimaan }) {
  const label = status === "LENGKAP" ? "Diterima Lengkap" : status === "SEBAGIAN" ? "Diterima Sebagian" : "Belum Diterima";
  const kelas =
    status === "LENGKAP"
      ? "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300"
      : status === "SEBAGIAN"
        ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
        : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300";
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${kelas}`}>{label}</span>;
}

/* Header kolom yang bisa diurutkan (klik untuk ganti arah). */
type Urutan = { kunci: string; arah: "naik" | "turun" };
function ThUrut({ label, kunci, urut, onUrut, kanan }: { label: string; kunci: string; urut: Urutan; onUrut: (u: Urutan) => void; kanan?: boolean }) {
  const aktif = urut.kunci === kunci;
  const Ikon = aktif ? (urut.arah === "naik" ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <th className={`py-2 pr-2 ${kanan ? "text-right" : ""}`}>
      <button type="button" onClick={() => onUrut(aktif ? { kunci, arah: urut.arah === "naik" ? "turun" : "naik" } : { kunci, arah: "naik" })} className={`inline-flex items-center gap-1 font-bold uppercase hover:text-[var(--text)] ${btnTeks}`}>
        {label} <Ikon size={12} />
      </button>
    </th>
  );
}

function urutkan<T>(rows: T[], kunci: string, arah: "naik" | "turun", ambil: (r: T, k: string) => string | number | null | undefined): T[] {
  const salin = [...rows];
  salin.sort((a, b) => {
    const va = ambil(a, kunci);
    const vb = ambil(b, kunci);
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "id");
    return arah === "naik" ? cmp : -cmp;
  });
  return salin;
}

/* Header gradient tiap halaman Stok (mengikuti pola Monitoring Service). */
function HeaderStok({ atas, judul, deskripsi, aksi }: { atas: string; judul: string; deskripsi: string; aksi?: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-[var(--navy)] via-[var(--navy2)] to-[#1d4e79] p-5 text-white shadow-lg sm:p-6">
      <p className="text-xs font-semibold uppercase tracking-wider text-orange-300">{atas}</p>
      <h2 className="mt-1 text-2xl font-extrabold leading-tight sm:text-3xl">{judul}</h2>
      <p className="mt-1 max-w-xl text-sm leading-relaxed text-slate-200">{deskripsi}</p>
      {aksi && <div className="mt-4 flex flex-wrap gap-2">{aksi}</div>}
    </section>
  );
}

/* Kartu ringkasan kecil (mengikuti pola kartu di Daftar Aset). */
function KartuRingkasan({ icon, label, value, sub }: { icon: ReactNode; label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="text-[var(--accent)]">{icon}</div>
      <p className="mt-2 truncate text-lg font-extrabold text-[var(--text)] sm:text-2xl">{value}</p>
      <p className="text-xs font-semibold text-[var(--dim)]">{label}</p>
      {sub && <p className="mt-0.5 truncate text-[11px] text-[var(--dim)]">{sub}</p>}
    </div>
  );
}

/* Portal dialog ke root .ga-shell (Zan, 17 Des 2026): kartu kaca
   Liquid Glass memakai backdrop-filter, dan leluhur ber-backdrop-filter
   menjadi containing block bagi keturunan position:fixed — modal yang
   dirender di dalam kartu jadi terikat ke kotak kartu (panelnya bisa
   jatuh di luar layar, backdrop saja yang kelihatan; kejadian di Data
   Master tab Nama Aset). Semua dialog fixed WAJIB lewat portal ini
   supaya inset-0 selalu berarti viewport, tapi tetap di dalam
   .ga-shell agar variabel tema terang/gelap ikut. */
function PortalKeShell({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<Element | null>(null);
  useLayoutEffect(() => {
    setTarget(document.querySelector(".ga-shell") ?? document.body);
  }, []);
  if (!target) return null;
  return createPortal(children, target);
}

/* Modal konfirmasi hapus generik untuk halaman Stok. */
function ModalHapusStok({ judul, isi, pending, onYa, onBatal }: { judul: string; isi: ReactNode; pending: boolean; onYa: () => void; onBatal: () => void }) {
  return (
    <PortalKeShell>
    <div className="animasi-backdrop fixed inset-0 z-50 flex items-end bg-black/50 sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-label={judul}>
      <div className={panelKonfirmasiHapus}>
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-[var(--text)]">
          <Trash2 size={19} className="text-red-600" /> {judul}
        </h2>
        <div className="mt-2 text-sm leading-relaxed text-[var(--dim)]">{isi}</div>
        <div className="mt-6 flex gap-3">
          <button type="button" disabled={pending} onClick={onYa} className={`flex-1 rounded-xl bg-red-600 px-4 py-3 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
            {pending ? "Menghapus…" : "Ya, Hapus"}
          </button>
          <button type="button" onClick={onBatal} className={`flex-1 rounded-xl border border-[var(--border)] px-4 py-3 font-bold text-[var(--text)] ${btnOutline}`}>Batal</button>
        </div>
      </div>
    </div>
    </PortalKeShell>
  );
}

/* Modal form generik untuk SEMUA form tambah/ubah (Zan, 11 Des 2026):
   satu gaya konsisten di seluruh aplikasi — judul + tombol X, tutup
   lewat klik backdrop / tombol Escape / tombol X, konten bisa di-scroll
   di dalam modal. HP: bottom sheet selebar layar; desktop: kartu di
   tengah dengan lebar wajar. Tombol Simpan/Batal tetap di dalam form
   (di bawah), jadi modal ini hanya membungkus — validasi dan semua
   aturan form tidak berubah. */
const LEBAR_MODAL: Record<"sm" | "md" | "lg" | "xl", string> = {
  sm: "sm:max-w-md",
  md: "sm:max-w-xl",
  lg: "sm:max-w-2xl",
  xl: "sm:max-w-4xl",
};
function ModalForm({ judul, onClose, lebar = "md", children }: { judul: string; onClose: () => void; lebar?: "sm" | "md" | "lg" | "xl"; children: ReactNode }) {
  /* Tutup halus (Zan, 11 Des 2026): klik backdrop / tombol X / Escape
     memutar animasi keluar 150 ms dulu baru benar-benar menutup.
     Reduced motion atau klik ganda: langsung tutup. Tombol Batal/Simpan
     di dalam form menutup lewat parent seperti sebelumnya (seketika,
     diikuti toast yang muncul halus). */
  const [keluar, setKeluar] = useState(false);
  const timerKeluar = useRef<number | null>(null);
  const tutupHalus = () => {
    if (keluar) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { onClose(); return; }
    setKeluar(true);
    timerKeluar.current = window.setTimeout(onClose, 150);
  };
  useEffect(() => () => { if (timerKeluar.current != null) window.clearTimeout(timerKeluar.current); }, []);
  useEffect(() => {
    const tutup = (e: KeyboardEvent) => { if (e.key === "Escape") tutupHalus(); };
    window.addEventListener("keydown", tutup);
    return () => window.removeEventListener("keydown", tutup);
  });
  /* Kunci scroll halaman di belakang modal supaya scroll hanya terjadi
     di dalam modal (penting di HP). */
  useEffect(() => {
    const lama = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = lama; };
  }, []);
  return (
    <PortalKeShell>
    <div className={`${keluar ? "animasi-backdrop-keluar" : "animasi-backdrop"} fixed inset-0 z-50 flex items-end bg-black/50 sm:items-center sm:justify-center sm:p-4`} role="dialog" aria-modal="true" aria-label={judul} onClick={tutupHalus}>
      <div
        className={`${keluar ? "animasi-panel-keluar" : "animasi-panel-modal"} flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-[var(--surface)] pb-safe shadow-2xl sm:rounded-3xl ${LEBAR_MODAL[lebar]}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
          <h2 className="min-w-0 truncate text-lg font-extrabold text-[var(--text)]">{judul}</h2>
          <button type="button" onClick={tutupHalus} aria-label="Tutup" title="Tutup (Esc)" className={`shrink-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--text)] ${btnOutline}`}>
            <X size={18} />
          </button>
        </div>
        {/* Tanpa padding bawah di wadah scroll (Zan, 17 Des 2026):
            padding bawah wadah membuat isi form mengintip di celah
            bawah footer tombol sticky (Tambah Aset). Ruang bawah
            diberikan spacer sesudah isi, dan panel overflow-hidden
            menutup penuh sampai tepi bawah/sudut membulatnya. */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-4">
          {children}
          <div aria-hidden="true" className="h-4" />
        </div>
      </div>
    </div>
    </PortalKeShell>
  );
}

/* Tombol aksi kecil di tabel (edit/hapus). */
function BtnEdit({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className={`inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--accent)] ${btnOutline}`}>
      <Pencil size={15} />
    </button>
  );
}
function BtnHapus({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
      <Trash2 size={15} />
    </button>
  );
}

/* Kode barang berikutnya untuk satu jenis (PREFIX-xxx) dari kode yang
   sudah ada. Dipakai sebagai pratinjau di form; kode final tetap
   di-generate server saat simpan (Zan, 11 Des 2026). */
function kodeBarangBerikutnya(barang: StokBarang[], prefix: string): string {
  let maks = 0;
  for (const b of barang) {
    const m = b.kodeBarang.match(new RegExp(`^${prefix}-(\\d+)$`));
    if (m) maks = Math.max(maks, Number(m[1]));
  }
  return `${prefix}-${String(maks + 1).padStart(3, "0")}`;
}

/* ---------------- Stok Gudang (daftar barang ATK) ---------------- */

interface StokBarangFormState {
  kodeBarang: string;
  jenisBarang: string;
  namaBarang: string;
  satuan: string;
  hargaSatuan: string;
  stokAwal: string;
  stokMinimum: string;
  keterangan: string;
}

function StokBarangView({ barang, transaksi, notify }: { barang: StokBarang[]; transaksi: StokTransaksi[]; notify: (m: string) => void }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterSatuan, setFilterSatuan] = useState("");
  const [filterJenis, setFilterJenis] = useState("");
  const [panelFilterTerbuka, setPanelFilterTerbuka] = useState(false);
  const [urut, setUrut] = useState<Urutan>({ kunci: "namaBarang", arah: "naik" });
  const [halaman, setHalaman] = useState(1);
  const [perHalaman, setPerHalaman] = useState(10);
  const [form, setForm] = useState<StokBarangFormState | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [hapusTarget, setHapusTarget] = useState<StokBarang | null>(null);

  const hitung = useMemo(() => {
    const map = new Map<number, ReturnType<typeof hitungStok>>();
    for (const b of barang) map.set(b.id, hitungStok(b, transaksi));
    return map;
  }, [barang, transaksi]);

  const q = search.trim().toLowerCase();
  const dasar = barang.filter((b) => {
    if (q && ![b.kodeBarang, b.namaBarang].join(" ").toLowerCase().includes(q)) return false;
    if (filterSatuan && (b.satuan ?? "") !== filterSatuan) return false;
    if (filterJenis && (b.jenisBarang ?? "") !== filterJenis) return false;
    if (filterStatus) {
      const h = hitung.get(b.id);
      const status = h?.perluRestock ? "Perlu Restock" : "Aman";
      if (status !== filterStatus) return false;
    }
    return true;
  });
  const opsiSatuan = opsiFilter(barang, (b) => b.satuan);
  const jumlahFilterAktif = (filterStatus ? 1 : 0) + (filterSatuan ? 1 : 0) + (filterJenis ? 1 : 0);
  const tampil = useMemo(() => urutkan(dasar, urut.kunci, urut.arah, (b, k) => {
    if (k === "sisa") return hitung.get(b.id)?.sisa;
    if (k === "masuk") return hitung.get(b.id)?.masuk;
    if (k === "keluar") return hitung.get(b.id)?.keluar;
    if (k === "nilai") return hitung.get(b.id)?.nilai;
    if (k === "status") return hitung.get(b.id)?.perluRestock ? "Perlu Restock" : "Aman";
    if (k === "hargaSatuan") return b.hargaSatuan;
    if (k === "stokAwal") return b.stokAwal;
    return (b as unknown as Record<string, string | number | null>)[k] ?? null;
  }), [dasar, urut, hitung]);

  useEffect(() => { setHalaman(1); }, [search, filterStatus, filterSatuan, filterJenis]);
  const totalHalaman = Math.max(1, Math.ceil(tampil.length / perHalaman));
  const halamanAktif = Math.min(halaman, totalHalaman);
  const tampilHalaman = tampil.slice((halamanAktif - 1) * perHalaman, halamanAktif * perHalaman);
  const tampilDari = tampil.length === 0 ? 0 : (halamanAktif - 1) * perHalaman + 1;
  const tampilSampai = Math.min(halamanAktif * perHalaman, tampil.length);

  const perluRestock = barang.filter((b) => hitung.get(b.id)?.perluRestock).length;
  const nilaiTotal = barang.reduce((s, b) => s + (hitung.get(b.id)?.nilai ?? 0), 0);
  const totalSisa = barang.reduce((s, b) => s + (hitung.get(b.id)?.sisa ?? 0), 0);

  const set = (k: keyof StokBarangFormState) => (v: string) => setForm((f) => (f ? { ...f, [k]: v } : f));

  const simpan = useMutation({
    mutationFn: async () => {
      if (!form) return;
      const base = {
        kodeBarang: form.kodeBarang.trim().toUpperCase(),
        jenisBarang: form.jenisBarang || undefined,
        namaBarang: form.namaBarang.trim(),
        satuan: form.satuan.trim() || undefined,
        hargaSatuan: form.hargaSatuan === "" ? null : Number(form.hargaSatuan),
        stokAwal: form.stokAwal === "" ? 0 : Number(form.stokAwal),
        stokMinimum: form.stokMinimum === "" ? 0 : Number(form.stokMinimum),
        keterangan: form.keterangan.trim() || undefined,
      };
      if (editingId != null) await api.updateStokBarang({ token: sesiToken(), id: editingId, ...base });
      else await api.createStokBarang({ token: sesiToken(), ...base });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
      notify(editingId != null ? "Barang berhasil diubah" : "Barang berhasil ditambahkan");
      setForm(null);
      setEditingId(null);
      setError("");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Gagal menyimpan barang"),
  });

  const hapus = useMutation({
    mutationFn: (id: number) => api.deleteStokBarang({ token: sesiToken(), id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
      notify(`Barang ${hapusTarget?.namaBarang ?? ""} dihapus`);
      setHapusTarget(null);
    },
    onError: (e) => notify(e instanceof Error ? e.message : "Gagal menghapus barang"),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setError("");
    if (editingId == null && !form.jenisBarang) return setError("Jenis barang wajib dipilih — kode dibuat otomatis dari jenisnya");
    if (!form.namaBarang.trim()) return setError("Nama barang wajib diisi");
    if (form.hargaSatuan !== "" && Number(form.hargaSatuan) < 0) return setError("Harga satuan tidak boleh negatif");
    simpan.mutate();
  }

  async function ekspor() {
    const kolom: KolomExcel[] = [
      { header: "Kode Barang", lebar: 13, kunci: "kodeBarang" },
      { header: "Jenis Barang", lebar: 24, kunci: "jenisBarang" },
      { header: "Nama Barang", lebar: 30, kunci: "namaBarang" },
      { header: "Satuan", lebar: 9, kunci: "satuan" },
      { header: "Harga Satuan (Rp)", lebar: 16, kunci: "hargaSatuan", tipe: "rupiah" },
      { header: "Stok Awal", lebar: 10, kunci: "stokAwal", tipe: "angka" },
      { header: "Total Masuk", lebar: 11, kunci: "masuk", tipe: "angka" },
      { header: "Total Keluar", lebar: 11, kunci: "keluar", tipe: "angka" },
      { header: "Sisa Stok", lebar: 10, kunci: "sisa", tipe: "angka" },
      { header: "Nilai Sisa Stok (Rp)", lebar: 18, kunci: "nilai", tipe: "rupiah" },
      { header: "Status Stok", lebar: 14, kunci: "status" },
    ];
    await eksporExcel({
      namaFile: `stok-gudang-semua-periode-${tanggalFile()}.xlsx`,
      judul: "Stok Gudang — Sistem Manajemen GA",
      subjudul: `PT Pintu Tiga Raharja · Semua periode · ${barang.length} barang · Diunduh ${tanggalFile()}`,
      namaSheet: "Stok Gudang",
      kolom,
      baris: barang.map((b) => {
        const h = hitung.get(b.id);
        return {
          kodeBarang: b.kodeBarang, jenisBarang: labelJenis(b.jenisBarang), namaBarang: b.namaBarang, satuan: b.satuan,
          hargaSatuan: b.hargaSatuan, stokAwal: b.stokAwal, masuk: h?.masuk ?? 0,
          keluar: h?.keluar ?? 0, sisa: h?.sisa ?? 0, nilai: h?.nilai ?? 0,
          status: h?.perluRestock ? "Perlu Restock" : "Aman",
        };
      }),
      total: { nilai: barang.reduce((s, b) => s + (hitung.get(b.id)?.nilai ?? 0), 0) },
    });
  }

  return (
    <div className="space-y-4">
      <HeaderStok
        atas="Manajemen Stok"
        judul={`Stok Gudang — ${barang.length} item`}
        deskripsi={`Sisa stok dihitung otomatis (stok awal + masuk − keluar). ${perluRestock} item perlu restock.`}
        aksi={
          <>
            <button onClick={() => void ekspor()} disabled={barang.length === 0} className="flex items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-bold text-white transition duration-200 ease-out hover:-translate-y-px hover:border-white/60 hover:bg-white/20 hover:shadow-lg active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:shadow-none">
              <FileSpreadsheet size={16} /> Ekspor Excel
            </button>
            <button onClick={() => { setEditingId(null); setError(""); setForm({ kodeBarang: "", jenisBarang: "", namaBarang: "", satuan: "Pcs", hargaSatuan: "", stokAwal: "0", stokMinimum: "0", keterangan: "" }); }} className={`flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white shadow ${btnAksi}`}>
              <Plus size={16} /> Tambah Barang
            </button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KartuRingkasan icon={<Package size={20} />} label="Total Item" value={String(barang.length)} />
        <KartuRingkasan icon={<AlertTriangle size={20} />} label="Perlu Restock" value={String(perluRestock)} />
        <KartuRingkasan icon={<Wallet size={20} />} label="Nilai Total Stok" value={rupiah(nilaiTotal)} />
        <KartuRingkasan icon={<Boxes size={20} />} label="Total Sisa (unit)" value={totalSisa.toLocaleString("id-ID")} />
      </div>

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-[var(--text)]">
            Daftar Barang <span className="text-sm font-semibold text-[var(--dim)]">({tampil.length} dari {barang.length} item)</span>
          </h2>
        </div>
        <div className="mt-4 flex items-start gap-2">
          <div className="relative min-w-0 flex-1">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
            <input aria-label="Cari barang" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari kode / nama barang…" className={`${inputCls} pl-9`} />
          </div>
          <button
            type="button"
            onClick={() => setPanelFilterTerbuka((v) => !v)}
            aria-expanded={panelFilterTerbuka}
            aria-label={`${panelFilterTerbuka ? "Tutup" : "Buka"} panel filter${jumlahFilterAktif > 0 ? `, ${jumlahFilterAktif} filter aktif` : ""}`}
            title="Filter"
            className={`relative mt-1 shrink-0 rounded-lg border p-2.5 ${jumlahFilterAktif > 0 ? "border-[var(--accent)] bg-[var(--surface)] text-[var(--accent)]" : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"} ${btnOutline}`}
          >
            <Filter size={17} />
            {jumlahFilterAktif > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[11px] font-extrabold text-white ring-2 ring-[var(--surface)]">
                {jumlahFilterAktif}
              </span>
            )}
          </button>
        </div>
        {panelFilterTerbuka && (
          <div className="animasi-buka mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3 sm:p-4">
            <div className="grid gap-2 sm:grid-cols-2">
              <select aria-label="Filter status stok" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className={inputCls}>
                <option value="">Semua Status</option>
                <option value="Perlu Restock">Perlu Restock</option>
                <option value="Aman">Aman</option>
              </select>
              <select aria-label="Filter satuan" value={filterSatuan} onChange={(e) => setFilterSatuan(e.target.value)} className={inputCls}>
                <option value="">Semua Satuan</option>
                {opsiSatuan.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
              <select aria-label="Filter jenis barang" value={filterJenis} onChange={(e) => setFilterJenis(e.target.value)} className={inputCls}>
                <option value="">Semua Jenis</option>
                {JENIS_BARANG.map((j) => (
                  <option key={j.kode} value={j.kode}>{j.kode} — {j.nama}</option>
                ))}
              </select>
            </div>
            <div className="mt-3 flex justify-end">
              <button type="button" onClick={() => { setFilterStatus(""); setFilterSatuan(""); setFilterJenis(""); }} disabled={jumlahFilterAktif === 0} className={`flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-bold text-[var(--dim)] disabled:opacity-40 ${btnOutline}`}>
                <X size={15} /> Reset Filter
              </button>
            </div>
          </div>
        )}

        {form && (
          <ModalForm judul={editingId != null ? `Edit Barang ${form.kodeBarang}` : "Tambah Barang Baru"} onClose={() => { setForm(null); setEditingId(null); setError(""); }} lebar="lg">
          <form onSubmit={submit}>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Jenis Barang">
                <select value={form.jenisBarang} disabled={editingId != null} onChange={(e) => { const j = e.target.value; setForm((f) => (f ? { ...f, jenisBarang: j, kodeBarang: j ? kodeBarangBerikutnya(barang, j) : "" } : f)); }} className={inputCls}>
                  <option value="">— Pilih jenis —</option>
                  {JENIS_BARANG.map((j) => (
                    <option key={j.kode} value={j.kode}>{j.kode} — {j.nama}</option>
                  ))}
                </select>
              </Field>
              <Field label="Kode Barang (otomatis dari jenis)">
                <input value={form.kodeBarang} readOnly placeholder="Pilih jenis dulu" className={`${inputCls} bg-[var(--surface2)]`} />
              </Field>
              <Field label="Nama Barang">
                <input value={form.namaBarang} onChange={(e) => set("namaBarang")(e.target.value)} placeholder="Kertas A4" className={inputCls} />
              </Field>
              <Field label="Satuan">
                <input value={form.satuan} onChange={(e) => set("satuan")(e.target.value)} list="satuan-stok" placeholder="Pcs" className={inputCls} />
                <datalist id="satuan-stok">
                  {SATUAN_STOK.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </Field>
              <Field label="Harga Satuan (Rp)">
                <input type="number" inputMode="numeric" min={0} value={form.hargaSatuan} onChange={(e) => set("hargaSatuan")(e.target.value)} placeholder="Kosong = belum ada harga" className={inputCls} />
              </Field>
              <Field label="Stok Awal">
                <input type="number" inputMode="numeric" min={0} value={form.stokAwal} onChange={(e) => set("stokAwal")(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Stok Minimum (ambang restock)">
                <input type="number" inputMode="numeric" min={0} value={form.stokMinimum} onChange={(e) => set("stokMinimum")(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Keterangan">
                <input value={form.keterangan} onChange={(e) => set("keterangan")(e.target.value)} className={inputCls} />
              </Field>
            </div>
            <p className="mt-2 text-xs text-[var(--dim)]">Status “Perlu Restock” muncul otomatis bila sisa stok sama dengan atau di bawah stok minimum.</p>
            {editingId != null && <p className="mt-1 text-xs text-[var(--dim)]">Jenis dan kode barang dikunci setelah dibuat — kalau salah kategorikan, hapus barang ini lalu tambah ulang.</p>}
            {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
            <div className="mt-4 flex gap-2">
              <button type="submit" disabled={simpan.isPending} className={`rounded-xl bg-[var(--accent)] px-5 py-2.5 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
                {simpan.isPending ? "Menyimpan…" : "Simpan Barang"}
              </button>
              <button type="button" onClick={() => { setForm(null); setEditingId(null); setError(""); }} className={`rounded-xl border border-[var(--border)] px-5 py-2.5 font-bold text-[var(--text)] ${btnOutline}`}>Batal</button>
            </div>
          </form>
          </ModalForm>
        )}

        {tampil.length === 0 ? (
          <div className="py-14 text-center">
            <Package size={36} className="mx-auto text-[var(--dim)]" />
            <p className="mt-3 font-bold text-[var(--text)]">{barang.length === 0 ? "Belum ada barang di stok" : "Tidak ada barang yang cocok"}</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--dim)]">
              {barang.length === 0 ? "Tambah barang pertama lewat tombol di atas, atau jalankan seed Stok (supabase/seed-stok.sql) di Supabase SQL Editor." : "Coba ubah kata kunci atau filter di atas."}
            </p>
          </div>
        ) : (
          <>
            {/* Kartu HP (tanpa scroll horizontal di 390px). */}
            <div className="mt-4 space-y-3 sm:hidden">
              {tampilHalaman.map((b) => {
                const h = hitung.get(b.id);
                return (
                  <div key={b.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-bold text-[var(--accent)]">{b.kodeBarang}</p>
                        <p className="mt-0.5 font-bold text-[var(--text)]">{b.namaBarang}</p>
                        <p className="text-xs font-semibold text-[var(--dim)]">{kodeJenis(b.jenisBarang)}</p>
                        <p className="text-xs text-[var(--dim)]">{b.satuan ?? "—"} · {b.hargaSatuan == null ? "Harga belum diisi" : rupiah(b.hargaSatuan)}</p>
                      </div>
                      <PillStatus status={h?.perluRestock ? "Perlu Restock" : "Aman"} />
                    </div>
                    <div className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
                      <div><p className="font-bold text-[var(--text)]">{b.stokAwal}</p><p className="text-[var(--dim)]">Awal</p></div>
                      <div><p className="font-bold text-[var(--text)]">{h?.masuk ?? 0}</p><p className="text-[var(--dim)]">Masuk</p></div>
                      <div><p className="font-bold text-[var(--text)]">{h?.keluar ?? 0}</p><p className="text-[var(--dim)]">Keluar</p></div>
                      <div><p className="font-bold text-[var(--text)]">{h?.sisa ?? 0}</p><p className="text-[var(--dim)]">Sisa</p></div>
                    </div>
                    <p className="mt-2 text-right text-sm font-bold text-[var(--text)]">Nilai sisa: {rupiah(h?.nilai ?? 0)}</p>
                    <div className="mt-3 flex justify-end gap-2">
                      <BtnEdit label={`Edit ${b.namaBarang}`} onClick={() => { setEditingId(b.id); setError(""); setForm({ kodeBarang: b.kodeBarang, jenisBarang: b.jenisBarang ?? "", namaBarang: b.namaBarang, satuan: b.satuan ?? "", hargaSatuan: b.hargaSatuan == null ? "" : String(b.hargaSatuan), stokAwal: String(b.stokAwal), stokMinimum: String(b.stokMinimum), keterangan: b.keterangan ?? "" }); }} />
                      <BtnHapus label={`Hapus ${b.namaBarang}`} onClick={() => setHapusTarget(b)} />
                    </div>
                  </div>
                );
              })}
            </div>
            {/* Tabel desktop. */}
            <div className="mt-4 hidden overflow-x-auto sm:block">
              <table className="tabel-aksi-sticky w-full min-w-[1000px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                    <ThUrut label="Kode" kunci="kodeBarang" urut={urut} onUrut={setUrut} />
                    <ThUrut label="Jenis" kunci="jenisBarang" urut={urut} onUrut={setUrut} />
                    <ThUrut label="Nama Barang" kunci="namaBarang" urut={urut} onUrut={setUrut} />
                    <th className="py-2 pr-2">Satuan</th>
                    <ThUrut label="Harga Satuan" kunci="hargaSatuan" urut={urut} onUrut={setUrut} kanan />
                    <ThUrut label="Stok Awal" kunci="stokAwal" urut={urut} onUrut={setUrut} kanan />
                    <ThUrut label="Masuk" kunci="masuk" urut={urut} onUrut={setUrut} kanan />
                    <ThUrut label="Keluar" kunci="keluar" urut={urut} onUrut={setUrut} kanan />
                    <ThUrut label="Sisa" kunci="sisa" urut={urut} onUrut={setUrut} kanan />
                    <ThUrut label="Nilai Sisa" kunci="nilai" urut={urut} onUrut={setUrut} kanan />
                    <ThUrut label="Status" kunci="status" urut={urut} onUrut={setUrut} />
                    <th className="py-2">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {tampilHalaman.map((b) => {
                    const h = hitung.get(b.id);
                    return (
                      <tr key={b.id} className="hover:bg-[var(--surface2)]">
                        <td className="whitespace-nowrap py-2.5 pr-2 font-mono text-xs font-bold text-[var(--accent)]">{b.kodeBarang}</td>
                        <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{kodeJenis(b.jenisBarang)}</td>
                        <td className="min-w-[190px] py-2.5 pr-2 font-semibold text-[var(--text)]">{b.namaBarang}</td>
                        <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{b.satuan ?? "—"}</td>
                        <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{b.hargaSatuan == null ? "—" : rupiah(b.hargaSatuan)}</td>
                        <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{b.stokAwal}</td>
                        <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{h?.masuk ?? 0}</td>
                        <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{h?.keluar ?? 0}</td>
                        <td className={`whitespace-nowrap py-2.5 pr-2 text-right font-bold ${(h?.sisa ?? 0) < 0 ? "text-red-600" : "text-[var(--text)]"}`}>{h?.sisa ?? 0}</td>
                        <td className="whitespace-nowrap py-2.5 pr-2 text-right font-semibold text-[var(--text)]">{rupiah(h?.nilai ?? 0)}</td>
                        <td className="whitespace-nowrap py-2.5 pr-2"><PillStatus status={h?.perluRestock ? "Perlu Restock" : "Aman"} /></td>
                        <td className="whitespace-nowrap py-2.5">
                          <div className="flex gap-1.5">
                            <BtnEdit label={`Edit ${b.namaBarang}`} onClick={() => { setEditingId(b.id); setError(""); setForm({ kodeBarang: b.kodeBarang, jenisBarang: b.jenisBarang ?? "", namaBarang: b.namaBarang, satuan: b.satuan ?? "", hargaSatuan: b.hargaSatuan == null ? "" : String(b.hargaSatuan), stokAwal: String(b.stokAwal), stokMinimum: String(b.stokMinimum), keterangan: b.keterangan ?? "" }); }} />
                            <BtnHapus label={`Hapus ${b.namaBarang}`} onClick={() => setHapusTarget(b)} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
        <BarPaginasi
          ringkasan={<>Menampilkan {tampilDari}–{tampilSampai} dari {tampil.length} barang · Halaman {halamanAktif} dari {totalHalaman}</>}
          label="barang stok"
          halamanAktif={halamanAktif}
          totalHalaman={totalHalaman}
          perHalaman={perHalaman}
          onHalaman={setHalaman}
          onPerHalaman={(n) => { setPerHalaman(n); setHalaman(1); }}
        />
      </div>

      {hapusTarget && (
        <ModalHapusStok
          judul="Hapus Barang?"
          isi={<><strong className="text-[var(--text)]">{hapusTarget.namaBarang}</strong> ({hapusTarget.kodeBarang}) akan dihapus permanen dari katalog stok. Barang yang sudah dipakai di transaksi, permintaan, atau pengadaan tidak bisa dihapus supaya riwayatnya tetap utuh.</>}
          pending={hapus.isPending}
          onYa={() => hapus.mutate(hapusTarget.id)}
          onBatal={() => setHapusTarget(null)}
        />
      )}
    </div>
  );
}

/* ---------------- Data Master: katalog Barang Stok ----------------
   Tab "Barang Stok" di Data Master (Zan, 12 Des 2026): katalog
   sederhana saja — daftar + edit/hapus field katalog (nama, jenis,
   satuan, harga satuan, stok minimum, keterangan; hapus hanya untuk
   barang yang belum dipakai di riwayat, ditegakkan server).
   Halaman operasional
   (kartu ringkasan, stok awal/masuk/keluar/sisa, status restock,
   ekspor) hanya ada di menu Stok Gudang. Data yang sama
   (stok_barang); edit dari sini langsung berlaku di Stok Gudang.
   Jenis + kode tetap dikunci setelah dibuat (keputusan 11 Des 2026),
   dan stok_awal lama dikirim apa adanya saat edit supaya tidak
   ter-reset — stok awal hanya diubah dari menu Stok Gudang. */

interface MasterBarangFormState {
  kodeBarang: string;
  jenisBarang: string;
  namaBarang: string;
  satuan: string;
  hargaSatuan: string;
  stokMinimum: string;
  keterangan: string;
}

function MasterBarangStokView({ barang, notify }: { barang: StokBarang[]; notify: (m: string) => void }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [filterJenis, setFilterJenis] = useState("");
  const [urut, setUrut] = useState<Urutan>({ kunci: "namaBarang", arah: "naik" });
  const [halaman, setHalaman] = useState(1);
  const [perHalaman, setPerHalaman] = useState(10);
  const [form, setForm] = useState<MasterBarangFormState | null>(null);
  const [editing, setEditing] = useState<StokBarang | null>(null);
  const [error, setError] = useState("");
  const [hapusTarget, setHapusTarget] = useState<StokBarang | null>(null);

  const q = search.trim().toLowerCase();
  const dasar = barang.filter((b) => {
    if (q && ![b.kodeBarang, b.namaBarang].join(" ").toLowerCase().includes(q)) return false;
    if (filterJenis && (b.jenisBarang ?? "") !== filterJenis) return false;
    return true;
  });
  const tampil = useMemo(() => urutkan(dasar, urut.kunci, urut.arah, (b, k) => {
    if (k === "hargaSatuan") return b.hargaSatuan;
    if (k === "stokMinimum") return b.stokMinimum;
    return (b as unknown as Record<string, string | number | null>)[k] ?? null;
  }), [dasar, urut]);

  useEffect(() => { setHalaman(1); }, [search, filterJenis]);
  const totalHalaman = Math.max(1, Math.ceil(tampil.length / perHalaman));
  const halamanAktif = Math.min(halaman, totalHalaman);
  const tampilHalaman = tampil.slice((halamanAktif - 1) * perHalaman, halamanAktif * perHalaman);
  const tampilDari = tampil.length === 0 ? 0 : (halamanAktif - 1) * perHalaman + 1;
  const tampilSampai = Math.min(halamanAktif * perHalaman, tampil.length);

  const set = (k: keyof MasterBarangFormState) => (v: string) => setForm((f) => (f ? { ...f, [k]: v } : f));

  const simpan = useMutation({
    mutationFn: async () => {
      if (!form) return;
      const base = {
        kodeBarang: form.kodeBarang.trim().toUpperCase(),
        jenisBarang: form.jenisBarang || undefined,
        namaBarang: form.namaBarang.trim(),
        satuan: form.satuan.trim() || undefined,
        hargaSatuan: form.hargaSatuan === "" ? null : Number(form.hargaSatuan),
        /* Katalog tidak mengutak-atik stok: barang baru mulai dari 0,
           edit mempertahankan stok_awal yang sudah ada. */
        stokAwal: editing ? editing.stokAwal : 0,
        stokMinimum: form.stokMinimum === "" ? 0 : Number(form.stokMinimum),
        keterangan: form.keterangan.trim() || undefined,
      };
      if (editing) await api.updateStokBarang({ token: sesiToken(), id: editing.id, ...base });
      else await api.createStokBarang({ token: sesiToken(), ...base });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
      notify(editing ? "Katalog barang berhasil diubah" : "Barang katalog berhasil ditambahkan");
      setForm(null);
      setEditing(null);
      setError("");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Gagal menyimpan barang"),
  });

  const hapus = useMutation({
    mutationFn: (id: number) => api.deleteStokBarang({ token: sesiToken(), id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
      notify(`Barang ${hapusTarget?.namaBarang ?? ""} dihapus dari katalog`);
      setHapusTarget(null);
    },
    onError: (e) => notify(e instanceof Error ? e.message : "Gagal menghapus barang"),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setError("");
    if (!editing && !form.jenisBarang) return setError("Jenis barang wajib dipilih — kode dibuat otomatis dari jenisnya");
    if (!form.namaBarang.trim()) return setError("Nama barang wajib diisi");
    if (form.hargaSatuan !== "" && Number(form.hargaSatuan) < 0) return setError("Harga satuan tidak boleh negatif");
    simpan.mutate();
  }

  function mulaiTambah() {
    setEditing(null);
    setError("");
    setForm({ kodeBarang: "", jenisBarang: "", namaBarang: "", satuan: "Pcs", hargaSatuan: "", stokMinimum: "0", keterangan: "" });
  }
  function mulaiEdit(b: StokBarang) {
    setEditing(b);
    setError("");
    setForm({ kodeBarang: b.kodeBarang, jenisBarang: b.jenisBarang ?? "", namaBarang: b.namaBarang, satuan: b.satuan ?? "", hargaSatuan: b.hargaSatuan == null ? "" : String(b.hargaSatuan), stokMinimum: String(b.stokMinimum), keterangan: b.keterangan ?? "" });
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-extrabold text-[var(--text)]">
            Katalog Barang Stok <span className="text-sm font-semibold text-[var(--dim)]">({tampil.length} dari {barang.length} item)</span>
          </h3>
          <p className="mt-0.5 text-sm text-[var(--dim)]">Di sini hanya katalognya yang diedit. Jumlah stok dan transaksinya dikelola di menu Stok Gudang.</p>
        </div>
        <button onClick={mulaiTambah} className={`flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white shadow ${btnAksi}`}>
          <Plus size={16} /> Tambah Barang
        </button>
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
          <input aria-label="Cari barang katalog" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari kode / nama barang…" className={`${inputCls} pl-9`} />
        </div>
        <select aria-label="Filter jenis barang katalog" value={filterJenis} onChange={(e) => setFilterJenis(e.target.value)} className={`${inputCls} sm:w-64`}>
          <option value="">Semua Jenis</option>
          {JENIS_BARANG.map((j) => (
            <option key={j.kode} value={j.kode}>{j.kode} — {j.nama}</option>
          ))}
        </select>
      </div>

      {form && (
        <ModalForm judul={editing ? `Edit Katalog ${form.kodeBarang}` : "Tambah Barang Katalog"} onClose={() => { setForm(null); setEditing(null); setError(""); }} lebar="lg">
        <form onSubmit={submit}>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Nama Barang">
              <input value={form.namaBarang} onChange={(e) => set("namaBarang")(e.target.value)} placeholder="Kertas A4" className={inputCls} />
            </Field>
            <Field label="Jenis Barang">
              <select value={form.jenisBarang} disabled={editing != null} onChange={(e) => { const j = e.target.value; setForm((f) => (f ? { ...f, jenisBarang: j, kodeBarang: j ? kodeBarangBerikutnya(barang, j) : "" } : f)); }} className={inputCls}>
                <option value="">— Pilih jenis —</option>
                {JENIS_BARANG.map((j) => (
                  <option key={j.kode} value={j.kode}>{j.kode} — {j.nama}</option>
                ))}
              </select>
            </Field>
            <Field label="Kode Barang (otomatis dari jenis)">
              <input value={form.kodeBarang} readOnly placeholder="Pilih jenis dulu" className={`${inputCls} bg-[var(--surface2)]`} />
            </Field>
            <Field label="Satuan">
              <input value={form.satuan} onChange={(e) => set("satuan")(e.target.value)} list="satuan-master-barang" placeholder="Pcs" className={inputCls} />
              <datalist id="satuan-master-barang">
                {SATUAN_STOK.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </Field>
            <Field label="Harga Satuan (Rp)">
              <input type="number" inputMode="numeric" min={0} value={form.hargaSatuan} onChange={(e) => set("hargaSatuan")(e.target.value)} placeholder="Kosong = belum ada harga" className={inputCls} />
            </Field>
            <Field label="Stok Minimum (ambang restock)">
              <input type="number" inputMode="numeric" min={0} value={form.stokMinimum} onChange={(e) => set("stokMinimum")(e.target.value)} className={inputCls} />
            </Field>
            <Field label="Keterangan">
              <input value={form.keterangan} onChange={(e) => set("keterangan")(e.target.value)} className={inputCls} />
            </Field>
          </div>
          {editing && <p className="mt-2 text-xs text-[var(--dim)]">Jenis dan kode barang dikunci setelah dibuat. Stok awal dan transaksi tidak diubah dari sini — kelola lewat menu Stok Gudang.</p>}
          {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
          <div className="mt-4 flex gap-2">
            <button type="submit" disabled={simpan.isPending} className={`rounded-xl bg-[var(--accent)] px-5 py-2.5 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
              {simpan.isPending ? "Menyimpan…" : "Simpan Barang"}
            </button>
            <button type="button" onClick={() => { setForm(null); setEditing(null); setError(""); }} className={`rounded-xl border border-[var(--border)] px-5 py-2.5 font-bold text-[var(--text)] ${btnOutline}`}>Batal</button>
          </div>
        </form>
        </ModalForm>
      )}

      {tampil.length === 0 ? (
        <div className="py-14 text-center">
          <Package size={36} className="mx-auto text-[var(--dim)]" />
          <p className="mt-3 font-bold text-[var(--text)]">{barang.length === 0 ? "Belum ada barang di katalog" : "Tidak ada barang yang cocok"}</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--dim)]">
            {barang.length === 0 ? "Tambah barang pertama lewat tombol Tambah Barang di atas." : "Coba ubah kata kunci atau filter jenis di atas."}
          </p>
        </div>
      ) : (
        <>
          {/* Kartu HP (tanpa scroll horizontal di 390px). */}
          <div className="mt-4 space-y-3 sm:hidden">
            {tampilHalaman.map((b) => (
              <div key={b.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-bold text-[var(--accent)]">{b.kodeBarang}</p>
                    <p className="mt-0.5 font-bold text-[var(--text)]">{b.namaBarang}</p>
                    <p className="text-xs font-semibold text-[var(--dim)]">{kodeJenis(b.jenisBarang)}</p>
                    <p className="text-xs text-[var(--dim)]">{b.satuan ?? "—"} · {b.hargaSatuan == null ? "Harga belum diisi" : rupiah(b.hargaSatuan)} · Stok minimum {b.stokMinimum}</p>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <BtnEdit label={`Edit katalog ${b.namaBarang}`} onClick={() => mulaiEdit(b)} />
                    <BtnHapus label={`Hapus katalog ${b.namaBarang}`} onClick={() => setHapusTarget(b)} />
                  </div>
                </div>
              </div>
            ))}
          </div>
          {/* Tabel desktop: katalog saja, tanpa kolom stok operasional. */}
          <div className="mt-4 hidden overflow-x-auto sm:block">
            <table className="tabel-aksi-sticky w-full min-w-[760px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                  <ThUrut label="Kode" kunci="kodeBarang" urut={urut} onUrut={setUrut} />
                  <ThUrut label="Jenis" kunci="jenisBarang" urut={urut} onUrut={setUrut} />
                  <ThUrut label="Nama Barang" kunci="namaBarang" urut={urut} onUrut={setUrut} />
                  <th className="py-2 pr-2">Satuan</th>
                  <ThUrut label="Harga Satuan" kunci="hargaSatuan" urut={urut} onUrut={setUrut} kanan />
                  <ThUrut label="Stok Minimum" kunci="stokMinimum" urut={urut} onUrut={setUrut} kanan />
                  <th className="py-2">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {tampilHalaman.map((b) => (
                  <tr key={b.id} className="hover:bg-[var(--surface2)]">
                    <td className="whitespace-nowrap py-2.5 pr-2 font-mono text-xs font-bold text-[var(--accent)]">{b.kodeBarang}</td>
                    <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{kodeJenis(b.jenisBarang)}</td>
                    <td className="py-2.5 pr-2 font-semibold text-[var(--text)]">{b.namaBarang}</td>
                    <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{b.satuan ?? "—"}</td>
                    <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{b.hargaSatuan == null ? "—" : rupiah(b.hargaSatuan)}</td>
                    <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{b.stokMinimum}</td>
                    <td className="whitespace-nowrap py-2.5">
                      <div className="flex gap-1.5">
                        <BtnEdit label={`Edit katalog ${b.namaBarang}`} onClick={() => mulaiEdit(b)} />
                        <BtnHapus label={`Hapus katalog ${b.namaBarang}`} onClick={() => setHapusTarget(b)} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {hapusTarget && (
        <ModalHapusStok
          judul="Hapus Barang dari Katalog?"
          isi={<><strong className="text-[var(--text)]">{hapusTarget.namaBarang}</strong> ({hapusTarget.kodeBarang}) akan dihapus permanen dari katalog stok. Barang yang sudah dipakai di transaksi, permintaan, atau pengadaan tidak bisa dihapus supaya riwayatnya tetap utuh.</>}
          pending={hapus.isPending}
          onYa={() => hapus.mutate(hapusTarget.id)}
          onBatal={() => setHapusTarget(null)}
        />
      )}
      <BarPaginasi
        ringkasan={<>Menampilkan {tampilDari}–{tampilSampai} dari {tampil.length} barang · Halaman {halamanAktif} dari {totalHalaman}</>}
        label="katalog barang stok"
        halamanAktif={halamanAktif}
        totalHalaman={totalHalaman}
        perHalaman={perHalaman}
        onHalaman={setHalaman}
        onPerHalaman={(n) => { setPerHalaman(n); setHalaman(1); }}
      />
    </div>
  );
}

/* ---------------- Data Gudang (master gudang) ---------------- */

interface StokGudangFormState {
  kode: string;
  nama: string;
  lokasi: string;
  penanggungJawab: string;
  keterangan: string;
}

function StokGudangView({ gudang, notify, atas = "Manajemen Stok" }: { gudang: StokGudang[]; notify: (m: string) => void; atas?: string }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [urut, setUrut] = useState<Urutan>({ kunci: "nama", arah: "naik" });
  const [halaman, setHalaman] = useState(1);
  const [perHalaman, setPerHalaman] = useState(10);
  const [form, setForm] = useState<StokGudangFormState | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [hapusTarget, setHapusTarget] = useState<StokGudang | null>(null);

  const q = search.trim().toLowerCase();
  const dasar = gudang.filter((g) => !q || [g.kode, g.nama, g.lokasi ?? "", g.penanggungJawab ?? ""].join(" ").toLowerCase().includes(q));
  const tampil = useMemo(() => urutkan(dasar, urut.kunci, urut.arah, (g, k) => (g as unknown as Record<string, string | null>)[k] ?? null), [dasar, urut]);
  useEffect(() => { setHalaman(1); }, [search]);
  const totalHalaman = Math.max(1, Math.ceil(tampil.length / perHalaman));
  const halamanAktif = Math.min(halaman, totalHalaman);
  const tampilHalaman = tampil.slice((halamanAktif - 1) * perHalaman, halamanAktif * perHalaman);
  const tampilDari = tampil.length === 0 ? 0 : (halamanAktif - 1) * perHalaman + 1;
  const tampilSampai = Math.min(halamanAktif * perHalaman, tampil.length);

  const set = (k: keyof StokGudangFormState) => (v: string) => setForm((f) => (f ? { ...f, [k]: v } : f));

  const simpan = useMutation({
    mutationFn: async () => {
      if (!form) return;
      const base = {
        kode: form.kode.trim().toUpperCase(),
        nama: form.nama.trim(),
        lokasi: form.lokasi.trim() || undefined,
        penanggungJawab: form.penanggungJawab.trim() || undefined,
        keterangan: form.keterangan.trim() || undefined,
      };
      if (editingId != null) await api.updateStokGudang({ token: sesiToken(), id: editingId, ...base });
      else await api.createStokGudang({ token: sesiToken(), ...base });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
      notify(editingId != null ? "Gudang berhasil diubah" : "Gudang berhasil ditambahkan");
      setForm(null);
      setEditingId(null);
      setError("");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Gagal menyimpan gudang"),
  });

  const hapus = useMutation({
    mutationFn: (id: number) => api.deleteStokGudang({ token: sesiToken(), id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
      notify(`Gudang ${hapusTarget?.nama ?? ""} dihapus`);
      setHapusTarget(null);
    },
    onError: (e) => notify(e instanceof Error ? e.message : "Gagal menghapus gudang"),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setError("");
    if (!form.kode.trim()) return setError("Kode gudang wajib diisi");
    if (!form.nama.trim()) return setError("Nama gudang wajib diisi");
    simpan.mutate();
  }

  async function ekspor() {
    await eksporExcel({
      namaFile: `data-gudang-semua-periode-${tanggalFile()}.xlsx`,
      judul: "Data Gudang — Sistem Manajemen GA",
      subjudul: `PT Pintu Tiga Raharja · Semua periode · ${gudang.length} gudang · Diunduh ${tanggalFile()}`,
      namaSheet: "Data Gudang",
      kolom: [
        { header: "Kode", lebar: 12, kunci: "kode" },
        { header: "Nama Gudang", lebar: 24, kunci: "nama" },
        { header: "Lokasi", lebar: 20, kunci: "lokasi" },
        { header: "Penanggung Jawab", lebar: 20, kunci: "penanggungJawab" },
        { header: "Keterangan", lebar: 32, kunci: "keterangan" },
      ],
      baris: gudang.map((g) => ({ kode: g.kode, nama: g.nama, lokasi: g.lokasi, penanggungJawab: g.penanggungJawab, keterangan: g.keterangan })),
    });
  }

  return (
    <div className="space-y-4">
      <HeaderStok
        atas={atas}
        judul={`Data Gudang — ${gudang.length} gudang`}
        deskripsi="Master gudang tempat barang ATK disimpan. Setiap transaksi keluar/masuk menunjuk ke salah satu gudang ini."
        aksi={
          <>
            <button onClick={() => void ekspor()} disabled={gudang.length === 0} className="flex items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-bold text-white transition duration-200 ease-out hover:-translate-y-px hover:border-white/60 hover:bg-white/20 hover:shadow-lg active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:shadow-none">
              <FileSpreadsheet size={16} /> Ekspor Excel
            </button>
            <button onClick={() => { setEditingId(null); setError(""); setForm({ kode: "", nama: "", lokasi: "", penanggungJawab: "", keterangan: "" }); }} className={`flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white shadow ${btnAksi}`}>
              <Plus size={16} /> Tambah Gudang
            </button>
          </>
        }
      />

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-[var(--text)]">
            Daftar Gudang <span className="text-sm font-semibold text-[var(--dim)]">({tampil.length} dari {gudang.length})</span>
          </h2>
        </div>
        <div className="relative mt-4 min-w-0">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
          <input aria-label="Cari gudang" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari kode / nama / lokasi…" className={`${inputCls} pl-9`} />
        </div>

        {form && (
          <ModalForm judul={editingId != null ? `Edit Gudang ${form.kode}` : "Tambah Gudang Baru"} onClose={() => { setForm(null); setEditingId(null); setError(""); }} lebar="md">
          <form onSubmit={submit}>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Kode Gudang">
                <input value={form.kode} onChange={(e) => set("kode")(e.target.value)} placeholder="GDA-ATK" className={inputCls} />
              </Field>
              <Field label="Nama Gudang">
                <input value={form.nama} onChange={(e) => set("nama")(e.target.value)} placeholder="Gudang ATK" className={inputCls} />
              </Field>
              <Field label="Lokasi">
                <input value={form.lokasi} onChange={(e) => set("lokasi")(e.target.value)} placeholder="Kantor Pusat" className={inputCls} />
              </Field>
              <Field label="Penanggung Jawab">
                <input value={form.penanggungJawab} onChange={(e) => set("penanggungJawab")(e.target.value)} placeholder="Nama GA" className={inputCls} />
              </Field>
              <Field label="Keterangan">
                <input value={form.keterangan} onChange={(e) => set("keterangan")(e.target.value)} className={inputCls} />
              </Field>
            </div>
            {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
            <div className="mt-4 flex gap-2">
              <button type="submit" disabled={simpan.isPending} className={`rounded-xl bg-[var(--accent)] px-5 py-2.5 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
                {simpan.isPending ? "Menyimpan…" : "Simpan Gudang"}
              </button>
              <button type="button" onClick={() => { setForm(null); setEditingId(null); setError(""); }} className={`rounded-xl border border-[var(--border)] px-5 py-2.5 font-bold text-[var(--text)] ${btnOutline}`}>Batal</button>
            </div>
          </form>
          </ModalForm>
        )}

        {tampil.length === 0 ? (
          <div className="py-14 text-center">
            <Warehouse size={36} className="mx-auto text-[var(--dim)]" />
            <p className="mt-3 font-bold text-[var(--text)]">{gudang.length === 0 ? "Belum ada gudang" : "Tidak ada gudang yang cocok"}</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--dim)]">
              {gudang.length === 0 ? "Tambah gudang pertama lewat tombol di atas." : "Coba ubah kata kunci pencarian di atas."}
            </p>
          </div>
        ) : (
          <>
            <div className="mt-4 space-y-3 sm:hidden">
              {tampilHalaman.map((g) => (
                <div key={g.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-4">
                  <p className="font-mono text-xs font-bold text-[var(--accent)]">{g.kode}</p>
                  <p className="mt-0.5 font-bold text-[var(--text)]">{g.nama}</p>
                  <p className="text-xs text-[var(--dim)]">{g.lokasi ?? "Lokasi belum diisi"} · PJ: {g.penanggungJawab ?? "—"}</p>
                  {g.keterangan && <p className="mt-1 text-xs text-[var(--dim)]">{g.keterangan}</p>}
                  <div className="mt-3 flex justify-end gap-2">
                    <BtnEdit label={`Edit ${g.nama}`} onClick={() => { setEditingId(g.id); setError(""); setForm({ kode: g.kode, nama: g.nama, lokasi: g.lokasi ?? "", penanggungJawab: g.penanggungJawab ?? "", keterangan: g.keterangan ?? "" }); }} />
                    <BtnHapus label={`Hapus ${g.nama}`} onClick={() => setHapusTarget(g)} />
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 hidden overflow-x-auto sm:block">
              <table className="tabel-aksi-sticky w-full min-w-[720px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                    <ThUrut label="Kode" kunci="kode" urut={urut} onUrut={setUrut} />
                    <ThUrut label="Nama Gudang" kunci="nama" urut={urut} onUrut={setUrut} />
                    <ThUrut label="Lokasi" kunci="lokasi" urut={urut} onUrut={setUrut} />
                    <ThUrut label="Penanggung Jawab" kunci="penanggungJawab" urut={urut} onUrut={setUrut} />
                    <th className="py-2 pr-2">Keterangan</th>
                    <th className="py-2">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {tampilHalaman.map((g) => (
                    <tr key={g.id} className="hover:bg-[var(--surface2)]">
                      <td className="whitespace-nowrap py-2.5 pr-2 font-mono text-xs font-bold text-[var(--accent)]">{g.kode}</td>
                      <td className="py-2.5 pr-2 font-semibold text-[var(--text)]">{g.nama}</td>
                      <td className="py-2.5 pr-2 text-[var(--text)]">{g.lokasi ?? "—"}</td>
                      <td className="py-2.5 pr-2 text-[var(--text)]">{g.penanggungJawab ?? "—"}</td>
                      <td className="py-2.5 pr-2 text-[var(--text)]">{g.keterangan ?? "—"}</td>
                      <td className="whitespace-nowrap py-2.5">
                        <div className="flex gap-1.5">
                          <BtnEdit label={`Edit ${g.nama}`} onClick={() => { setEditingId(g.id); setError(""); setForm({ kode: g.kode, nama: g.nama, lokasi: g.lokasi ?? "", penanggungJawab: g.penanggungJawab ?? "", keterangan: g.keterangan ?? "" }); }} />
                          <BtnHapus label={`Hapus ${g.nama}`} onClick={() => setHapusTarget(g)} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <BarPaginasi
          ringkasan={<>Menampilkan {tampilDari}–{tampilSampai} dari {tampil.length} gudang · Halaman {halamanAktif} dari {totalHalaman}</>}
          label="gudang"
          halamanAktif={halamanAktif}
          totalHalaman={totalHalaman}
          perHalaman={perHalaman}
          onHalaman={setHalaman}
          onPerHalaman={(n) => { setPerHalaman(n); setHalaman(1); }}
        />
      </div>

      {hapusTarget && (
        <ModalHapusStok
          judul="Hapus Gudang?"
          isi={<><strong className="text-[var(--text)]">{hapusTarget.nama}</strong> ({hapusTarget.kode}) akan dihapus permanen. Transaksi yang menunjuk gudang ini tetap tersimpan (gudangnya jadi kosong).</>}
          pending={hapus.isPending}
          onYa={() => hapus.mutate(hapusTarget.id)}
          onBatal={() => setHapusTarget(null)}
        />
      )}
    </div>
  );
}

/* ---------------- Keluar Masuk Barang ---------------- */

interface StokTransaksiFormState {
  tanggal: string;
  jenis: "MASUK" | "KELUAR";
  namaBarang: string;
  noNota: string;
  jumlah: string;
  satuan: string;
  hargaSatuan: string;
  supplier: string;
  gudangId: string;
  divisi: string;
  dicatatOleh: string;
  keterangan: string;
}

/* Supplier terakhir suatu barang (Zan, 11 Des 2026): pemasok dari transaksi
   terbaru barang itu yang supplier-nya tidak kosong, diutamakan MASUK
   (supplier umumnya hanya relevan saat barang masuk). Cocok lewat
   barangId bila ada; transaksi lama yang barangId-nya NULL dicocokkan
   lewat nama (case-insensitive, pola sama seperti di StokGudangView).
   Dipakai pilihBarang supaya supplier ikut terisi otomatis saat pilih
   barang dari katalog; bila tidak ada riwayat supplier, kembalikan null
   (field dibiarkan apa adanya). Fungsi murni supaya bisa diuji. */
function supplierTerakhirBarang(transaksi: StokTransaksi[], barangId: number | null, nama: string): string | null {
  const namaKunci = nama.trim().toLowerCase();
  if (!namaKunci) return null;
  const milik = (t: StokTransaksi) =>
    (barangId != null && t.barangId === barangId) ||
    (t.barangId == null && t.namaBarang.trim().toLowerCase() === namaKunci);
  const denganSupplier = transaksi.filter((t) => milik(t) && (t.supplier ?? "").trim() !== "");
  if (denganSupplier.length === 0) return null;
  const terbaruDulu = [...denganSupplier].sort((a, b) =>
    a.tanggal === b.tanggal ? b.id - a.id : (a.tanggal < b.tanggal ? 1 : -1));
  const masuk = terbaruDulu.find((t) => t.jenis === "MASUK");
  return ((masuk ?? terbaruDulu[0]).supplier ?? "").trim() || null;
}

/* Opsi satuan dropdown form Keluar Masuk (Zan, 17 Des 2026): satuan
   yang pernah dipakai di histori transaksi + master barang, unik
   tanpa peduli huruf besar/kecil, ditampilkan Title Case, urut
   abjad. Satuan baru yang belum ada di histori tetap bisa diisi
   lewat opsi "Lainnya (isi manual)". */
function opsiSatuanHistori(transaksi: StokTransaksi[], barang: StokBarang[]): string[] {
  const perKunci = new Map<string, string>();
  const tambah = (nilai: string | null | undefined) => {
    const bersih = (nilai ?? "").trim().replace(/\s+/g, " ");
    if (!bersih) return;
    const kunci = bersih.toLowerCase();
    if (!perKunci.has(kunci)) {
      perKunci.set(kunci, bersih.split(" ").map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" "));
    }
  };
  for (const t of transaksi) tambah(t.satuan);
  for (const b of barang) tambah(b.satuan);
  return [...perKunci.values()].sort((a, b) => a.localeCompare(b, "id", { numeric: true }));
}

function StokTransaksiView({ transaksi, barang, gudang, notify }: { transaksi: StokTransaksi[]; barang: StokBarang[]; gudang: StokGudang[]; notify: (m: string) => void }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [filterJenis, setFilterJenis] = useState("");
  const [filterGudang, setFilterGudang] = useState("");
  const [filterDivisi, setFilterDivisi] = useState("");
  const [filterTglDari, setFilterTglDari] = useState("");
  const [filterTglSampai, setFilterTglSampai] = useState("");
  const [panelFilterTerbuka, setPanelFilterTerbuka] = useState(false);
  const [urut, setUrut] = useState<Urutan>({ kunci: "tanggal", arah: "turun" });
  const [halaman, setHalaman] = useState(1);
  const [perHalaman, setPerHalaman] = useState(10);
  const [form, setForm] = useState<StokTransaksiFormState | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [hapusTarget, setHapusTarget] = useState<StokTransaksi | null>(null);
  const [satuanManual, setSatuanManual] = useState(false);
  const [katalogCari, setKatalogCari] = useState("");
  const opsiSatuan = useMemo(() => opsiSatuanHistori(transaksi, barang), [transaksi, barang]);

  const namaGudang = useMemo(() => new Map(gudang.map((g) => [g.id, g.nama])), [gudang]);
  const q = search.trim().toLowerCase();
  const dasar = transaksi.filter((t) => {
    if (q && ![t.namaBarang, t.noNota ?? "", t.supplier ?? "", t.keterangan ?? ""].join(" ").toLowerCase().includes(q)) return false;
    if (filterJenis && t.jenis !== filterJenis) return false;
    if (filterGudang && String(t.gudangId ?? "") !== filterGudang) return false;
    if (filterDivisi && (t.divisi ?? "") !== filterDivisi) return false;
    if (filterTglDari && t.tanggal < filterTglDari) return false;
    if (filterTglSampai && t.tanggal > filterTglSampai) return false;
    return true;
  });
  const opsiDivisi = opsiFilter(transaksi, (t) => t.divisi);
  const jumlahFilterAktif = (filterJenis ? 1 : 0) + (filterGudang ? 1 : 0) + (filterDivisi ? 1 : 0) + (filterTglDari ? 1 : 0) + (filterTglSampai ? 1 : 0);
  const tampil = useMemo(() => urutkan(dasar, urut.kunci, urut.arah, (t, k) => {
    if (k === "total") return t.total;
    if (k === "jumlah") return t.jumlah;
    if (k === "hargaSatuan") return t.hargaSatuan;
    if (k === "gudang") return t.gudangId == null ? null : namaGudang.get(t.gudangId) ?? null;
    return (t as unknown as Record<string, string | number | null>)[k] ?? null;
  }), [dasar, urut, namaGudang]);

  useEffect(() => { setHalaman(1); }, [search, filterJenis, filterGudang, filterDivisi, filterTglDari, filterTglSampai]);
  const totalHalaman = Math.max(1, Math.ceil(tampil.length / perHalaman));
  const halamanAktif = Math.min(halaman, totalHalaman);
  const tampilHalaman = tampil.slice((halamanAktif - 1) * perHalaman, halamanAktif * perHalaman);
  const tampilDari = tampil.length === 0 ? 0 : (halamanAktif - 1) * perHalaman + 1;
  const tampilSampai = Math.min(halamanAktif * perHalaman, tampil.length);

  const totalMasuk = dasar.filter((t) => t.jenis === "MASUK").reduce((s, t) => s + (t.total ?? 0), 0);
  const totalKeluar = dasar.filter((t) => t.jenis === "KELUAR").reduce((s, t) => s + (t.total ?? 0), 0);

  const set = (k: keyof StokTransaksiFormState) => (v: string) => setForm((f) => (f ? { ...f, [k]: v } : f));
  /* Pilih barang dari katalog -> isi satuan + harga otomatis, dan supplier
     mengikuti pemasok terakhir barang itu (Zan, 11 Des 2026). Bila tidak
     ada riwayat supplier, field supplier dibiarkan apa adanya; hasil
     auto-isi tetap bisa diubah manual (field tidak dikunci). */
  function pilihBarang(nama: string) {
    const b = barang.find((x) => x.namaBarang.toLowerCase() === nama.trim().toLowerCase());
    if (b?.satuan) setSatuanManual(false);
    const supplier = supplierTerakhirBarang(transaksi, b?.id ?? null, nama);
    setForm((f) => (f ? { ...f, namaBarang: nama, satuan: b?.satuan ?? f.satuan, hargaSatuan: b?.hargaSatuan == null ? f.hargaSatuan : String(b.hargaSatuan), supplier: supplier ?? f.supplier } : f));
  }

  const simpan = useMutation({
    mutationFn: async () => {
      if (!form) return;
      const jumlah = Number(form.jumlah);
      const harga = form.hargaSatuan === "" ? null : Number(form.hargaSatuan);
      const b = barang.find((x) => x.namaBarang.toLowerCase() === form.namaBarang.trim().toLowerCase());
      const base = {
        tanggal: form.tanggal,
        jenis: form.jenis,
        barangId: b?.id ?? null,
        namaBarang: form.namaBarang.trim(),
        noNota: form.noNota.trim() || undefined,
        jumlah,
        satuan: form.satuan.trim() || undefined,
        hargaSatuan: harga,
        total: harga == null ? null : Math.round(jumlah * harga),
        supplier: form.supplier.trim() || undefined,
        gudangId: form.gudangId === "" ? null : Number(form.gudangId),
        divisi: form.divisi.trim() || undefined,
        dicatatOleh: form.dicatatOleh.trim() || undefined,
        keterangan: form.keterangan.trim() || undefined,
      };
      if (editingId != null) await api.updateStokTransaksi({ token: sesiToken(), id: editingId, ...base });
      else await api.createStokTransaksi({ token: sesiToken(), ...base });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
      notify(editingId != null ? "Transaksi berhasil diubah" : "Transaksi berhasil dicatat");
      setForm(null);
      setEditingId(null);
      setError("");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Gagal menyimpan transaksi"),
  });

  const hapus = useMutation({
    mutationFn: (id: number) => api.deleteStokTransaksi({ token: sesiToken(), id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
      notify("Transaksi dihapus");
      setHapusTarget(null);
    },
    onError: (e) => notify(e instanceof Error ? e.message : "Gagal menghapus transaksi"),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setError("");
    if (!form.tanggal) return setError("Tanggal wajib diisi");
    if (!form.namaBarang.trim()) return setError("Nama barang wajib diisi");
    if (!barang.some((b) => b.namaBarang.toLowerCase() === form.namaBarang.trim().toLowerCase())) {
      return setError("Barang belum ada di katalog. Tambahkan dulu lewat Stok Gudang/Data Master, lalu catat transaksinya.");
    }
    if (!form.jumlah || Number(form.jumlah) <= 0) return setError("Jumlah harus lebih dari 0");
    if (form.jenis === "KELUAR" && !form.divisi.trim()) return setError("Divisi wajib dipilih untuk barang KELUAR");
    simpan.mutate();
  }

  async function ekspor() {
    const semuaTransaksi = [...transaksi].sort((a, b) => b.tanggal.localeCompare(a.tanggal) || b.id - a.id);
    await eksporExcel({
      namaFile: `keluar-masuk-barang-semua-periode-${tanggalFile()}.xlsx`,
      judul: "Keluar Masuk Barang — Sistem Manajemen GA",
      subjudul: `PT Pintu Tiga Raharja · Semua periode · ${semuaTransaksi.length} transaksi · Diunduh ${tanggalFile()}`,
      namaSheet: "Keluar Masuk",
      kolom: [
        { header: "Tanggal", lebar: 13, kunci: "tanggal", tipe: "tanggal" },
        { header: "No. Nota/PO", lebar: 12, kunci: "noNota" },
        { header: "Jenis", lebar: 9, kunci: "jenis" },
        { header: "Nama Barang", lebar: 28, kunci: "namaBarang" },
        { header: "Satuan", lebar: 9, kunci: "satuan" },
        { header: "Jumlah", lebar: 10, kunci: "jumlah", tipe: "angka" },
        { header: "Harga Satuan (Rp)", lebar: 16, kunci: "hargaSatuan", tipe: "rupiah" },
        { header: "Total (Rp)", lebar: 16, kunci: "total", tipe: "rupiah" },
        { header: "Gudang", lebar: 14, kunci: "gudang" },
        { header: "Divisi", lebar: 12, kunci: "divisi" },
        { header: "Supplier / Keterangan", lebar: 26, kunci: "supplier" },
        { header: "Dicatat Oleh", lebar: 14, kunci: "dicatatOleh" },
      ],
      baris: semuaTransaksi.map((t) => ({
        tanggal: t.tanggal, noNota: t.noNota, jenis: t.jenis, namaBarang: t.namaBarang,
        satuan: t.satuan, jumlah: t.jumlah, hargaSatuan: t.hargaSatuan, total: t.total,
        gudang: t.gudangId == null ? null : (namaGudang.get(t.gudangId) ?? null), divisi: t.divisi,
        supplier: t.supplier ?? t.keterangan, dicatatOleh: t.dicatatOleh,
      })),
      total: { total: semuaTransaksi.reduce((s, t) => s + (t.total ?? 0), 0) },
    });
  }

  const totalForm = form && form.jumlah && form.hargaSatuan ? Math.round(Number(form.jumlah) * Number(form.hargaSatuan)) : null;
  /* Sisa stok per barang master untuk katalog form (stok awal + MASUK
     - KELUAR), sama seperti hitungan menu Stok Gudang. */
  const sisaStokById = useMemo(() => {
    const map = new Map<number, number>();
    for (const b of barang) map.set(b.id, b.stokAwal);
    for (const t of transaksi) {
      if (t.barangId == null || !map.has(t.barangId)) continue;
      map.set(t.barangId, (map.get(t.barangId) ?? 0) + (t.jenis === "MASUK" ? t.jumlah : -t.jumlah));
    }
    return map;
  }, [barang, transaksi]);
  const katalogTampil = useMemo(() => {
    const kata = katalogCari.trim().toLowerCase();
    const cocok = kata
      ? barang.filter((b) => [b.namaBarang, b.kodeBarang, b.jenisBarang ?? ""].join(" ").toLowerCase().includes(kata))
      : barang;
    return [...cocok].sort((a, b) => a.namaBarang.localeCompare(b.namaBarang, "id", { numeric: true }));
  }, [barang, katalogCari]);

  return (
    <div className="space-y-4">
      <HeaderStok
        atas="Manajemen Stok"
        judul={`Keluar Masuk Barang — ${transaksi.length} transaksi`}
        deskripsi="MASUK menambah stok (pembelian), KELUAR mengurangi stok (pemakaian/permintaan yang disetujui). Sisa di Stok Gudang mengikuti transaksi ini."
        aksi={
          <>
            <button onClick={() => void ekspor()} disabled={transaksi.length === 0} className="flex items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-bold text-white transition duration-200 ease-out hover:-translate-y-px hover:border-white/60 hover:bg-white/20 hover:shadow-lg active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:shadow-none">
              <FileSpreadsheet size={16} /> Ekspor Excel
            </button>
            <button onClick={() => { setEditingId(null); setError(""); setSatuanManual(false); setKatalogCari(""); setForm({ tanggal: new Date().toISOString().slice(0, 10), jenis: "MASUK", namaBarang: "", noNota: "", jumlah: "", satuan: "Pcs", hargaSatuan: "", supplier: "", gudangId: gudang.length === 1 ? String(gudang[0].id) : "", divisi: "", dicatatOleh: "", keterangan: "" }); }} className={`flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white shadow ${btnAksi}`}>
              <Plus size={16} /> Catat Transaksi
            </button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KartuRingkasan icon={<Package size={20} />} label="Total Transaksi" value={String(dasar.length)} />
        <KartuRingkasan icon={<ArrowLeftRight size={20} />} label="Total Pembelian (MASUK)" value={rupiah(totalMasuk)} />
        <KartuRingkasan icon={<ArrowLeftRight size={20} />} label="Total Keluar (KELUAR)" value={rupiah(totalKeluar)} />
        <KartuRingkasan icon={<Wallet size={20} />} label="Selisih (Masuk − Keluar)" value={rupiah(totalMasuk - totalKeluar)} />
      </div>

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-[var(--text)]">
            Daftar Transaksi <span className="text-sm font-semibold text-[var(--dim)]">({tampil.length} dari {transaksi.length})</span>
          </h2>
        </div>
        <div className="mt-4 flex items-start gap-2">
          <div className="relative min-w-0 flex-1">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
            <input aria-label="Cari transaksi" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari barang / nota / supplier…" className={`${inputCls} pl-9`} />
          </div>
          <button
            type="button"
            onClick={() => setPanelFilterTerbuka((v) => !v)}
            aria-expanded={panelFilterTerbuka}
            aria-label={`${panelFilterTerbuka ? "Tutup" : "Buka"} panel filter${jumlahFilterAktif > 0 ? `, ${jumlahFilterAktif} filter aktif` : ""}`}
            title="Filter"
            className={`relative mt-1 shrink-0 rounded-lg border p-2.5 ${jumlahFilterAktif > 0 ? "border-[var(--accent)] bg-[var(--surface)] text-[var(--accent)]" : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"} ${btnOutline}`}
          >
            <Filter size={17} />
            {jumlahFilterAktif > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[11px] font-extrabold text-white ring-2 ring-[var(--surface)]">
                {jumlahFilterAktif}
              </span>
            )}
          </button>
        </div>
        {panelFilterTerbuka && (
          <div className="animasi-buka mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3 sm:p-4">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <select aria-label="Filter jenis transaksi" value={filterJenis} onChange={(e) => setFilterJenis(e.target.value)} className={inputCls}>
                <option value="">Semua Jenis</option>
                <option value="MASUK">MASUK</option>
                <option value="KELUAR">KELUAR</option>
              </select>
              <select aria-label="Filter gudang" value={filterGudang} onChange={(e) => setFilterGudang(e.target.value)} className={inputCls}>
                <option value="">Semua Gudang</option>
                {gudang.map((g) => (
                  <option key={g.id} value={String(g.id)}>{g.nama}</option>
                ))}
              </select>
              <select aria-label="Filter divisi" value={filterDivisi} onChange={(e) => setFilterDivisi(e.target.value)} className={inputCls}>
                <option value="">Semua Divisi</option>
                {opsiDivisi.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
              <label className="block text-xs font-bold text-[var(--text)]">
                Dari Tanggal
                <input type="date" aria-label="Tanggal dari" value={filterTglDari} onChange={(e) => setFilterTglDari(e.target.value)} className={inputCls} />
              </label>
              <label className="block text-xs font-bold text-[var(--text)]">
                Sampai Tanggal
                <input type="date" aria-label="Tanggal sampai" value={filterTglSampai} onChange={(e) => setFilterTglSampai(e.target.value)} className={inputCls} />
              </label>
            </div>
            <div className="mt-3 flex justify-end">
              <button type="button" onClick={() => { setFilterJenis(""); setFilterGudang(""); setFilterDivisi(""); setFilterTglDari(""); setFilterTglSampai(""); }} disabled={jumlahFilterAktif === 0} className={`flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-bold text-[var(--dim)] disabled:opacity-40 ${btnOutline}`}>
                <X size={15} /> Reset Filter
              </button>
            </div>
          </div>
        )}

        {form && (
          <ModalForm judul={editingId != null ? "Edit Transaksi" : "Catat Transaksi Baru"} onClose={() => { setForm(null); setEditingId(null); setError(""); }} lebar="lg">
          <form onSubmit={submit}>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Tanggal">
                <input type="date" value={form.tanggal} onChange={(e) => set("tanggal")(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Jenis">
                <select value={form.jenis} onChange={(e) => set("jenis")(e.target.value as "MASUK" | "KELUAR")} className={inputCls}>
                  <option value="MASUK">MASUK (pembelian, stok bertambah)</option>
                  <option value="KELUAR">KELUAR (pemakaian, stok berkurang)</option>
                </select>
              </Field>
            </div>

            {/* Katalog produk (Zan, 17 Des 2026): daftar barang master
                ditampilkan terbuka di form, bisa dicari, klik untuk
                memilih (satuan/harga/supplier terisi otomatis). Barang
                baru wajib ditambah dulu lewat Stok Gudang/Data Master
                (Zan, 17 Des 2026) — nama tak dikenal ditolak. */}
            <div className="mt-4">
              <span className="mb-1 flex items-end justify-between text-xs font-bold uppercase tracking-wide text-[var(--dim)]">
                <span>Katalog Produk</span>
                <span className="font-semibold normal-case tracking-normal">{katalogTampil.length} barang</span>
              </span>
              <div className="relative">
                <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
                <input
                  aria-label="Cari katalog produk"
                  value={katalogCari}
                  onChange={(e) => setKatalogCari(e.target.value)}
                  placeholder="Cari nama / kode barang di katalog…"
                  className={`${inputCls} pl-9`}
                />
              </div>
              <div className="mt-2 max-h-52 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]" role="listbox" aria-label="Katalog produk">
                {katalogTampil.length === 0 ? (
                  <p className="px-3 py-4 text-sm text-[var(--dim)]">Tidak ada barang katalog yang cocok. Barang baru ditambahkan lewat Stok Gudang/Data Master.</p>
                ) : katalogTampil.map((b) => {
                  const terpilih = form.namaBarang.trim().toLowerCase() === b.namaBarang.toLowerCase();
                  return (
                    <button
                      key={b.id}
                      type="button"
                      role="option"
                      aria-selected={terpilih}
                      onClick={() => pilihBarang(b.namaBarang)}
                      className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-b border-[var(--border)] px-3 py-2 text-left last:border-b-0 ${terpilih ? "bg-[var(--surface2)]" : ""}`}
                    >
                      <span className="min-w-0">
                        <span className={`block truncate text-sm ${terpilih ? "font-bold text-[var(--accent)]" : "font-semibold text-[var(--text)]"}`}>{b.namaBarang}</span>
                        <span className="block truncate text-xs text-[var(--dim)]">{b.kodeBarang}{b.satuan ? ` · ${b.satuan}` : ""}{b.hargaSatuan != null ? ` · ${rupiah(b.hargaSatuan)}` : ""}</span>
                      </span>
                      <span className="text-right text-xs font-semibold tabular-nums text-[var(--dim)]">Sisa {sisaStokById.get(b.id) ?? 0}{b.satuan ? ` ${b.satuan}` : ""}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-3">
                <Field label="Nama Barang">
                  <input value={form.namaBarang} onChange={(e) => pilihBarang(e.target.value)} placeholder="Pilih dari katalog di atas" className={inputCls} />
                </Field>
                {form.namaBarang.trim() !== "" && !barang.some((b) => b.namaBarang.toLowerCase() === form.namaBarang.trim().toLowerCase()) && (
                  <p role="alert" className="mt-2 rounded-xl border border-yellow-500/50 bg-yellow-500/10 px-3 py-2.5 text-sm font-semibold text-yellow-700 dark:text-yellow-300">
                    Barang belum ada di katalog. Tambahkan dulu lewat Stok Gudang/Data Master, lalu catat transaksinya.
                  </p>
                )}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
              <Field label="Jumlah">
                <input type="number" inputMode="decimal" min={0} step="any" value={form.jumlah} onChange={(e) => set("jumlah")(e.target.value)} className={`${inputCls} text-center tabular-nums`} />
              </Field>
              <Field label="Satuan">
                {(() => {
                  const satuanDiOpsi = opsiSatuan.some((v) => v.toLowerCase() === form.satuan.trim().toLowerCase());
                  const manual = satuanManual || (form.satuan.trim() !== "" && !satuanDiOpsi);
                  const nilaiPilih = manual ? "__lainnya__" : (opsiSatuan.find((v) => v.toLowerCase() === form.satuan.trim().toLowerCase()) ?? "");
                  return (
                    <>
                      <select
                        aria-label="Satuan"
                        value={nilaiPilih}
                        onChange={(e) => {
                          if (e.target.value === "__lainnya__") {
                            setSatuanManual(true);
                            if (satuanDiOpsi) set("satuan")("");
                          } else {
                            setSatuanManual(false);
                            set("satuan")(e.target.value);
                          }
                        }}
                        className={inputCls}
                      >
                        <option value="">— Pilih satuan —</option>
                        {opsiSatuan.map((v) => (
                          <option key={v} value={v}>{v}</option>
                        ))}
                        <option value="__lainnya__">Lainnya (isi manual)</option>
                      </select>
                      {manual && (
                        <input
                          aria-label="Satuan manual"
                          value={form.satuan}
                          onChange={(e) => set("satuan")(e.target.value)}
                          placeholder="Satuan baru, mis. Roll"
                          className={`${inputCls} mt-2`}
                        />
                      )}
                    </>
                  );
                })()}
              </Field>
              <Field label="Harga Satuan (Rp)">
                <input type="number" inputMode="numeric" min={0} value={form.hargaSatuan} onChange={(e) => set("hargaSatuan")(e.target.value)} placeholder="Kosong = tanpa harga" className={`${inputCls} tabular-nums`} />
              </Field>
              <Field label="Total Harga (otomatis)">
                <input value={totalForm == null ? "" : rupiah(totalForm)} readOnly aria-readonly className={`${inputCls} bg-[var(--surface)] tabular-nums`} />
              </Field>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Supplier">
                <input value={form.supplier} onChange={(e) => set("supplier")(e.target.value)} placeholder="Nama toko / supplier" className={inputCls} />
              </Field>
              <Field label="No. Nota / PO">
                <input value={form.noNota} onChange={(e) => set("noNota")(e.target.value)} placeholder="NOV-001" className={inputCls} />
              </Field>
              <Field label="Gudang">
                <select value={form.gudangId} onChange={(e) => set("gudangId")(e.target.value)} className={inputCls}>
                  <option value="">—</option>
                  {gudang.map((g) => (
                    <option key={g.id} value={String(g.id)}>{g.nama}</option>
                  ))}
                </select>
              </Field>
              {/* Divisi hanya untuk KELUAR (Zan, 17 Des 2026): barang
                  MASUK tidak ditampilkan field-nya sama sekali dan
                  nilainya tidak ikut terkirim. */}
              {form.jenis === "KELUAR" ? (
                <Field label="Divisi (untuk KELUAR)">
                  <select value={form.divisi} onChange={(e) => set("divisi")(e.target.value)} className={inputCls}>
                    <option value="">— Pilih divisi —</option>
                    {DIVISI_STOK.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </Field>
              ) : (
                <Field label="Dicatat Oleh">
                  <input value={form.dicatatOleh} onChange={(e) => set("dicatatOleh")(e.target.value)} className={inputCls} />
                </Field>
              )}
              {form.jenis === "KELUAR" && (
                <Field label="Dicatat Oleh">
                  <input value={form.dicatatOleh} onChange={(e) => set("dicatatOleh")(e.target.value)} className={inputCls} />
                </Field>
              )}
              <div className={form.jenis === "KELUAR" ? "" : "sm:col-span-2"}>
                <Field label="Keterangan">
                  <input value={form.keterangan} onChange={(e) => set("keterangan")(e.target.value)} className={inputCls} />
                </Field>
              </div>
            </div>
            {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
            <div className="mt-4 flex gap-2">
              <button type="submit" disabled={simpan.isPending} className={`rounded-xl bg-[var(--accent)] px-5 py-2.5 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
                {simpan.isPending ? "Menyimpan…" : "Simpan Transaksi"}
              </button>
              <button type="button" onClick={() => { setForm(null); setEditingId(null); setError(""); }} className={`rounded-xl border border-[var(--border)] px-5 py-2.5 font-bold text-[var(--text)] ${btnOutline}`}>Batal</button>
            </div>
          </form>
          </ModalForm>
        )}

        {tampil.length === 0 ? (
          <div className="py-14 text-center">
            <ArrowLeftRight size={36} className="mx-auto text-[var(--dim)]" />
            <p className="mt-3 font-bold text-[var(--text)]">{transaksi.length === 0 ? "Belum ada transaksi" : "Tidak ada transaksi yang cocok"}</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--dim)]">
              {transaksi.length === 0 ? "Catat transaksi pertama lewat tombol di atas." : "Coba ubah kata kunci atau filter di atas."}
            </p>
          </div>
        ) : (
          <>
            <div className="mt-4 space-y-3 sm:hidden">
              {tampilHalaman.map((t) => (
                <div key={t.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-[var(--text)]">{t.namaBarang}</p>
                      <p className="text-xs text-[var(--dim)]">{tanggalID(t.tanggal)}{t.noNota ? ` · ${t.noNota}` : ""}{t.divisi ? ` · ${t.divisi}` : ""}</p>
                    </div>
                    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${t.jenis === "MASUK" ? "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300" : "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300"}`}>{t.jenis}</span>
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-2 text-sm">
                    <span className="text-[var(--dim)]">{t.jumlah} {t.satuan ?? ""}{t.hargaSatuan != null ? ` × ${rupiah(t.hargaSatuan)}` : ""}</span>
                    <span className="font-bold text-[var(--text)]">{t.total == null ? "—" : rupiah(t.total)}</span>
                  </div>
                  {t.permintaanId != null && <p className="mt-1 text-xs font-semibold text-[var(--dim)]">Otomatis dari permintaan yang disetujui — ubah lewat menu Permintaan Divisi.</p>}
                  {t.permintaanId == null && (
                    <div className="mt-3 flex justify-end gap-2">
                      <BtnEdit label={`Edit transaksi ${t.namaBarang}`} onClick={() => { setEditingId(t.id); setError(""); setSatuanManual(false); setKatalogCari(""); setForm({ tanggal: t.tanggal, jenis: t.jenis, namaBarang: t.namaBarang, noNota: t.noNota ?? "", jumlah: String(t.jumlah), satuan: t.satuan ?? "", hargaSatuan: t.hargaSatuan == null ? "" : String(t.hargaSatuan), supplier: t.supplier ?? "", gudangId: t.gudangId == null ? "" : String(t.gudangId), divisi: t.divisi ?? "", dicatatOleh: t.dicatatOleh ?? "", keterangan: t.keterangan ?? "" }); }} />
                      <BtnHapus label={`Hapus transaksi ${t.namaBarang}`} onClick={() => setHapusTarget(t)} />
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-4 hidden overflow-x-auto sm:block">
              <table className="tabel-aksi-sticky w-full min-w-[1020px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                    <ThUrut label="Tanggal" kunci="tanggal" urut={urut} onUrut={setUrut} />
                    <th className="py-2 pr-2">No. Nota</th>
                    <ThUrut label="Jenis" kunci="jenis" urut={urut} onUrut={setUrut} />
                    <ThUrut label="Nama Barang" kunci="namaBarang" urut={urut} onUrut={setUrut} />
                    <ThUrut label="Jumlah" kunci="jumlah" urut={urut} onUrut={setUrut} kanan />
                    <th className="py-2 pr-2">Satuan</th>
                    <ThUrut label="Harga Satuan" kunci="hargaSatuan" urut={urut} onUrut={setUrut} kanan />
                    <ThUrut label="Total" kunci="total" urut={urut} onUrut={setUrut} kanan />
                    <ThUrut label="Gudang" kunci="gudang" urut={urut} onUrut={setUrut} />
                    <ThUrut label="Divisi" kunci="divisi" urut={urut} onUrut={setUrut} />
                    <th className="py-2 pr-2">Supplier / Ket.</th>
                    <th className="py-2">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {tampilHalaman.map((t) => (
                    <tr key={t.id} className="hover:bg-[var(--surface2)]">
                      <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{tanggalID(t.tanggal)}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 font-mono text-xs text-[var(--text)]">{t.noNota ?? "—"}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2">
                        <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${t.jenis === "MASUK" ? "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300" : "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300"}`}>{t.jenis}</span>
                      </td>
                      <td className="py-2.5 pr-2 font-semibold text-[var(--text)]">
                        {t.namaBarang}
                        {t.permintaanId != null && <span className="ml-1.5 text-[11px] font-semibold text-[var(--dim)]">(otomatis)</span>}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{t.jumlah}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{t.satuan ?? "—"}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{t.hargaSatuan == null ? "—" : rupiah(t.hargaSatuan)}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-right font-semibold text-[var(--text)]">{t.total == null ? "—" : rupiah(t.total)}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{t.gudangId == null ? "—" : (namaGudang.get(t.gudangId) ?? "—")}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{t.divisi ?? "—"}</td>
                      <td className="max-w-40 truncate py-2.5 pr-2 text-[var(--text)]" title={t.supplier ?? t.keterangan ?? ""}>{t.supplier ?? t.keterangan ?? "—"}</td>
                      <td className="whitespace-nowrap py-2.5">
                        {t.permintaanId == null ? (
                          <div className="flex gap-1.5">
                            <BtnEdit label={`Edit transaksi ${t.namaBarang}`} onClick={() => { setEditingId(t.id); setError(""); setSatuanManual(false); setKatalogCari(""); setForm({ tanggal: t.tanggal, jenis: t.jenis, namaBarang: t.namaBarang, noNota: t.noNota ?? "", jumlah: String(t.jumlah), satuan: t.satuan ?? "", hargaSatuan: t.hargaSatuan == null ? "" : String(t.hargaSatuan), supplier: t.supplier ?? "", gudangId: t.gudangId == null ? "" : String(t.gudangId), divisi: t.divisi ?? "", dicatatOleh: t.dicatatOleh ?? "", keterangan: t.keterangan ?? "" }); }} />
                            <BtnHapus label={`Hapus transaksi ${t.namaBarang}`} onClick={() => setHapusTarget(t)} />
                          </div>
                        ) : (
                          <span className="text-xs font-semibold text-[var(--dim)]">dari permintaan</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <BarPaginasi
          ringkasan={<>Menampilkan {tampilDari}–{tampilSampai} dari {tampil.length} transaksi · Halaman {halamanAktif} dari {totalHalaman}</>}
          label="transaksi"
          halamanAktif={halamanAktif}
          totalHalaman={totalHalaman}
          perHalaman={perHalaman}
          onHalaman={setHalaman}
          onPerHalaman={(n) => { setPerHalaman(n); setHalaman(1); }}
        />
      </div>

      {hapusTarget && (
        <ModalHapusStok
          judul="Hapus Transaksi?"
          isi={<><strong className="text-[var(--text)]">{hapusTarget.namaBarang}</strong> ({hapusTarget.jenis} {hapusTarget.jumlah} {hapusTarget.satuan ?? ""}, {tanggalID(hapusTarget.tanggal)}) akan dihapus permanen. Sisa stok barang terkait akan berubah mengikuti penghapusan ini.</>}
          pending={hapus.isPending}
          onYa={() => hapus.mutate(hapusTarget.id)}
          onBatal={() => setHapusTarget(null)}
        />
      )}
    </div>
  );
}

const NAMA_BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

/* Label bulan ala Excel ("11 - November"). */
function labelBulan(iso: string): string {
  const [, m] = iso.split("-").map(Number);
  return `${m} - ${NAMA_BULAN[(m || 1) - 1]}`;
}

/* Nomor minggu ISO (Senin–Minggu), sama dengan kolom "Minggu Ke-" di Excel. */
function mingguISO(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const awalTahun = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil((((t.getTime() - awalTahun.getTime()) / 86400000) + 1) / 7);
}

/* Rentang Senin–Minggu dari sebuah tanggal (untuk label summary mingguan). */
function rentangMinggu(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(y, m - 1, d);
  const hari = (t.getDay() + 6) % 7;
  const senin = new Date(t);
  senin.setDate(t.getDate() - hari);
  const minggu = new Date(senin);
  minggu.setDate(senin.getDate() + 6);
  const fmt = (x: Date) => `${x.getDate()} ${NAMA_BULAN[x.getMonth()].slice(0, 3)}`;
  return `${fmt(senin)}–${fmt(minggu)} ${minggu.getFullYear()}`;
}

/* Senin (tanggal ISO) dari minggu yang mengandung tanggal ini. */
function seninMinggu(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(y, m - 1, d);
  const hari = (t.getDay() + 6) % 7;
  const senin = new Date(y, m - 1, d - hari);
  return `${senin.getFullYear()}-${String(senin.getMonth() + 1).padStart(2, "0")}-${String(senin.getDate()).padStart(2, "0")}`;
}

/* Minggu (tanggal ISO) dari Senin awal minggu. */
function akhirMinggu(senin: string): string {
  const [y, m, d] = senin.split("-").map(Number);
  const t = new Date(y, m - 1, d + 6);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
}

/* Label minggu untuk periode kebutuhan: "Minggu 50 (8 Des–14 Des 2026)"
   — nomor + rentang sama dengan label Summary Mingguan. */
function labelMinggu(senin: string): string {
  return `Minggu ${mingguISO(senin)} (${rentangMinggu(senin)})`;
}

/* Permintaan yang tanggalnya masuk minggu (Senin–Minggu) yang berawal
   pada `senin` — dipakai rekap mingguan dan modal Gabung Permintaan. */
function permintaanDalamMinggu(permintaan: Permintaan[], senin: string): Permintaan[] {
  const akhir = akhirMinggu(senin);
  return permintaan.filter((p) => p.tanggal >= senin && p.tanggal <= akhir);
}

/* ---------------- Rekapitulasi Permintaan Divisi ---------------- */

/* Rekap permintaan per divisi untuk satu minggu (Senin–Minggu, `senin`
   = tanggal ISO hari Senin awal minggu) — dipakai seksi Minggu Berjalan
   di PermintaanView. Semua 6 divisi stok selalu muncul, supaya divisi
   yang BELUM mengajukan minggu itu ketahuan. */
function rekapMingguBerjalan(permintaan: Permintaan[], senin: string): Array<{ divisi: string; baris: number; totalItem: number; menungguAnalisa: number; diajukan: number; disetujui: number; ditolak: number; dalamPengadaan: number }> {
  const hasil = DIVISI_STOK.map((divisi) => ({ divisi, baris: 0, totalItem: 0, menungguAnalisa: 0, diajukan: 0, disetujui: 0, ditolak: 0, dalamPengadaan: 0 }));
  const byDivisi = new Map(hasil.map((r) => [r.divisi, r]));
  for (const p of permintaanDalamMinggu(permintaan, senin)) {
    const r = byDivisi.get(p.divisi);
    if (!r) continue;
    r.baris += 1;
    r.totalItem += Number(p.jumlah ?? 0);
    if (p.status === "MENUNGGU ANALISA") r.menungguAnalisa += 1;
    else if (p.status === "DIAJUKAN") r.diajukan += 1;
    else if (p.status === "DISETUJUI") r.disetujui += 1;
    else if (p.status === "DITOLAK") r.ditolak += 1;
    else if (p.status === "DALAM PENGADAAN") r.dalamPengadaan += 1;
  }
  return hasil;
}

/* ---------------- Pengelompokan Permintaan per (Divisi, Minggu) -------
   Tabel Permintaan Divisi (Zan, 11 Des 2026): 1 baris = 1 divisi per
   minggu (Senin–Minggu). Klik baris -> expand menampilkan item-itemnya.
   Bila satu divisi mengajukan dua kali dalam minggu yang sama, keduanya
   gabung jadi satu baris (yang digabung ke pengadaan juga per minggu).
   jmlPengajuan = jumlah pengajuan berbeda dalam grup: baris ber-grup_id
   dihitung per grup_id, baris lama (grup_id null) masing-masing dihitung
   satu pengajuan. */
interface GrupPermintaan {
  kunci: string;
  divisi: string;
  senin: string;
  items: Permintaan[];
  jmlPengajuan: number;
  totalQty: number;
  totalNilai: number;
  menungguAnalisa: number;
  diajukan: number;
  disetujui: number;
  ditolak: number;
  dalamPengadaan: number;
}
function kelompokPermintaanMinggu(baris: Permintaan[]): GrupPermintaan[] {
  const map = new Map<string, GrupPermintaan>();
  for (const p of baris) {
    const senin = seninMinggu(p.tanggal);
    const kunci = `${p.divisi}|${senin}`;
    let g = map.get(kunci);
    if (!g) {
      g = { kunci, divisi: p.divisi, senin, items: [], jmlPengajuan: 0, totalQty: 0, totalNilai: 0, menungguAnalisa: 0, diajukan: 0, disetujui: 0, ditolak: 0, dalamPengadaan: 0 };
      map.set(kunci, g);
    }
    g.items.push(p);
    g.totalQty += Number(p.jumlah ?? 0);
    g.totalNilai += p.total ?? 0;
    if (p.status === "MENUNGGU ANALISA") g.menungguAnalisa += 1;
    else if (p.status === "DIAJUKAN") g.diajukan += 1;
    else if (p.status === "DISETUJUI") g.disetujui += 1;
    else if (p.status === "DITOLAK") g.ditolak += 1;
    else if (p.status === "DALAM PENGADAAN") g.dalamPengadaan += 1;
  }
  for (const g of map.values()) {
    const grupIds = new Set<string>();
    let tanpaGrup = 0;
    for (const p of g.items) {
      if (p.grupId) grupIds.add(p.grupId);
      else tanpaGrup += 1;
    }
    g.jmlPengajuan = grupIds.size + tanpaGrup;
    g.items.sort((a, b) => (b.tanggal.localeCompare(a.tanggal) || b.id - a.id));
  }
  return [...map.values()].sort((a, b) => (DIVISI_STOK.indexOf(a.divisi) - DIVISI_STOK.indexOf(b.divisi) || a.senin.localeCompare(b.senin)));
}

/* ---------------- Ringkasan Semua Minggu ----------------
   Daftar ringkasan SEMUA minggu yang ada datanya (Zan, 11 Des 2026) —
   satu baris per minggu, terbaru di atas, klik untuk rincian per divisi.
   Dibangun DI ATAS kelompokPermintaanMinggu (sumber kebenaran yang sama
   dengan tabel grup), jadi total tiap minggu PASTI sama dengan rekap
   Minggu Berjalan untuk minggu itu: totalQty = jumlah totalItem rekap,
   status = jumlah status rekap, jmlItem = jumlah baris rekap. */
interface RingkasanSemuaMinggu {
  senin: string;
  grup: GrupPermintaan[];
  jmlPengajuan: number;
  jmlItem: number;
  totalQty: number;
  totalNilai: number;
  menungguAnalisa: number;
  menungguAnalisa: number;
  diajukan: number;
  disetujui: number;
  ditolak: number;
  dalamPengadaan: number;
}
function ringkasanSemuaMinggu(baris: Permintaan[]): RingkasanSemuaMinggu[] {
  const perMinggu = new Map<string, GrupPermintaan[]>();
  for (const g of kelompokPermintaanMinggu(baris)) {
    const arr = perMinggu.get(g.senin) ?? [];
    arr.push(g);
    perMinggu.set(g.senin, arr);
  }
  const hasil: RingkasanSemuaMinggu[] = [];
  for (const [senin, grup] of perMinggu) {
    const r: RingkasanSemuaMinggu = { senin, grup, jmlPengajuan: 0, jmlItem: 0, totalQty: 0, totalNilai: 0, menungguAnalisa: 0, diajukan: 0, disetujui: 0, ditolak: 0, dalamPengadaan: 0 };
    for (const g of grup) {
      r.jmlPengajuan += g.jmlPengajuan;
      r.jmlItem += g.items.length;
      r.totalQty += g.totalQty;
      r.totalNilai += g.totalNilai;
      r.menungguAnalisa += g.menungguAnalisa;
      r.diajukan += g.diajukan;
      r.disetujui += g.disetujui;
      r.ditolak += g.ditolak;
      r.dalamPengadaan += g.dalamPengadaan;
    }
    hasil.push(r);
  }
  return hasil.sort((a, b) => b.senin.localeCompare(a.senin));
}

/* Pratinjau gabung permintaan (client, untuk modal Gabung ke Pengadaan):
   logika SAMA dengan gabungItemPermintaan di server — barang yang sama
   (barang_id; bila NULL lewat nama, case-insensitive) qty-nya dijumlah,
   harga/satuan dari master bila ada. */
function gabungPratinjauPermintaan(baris: Permintaan[], barang: StokBarang[]): Array<{ barangId: number | null; namaBarang: string; satuan: string | null; hargaSatuan: number | null; qty: number; dariPermintaan: number[] }> {
  const masterById = new Map(barang.map((b) => [b.id, b]));
  const grup = new Map<string, { barangId: number | null; namaBarang: string; satuan: string | null; hargaSatuan: number | null; qty: number; dariPermintaan: number[] }>();
  for (const p of baris) {
    /* Kunci cocok-nama dinormalisasi seperti di server (gabungItemPermintaan):
       huruf kecil + spasi/tanda baca diratakan, supaya "Kresek Sampah Uk. 60"
       dan "kresek sampah uk.60" tetap satu barang. */
    const kunci = p.barangId != null ? `id:${p.barangId}` : `nama:${p.namaBarang.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim()}`;
    const g = grup.get(kunci) ?? { barangId: p.barangId ?? null, namaBarang: p.namaBarang, satuan: null, hargaSatuan: null, qty: 0, dariPermintaan: [] as number[] };
    const m = p.barangId != null ? masterById.get(p.barangId) : undefined;
    if (m) {
      g.namaBarang = m.namaBarang;
      if (g.satuan == null && m.satuan) g.satuan = m.satuan;
      if (g.hargaSatuan == null && m.hargaSatuan != null) g.hargaSatuan = m.hargaSatuan;
    }
    if (g.satuan == null && p.satuan) g.satuan = p.satuan;
    if (g.hargaSatuan == null && p.hargaSatuan != null) g.hargaSatuan = p.hargaSatuan;
    g.qty += Number(p.jumlah ?? 0);
    g.dariPermintaan.push(p.id);
    grup.set(kunci, g);
  }
  return [...grup.values()].filter((g) => g.qty > 0);
}

/* Warning analisa permintaan berulang (Zan, 14 Des 2026): bantu HRGA
   menilai apakah divisi mengajukan lagi terlalu cepat. Dari riwayat
   DISETUJUI divisi+barang yang sama dihitung tanggal/jumlah terakhir,
   interval antar persetujuan, dan perkiraan kecepatan habis (qty/hari
   median). Barang cepat habis ritmenya wajar tidak di-warning; barang
   lambat habis yang diminta lagi saat perkiraan sisa masih >50%
   (jarak sejak persetujuan terakhir <= separuh perkiraan durasi habis
   jumlah terakhir) memunculkan warning kuning. Riwayat cuma satu:
   perkiraan durasi dari golongan barang (lambat 28 hari, sedang 14,
   cepat 7). Warning TIDAK memblokir dan tidak mengubah status —
   keputusan tetap Setujui/Diajukan/Tolak di tangan HRGA. */
function peringatanPermintaanBerulang(item: Permintaan, semua: Permintaan[]): string | null {
  if (item.status !== "MENUNGGU ANALISA" && item.status !== "DIAJUKAN") return null;
  const kunciNama = (n: string) => n.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
  const riwayat = semua
    .filter((p) => p.id !== item.id && p.status === "DISETUJUI" && p.divisi === item.divisi && p.tanggal < item.tanggal
      && (item.barangId != null && p.barangId != null ? p.barangId === item.barangId : kunciNama(p.namaBarang) === kunciNama(item.namaBarang)))
    .sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.id - b.id);
  if (riwayat.length === 0) return null;
  const terakhir = riwayat[riwayat.length - 1];
  const hariSejak = Math.round((Date.parse(item.tanggal) - Date.parse(terakhir.tanggal)) / 86400000);
  const namaKecil = item.namaBarang.toLowerCase();
  const lambat = ["sapu", "hekter", "stapler", "gunting", "kemoceng", "ember", "gayung", "sikat", "cutter", "penggaris", "tempat sampah", "dispenser", "lakban", "pel lantai", "keset"].some((k) => namaKecil.includes(k));
  const cepat = ["tisu", "tissue", "kertas", "sabun", "kresek", "plastik", "tinta", "materai", "bolpen", "pulpen", "spidol", "amplop", "trashbag", "karung", "baterai", "kopi", "gula", "galon", "pita"].some((k) => namaKecil.includes(k));
  let perkiraanHari = lambat ? 28 : cepat ? 7 : 14;
  const laju: number[] = [];
  for (let i = 1; i < riwayat.length; i++) {
    const interval = Math.round((Date.parse(riwayat[i].tanggal) - Date.parse(riwayat[i - 1].tanggal)) / 86400000);
    const qty = Number(riwayat[i - 1].jumlah ?? 0);
    if (interval > 0 && qty > 0) laju.push(qty / interval);
  }
  if (laju.length > 0 && Number(terakhir.jumlah ?? 0) > 0) {
    laju.sort((a, b) => a - b);
    const median = laju[Math.floor(laju.length / 2)];
    perkiraanHari = Math.max(7, Math.min(56, Number(terakhir.jumlah) / median));
  }
  if (hariSejak > perkiraanHari / 2) return null;
  const minggu = Math.max(1, Math.round(perkiraanHari / 7));
  const qtyTerakhir = terakhir.jumlah == null ? "" : ` ${terakhir.jumlah} ${terakhir.satuan ?? ""}`.trimEnd();
  return `${item.divisi} terakhir menerima ${item.namaBarang}${qtyTerakhir} pada ${tanggalID(terakhir.tanggal)}; biasanya cukup ±${minggu} minggu — permintaan ini lebih cepat dari perkiraan.`;
}

/* Label peran untuk ditampilkan (Super Admin + Owner, Zan 11 Des
   2026). Wakil tanpa divisi = akun daftar sendiri yang belum
   diaktifkan Super Admin. */
function labelPeran(role: string, divisi: string | null): string {
  if (role === "SUPER_ADMIN") return "Super Admin";
  if (role === "OWNER") return "Owner";
  if (role === "ADMIN") return "GA";
  return divisi ? `Wakil Divisi · ${divisi}` : "Belum diaktifkan";
}

/* Label divisi pengadaan lama "HRGA" kini ditampilkan "GA" (Zan,
   18 Des 2026); data lama di database tidak diubah. */
function labelDivisiPengadaan(divisi: string): string {
  return divisi === "HRGA" ? "GA" : divisi;
}

/* ---- Update optimis cache (Zan, 11 Des 2026): daftar harus langsung
   berubah begitu simpan/hapus berhasil, tanpa menunggu refetch server
   (yang terasa seperti "baru berubah setelah reload"). Fungsi-fungsi
   murni ini menerima cache lama + aksi, mengembalikan cache baru;
   onSettled tetap invalidate supaya server yang akhirnya memutuskan.
   ID sementara negatif (tidak pernah bentrok dengan ID asli dari DB). */
function optimisPermintaan(data: Data, aksi: { jenis: "tambah"; baris: Permintaan } | { jenis: "tambahBanyak"; baris: Permintaan[] } | { jenis: "ubah"; id: number; patch: Partial<Permintaan> } | { jenis: "hapus"; id: number }): Data {
  if (aksi.jenis === "tambah") return { ...data, permintaan: [aksi.baris, ...data.permintaan] };
  if (aksi.jenis === "tambahBanyak") return { ...data, permintaan: [...aksi.baris, ...data.permintaan] };
  if (aksi.jenis === "hapus") return { ...data, permintaan: data.permintaan.filter((p) => p.id !== aksi.id) };
  return { ...data, permintaan: data.permintaan.map((p) => (p.id === aksi.id ? { ...p, ...aksi.patch } : p)) };
}

function optimisPengadaan(data: Data, aksi: { jenis: "tambah"; baris: Pengadaan } | { jenis: "ubah"; id: number; patch: Partial<Pengadaan> } | { jenis: "hapus"; id: number } | { jenis: "gabung"; baris: Pengadaan; permintaanIds: number[] } | { jenis: "gantiId"; lama: number; baru: number }): Data {
  if (aksi.jenis === "tambah" || aksi.jenis === "gabung") {
    const permintaan = aksi.jenis === "gabung"
      ? data.permintaan.map((p) =>
          aksi.permintaanIds.includes(p.id)
            ? { ...p, status: "DALAM PENGADAAN" as const, pengadaanId: aksi.baris.id, statusSebelumGabung: p.status === "DIAJUKAN" || p.status === "DISETUJUI" ? p.status : "DIAJUKAN" }
            : p,
        )
      : data.permintaan;
    return { ...data, pengadaan: [aksi.baris, ...data.pengadaan], permintaan };
  }
  if (aksi.jenis === "hapus") {
    /* Hapus pengadaan gabungan: permintaan yang tertaut kembali ke
       status sebelum digabung (sama seperti server). */
    return {
      ...data,
      pengadaan: data.pengadaan.filter((g) => g.id !== aksi.id),
      permintaan: data.permintaan.map((p) =>
        p.pengadaanId === aksi.id && p.status === "DALAM PENGADAAN"
          ? { ...p, status: p.statusSebelumGabung ?? "DIAJUKAN", pengadaanId: null, statusSebelumGabung: null }
          : p,
      ),
    };
  }
  if (aksi.jenis === "gantiId") {
    return {
      ...data,
      pengadaan: data.pengadaan.map((g) => (g.id === aksi.lama ? { ...g, id: aksi.baru } : g)),
      permintaan: data.permintaan.map((p) => (p.pengadaanId === aksi.lama ? { ...p, pengadaanId: aksi.baru } : p)),
    };
  }
  return { ...data, pengadaan: data.pengadaan.map((g) => (g.id === aksi.id ? { ...g, ...aksi.patch } : g)) };
}

function optimisPengguna(daftar: Pengguna[], aksi: { jenis: "tambah"; baris: Pengguna } | { jenis: "ubah"; id: number; patch: Partial<Pengguna> } | { jenis: "hapus"; id: number }): Pengguna[] {
  if (aksi.jenis === "tambah") return [aksi.baris, ...daftar];
  if (aksi.jenis === "hapus") return daftar.filter((u) => u.id !== aksi.id);
  return daftar.map((u) => (u.id === aksi.id ? { ...u, ...aksi.patch } : u));
}

interface PermintaanItemForm {
  barangId: number | null;
  namaBarang: string;
  spesifikasi: string;
  jumlah: string;
  satuan: string;
  hargaSatuan: string;
  simpanKeMaster: boolean;
  jenisBarang: string;
}
interface PermintaanFormState {
  tanggal: string;
  divisi: string;
  pemohon: string;
  status: "MENUNGGU ANALISA" | "DIAJUKAN" | "DISETUJUI" | "DITOLAK" | "DALAM PENGADAAN";
  items: PermintaanItemForm[];
}

const ITEM_PERMINTAAN_KOSONG: PermintaanItemForm = { barangId: null, namaBarang: "", spesifikasi: "", jumlah: "", satuan: "Pcs", hargaSatuan: "", simpanKeMaster: false, jenisBarang: "" };

/* Picker barang dari katalog stok untuk form permintaan multi-item
   (Zan, 11 Des 2026) — pola yang sama dengan FormPengadaanFields:
   cari + filter jenis, ketuk baris untuk menambahkannya sebagai item.
   Nama yang tidak ada di katalog bisa ditambah manual lewat tombol ＋
   di samping kotak cari (Zan, 11 Des 2026). */
function FormPermintaanPicker({ form, barang, tambahDariPicker, tambahManual, tampilHarga }: {
  form: PermintaanFormState;
  barang: StokBarang[];
  tambahDariPicker: (b: StokBarang) => void;
  tambahManual: (nama: string) => void;
  /* Wakil divisi tidak boleh melihat harga (Zan, 11 Des 2026) — harga
     katalog juga sudah dikosongkan server di payload wakil. */
  tampilHarga: boolean;
}) {
  const [cariPicker, setCariPicker] = useState("");
  const [filterJenisPicker, setFilterJenisPicker] = useState("");
  const qPicker = cariPicker.trim().toLowerCase();
  const barangPicker = barang.filter((b) => {
    if (filterJenisPicker && (b.jenisBarang ?? "") !== filterJenisPicker) return false;
    if (qPicker && ![b.kodeBarang, b.namaBarang].join(" ").toLowerCase().includes(qPicker)) return false;
    return true;
  });
  /* Nama tidak ketemu di katalog SAMA SEKALI (abaikan filter jenis,
     supaya barang yang ada di jenis lain tidak diduplikasi manual) dan
     belum ada di daftar sebagai item manual — baru tampilkan tombol ＋. */
  const adaDiKatalog = qPicker !== "" && barang.some((b) => [b.kodeBarang, b.namaBarang].join(" ").toLowerCase().includes(qPicker));
  const sudahManual = qPicker !== "" && form.items.some((it) => it.barangId == null && it.namaBarang.trim().toLowerCase() === qPicker);
  const tidakKetemu = qPicker !== "" && !adaDiKatalog && !sudahManual;
  return (
    <div className="mt-5 rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3">
      <h4 className="font-extrabold text-[var(--text)]">Pilih Barang dari Katalog Stok</h4>
      <p className="mt-0.5 text-xs text-[var(--dim)]">Ketuk baris untuk menambahkannya ke daftar di bawah. Barang yang sudah ada di daftar tidak bisa dipilih dua kali. Nama yang tidak ada di katalog bisa ditambah manual lewat tombol ＋ di samping kotak cari.</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_180px]">
        <div className="flex min-w-0 gap-2">
          <input aria-label="Cari barang katalog" value={cariPicker} onChange={(e) => setCariPicker(e.target.value)} placeholder="Cari nama / kode barang…" className={`${inputCls} min-w-0 flex-1`} />
          {tidakKetemu && (
            <button type="button" onClick={() => tambahManual(cariPicker.trim())} title={`Tambah "${cariPicker.trim()}" sebagai barang manual`} aria-label={`Tambah ${cariPicker.trim()} sebagai barang manual`} className={`flex shrink-0 items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-bold text-white ${btnAksi}`}>
              <Plus size={15} /> Manual
            </button>
          )}
        </div>
        <select aria-label="Filter jenis barang" value={filterJenisPicker} onChange={(e) => setFilterJenisPicker(e.target.value)} className={inputCls}>
          <option value="">Semua Jenis</option>
          {JENIS_BARANG.map((j) => (
            <option key={j.kode} value={j.kode}>{j.kode} — {j.nama}</option>
          ))}
        </select>
      </div>
      <div className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface)]">
        {barangPicker.length === 0 ? (
          <p className="p-3 text-sm text-[var(--dim)]">{tidakKetemu ? "Tidak ada barang yang cocok — ketuk tombol ＋ Manual di samping kotak cari untuk menambahkannya sebagai barang manual." : sudahManual ? "Barang manual itu sudah ada di daftar di bawah." : "Tidak ada barang yang cocok."}</p>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {barangPicker.map((b) => {
              const sudah = form.items.some((it) => it.barangId === b.id);
              return (
                <li key={b.id}>
                  <button type="button" disabled={sudah} onClick={() => tambahDariPicker(b)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left disabled:opacity-50">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold text-[var(--text)]">{b.namaBarang}</span>
                      <span className="block text-xs text-[var(--dim)]">{b.kodeBarang} · {b.satuan ?? "—"}{tampilHarga ? ` · ${b.hargaSatuan == null ? "Harga belum diisi" : rupiah(b.hargaSatuan)}` : ""}</span>
                    </span>
                    <span className="shrink-0 text-xs font-bold text-[var(--accent)]">{sudah ? "Sudah dipilih ✓" : "＋ Tambah"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <p className="mt-2 text-sm text-[var(--dim)]">{form.items.filter((it) => it.namaBarang.trim() !== "").length} barang dipilih</p>
    </div>
  );
}

function PermintaanView({ permintaan, barang, transaksi, notify, pengguna, isWakil }: { permintaan: Permintaan[]; barang: StokBarang[]; transaksi: StokTransaksi[]; notify: (m: string) => void; pengguna: { id: number; nama: string; email: string; role: string; divisi: string | null } | null; isWakil: boolean }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [filterDivisi, setFilterDivisi] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [panelFilterTerbuka, setPanelFilterTerbuka] = useState(false);
  const [halaman, setHalaman] = useState(1);
  const [perHalaman, setPerHalaman] = useState(10);
  const [form, setForm] = useState<PermintaanFormState | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [hapusTarget, setHapusTarget] = useState<Permintaan | null>(null);
  /* Grup (divisi, minggu) yang sedang dibuka di tabel. */
  const [grupTerbuka, setGrupTerbuka] = useState<Set<string>>(new Set());
  /* Minggu yang sedang dibuka di seksi Ringkasan Semua Minggu. */
  const [mingguRingkasanTerbuka, setMingguRingkasanTerbuka] = useState<Set<string>>(new Set());
  const [ubahBanyakPending, setUbahBanyakPending] = useState(false);
  /* Rekap Minggu Berjalan + tabel grup (admin): minggu yang dipilih,
     default minggu ini (Senin awal minggu). Satu state dipakai bersama
     rekap, kartu ringkasan, dan tabel — ganti minggu di mana pun,
     semuanya ikut. */
  const [mingguRekap, setMingguRekap] = useState(() => seninMinggu(new Date().toISOString().slice(0, 10)));
  const rekapMinggu = useMemo(() => rekapMingguBerjalan(permintaan, mingguRekap), [permintaan, mingguRekap]);
  /* Ringkasan SEMUA minggu yang ada datanya (Zan, 11 Des 2026): dihitung
     dari SELURUH permintaan (bukan `dasar` yang sudah terfilter minggu),
     minggu terbaru di atas. */
  const semuaMinggu = useMemo(() => ringkasanSemuaMinggu(permintaan), [permintaan]);
  /* Warning analisa permintaan berulang (Zan, 14 Des 2026) — hanya
     untuk HRGA, dihitung dari seluruh riwayat permintaan. */
  const peringatanById = useMemo(() => {
    const map = new Map<number, string>();
    if (!isWakil) for (const p of permintaan) { const w = peringatanPermintaanBerulang(p, permintaan); if (w) map.set(p.id, w); }
    return map;
  }, [permintaan, isWakil]);

  /* Sisa stok nyata per item (Zan, 17 Des 2026) — rumus sama dengan
     Stok Gudang. Aturan tombol HRGA:
     - stok tidak cukup: tidak ada Setujui (item otomatis Diajukan),
       tombol Diajukan + Tolak (Tolak untuk analisa histori/warning);
     - stok cukup tapi tinggal sedikit (sisa, atau sisa sesudah
       permintaan ini dipenuhi, <= stok minimum): Setujui + Diajukan
       + Tolak, HRGA bisa memilih pengadaan daripada menghabiskan
       stok;
     - stok cukup dan aman: Setujui + Tolak saja.
     Info sisa stok hanya ditampilkan ke HRGA. */
  const masterItem = (p: Permintaan): StokBarang | undefined =>
    p.barangId != null
      ? barang.find((x) => x.id === p.barangId)
      : barang.find((x) => x.namaBarang.trim().toLowerCase() === p.namaBarang.trim().toLowerCase());
  const sisaStokItem = (p: Permintaan): number => {
    const b = masterItem(p);
    return b ? hitungStok(b, transaksi).sisa : 0;
  };
  const bisaSetujui = (p: Permintaan): boolean =>
    (p.status === "MENUNGGU ANALISA" || p.status === "DIAJUKAN") && Number(p.jumlah ?? 0) <= sisaStokItem(p);
  const stokMenipis = (p: Permintaan): boolean => {
    if (!bisaSetujui(p)) return false;
    const minimum = masterItem(p)?.stokMinimum ?? 0;
    const sisa = sisaStokItem(p);
    return sisa <= minimum || sisa - Number(p.jumlah ?? 0) <= minimum;
  };
  const tampilTombolDiajukan = (p: Permintaan): boolean =>
    p.status === "MENUNGGU ANALISA" && (!bisaSetujui(p) || stokMenipis(p));
  const jmlBisaSetujuiGrup = (g: GrupPermintaan): number => g.items.filter(bisaSetujui).length;

  /* Minggu yang sedang dilihat (Senin awal minggu) — dipakai BERSAMA
     oleh seksi Minggu Berjalan, kartu ringkasan, dan tabel grup; default
     minggu berjalan. */
  const mingguIni = seninMinggu(new Date().toISOString().slice(0, 10));
  /* Keterangan total permintaan = minggu berjalan saja, bukan akumulasi
     seluruh periode (Zan, 17 Des 2026). Definisi minggu Senin–Minggu
     sama dengan Summary Mingguan. */
  const totalPermintaanMingguIni = permintaanDalamMinggu(permintaan, mingguIni).length;
  const q = search.trim().toLowerCase();
  /* Tabel hanya menampilkan minggu yang dipilih (Zan, 11 Des 2026):
     filter tanggal Dari/Sampai diganti pemilih minggu. Cari/divisi/
     status diterapkan ke item di dalam grup; grup tanpa item yang cocok
     disembunyikan (kelompokPermintaanMinggu bekerja di atas `dasar`). */
  const dasar = permintaanDalamMinggu(permintaan, mingguRekap).filter((p) => {
    if (q && ![p.namaBarang, p.pemohon ?? "", p.spesifikasi ?? ""].join(" ").toLowerCase().includes(q)) return false;
    if (filterDivisi && p.divisi !== filterDivisi) return false;
    if (filterStatus && p.status !== filterStatus) return false;
    return true;
  });
  const jumlahFilterAktif = (filterDivisi ? 1 : 0) + (filterStatus ? 1 : 0) + (mingguRekap !== mingguIni ? 1 : 0);
  /* Pagination menghitung GRUP (divisi, minggu), seperti Daftar Aset. */
  const grup = useMemo(() => kelompokPermintaanMinggu(dasar), [dasar]);

  useEffect(() => { setHalaman(1); }, [search, filterDivisi, filterStatus, mingguRekap]);
  const totalHalaman = Math.max(1, Math.ceil(grup.length / perHalaman));
  const halamanAktif = Math.min(halaman, totalHalaman);
  const grupHalaman = grup.slice((halamanAktif - 1) * perHalaman, halamanAktif * perHalaman);
  const tampilDari = grup.length === 0 ? 0 : (halamanAktif - 1) * perHalaman + 1;
  const tampilSampai = Math.min(halamanAktif * perHalaman, grup.length);
  /* Baris untuk ekspor Excel: SELURUH permintaan semua periode (Zan,
     17 Des 2026), bukan minggu/filter yang sedang tampil. */
  const barisEkspor = useMemo(() => [...permintaan].sort((a, b) => (b.tanggal.localeCompare(a.tanggal) || b.id - a.id)), [permintaan]);

  function toggleGrup(kunci: string) {
    setGrupTerbuka((prev) => {
      const next = new Set(prev);
      if (next.has(kunci)) next.delete(kunci);
      else next.add(kunci);
      return next;
    });
  }

  function toggleMingguRingkasan(senin: string) {
    setMingguRingkasanTerbuka((prev) => {
      const next = new Set(prev);
      if (next.has(senin)) next.delete(senin);
      else next.add(senin);
      return next;
    });
  }

  const totalDisetujui = dasar.filter((p) => p.status === "DISETUJUI").reduce((s, p) => s + (p.total ?? 0), 0);
  const jmlMenungguAnalisa = dasar.filter((p) => p.status === "MENUNGGU ANALISA").length;
  const jmlDiajukan = dasar.filter((p) => p.status === "DIAJUKAN").length;
  const jmlDitolak = dasar.filter((p) => p.status === "DITOLAK").length;

  const set = (k: keyof Omit<PermintaanFormState, "items">) => (v: string) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const setItem = (i: number, k: keyof PermintaanItemForm, v: string) => setForm((f) => (f ? { ...f, items: f.items.map((it, j) => (j === i ? { ...it, [k]: v } : it)) } : f));
  /* Ubah field item yang bukan string (barangId / simpanKeMaster /
     jenisBarang). */
  const setItemField = (i: number, patch: Partial<PermintaanItemForm>) => setForm((f) => (f ? { ...f, items: f.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) } : f));
  const hapusItem = (i: number) => setForm((f) => (f ? { ...f, items: f.items.filter((_, j) => j !== i) } : f));
  function pilihBarangItem(i: number, nama: string) {
    /* Ketik nama yang cocok persis dengan katalog -> tautkan barangId-nya
       (satuan + harga ikut terisi). Ketik nama lain -> lepas tautan
       (item jadi manual). */
    const b = barang.find((x) => x.namaBarang.toLowerCase() === nama.trim().toLowerCase());
    setForm((f) => {
      if (!f) return f;
      return { ...f, items: f.items.map((it, j) => (j === i ? { ...it, namaBarang: nama, barangId: b?.id ?? null, satuan: b?.satuan ?? it.satuan, hargaSatuan: b?.hargaSatuan == null ? it.hargaSatuan : String(b.hargaSatuan) } : it)) };
    });
  }
  /* Tambah baris dari picker katalog. Duplikat ditolak dengan pesan jelas:
     ubah jumlah baris yang sudah ada, bukan tambah lagi (pola yang sama
     dengan form pengadaan). */
  function tambahDariPicker(b: StokBarang) {
    if (!form) return;
    if (form.items.some((it) => it.barangId === b.id)) {
      setError(`"${b.namaBarang}" sudah ada di daftar — ubah jumlahnya saja.`);
      return;
    }
    setError("");
    setForm({
      ...form,
      items: [
        ...form.items.filter((it) => it.namaBarang.trim() !== ""),
        { ...ITEM_PERMINTAAN_KOSONG, barangId: b.id, namaBarang: b.namaBarang, satuan: b.satuan ?? "Pcs", hargaSatuan: b.hargaSatuan == null ? "" : String(b.hargaSatuan), jumlah: "1" },
      ],
    });
  }
  /* Pemohon SELALU akun yang login (Zan, 11 Des 2026) — memilih divisi
     tidak lagi mengisi/mengubah nama pemohon. */
  /* Tambah barang MANUAL lewat tombol ＋ di samping kotak cari picker
     (Zan, 11 Des 2026): nama yang tidak ada di katalog langsung jadi
     item manual di pengajuan yang sama — lalu isi jumlah/satuan/harga +
     opsi simpan-ke-master di Daftar Item seperti biasa. Duplikat nama
     ditolak seperti tambahDariPicker. Tombol "Tambah Barang Manual"
     terpisah dihapus — satu jalan saja lewat search bar. */
  function tambahManualDariPicker(nama: string) {
    if (!form) return;
    const kunci = nama.trim().toLowerCase();
    if (!kunci) return;
    if (form.items.some((it) => it.namaBarang.trim().toLowerCase() === kunci)) {
      setError(`"${nama.trim()}" sudah ada di daftar — ubah jumlahnya saja.`);
      return;
    }
    setError("");
    setForm({
      ...form,
      items: [
        ...form.items.filter((it) => it.namaBarang.trim() !== ""),
        { ...ITEM_PERMINTAAN_KOSONG, barangId: null, namaBarang: nama.trim(), jumlah: "1" },
      ],
    });
  }
  function pilihDivisi(divisi: string) {
    setForm((f) => (f ? { ...f, divisi } : f));
  }

  const simpan = useMutation({
    mutationFn: async () => {
      if (!form) return 0;
      /* Edit: per item (satu baris), seperti sebelumnya — form edit hanya
         berisi 1 item. */
      if (editingId != null) {
        const it = form.items[0];
        if (!it || !it.namaBarang.trim()) throw new Error("Nama barang wajib diisi");
        const jumlah = it.jumlah === "" ? null : Number(it.jumlah);
        const harga = it.hargaSatuan === "" ? null : Number(it.hargaSatuan);
        await api.updatePermintaan({
          token: sesiToken(), id: editingId,
          tanggal: form.tanggal, divisi: form.divisi, pemohon: form.pemohon.trim() || undefined,
          barangId: it.barangId ?? null, namaBarang: it.namaBarang.trim(),
          spesifikasi: it.spesifikasi.trim() || undefined, jumlah,
          satuan: it.satuan.trim() || undefined, hargaSatuan: harga,
          total: jumlah == null || harga == null ? (jumlah == null ? 0 : null) : Math.round(jumlah * harga),
          status: form.status,
        });
        return 1;
      }
      /* Buat baru: SATU kali simpan untuk N item (Zan, 11 Des 2026) —
         satu pengajuan, satu status untuk semua itemnya. */
      const items = form.items
        .filter((it) => it.namaBarang.trim() !== "")
        .map((it) => {
          const jumlah = it.jumlah === "" ? null : Number(it.jumlah);
          const harga = isWakil || it.hargaSatuan === "" ? null : Number(it.hargaSatuan);
          return {
            barangId: it.barangId ?? null,
            namaBarang: it.namaBarang.trim(),
            spesifikasi: it.spesifikasi.trim() || undefined,
            jumlah, satuan: it.satuan.trim() || undefined, hargaSatuan: harga,
            total: jumlah == null || harga == null ? (jumlah == null ? 0 : null) : Math.round(jumlah * harga),
            simpanKeMaster: it.simpanKeMaster || undefined,
            jenisBarang: it.jenisBarang || undefined,
          };
        });
      if (items.length === 0) throw new Error("Minimal satu item barang");
      if (items.some((it) => it.simpanKeMaster && !it.jenisBarang)) throw new Error("Pilih jenis barang untuk item yang disimpan ke master");
      const idsTerpilih = items.map((it) => it.barangId).filter((x): x is number => x != null);
      if (new Set(idsTerpilih).size !== idsTerpilih.length) throw new Error("Ada barang yang dipilih dua kali — hapus salah satunya, lalu ubah jumlahnya.");
      /* Status TIDAK dikirim — server menentukan dari sisa stok
         (Zan, 17 Des 2026); pemohon tidak boleh memasang status
         sendiri. */
      await api.createPermintaanMulti({
        token: sesiToken(),
        tanggal: form.tanggal, divisi: form.divisi,
        pemohon: form.pemohon.trim() || undefined,
        items,
      });
      return items.length;
    },
    /* Optimis: daftar langsung berubah; rollback bila server menolak. */
    onMutate: () => {
      if (!form) return { sebelumnya: undefined as Data | undefined };
      const sebelumnya = queryClient.getQueryData<Data>(["data", sesiEpoch()]);
      const hitungBaris = (it: PermintaanItemForm) => {
        const jumlah = it.jumlah === "" ? null : Number(it.jumlah);
        const harga = isWakil || it.hargaSatuan === "" ? null : Number(it.hargaSatuan);
        /* Optimis mengikuti aturan server (Zan, 17 Des 2026): stok
           tidak cukup -> DIAJUKAN, cukup -> MENUNGGU ANALISA. Wakil
           tidak memegang stok awal asli, jadi status optimisnya
           dibiarkan dan dikoreksi refetch server. Edit item yang
           sudah diputuskan (Ditolak/Disetujui) statusnya tetap. */
        const master = it.barangId != null
          ? barang.find((x) => x.id === it.barangId)
          : barang.find((x) => x.namaBarang.trim().toLowerCase() === it.namaBarang.trim().toLowerCase());
        const sisa = master ? hitungStok(master, transaksi).sisa : 0;
        const statusOptimis = !isWakil && (editingId == null || form.status === "MENUNGGU ANALISA" || form.status === "DIAJUKAN")
          ? (Number(jumlah ?? 0) > sisa ? "DIAJUKAN" as const : "MENUNGGU ANALISA" as const)
          : form.status;
        return {
          tanggal: form.tanggal, divisi: form.divisi, pemohon: form.pemohon.trim() || null,
          barangId: it.barangId ?? null, namaBarang: it.namaBarang.trim(),
          spesifikasi: it.spesifikasi.trim() || null, jumlah,
          satuan: it.satuan.trim() || null, hargaSatuan: harga,
          total: jumlah == null || harga == null ? (jumlah == null ? 0 : null) : Math.round(jumlah * harga),
          status: statusOptimis,
        };
      };
      if (editingId != null) {
        const patch = hitungBaris(form.items[0]);
        queryClient.setQueryData<Data>(["data", sesiEpoch()], (lama) => (lama ? optimisPermintaan(lama, { jenis: "ubah", id: editingId, patch }) : lama));
      } else {
        const grupSementara = `tmp-${Date.now()}`;
        const baris: Permintaan[] = form.items
          .filter((it) => it.namaBarang.trim() !== "")
          .map((it, i) => ({ id: -Date.now() - i, ...hitungBaris(it), diajukanOleh: pengguna?.nama ?? null, userId: pengguna?.id ?? null, grupId: grupSementara, pengadaanId: null, statusSebelumGabung: null }));
        queryClient.setQueryData<Data>(["data", sesiEpoch()], (lama) => (lama ? optimisPermintaan(lama, { jenis: "tambahBanyak", baris }) : lama));
      }
      return { sebelumnya };
    },
    onSuccess: (jmlItem) => {
      notify(editingId != null ? "Permintaan berhasil diubah" : `Permintaan berhasil dicatat (${jmlItem} item)`);
      setForm(null);
      setEditingId(null);
      setError("");
    },
    onError: (e, _v, ctx) => {
      if (ctx?.sebelumnya) queryClient.setQueryData(["data", sesiEpoch()], ctx.sebelumnya);
      setError(e instanceof Error ? e.message : "Gagal menyimpan permintaan");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
    },
  });

  const ubahStatus = useMutation({
    mutationFn: async ({ p, status }: { p: Permintaan; status: "DIAJUKAN" | "DISETUJUI" | "DITOLAK" }) => {
      await api.updatePermintaan({
        token: sesiToken(), id: p.id,
        tanggal: p.tanggal, divisi: p.divisi, pemohon: p.pemohon ?? undefined,
        barangId: p.barangId, namaBarang: p.namaBarang, spesifikasi: p.spesifikasi ?? undefined,
        jumlah: p.jumlah, satuan: p.satuan ?? undefined, hargaSatuan: p.hargaSatuan,
        total: p.total, status,
      });
    },
    onMutate: (v: { p: Permintaan; status: "DIAJUKAN" | "DISETUJUI" | "DITOLAK" }) => {
      const sebelumnya = queryClient.getQueryData<Data>(["data", sesiEpoch()]);
      queryClient.setQueryData<Data>(["data", sesiEpoch()], (lama) => (lama ? optimisPermintaan(lama, { jenis: "ubah", id: v.p.id, patch: { status: v.status } }) : lama));
      return { sebelumnya };
    },
    onSuccess: (_d, v) => {
      notify(v.status === "DISETUJUI" ? `Permintaan ${v.p.namaBarang} disetujui — stok berkurang otomatis` : v.status === "DITOLAK" ? `Permintaan ${v.p.namaBarang} ditolak` : `Permintaan ${v.p.namaBarang} diajukan — acc, stok kosong`);
    },
    onError: (e, _v, ctx) => {
      if (ctx?.sebelumnya) queryClient.setQueryData(["data", sesiEpoch()], ctx.sebelumnya);
      notify(e instanceof Error ? e.message : "Gagal mengubah status");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
    },
  });

  /* Setujui / tolak SEMUA item yang belum diputuskan tuntas
     (MENUNGGU ANALISA + DIAJUKAN stok kosong) dalam satu grup
     (divisi, minggu) sekaligus (Zan, 11 Des 2026 — bila mudah). Satu
     notifikasi untuk seluruh grup; cache dioptimis dulu, rollback bila
     ada yang gagal. */
  async function ubahStatusGrup(g: GrupPermintaan, status: "DISETUJUI" | "DITOLAK") {
    /* Setujui semua hanya menyetujui item yang stoknya cukup; item
       stok kosong dilewati dan tetap Diajukan (Zan, 17 Des 2026). */
    const target = status === "DISETUJUI"
      ? g.items.filter(bisaSetujui)
      : g.items.filter((p) => p.status === "MENUNGGU ANALISA" || p.status === "DIAJUKAN");
    if (target.length === 0 || ubahBanyakPending) return;
    setUbahBanyakPending(true);
    const sebelumnya = queryClient.getQueryData<Data>(["data", sesiEpoch()]);
    try {
      queryClient.setQueryData<Data>(["data", sesiEpoch()], (lama) => {
        if (!lama) return lama;
        let data = lama;
        for (const p of target) data = optimisPermintaan(data, { jenis: "ubah", id: p.id, patch: { status } });
        return data;
      });
      for (const p of target) {
        await api.updatePermintaan({
          token: sesiToken(), id: p.id,
          tanggal: p.tanggal, divisi: p.divisi, pemohon: p.pemohon ?? undefined,
          barangId: p.barangId, namaBarang: p.namaBarang, spesifikasi: p.spesifikasi ?? undefined,
          jumlah: p.jumlah, satuan: p.satuan ?? undefined, hargaSatuan: p.hargaSatuan,
          total: p.total, status,
        });
      }
      const dilewati = status === "DISETUJUI" ? g.items.filter((p) => (p.status === "MENUNGGU ANALISA" || p.status === "DIAJUKAN") && !bisaSetujui(p)).length : 0;
      notify(status === "DISETUJUI" ? `${target.length} permintaan ${g.divisi} disetujui — stok berkurang otomatis${dilewati > 0 ? `; ${dilewati} item stok kosong tetap Diajukan` : ""}` : `${target.length} permintaan ${g.divisi} ditolak`);
    } catch (e) {
      if (sebelumnya) queryClient.setQueryData(["data", sesiEpoch()], sebelumnya);
      notify(e instanceof Error ? e.message : "Gagal mengubah status");
    } finally {
      setUbahBanyakPending(false);
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
    }
  }

  const hapus = useMutation({
    mutationFn: (id: number) => api.deletePermintaan({ token: sesiToken(), id }),
    onMutate: (id: number) => {
      const sebelumnya = queryClient.getQueryData<Data>(["data", sesiEpoch()]);
      queryClient.setQueryData<Data>(["data", sesiEpoch()], (lama) => (lama ? optimisPermintaan(lama, { jenis: "hapus", id }) : lama));
      return { sebelumnya };
    },
    onSuccess: () => {
      notify("Permintaan dihapus");
      setHapusTarget(null);
    },
    onError: (e, _v, ctx) => {
      if (ctx?.sebelumnya) queryClient.setQueryData(["data", sesiEpoch()], ctx.sebelumnya);
      notify(e instanceof Error ? e.message : "Gagal menghapus permintaan");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setError("");
    if (!form.tanggal) return setError("Tanggal wajib diisi");
    if (!form.divisi.trim()) return setError("Divisi wajib diisi");
    if (form.items.filter((it) => it.namaBarang.trim() !== "").length === 0) return setError("Minimal satu item barang");
    simpan.mutate();
  }

  async function ekspor() {
    await eksporExcel({
      namaFile: `permintaan-divisi-semua-periode-${tanggalFile()}.xlsx`,
      judul: "Rekapitulasi Permintaan Divisi — Sistem Manajemen GA",
      subjudul: `PT Pintu Tiga Raharja · Semua periode · ${barisEkspor.length} permintaan · Diunduh ${tanggalFile()}`,
      namaSheet: "Permintaan Divisi",
      kolom: [
        { header: "Tanggal Pengajuan", lebar: 14, kunci: "tanggal", tipe: "tanggal" },
        { header: "Bulan", lebar: 14, kunci: "bulan" },
        { header: "Minggu Ke-", lebar: 10, kunci: "minggu", tipe: "angka" },
        { header: "Divisi", lebar: 12, kunci: "divisi" },
        { header: "Nama Pemohon", lebar: 18, kunci: "pemohon" },
        { header: "Nama Barang", lebar: 28, kunci: "namaBarang" },
        { header: "Spesifikasi / Catatan", lebar: 24, kunci: "spesifikasi" },
        { header: "Jumlah", lebar: 9, kunci: "jumlah", tipe: "angka" },
        { header: "Satuan", lebar: 9, kunci: "satuan" },
        { header: "Harga Satuan (Rp)", lebar: 16, kunci: "hargaSatuan", tipe: "rupiah" },
        { header: "Total Biaya (Rp)", lebar: 16, kunci: "total", tipe: "rupiah" },
        { header: "Status", lebar: 22, kunci: "status" },
      ],
      baris: barisEkspor.map((p) => ({
        tanggal: p.tanggal, bulan: labelBulan(p.tanggal), minggu: mingguISO(p.tanggal),
        divisi: p.divisi, pemohon: p.diajukanOleh ?? p.pemohon, namaBarang: p.namaBarang, spesifikasi: p.spesifikasi,
        jumlah: p.jumlah, satuan: p.satuan, hargaSatuan: p.hargaSatuan, total: p.total, status: labelStatusPermintaan(p.status),
      })),
      total: { total: barisEkspor.reduce((s, p) => s + (p.total ?? 0), 0) },
    });
  }

  const totalForm = form ? form.items.reduce((s, it) => s + (Number(it.jumlah) || 0) * (Number(it.hargaSatuan) || 0), 0) : 0;

  /* Akun daftar sendiri yang belum diaktifkan Super Admin (wakil tanpa
     divisi, Zan 11 Des 2026): belum bisa melihat/membuat apa pun —
     tampilkan pesan menunggu aktivasi, bukan tabel kosong yang
     membingungkan. Server juga mengosongkan payload + menolak create. */
  if (isWakil && !pengguna?.divisi) {
    return (
      <div className="space-y-4">
        <HeaderStok
          atas="Manajemen Stok"
          judul="Permintaan Divisi"
          deskripsi="Akun Anda belum diaktifkan."
        />
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center sm:p-8">
          <p className="text-base font-bold text-[var(--text)]">Akun Anda belum diaktifkan</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-[var(--dim)]">
            Pendaftaran Anda sudah tercatat. Hubungi admin untuk mengaktifkan akun Anda — setelah diaktifkan, menu dan data akan tampil di sini.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <HeaderStok
        atas="Manajemen Stok"
        judul={`Permintaan Divisi — ${totalPermintaanMingguIni} permintaan minggu ini (${rentangMinggu(mingguIni)})`}
        deskripsi={isWakil ? "Permintaan barang divisi Anda. Item yang stoknya cukup berstatus Menunggu Analisa; item yang stok gudangnya tidak cukup otomatis Diajukan (Stok Kosong) menunggu pengadaan — divisi terkunci ke divisi akun Anda." : "Permintaan barang dari tiap divisi. Item stok kosong otomatis Diajukan (Stok Kosong) menunggu pengadaan — tidak ada tombol Setujui; GA tetap bisa menolak dari hasil analisa. Item stok cukup: Setujui langsung mengurangi stok, Diajukan bila stok tinggal sedikit, atau Tolak."}
        aksi={
          <>
            {!isWakil && (
              <button onClick={() => void ekspor()} disabled={permintaan.length === 0} className="flex items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-bold text-white transition duration-200 ease-out hover:-translate-y-px hover:border-white/60 hover:bg-white/20 hover:shadow-lg active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:shadow-none">
                <FileSpreadsheet size={16} /> Ekspor Excel
              </button>
            )}
            <button onClick={() => { setEditingId(null); setError(""); setForm({ tanggal: new Date().toISOString().slice(0, 10), divisi: isWakil ? (pengguna?.divisi ?? "") : "", pemohon: pengguna?.nama ?? "", status: "MENUNGGU ANALISA", items: [{ ...ITEM_PERMINTAAN_KOSONG }] }); }} className={`flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white shadow ${btnAksi}`}>
              <Plus size={16} /> Catat Permintaan
            </button>
          </>
        }
      />

      <div className={`grid grid-cols-2 gap-3 ${isWakil ? "lg:grid-cols-4" : "lg:grid-cols-5"}`}>
        <KartuRingkasan icon={<ClipboardList size={20} />} label="Permintaan Minggu Ini" value={String(totalPermintaanMingguIni)} sub={rentangMinggu(mingguIni)} />
        {!isWakil && <KartuRingkasan icon={<Wallet size={20} />} label="Total Disetujui" value={rupiah(totalDisetujui)} />}
        <KartuRingkasan icon={<ClipboardList size={20} />} label="Menunggu Analisa" value={String(jmlMenungguAnalisa)} />
        <KartuRingkasan icon={<CheckCircle2 size={20} />} label="Diajukan (Stok Kosong)" value={String(jmlDiajukan)} />
        <KartuRingkasan icon={<X size={20} />} label="Ditolak" value={String(jmlDitolak)} />
      </div>

      {/* Rekap Minggu Berjalan (admin saja, Zan 11 Des 2026): per divisi
          pada minggu yang dipilih — divisi yang belum mengajukan minggu
          itu ditandai "Belum ada permintaan" supaya HRGA langsung
          tahu. Wakil divisi tidak melihat rekap ini. */}
      {!isWakil && (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5" aria-label="Rekap permintaan minggu berjalan">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-[var(--accent)]"><CalendarDays size={18} /></span>
              <h2 className="text-lg font-extrabold text-[var(--text)]">Minggu Berjalan</h2>
            </div>
            <label className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
              Minggu
              <input type="date" aria-label="Pilih minggu rekap" value={mingguRekap} onChange={(e) => { if (e.target.value) setMingguRekap(seninMinggu(e.target.value)); }} className={inputCls} />
            </label>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">Permintaan tiap divisi pada minggu yang dipilih ({labelMinggu(mingguRekap)}). Divisi yang belum mengajukan minggu itu ditandai supaya GA langsung tahu.</p>
          <div className="mt-3 overflow-x-auto">
            {/* Tanpa scrollbar atas, bawah saja (Zan, 17 Des 2026). */}
            <table data-tanpa-scrollbar-atas="" className="w-full min-w-[780px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                  <th className="w-[252px] py-2 pr-3">Divisi</th>
                  <th className="py-2 pr-2 text-right">Permintaan</th>
                  <th className="py-2 pr-2 text-right">Total Item</th>
                  <th className="py-2 pr-2 text-right">Menunggu Analisa</th>
                  <th className="py-2 pr-2 text-right">Diajukan (Stok Kosong)</th>
                  <th className="py-2 pr-2 text-right">Disetujui</th>
                  <th className="py-2 pr-2 text-right">Ditolak</th>
                  <th className="py-2 text-right">Dalam Pengadaan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {rekapMinggu.map((r) => (
                  <tr key={r.divisi} className="hover:bg-[var(--surface2)]">
                    <td className="whitespace-nowrap py-2.5 pr-3 font-bold text-[var(--text)]">
                      <span className="flex items-center gap-2">
                        <span className="whitespace-nowrap">{r.divisi}</span>
                        {r.baris === 0 && <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-100 px-2 py-1 text-[11px] font-bold leading-none text-amber-800 dark:bg-amber-950 dark:text-amber-300">Belum ada permintaan</span>}
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{r.baris}</td>
                    <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{r.totalItem}</td>
                    <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{r.menungguAnalisa}</td>
                    <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{r.diajukan}</td>
                    <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{r.disetujui}</td>
                    <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{r.ditolak}</td>
                    <td className="whitespace-nowrap py-2.5 text-right text-[var(--text)]">{r.dalamPengadaan}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Ringkasan Semua Minggu (admin saja, Zan 11 Des 2026): semua
          minggu yang ada datanya, terbaru di atas. Satu baris = satu
          minggu, klik untuk rincian per divisi; tombol "Lihat di tabel"
          memfilter tabel grup di bawah ke minggu itu. Angka dihitung dari
          kelompokPermintaanMinggu yang sama dengan tabel grup, jadi
          konsisten dengan rekap Minggu Berjalan. */}
      {!isWakil && (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5" aria-label="Ringkasan semua minggu">
          <div className="flex items-center gap-2">
            <span className="text-[var(--accent)]"><CalendarDays size={18} /></span>
            <h2 className="text-lg font-extrabold text-[var(--text)]">Ringkasan Semua Minggu</h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">Semua minggu yang ada datanya, minggu terbaru di atas. Klik baris minggu untuk melihat rincian per divisi — angkanya sama dengan rekap Minggu Berjalan dan tabel grup di bawah.</p>
          {semuaMinggu.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--dim)]">Belum ada permintaan.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              {/* Tanpa scrollbar atas, bawah saja (Zan, 17 Des 2026: rekap PENGAJUAN/ITEM/TOTAL QTY). */}
              <table data-tanpa-scrollbar-atas="" className="w-full min-w-[880px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                    <th className="min-w-[230px] whitespace-nowrap py-2 pr-3">Minggu</th>
                    <th className="py-2 pr-2 text-right">Pengajuan</th>
                    <th className="py-2 pr-2 text-right">Item</th>
                    <th className="py-2 pr-2 text-right">Total Qty</th>
                    <th className="py-2 pr-2 text-right">Menunggu Analisa</th>
                    <th className="py-2 pr-2 text-right">Diajukan (Stok Kosong)</th>
                    <th className="py-2 pr-2 text-right">Disetujui</th>
                    <th className="py-2 pr-2 text-right">Ditolak</th>
                    <th className="py-2 pr-2 text-right">Dalam Pengadaan</th>
                    <th className="py-2 pr-2 text-right">Total Nilai</th>
                    <th className="w-8 py-2" aria-label="Buka rincian" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {semuaMinggu.map((r) => {
                    const terbuka = mingguRingkasanTerbuka.has(r.senin);
                    return (
                      <Fragment key={r.senin}>
                        <tr onClick={() => toggleMingguRingkasan(r.senin)} aria-expanded={terbuka} className={`cursor-pointer hover:bg-[var(--surface2)] ${terbuka ? "baris-aktif" : ""}`}>
                          <td className="min-w-[230px] whitespace-nowrap py-2.5 pr-3 font-bold text-[var(--text)]">{labelMinggu(r.senin)}</td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{r.jmlPengajuan}</td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{r.jmlItem}</td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{r.totalQty}</td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{r.menungguAnalisa}</td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{r.diajukan}</td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{r.disetujui}</td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{r.ditolak}</td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{r.dalamPengadaan}</td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-right font-bold text-[var(--text)]">{rupiah(r.totalNilai)}</td>
                          <td className="py-2.5 text-right">
                            <ChevronDown size={18} aria-hidden className={`inline-block ${terbuka ? "text-[var(--accent)]" : "text-[var(--dim)]"} transition-transform ${terbuka ? "rotate-180" : ""}`} />
                          </td>
                        </tr>
                        {terbuka && (
                          <tr className="bg-[var(--surface2)]">
                            <td colSpan={11} className="py-3 pl-6 pr-3 sm:pl-10">
                              {/* Tabel bersarang (Zan, 17 Des 2026): rincian
                                  per divisi dibedakan jelas dari tabel induk —
                                  menjorok ke dalam, kartu berbingkai dengan
                                  garis aksen kiri dan label rincian. */}
                              <div className="animasi-buka overflow-hidden rounded-xl border border-[var(--border)] border-l-4 border-l-[var(--accent)] bg-[var(--surface)] shadow-sm">
                                <p className="border-b border-[var(--border)] px-3 py-2 text-xs font-bold text-[var(--dim)]">
                                  Rincian per divisi — {labelMinggu(r.senin)}
                                </p>
                                <div className="overflow-x-auto px-3 pb-1">
                              <table data-tanpa-scrollbar-atas="" className="w-full text-left text-[13px]">
                                <thead>
                                  <tr className="text-xs uppercase text-[var(--dim)]">
                                    <th className="py-1 pr-2">Divisi</th>
                                    <th className="py-1 pr-2 text-right">Pengajuan</th>
                                    <th className="py-1 pr-2 text-right">Item</th>
                                    <th className="py-1 pr-2 text-right">Total Qty</th>
                                    <th className="py-1 pr-2 text-right">Menunggu Analisa</th>
                                    <th className="py-1 pr-2 text-right">Diajukan (Stok Kosong)</th>
                                    <th className="py-1 pr-2 text-right">Disetujui</th>
                                    <th className="py-1 pr-2 text-right">Ditolak</th>
                                    <th className="py-1 pr-2 text-right">Dalam Pengadaan</th>
                                    <th className="py-1 text-right">Total Nilai</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--border)]">
                                  {r.grup.map((g) => (
                                    <tr key={g.kunci}>
                                      <td className="py-2 pr-2 font-bold text-[var(--text)]">{labelDivisiPengadaan(g.divisi)}</td>
                                      <td className="whitespace-nowrap py-2 pr-2 text-right text-[var(--text)]">{g.jmlPengajuan}</td>
                                      <td className="whitespace-nowrap py-2 pr-2 text-right text-[var(--text)]">{g.items.length}</td>
                                      <td className="whitespace-nowrap py-2 pr-2 text-right text-[var(--text)]">{g.totalQty}</td>
                                      <td className="whitespace-nowrap py-2 pr-2 text-right text-[var(--text)]">{g.menungguAnalisa}</td>
                                      <td className="whitespace-nowrap py-2 pr-2 text-right text-[var(--text)]">{g.diajukan}</td>
                                      <td className="whitespace-nowrap py-2 pr-2 text-right text-[var(--text)]">{g.disetujui}</td>
                                      <td className="whitespace-nowrap py-2 pr-2 text-right text-[var(--text)]">{g.ditolak}</td>
                                      <td className="whitespace-nowrap py-2 pr-2 text-right text-[var(--text)]">{g.dalamPengadaan}</td>
                                      <td className="whitespace-nowrap py-2 text-right text-[var(--text)]">{rupiah(g.totalNilai)}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                                </div>
                              </div>
                              <button type="button" onClick={() => { setMingguRekap(r.senin); document.getElementById("tabel-permintaan-grup")?.scrollIntoView({ behavior: "smooth", block: "start" }); }} className={`mt-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-bold text-[var(--accent)] ${btnOutline}`}>Lihat minggu ini di tabel ↓</button>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <div id="tabel-permintaan-grup" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-[var(--text)]">
            Detail Permintaan <span className="text-sm font-semibold text-[var(--dim)]">({grup.length} grup · {dasar.length} item)</span>
          </h2>
          <label className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
            Minggu
            <input type="date" aria-label="Pilih minggu tabel" value={mingguRekap} onChange={(e) => { if (e.target.value) setMingguRekap(seninMinggu(e.target.value)); }} className={inputCls} />
          </label>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">{labelMinggu(mingguRekap)} — satu baris = satu divisi, klik baris untuk melihat item-itemnya.</p>
        <div className="mt-4 flex items-start gap-2">
          <div className="relative min-w-0 flex-1">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
            <input aria-label="Cari permintaan" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari barang / pemohon…" className={`${inputCls} pl-9`} />
          </div>
          <button
            type="button"
            onClick={() => setPanelFilterTerbuka((v) => !v)}
            aria-expanded={panelFilterTerbuka}
            aria-label={`${panelFilterTerbuka ? "Tutup" : "Buka"} panel filter${jumlahFilterAktif > 0 ? `, ${jumlahFilterAktif} filter aktif` : ""}`}
            title="Filter"
            className={`relative mt-1 shrink-0 rounded-lg border p-2.5 ${jumlahFilterAktif > 0 ? "border-[var(--accent)] bg-[var(--surface)] text-[var(--accent)]" : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"} ${btnOutline}`}
          >
            <Filter size={17} />
            {jumlahFilterAktif > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[11px] font-extrabold text-white ring-2 ring-[var(--surface)]">
                {jumlahFilterAktif}
              </span>
            )}
          </button>
        </div>
        {panelFilterTerbuka && (
          <div className="animasi-buka mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3 sm:p-4">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {!isWakil && (
                <select aria-label="Filter divisi permintaan" value={filterDivisi} onChange={(e) => setFilterDivisi(e.target.value)} className={inputCls}>
                  <option value="">Semua Divisi</option>
                  {DIVISI_STOK.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              )}
              <select aria-label="Filter status permintaan" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className={inputCls}>
                <option value="">Semua Status</option>
                <option value="MENUNGGU ANALISA">Menunggu Analisa</option>
                <option value="DIAJUKAN">Diajukan (Stok Kosong)</option>
                <option value="DISETUJUI">Disetujui</option>
                <option value="DITOLAK">Ditolak</option>
                <option value="DALAM PENGADAAN">Dalam Pengadaan</option>
              </select>
            </div>
            <div className="mt-3 flex justify-end">
              <button type="button" onClick={() => { setFilterDivisi(""); setFilterStatus(""); setMingguRekap(mingguIni); }} disabled={jumlahFilterAktif === 0} className={`flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-bold text-[var(--dim)] disabled:opacity-40 ${btnOutline}`}>
                <X size={15} /> Reset Filter
              </button>
            </div>
          </div>
        )}

        {form && (
          <ModalForm judul={editingId != null ? "Edit Permintaan" : "Catat Permintaan Baru"} onClose={() => { setForm(null); setEditingId(null); setError(""); }} lebar="xl">
          <form onSubmit={submit}>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Tanggal Pengajuan">
                <input type="date" value={form.tanggal} onChange={(e) => set("tanggal")(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Divisi">
                {isWakil ? (
                  <input value={form.divisi} readOnly aria-readonly className={`${inputCls} bg-[var(--surface)]`} title="Divisi terkunci ke divisi akun Anda" />
                ) : (
                  <select value={form.divisi} onChange={(e) => pilihDivisi(e.target.value)} className={inputCls}>
                    <option value="">Pilih divisi…</option>
                    {DIVISI_STOK.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                )}
              </Field>
              {/* Pemohon SELALU akun yang login (Zan, 11 Des 2026) —
                  kolom ini read-only supaya tidak bisa diketik lalu
                  diabaikan; yang tampil = yang tercatat. */}
              <Field label="Nama Pemohon">
                <input value={form.pemohon} readOnly aria-readonly placeholder="Nama akun yang login" title="Pemohon mengikuti nama akun yang login" className={`${inputCls} bg-[var(--surface)]`} />
              </Field>
            </div>
            <datalist id="daftar-barang-stok">
              {barang.map((b) => (
                <option key={b.id} value={b.namaBarang}>{`${b.kodeBarang} · ${b.satuan ?? ""}`}</option>
              ))}
            </datalist>
            <datalist id="satuan-stok">
              {SATUAN_STOK.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>

            {/* Picker barang dari katalog stok (Zan, 11 Des 2026) — hanya
                saat buat baru: ketuk baris untuk menambahkannya sebagai
                item permintaan. Pola yang sama dengan form pengadaan. */}
            {editingId == null && (
              <FormPermintaanPicker form={form} barang={barang} tambahDariPicker={tambahDariPicker} tambahManual={tambahManualDariPicker} tampilHarga={!isWakil} />
            )}

            <h4 className="mt-5 font-extrabold text-[var(--text)]">Daftar Item</h4>
            <div className="mt-2 space-y-3">
              {form.items.map((it, i) => {
                const totalBaris = (Number(it.jumlah) || 0) * (Number(it.hargaSatuan) || 0);
                return (
                  <div key={i} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-extrabold text-[var(--text)]">Item {i + 1}</span>
                      {it.barangId != null ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">Dari master: {barang.find((b) => b.id === it.barangId)?.kodeBarang ?? ""}</span>
                      ) : (
                        <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[11px] font-bold text-[var(--dim)]">Manual</span>
                      )}
                      {form.items.length > 1 && (
                        <button type="button" onClick={() => hapusItem(i)} className={`flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300 ${btnOutline}`}>
                          <Trash2 size={13} /> Hapus Item
                        </button>
                      )}
                    </div>
                    <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      <Field label="Nama Barang">
                        <input value={it.namaBarang} onChange={(e) => pilihBarangItem(i, e.target.value)} list="daftar-barang-stok" placeholder="Ketik / pilih dari katalog" className={inputCls} />
                      </Field>
                      <Field label="Spesifikasi / Catatan">
                        <input value={it.spesifikasi} onChange={(e) => setItem(i, "spesifikasi", e.target.value)} className={inputCls} />
                      </Field>
                      <Field label="Jumlah">
                        <input type="number" inputMode="decimal" min={0} step="any" value={it.jumlah} onChange={(e) => setItem(i, "jumlah", e.target.value)} placeholder="Kosong = belum diisi" className={inputCls} />
                      </Field>
                      <Field label="Satuan">
                        <input value={it.satuan} onChange={(e) => setItem(i, "satuan", e.target.value)} list="satuan-stok" className={inputCls} />
                      </Field>
                      {!isWakil && (
                        <Field label="Harga Satuan (Rp)">
                          <input type="number" inputMode="numeric" min={0} value={it.hargaSatuan} onChange={(e) => setItem(i, "hargaSatuan", e.target.value)} placeholder="Kosong = tanpa harga" className={inputCls} />
                        </Field>
                      )}
                    </div>
                    {it.barangId == null && (
                      <label className="mt-2 flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
                        <input type="checkbox" checked={it.simpanKeMaster} onChange={(e) => setItemField(i, { simpanKeMaster: e.target.checked })} className="h-4 w-4 accent-[var(--accent)]" />
                        Simpan juga ke master stok
                      </label>
                    )}
                    {it.barangId == null && it.simpanKeMaster && (
                      <div className="mt-2 grid gap-3 sm:grid-cols-2">
                        <Field label="Jenis Barang (untuk kode otomatis)">
                          <select value={it.jenisBarang} onChange={(e) => setItemField(i, { jenisBarang: e.target.value })} className={inputCls}>
                            <option value="">— Pilih jenis —</option>
                            {JENIS_BARANG.map((j) => (
                              <option key={j.kode} value={j.kode}>{j.kode} — {j.nama}</option>
                            ))}
                          </select>
                        </Field>
                      </div>
                    )}
                    {!isWakil && <p className="mt-2 text-right text-sm font-bold text-[var(--text)]">Total: {it.hargaSatuan === "" ? "—" : rupiah(totalBaris)}</p>}
                  </div>
                );
              })}
            </div>
            {!isWakil && (
              <p className="mt-3 text-right text-sm text-[var(--dim)]">
                Total <strong className="text-[var(--text)]">{rupiah(totalForm)}</strong>
              </p>
            )}
            {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
            <div className="mt-4 flex gap-2">
              <button type="submit" disabled={simpan.isPending} className={`rounded-xl bg-[var(--accent)] px-5 py-2.5 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
                {simpan.isPending ? "Menyimpan…" : "Simpan Permintaan"}
              </button>
              <button type="button" onClick={() => { setForm(null); setEditingId(null); setError(""); }} className={`rounded-xl border border-[var(--border)] px-5 py-2.5 font-bold text-[var(--text)] ${btnOutline}`}>Batal</button>
            </div>
          </form>
          </ModalForm>
        )}

        {grup.length === 0 ? (
          <div className="py-14 text-center">
            <ClipboardList size={36} className="mx-auto text-[var(--dim)]" />
            <p className="mt-3 font-bold text-[var(--text)]">{permintaan.length === 0 ? "Belum ada permintaan" : "Tidak ada permintaan yang cocok"}</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--dim)]">
              {permintaan.length === 0 ? "Catat permintaan pertama lewat tombol di atas." : "Coba ubah kata kunci, filter, atau minggu di atas."}
            </p>
          </div>
        ) : (
          <>
            {/* Kartu grup di HP — pola yang sama dengan tabel desktop. */}
            <div className="mt-4 space-y-3 sm:hidden">
              {grupHalaman.map((g) => {
                const terbuka = grupTerbuka.has(g.kunci);
                return (
                  <div key={g.kunci} className={`rounded-2xl border ${terbuka ? "kartu-aktif" : "border-[var(--border)] bg-[var(--surface2)]"}`}>
                    <button type="button" onClick={() => toggleGrup(g.kunci)} aria-expanded={terbuka} className="flex w-full items-start justify-between gap-2 p-4 text-left">
                      <span className="min-w-0">
                        <span className="block font-bold text-[var(--text)]">{g.divisi}</span>
                        <span className="block text-xs text-[var(--dim)]">{labelMinggu(g.senin)} · {g.jmlPengajuan} pengajuan · {g.items.length} item</span>
                        <span className="mt-1 block text-xs font-semibold text-[var(--text)]">Menunggu Analisa {g.menungguAnalisa} · Diajukan (Stok Kosong) {g.diajukan} · Disetujui {g.disetujui} · Ditolak {g.ditolak} · Dalam Pengadaan {g.dalamPengadaan}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        {!isWakil && <span className="block font-bold text-[var(--text)]">{rupiah(g.totalNilai)}</span>}
                        <ChevronDown size={18} aria-hidden className={`ml-auto mt-1 ${terbuka ? "text-[var(--accent)]" : "text-[var(--dim)]"} transition-transform ${terbuka ? "rotate-180" : ""}`} />
                      </span>
                    </button>
                    {terbuka && (
                      <div className="animasi-buka space-y-3 border-t border-[var(--border)] px-4 pb-4 pt-3">
                        {!isWakil && g.menungguAnalisa + g.diajukan > 0 && (
                          <div className="flex flex-wrap gap-2">
                            <button type="button" disabled={ubahBanyakPending || jmlBisaSetujuiGrup(g) === 0} title={jmlBisaSetujuiGrup(g) === 0 ? "Tidak ada item yang stoknya cukup untuk disetujui" : "Hanya item yang stoknya cukup; item stok kosong tetap Diajukan"} onClick={() => void ubahStatusGrup(g, "DISETUJUI")} className="rounded-lg bg-green-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">Setujui semua ({jmlBisaSetujuiGrup(g)})</button>
                            {jmlBisaSetujuiGrup(g) === 0 && <span className="self-center text-xs font-semibold text-[var(--dim)]">Stok kosong — item tetap Diajukan</span>}
                            <button type="button" disabled={ubahBanyakPending} onClick={() => void ubahStatusGrup(g, "DITOLAK")} className="rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">Tolak semua ({g.menungguAnalisa + g.diajukan})</button>
                          </div>
                        )}
                        {g.items.map((p) => (
                          <div key={p.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-bold text-[var(--text)]">{p.namaBarang}</p>
                                <p className="text-xs text-[var(--dim)]">{tanggalID(p.tanggal)} · {p.diajukanOleh ?? p.pemohon ?? "—"}</p>
                              </div>
                              <div className="shrink-0 text-right">
                                <PillStatus status={p.status} permintaan />
                                {p.pengadaanId != null && <span className="mt-0.5 block text-[11px] font-semibold text-[var(--dim)]">Pengadaan #{p.pengadaanId}</span>}
                              </div>
                            </div>
                            <div className="mt-2 flex items-baseline justify-between gap-2 text-sm">
                              <span className="text-[var(--dim)]">{p.jumlah == null ? "Jumlah belum diisi" : `${p.jumlah} ${p.satuan ?? ""}`}{!isWakil && p.hargaSatuan != null ? ` × ${rupiah(p.hargaSatuan)}` : ""}</span>
                              {!isWakil && <span className="font-bold text-[var(--text)]">{p.total == null ? "—" : rupiah(p.total)}</span>}
                            </div>
                            {!isWakil && (p.status === "MENUNGGU ANALISA" || p.status === "DIAJUKAN") && (
                              <p className="mt-1 text-xs font-semibold text-[var(--dim)]">Sisa stok: {sisaStokItem(p)}{stokMenipis(p) ? `, minimum ${masterItem(p)?.stokMinimum ?? 0} — stok tinggal sedikit` : ""}{Number(p.jumlah ?? 0) > sisaStokItem(p) ? ` dari ${p.jumlah} diminta — stok tidak cukup, item Diajukan menunggu pengadaan` : ""}</p>
                            )}
                            {peringatanById.has(p.id) && (
                              <p className="mt-2 w-full rounded-xl border border-yellow-500/50 bg-yellow-500/10 px-3 py-2.5 text-left text-xs font-semibold leading-relaxed text-yellow-700 dark:text-yellow-300">⚠ {peringatanById.get(p.id)}</p>
                            )}
                            <div className="mt-3 flex flex-wrap justify-end gap-2">
                              {!isWakil && (p.status === "MENUNGGU ANALISA" || p.status === "DIAJUKAN") && (
                                <>
                                  {bisaSetujui(p) && (
                                    <button type="button" disabled={ubahStatus.isPending} onClick={() => ubahStatus.mutate({ p, status: "DISETUJUI" })} className="rounded-lg bg-green-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">Setujui</button>
                                  )}
                                  {tampilTombolDiajukan(p) && (
                                    <button type="button" disabled={ubahStatus.isPending} onClick={() => ubahStatus.mutate({ p, status: "DIAJUKAN" })} className="rounded-lg bg-orange-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">Diajukan</button>
                                  )}
                                  <button type="button" disabled={ubahStatus.isPending} onClick={() => ubahStatus.mutate({ p, status: "DITOLAK" })} className="rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">Tolak</button>
                                </>
                              )}
                              {!isWakil && (
                                <>
                                  <BtnEdit label={`Edit permintaan ${p.namaBarang}`} onClick={() => { setEditingId(p.id); setError(""); setForm({ tanggal: p.tanggal, divisi: p.divisi, pemohon: p.pemohon ?? "", status: p.status, items: [{ barangId: p.barangId, namaBarang: p.namaBarang, spesifikasi: p.spesifikasi ?? "", jumlah: p.jumlah == null ? "" : String(p.jumlah), satuan: p.satuan ?? "", hargaSatuan: p.hargaSatuan == null ? "" : String(p.hargaSatuan), simpanKeMaster: false, jenisBarang: "" }] }); }} />
                                  <BtnHapus label={`Hapus permintaan ${p.namaBarang}`} onClick={() => setHapusTarget(p)} />
                                </>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="mt-4 hidden overflow-x-auto sm:block">
              <table data-tanpa-scrollbar-atas="" className="w-full min-w-[1020px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                    <th className="py-2 pr-2">Divisi</th>
                    <th className="min-w-[230px] whitespace-nowrap py-2 pr-3">Minggu</th>
                    <th className="py-2 pr-2 text-right">Item</th>
                    <th className="py-2 pr-2 text-right">Total Qty</th>
                    <th className="py-2 pr-2 text-right">Menunggu Analisa</th>
                    <th className="py-2 pr-2 text-right">Diajukan (Stok Kosong)</th>
                    <th className="py-2 pr-2 text-right">Disetujui</th>
                    <th className="py-2 pr-2 text-right">Ditolak</th>
                    <th className="py-2 pr-2 text-right">Dalam Pengadaan</th>
                    {!isWakil && <th className="py-2 pr-2 text-right">Total Nilai</th>}
                    <th className="w-10 py-2" aria-label="Buka grup"><span className="sr-only">Buka grup</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {grupHalaman.map((g) => {
                    const terbuka = grupTerbuka.has(g.kunci);
                    return (
                      <Fragment key={g.kunci}>
                        <tr className={`cursor-pointer hover:bg-[var(--surface2)] ${terbuka ? "baris-aktif" : ""}`} aria-expanded={terbuka} onClick={() => toggleGrup(g.kunci)}>
                          <td className="py-2.5 pr-2">
                            <span className="block font-bold text-[var(--text)]">{g.divisi}</span>
                            <span className="block text-xs text-[var(--dim)]">{g.jmlPengajuan} pengajuan</span>
                          </td>
                          <td className="min-w-[230px] whitespace-nowrap py-2.5 pr-3 text-[var(--text)]">{labelMinggu(g.senin)}</td>
                          <td className="py-2.5 pr-2 text-center">
                            <span className="inline-flex min-w-9 items-center justify-center rounded-full bg-[var(--accent)] px-2 py-1 text-sm font-extrabold text-white">{g.items.length}</span>
                          </td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{g.totalQty}</td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{g.menungguAnalisa}</td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{g.diajukan}</td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{g.disetujui}</td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{g.ditolak}</td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{g.dalamPengadaan}</td>
                          {!isWakil && <td className="whitespace-nowrap py-2.5 pr-2 text-right font-bold text-[var(--text)]">{rupiah(g.totalNilai)}</td>}
                          <td className="py-2.5 text-right">
                            <ChevronDown size={18} aria-hidden className={`inline-block ${terbuka ? "text-[var(--accent)]" : "text-[var(--dim)]"} transition-transform ${terbuka ? "rotate-180" : ""}`} />
                          </td>
                        </tr>
                        {terbuka && (
                          <tr className="bg-[var(--surface2)]">
                            <td colSpan={isWakil ? 10 : 11} className="px-3 py-3">
                              {!isWakil && g.menungguAnalisa + g.diajukan > 0 && (
                                <div className="animasi-buka mb-2 flex flex-wrap gap-2">
                                  <button type="button" disabled={ubahBanyakPending || jmlBisaSetujuiGrup(g) === 0} title={jmlBisaSetujuiGrup(g) === 0 ? "Tidak ada item yang stoknya cukup untuk disetujui" : "Hanya item yang stoknya cukup; item stok kosong tetap Diajukan"} onClick={() => void ubahStatusGrup(g, "DISETUJUI")} className="rounded-lg bg-green-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">Setujui semua ({jmlBisaSetujuiGrup(g)})</button>
                            {jmlBisaSetujuiGrup(g) === 0 && <span className="self-center text-xs font-semibold text-[var(--dim)]">Stok kosong — item tetap Diajukan</span>}
                                  <button type="button" disabled={ubahBanyakPending} onClick={() => void ubahStatusGrup(g, "DITOLAK")} className="rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">Tolak semua ({g.menungguAnalisa + g.diajukan})</button>
                                </div>
                              )}
                              <table data-status-nempel="" className="tabel-aksi-sticky tabel-detail-bersarang animasi-buka w-full text-left text-[13px]">
                                <thead>
                                  <tr className="text-xs uppercase text-[var(--dim)]">
                                    <th className="py-1 pr-2">Tanggal</th>
                                    <th className="min-w-[300px] py-1 pr-3">Barang</th>
                                    <th className="py-1 pr-2">Pemohon</th>
                                    <th className="py-1 pr-2 text-right">Jumlah</th>
                                    <th className="py-1 pr-2">Satuan</th>
                                    {!isWakil && <th className="py-1 pr-2 text-right">Harga Satuan</th>}
                                    {!isWakil && <th className="py-1 pr-2 text-right">Total</th>}
                                    <th className="py-1 pr-2">Status</th>
                                    <th className="py-1 text-right">Aksi</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--border)]">
                                  {g.items.map((p) => (
                                    <tr key={p.id} className="hover:bg-[var(--surface)]">
                                      <td className="whitespace-nowrap py-2 pr-2 text-[var(--text)]">{tanggalID(p.tanggal)}</td>
                                      <td className="min-w-[300px] py-2 pr-3 align-top font-semibold text-[var(--text)]">{p.namaBarang}{!isWakil && (p.status === "MENUNGGU ANALISA" || p.status === "DIAJUKAN") && (<span className="mt-0.5 block text-xs font-semibold leading-relaxed text-[var(--dim)]">Sisa stok: {sisaStokItem(p)}{stokMenipis(p) ? `, minimum ${masterItem(p)?.stokMinimum ?? 0} — stok tinggal sedikit` : ""}{Number(p.jumlah ?? 0) > sisaStokItem(p) ? ` dari ${p.jumlah} diminta — stok tidak cukup` : ""}</span>)}{peringatanById.has(p.id) && (<span className="mt-2 block w-full rounded-xl border border-yellow-500/50 bg-yellow-500/10 px-3 py-2.5 text-left text-xs font-semibold leading-relaxed text-yellow-700 dark:text-yellow-300">⚠ {peringatanById.get(p.id)}</span>)}</td>
                                      <td className="whitespace-nowrap py-2 pr-2 text-[var(--text)]">{p.diajukanOleh ?? p.pemohon ?? "—"}</td>
                                      <td className="whitespace-nowrap py-2 pr-2 text-right text-[var(--text)]">{p.jumlah == null ? "—" : p.jumlah}</td>
                                      <td className="whitespace-nowrap py-2 pr-2 text-[var(--text)]">{p.satuan ?? "—"}</td>
                                      {!isWakil && <td className="whitespace-nowrap py-2 pr-2 text-right text-[var(--text)]">{p.hargaSatuan == null ? "—" : rupiah(p.hargaSatuan)}</td>}
                                      {!isWakil && <td className="whitespace-nowrap py-2 pr-2 text-right font-semibold text-[var(--text)]">{p.total == null ? "—" : rupiah(p.total)}</td>}
                                      <td className="whitespace-nowrap py-2 pr-2"><PillStatus status={p.status} permintaan />{p.pengadaanId != null && <span className="mt-0.5 block text-[11px] font-semibold text-[var(--dim)]">Pengadaan #{p.pengadaanId}</span>}</td>
                                      <td className="whitespace-nowrap py-2">
                                        <div className="flex items-center justify-end gap-1">
                                          {!isWakil && (p.status === "MENUNGGU ANALISA" || p.status === "DIAJUKAN") && (
                                            <>
                                              {bisaSetujui(p) && (
                                                <button type="button" disabled={ubahStatus.isPending} onClick={() => ubahStatus.mutate({ p, status: "DISETUJUI" })} title="Setujui (stok berkurang otomatis)" className="rounded-lg bg-green-700 px-2.5 py-2 text-xs font-bold text-white disabled:opacity-60">Setujui</button>
                                              )}
                                              {tampilTombolDiajukan(p) && (
                                                <button type="button" disabled={ubahStatus.isPending} onClick={() => ubahStatus.mutate({ p, status: "DIAJUKAN" })} title="Ajukan pengadaan — stok kosong/tidak cukup atau tinggal sedikit" className="rounded-lg bg-orange-700 px-2.5 py-2 text-xs font-bold text-white disabled:opacity-60">Diajukan</button>
                                              )}
                                              <button type="button" disabled={ubahStatus.isPending} onClick={() => ubahStatus.mutate({ p, status: "DITOLAK" })} title="Tolak" className="rounded-lg bg-red-600 px-2.5 py-2 text-xs font-bold text-white disabled:opacity-60">Tolak</button>
                                            </>
                                          )}
                                          {!isWakil && (
                                            <>
                                              <BtnEdit label={`Edit permintaan ${p.namaBarang}`} onClick={() => { setEditingId(p.id); setError(""); setForm({ tanggal: p.tanggal, divisi: p.divisi, pemohon: p.pemohon ?? "", status: p.status, items: [{ barangId: p.barangId, namaBarang: p.namaBarang, spesifikasi: p.spesifikasi ?? "", jumlah: p.jumlah == null ? "" : String(p.jumlah), satuan: p.satuan ?? "", hargaSatuan: p.hargaSatuan == null ? "" : String(p.hargaSatuan), simpanKeMaster: false, jenisBarang: "" }] }); }} />
                                              <BtnHapus label={`Hapus permintaan ${p.namaBarang}`} onClick={() => setHapusTarget(p)} />
                                            </>
                                          )}
                                        </div>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
        <BarPaginasi
          ringkasan={<>Menampilkan {tampilDari}–{tampilSampai} dari {grup.length} grup · Halaman {halamanAktif} dari {totalHalaman}</>}
          label="grup"
          halamanAktif={halamanAktif}
          totalHalaman={totalHalaman}
          perHalaman={perHalaman}
          onHalaman={setHalaman}
          onPerHalaman={(n) => { setPerHalaman(n); setHalaman(1); }}
        />
      </div>

      {hapusTarget && (
        <ModalHapusStok
          judul="Hapus Permintaan?"
          isi={<><strong className="text-[var(--text)]">{hapusTarget.namaBarang}</strong> ({hapusTarget.divisi}, {tanggalID(hapusTarget.tanggal)}) akan dihapus permanen. Bila permintaan ini sudah disetujui, baris KELUAR otomatisnya di Keluar Masuk Barang ikut terhapus dan sisa stok kembali bertambah.</>}
          pending={hapus.isPending}
          onYa={() => hapus.mutate(hapusTarget.id)}
          onBatal={() => setHapusTarget(null)}
        />
      )}
    </div>
  );
}

/* ---------------- Summary Bulanan & Mingguan ----------------
   DIHITUNG dari data permintaan yang DISETUJUI (bukan tabel statis) —
   sama seperti sheet 4/5 file Excel: total November 2026 harus
   Rp21.105.885. Pengadaan yang DISETUJUI ditampilkan terpisah di bawah
   (bukan dicampur ke total permintaan) supaya angkanya tetap bisa
   dicocokkan dengan Excel. */

function SummaryView({ mode, permintaan, pengadaan }: { mode: "bulanan" | "mingguan"; permintaan: Permintaan[]; pengadaan: Pengadaan[] }) {
  const bulanan = mode === "bulanan";
  const kunciPeriode = (iso: string) => (bulanan ? iso.slice(0, 7) : `${iso.slice(0, 4)}-W${String(mingguISO(iso)).padStart(2, "0")}`);
  const labelPeriode = (iso: string) => (bulanan ? `${NAMA_BULAN[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}` : `Minggu ${mingguISO(iso)} (${rentangMinggu(iso)})`);
  const [filterDivisi, setFilterDivisi] = useState("");
  const [filterPeriode, setFilterPeriode] = useState("");
  const [halaman, setHalaman] = useState(1);
  const [perHalaman, setPerHalaman] = useState(10);

  const disetujuiSemua = useMemo(() => permintaan.filter((p) => p.status === "DISETUJUI"), [permintaan]);
  const opsiPeriode = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of disetujuiSemua) {
      if (filterDivisi && p.divisi !== filterDivisi) continue;
      map.set(kunciPeriode(p.tanggal), labelPeriode(p.tanggal));
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [disetujuiSemua, filterDivisi, bulanan]);
  useEffect(() => {
    if (filterPeriode && !opsiPeriode.some(([k]) => k === filterPeriode)) setFilterPeriode("");
  }, [opsiPeriode, filterPeriode]);

  const disetujui = disetujuiSemua.filter((p) => (!filterDivisi || p.divisi === filterDivisi) && (!filterPeriode || kunciPeriode(p.tanggal) === filterPeriode));
  const grup = useMemo(() => {
    const map = new Map<string, { divisi: string; periode: string; periodeLabel: string; baris: number; total: number }>();
    for (const p of disetujui) {
      const k = `${p.divisi}|${kunciPeriode(p.tanggal)}`;
      const r = map.get(k) ?? { divisi: p.divisi, periode: kunciPeriode(p.tanggal), periodeLabel: labelPeriode(p.tanggal), baris: 0, total: 0 };
      r.baris += 1;
      r.total += p.total ?? 0;
      map.set(k, r);
    }
    return [...map.values()].sort((a, b) => b.periode.localeCompare(a.periode) || a.divisi.localeCompare(b.divisi));
  }, [disetujui, bulanan]);

  const pengadaanDisetujui = useMemo(
    () => pengadaan.filter((g) => g.status === "DISETUJUI" && (!filterDivisi || g.divisi === filterDivisi) && (!filterPeriode || kunciPeriode(g.tanggalPengajuan) === filterPeriode)),
    [pengadaan, filterDivisi, filterPeriode, bulanan],
  );
  const totalDisetujui = disetujui.reduce((s, p) => s + (p.total ?? 0), 0);
  const totalPengadaan = pengadaanDisetujui.reduce((s, g) => s + g.grandTotal, 0);

  useEffect(() => { setHalaman(1); }, [filterDivisi, filterPeriode]);
  const detail = useMemo(() => [...disetujui].sort((a, b) => b.tanggal.localeCompare(a.tanggal) || b.id - a.id), [disetujui]);
  const totalHalaman = Math.max(1, Math.ceil(detail.length / perHalaman));
  const halamanAktif = Math.min(halaman, totalHalaman);
  const detailHalaman = detail.slice((halamanAktif - 1) * perHalaman, halamanAktif * perHalaman);
  const tampilDari = detail.length === 0 ? 0 : (halamanAktif - 1) * perHalaman + 1;
  const tampilSampai = Math.min(halamanAktif * perHalaman, detail.length);

  async function ekspor() {
    /* Ekspor selalu semua periode + semua divisi (Zan, 17 Des 2026),
       bukan filter yang sedang tampil. */
    const detailSemua = [...disetujuiSemua].sort((a, b) => b.tanggal.localeCompare(a.tanggal) || b.id - a.id);
    const grupSemua = (() => {
      const map = new Map<string, { divisi: string; periode: string; periodeLabel: string; baris: number; total: number }>();
      for (const p of disetujuiSemua) {
        const k = `${p.divisi}|${kunciPeriode(p.tanggal)}`;
        const r = map.get(k) ?? { divisi: p.divisi, periode: kunciPeriode(p.tanggal), periodeLabel: labelPeriode(p.tanggal), baris: 0, total: 0 };
        r.baris += 1;
        r.total += p.total ?? 0;
        map.set(k, r);
      }
      return [...map.values()].sort((a, b) => b.periode.localeCompare(a.periode) || a.divisi.localeCompare(b.divisi));
    })();
    const totalSemua = disetujuiSemua.reduce((s, p) => s + (p.total ?? 0), 0);
    await eksporExcel({
      namaFile: `summary-${mode}-semua-periode-${tanggalFile()}.xlsx`,
      judul: `Summary Pengeluaran ${bulanan ? "Bulanan" : "Mingguan"} per Divisi — Sistem Manajemen GA`,
      subjudul: `PT Pintu Tiga Raharja · Semua periode · Semua divisi · Permintaan yang Disetujui · Diunduh ${tanggalFile()}`,
      namaSheet: bulanan ? "Summary Bulanan" : "Summary Mingguan",
      kolom: [
        { header: "Divisi", lebar: 14, kunci: "divisi" },
        { header: "Periode", lebar: 30, kunci: "periode" },
        { header: "Jumlah Baris", lebar: 13, kunci: "baris", tipe: "angka" },
        { header: "Total Biaya (Rp)", lebar: 18, kunci: "total", tipe: "rupiah" },
      ],
      baris: grupSemua.map((g) => ({ divisi: g.divisi, periode: g.periodeLabel, baris: g.baris, total: g.total })),
      total: { total: totalSemua },
      lembarKedua: {
        namaSheet: "Detail Disetujui",
        kolom: [
          { header: "Tanggal", lebar: 13, kunci: "tanggal", tipe: "tanggal" },
          { header: "Divisi", lebar: 12, kunci: "divisi" },
          { header: "Nama Pemohon", lebar: 18, kunci: "pemohon" },
          { header: "Nama Barang", lebar: 28, kunci: "namaBarang" },
          { header: "Jumlah", lebar: 9, kunci: "jumlah", tipe: "angka" },
          { header: "Satuan", lebar: 9, kunci: "satuan" },
          { header: "Harga Satuan (Rp)", lebar: 16, kunci: "hargaSatuan", tipe: "rupiah" },
          { header: "Total Biaya (Rp)", lebar: 16, kunci: "total", tipe: "rupiah" },
        ],
        baris: detailSemua.map((p) => ({ tanggal: p.tanggal, divisi: p.divisi, pemohon: p.pemohon, namaBarang: p.namaBarang, jumlah: p.jumlah, satuan: p.satuan, hargaSatuan: p.hargaSatuan, total: p.total })),
        total: { total: totalSemua },
      },
    });
  }

  return (
    <div className="space-y-4">
      <HeaderStok
        atas="Manajemen Stok"
        judul={`Summary Pengeluaran ${bulanan ? "Bulanan" : "Mingguan"} per Divisi`}
        deskripsi={bulanan
          ? "Total biaya permintaan yang disetujui tiap divisi per bulan — dihitung dari data permintaan, sama seperti Ringkasan Bulanan di file Excel."
          : "Total biaya permintaan yang disetujui tiap divisi per minggu (Senin–Minggu) — dihitung dari data permintaan, sama seperti Ringkasan Mingguan di file Excel."}
        aksi={
          <button onClick={() => void ekspor()} disabled={disetujuiSemua.length === 0} className="flex items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-bold text-white transition duration-200 ease-out hover:-translate-y-px hover:border-white/60 hover:bg-white/20 hover:shadow-lg active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:shadow-none">
            <FileSpreadsheet size={16} /> Ekspor Excel
          </button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KartuRingkasan icon={<Wallet size={20} />} label="Total Permintaan Disetujui" value={rupiah(totalDisetujui)} />
        <KartuRingkasan icon={<ShoppingCart size={20} />} label="Total Pengadaan Disetujui" value={rupiah(totalPengadaan)} />
        <KartuRingkasan icon={<HandCoins size={20} />} label="Total Pengeluaran" value={rupiah(totalDisetujui + totalPengadaan)} />
        <KartuRingkasan icon={<ClipboardList size={20} />} label="Baris Permintaan" value={String(disetujui.length)} />
      </div>

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Filter divisi summary" value={filterDivisi} onChange={(e) => setFilterDivisi(e.target.value)} className={`${inputCls} w-auto`}>
            <option value="">Semua Divisi</option>
            {DIVISI_STOK.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <select aria-label="Filter periode summary" value={filterPeriode} onChange={(e) => setFilterPeriode(e.target.value)} className={`${inputCls} w-auto`}>
            <option value="">Semua Periode</option>
            {opsiPeriode.map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
          {(filterDivisi || filterPeriode) && (
            <button type="button" onClick={() => { setFilterDivisi(""); setFilterPeriode(""); }} className={`flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-bold text-[var(--dim)] ${btnOutline}`}>
              <X size={15} /> Reset Filter
            </button>
          )}
        </div>

        {grup.length === 0 ? (
          <div className="py-14 text-center">
            <CalendarDays size={36} className="mx-auto text-[var(--dim)]" />
            <p className="mt-3 font-bold text-[var(--text)]">Belum ada permintaan yang disetujui</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--dim)]">Summary dihitung dari permintaan berstatus Disetujui. Setujui permintaan di menu Permintaan Divisi supaya muncul di sini.</p>
          </div>
        ) : (
          <>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                    <th className="py-2 pr-2">Divisi</th>
                    <th className="py-2 pr-2">Periode</th>
                    <th className="py-2 pr-2 text-right">Jumlah Baris</th>
                    <th className="py-2 text-right">Total Biaya</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {grup.map((g) => {
                    const aktif = filterDivisi === g.divisi && filterPeriode === g.periode;
                    return (
                      <tr
                        key={`${g.divisi}|${g.periode}`}
                        onClick={() => {
                          if (aktif) { setFilterDivisi(""); setFilterPeriode(""); }
                          else { setFilterDivisi(g.divisi); setFilterPeriode(g.periode); }
                        }}
                        title="Klik untuk memfilter periode & divisi ini"
                        className={`cursor-pointer hover:bg-[var(--surface2)] ${aktif ? "bg-[var(--surface2)]" : ""}`}
                      >
                        <td className="py-2.5 pr-2 font-bold text-[var(--text)]">{labelDivisiPengadaan(g.divisi)}</td>
                        <td className="min-w-[230px] whitespace-nowrap py-2.5 pr-3 text-[var(--text)]">{g.periodeLabel}</td>
                        <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{g.baris}</td>
                        <td className="whitespace-nowrap py-2.5 text-right font-bold text-[var(--text)]">{rupiah(g.total)}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-[var(--border)] font-bold text-[var(--text)]">
                    <td className="py-2.5 pr-2" colSpan={2}>Total</td>
                    <td className="whitespace-nowrap py-2.5 pr-2 text-right">{disetujui.length}</td>
                    <td className="whitespace-nowrap py-2.5 text-right">{rupiah(totalDisetujui)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <h3 className="mt-6 text-base font-extrabold text-[var(--text)]">Detail Permintaan yang Disetujui <span className="text-sm font-semibold text-[var(--dim)]">({detail.length} baris)</span></h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                    <th className="py-2 pr-2">Tanggal</th>
                    <th className="py-2 pr-2">Divisi</th>
                    <th className="py-2 pr-2">Pemohon</th>
                    <th className="py-2 pr-2">Nama Barang</th>
                    <th className="py-2 pr-2 text-right">Jumlah</th>
                    <th className="py-2 pr-2">Satuan</th>
                    <th className="py-2 text-right">Total Biaya</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {detailHalaman.map((p) => (
                    <tr key={p.id} className="hover:bg-[var(--surface2)]">
                      <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{tanggalID(p.tanggal)}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 font-semibold text-[var(--text)]">{p.divisi}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{p.diajukanOleh ?? p.pemohon ?? "—"}</td>
                      <td className="py-2.5 pr-2 text-[var(--text)]">{p.namaBarang}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{p.jumlah == null ? "—" : p.jumlah}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{p.satuan ?? "—"}</td>
                      <td className="whitespace-nowrap py-2.5 text-right font-semibold text-[var(--text)]">{p.total == null ? "—" : rupiah(p.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <BarPaginasi
              ringkasan={<>Menampilkan {tampilDari}–{tampilSampai} dari {detail.length} baris · Halaman {halamanAktif} dari {totalHalaman}</>}
              label="detail permintaan"
              halamanAktif={halamanAktif}
              totalHalaman={totalHalaman}
              perHalaman={perHalaman}
              onHalaman={setHalaman}
              onPerHalaman={(n) => { setPerHalaman(n); setHalaman(1); }}
            />
          </>
        )}
      </div>

      {pengadaanDisetujui.length > 0 && (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5" aria-label="Pengadaan yang disetujui">
          <div className="flex items-center gap-2">
            <span className="text-[var(--accent)]"><ShoppingCart size={18} /></span>
            <h2 className="text-lg font-extrabold text-[var(--text)]">Pengadaan yang Disetujui</h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">Pengadaan berstatus Disetujui pada filter yang sama — dihitung terpisah supaya total permintaan tetap cocok dengan file Excel.</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                  <th className="py-2 pr-2">Tanggal</th>
                  <th className="py-2 pr-2">Periode</th>
                  <th className="py-2 pr-2">Divisi</th>
                  <th className="py-2 pr-2">Pemohon</th>
                  <th className="py-2 pr-2 text-right">Item</th>
                  <th className="py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {pengadaanDisetujui.map((g) => (
                  <tr key={g.id} className="hover:bg-[var(--surface2)]">
                    <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{tanggalID(g.tanggalPengajuan)}</td>
                    <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{g.periodeKebutuhan}</td>
                    <td className="whitespace-nowrap py-2.5 pr-2 font-semibold text-[var(--text)]">{labelDivisiPengadaan(g.divisi)}</td>
                    <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{g.pemohon}</td>
                    <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{g.items.length}</td>
                    <td className="whitespace-nowrap py-2.5 text-right font-bold text-[var(--text)]">{rupiah(g.grandTotal)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-[var(--border)] font-bold text-[var(--text)]">
                  <td className="py-2.5 pr-2" colSpan={5}>Total Pengadaan Disetujui</td>
                  <td className="whitespace-nowrap py-2.5 text-right">{rupiah(totalPengadaan)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function SummaryBulananView({ permintaan, pengadaan }: { permintaan: Permintaan[]; pengadaan: Pengadaan[] }) {
  return <SummaryView mode="bulanan" permintaan={permintaan} pengadaan={pengadaan} />;
}

function SummaryMingguanView({ permintaan, pengadaan }: { permintaan: Permintaan[]; pengadaan: Pengadaan[] }) {
  return <SummaryView mode="mingguan" permintaan={permintaan} pengadaan={pengadaan} />;
}

/* ---------------- Pengadaan Barang ----------------
   Alur (Zan, 10 Des 2026 22:41 WIB; disederhanakan jadi 2 langkah,
   Zan 11 Des 2026 11:16 WIB — langkah pemeriksaan dihapus): input
   biasa lewat form CRUD — satu pengajuan berisi header (Tanggal
   Pengajuan, Periode Kebutuhan, Divisi, Pemohon) + daftar item.
   Status: DIAJUKAN -> DISETUJUI (Manager/Finance), atau DITOLAK.
   Saat mau mengajukan, form bisa DICETAK (tombol "Cetak Form
   Pengajuan") meniru layout sheet 6 "Form Belanja ATK": kop, tabel
   item + total (PPN dihapus Zan, 11 Des 2026 — total = subtotal
   saja), dan blok tanda tangan 2 kolom. Form cetak dihasilkan dari
   data yang sudah diinput (bukan diketik ulang). */

interface PengadaanItemForm {
  namaBarang: string;
  barangId: number | null;
  simpanKeMaster: boolean;
  jenisBarang: string;
  merkSpesifikasi: string;
  satuan: string;
  qty: string;
  hargaSatuan: string;
  keterangan: string;
}
interface PengadaanFormState {
  tanggalPengajuan: string;
  periodeKebutuhan: string;
  divisi: string;
  pemohon: string;
  keterangan: string;
  items: PengadaanItemForm[];
}

const ITEM_PENGADAAN_KOSONG: PengadaanItemForm = { namaBarang: "", barangId: null, simpanKeMaster: false, jenisBarang: "", merkSpesifikasi: "", satuan: "Pcs", qty: "", hargaSatuan: "", keterangan: "" };

/* Form cetak A4 (hanya tampil saat print — lihat CSS @media print di
   theme.css). Meniru sheet 6 "Form Belanja ATK" di file Excel. */
function FormCetakPengadaan({ pengadaan }: { pengadaan: Pengadaan }) {
  /* Warna seperti Excel "FORMULIR PENGAJUAN & BELANJA ATK" (Zan, 11 Des
     2026): judul + header tabel navy #1F3864 teks putih, isian info +
     baris total biru muda. Judul form diganti "FORMULIR PENGADAAN
     BARANG" (Zan, 11 Des 2026 16:15 WIB) + margin atas normal supaya
     tidak mepet ke tepi kertas. printColorAdjust supaya warna ikut
     tercetak (aturan yang sama juga ada di theme.css @media print).
     Format tetap form aplikasi: 1 baris TOTAL (= subtotal, tanpa PPN),
     2 kolom tanda tangan. */
  return (
    <div className="area-cetak hidden bg-white text-neutral-900 print:block" aria-hidden style={{ printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}>
      <div className="mx-auto max-w-[180mm] px-2 pb-2 pt-6 text-[12px] leading-relaxed">
        <h1 className="bg-[#1F3864] py-2 text-center text-[16px] font-extrabold tracking-wide text-white">FORMULIR PENGADAAN BARANG</h1>
        {/* Kolom kanan lebih lebar + nilai kop nowrap: periode panjang
            ("Minggu 50 (7 Des–13 Des 2026)") tampil satu baris utuh,
            tidak membungkus seperti laporan Zan 13 Des 2026 21:12 WIB. */}
        <div className="mt-4 grid grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-x-6 gap-y-1 border-b-2 border-neutral-900 pb-3">
          <p className="min-w-0"><span className="inline-block w-[7.5rem] font-semibold">Tanggal Pengajuan</span>: <span className="whitespace-nowrap bg-[#D9E1F2] px-1">{tanggalID(pengadaan.tanggalPengajuan)}</span></p>
          <p className="min-w-0"><span className="inline-block w-[7.5rem] font-semibold">Periode Kebutuhan</span>: <span className="whitespace-nowrap bg-[#D9E1F2] px-1">{pengadaan.periodeKebutuhan}</span></p>
          <p className="min-w-0"><span className="inline-block w-[7.5rem] font-semibold">Divisi / Departemen</span>: <span className="whitespace-nowrap bg-[#D9E1F2] px-1">{labelDivisiPengadaan(pengadaan.divisi)}</span></p>
          <p className="min-w-0"><span className="inline-block w-[7.5rem] font-semibold">Nama Pemohon</span>: <span className="whitespace-nowrap bg-[#D9E1F2] px-1">{pengadaan.pemohon}</span></p>
        </div>
        <table className="mt-3 w-full border-collapse text-[12px]">
          {/* Lebar kolom tetap (table-layout fixed di theme.css) supaya
              header/nama yang membungkus tidak menggeser kolom lain. */}
          <colgroup>
            <col style={{ width: "6%" }} />
            <col style={{ width: "24%" }} />
            <col style={{ width: "15%" }} />
            <col style={{ width: "9%" }} />
            <col style={{ width: "7%" }} />
            <col style={{ width: "13%" }} />
            <col style={{ width: "13%" }} />
            <col style={{ width: "13%" }} />
          </colgroup>
          <thead>
            <tr className="bg-[#1F3864] text-white">
              <th className="border border-neutral-900 px-2 py-1">No</th>
              <th className="border border-neutral-900 px-2 py-1">Nama Barang</th>
              <th className="border border-neutral-900 px-2 py-1">Merk / Spesifikasi</th>
              <th className="border border-neutral-900 px-2 py-1">Satuan</th>
              <th className="border border-neutral-900 px-2 py-1">Qty</th>
              <th className="border border-neutral-900 px-2 py-1">Harga Satuan</th>
              <th className="border border-neutral-900 px-2 py-1">Total Harga</th>
              <th className="border border-neutral-900 px-2 py-1">Keterangan / Urgensi</th>
            </tr>
          </thead>
          <tbody>
            {pengadaan.items.map((it, i) => (
              <tr key={it.id}>
                <td className="border border-neutral-900 px-2 py-1 text-center">{i + 1}</td>
                <td className="border border-neutral-900 px-2 py-1">{it.namaBarang}</td>
                <td className="border border-neutral-900 px-2 py-1">{it.merkSpesifikasi ?? "—"}</td>
                <td className="border border-neutral-900 px-2 py-1 text-center">{it.satuan ?? "—"}</td>
                <td className="border border-neutral-900 px-2 py-1 text-right">{it.qty}</td>
                <td className="border border-neutral-900 px-2 py-1 text-right">{it.hargaSatuan == null ? "—" : rupiah(it.hargaSatuan)}</td>
                <td className="border border-neutral-900 px-2 py-1 text-right">{it.hargaSatuan == null ? "—" : rupiah(it.qty * it.hargaSatuan)}</td>
                <td className="border border-neutral-900 px-2 py-1">{it.keterangan ?? "—"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-[#BDD7EE]">
              <td colSpan={6} className="border border-neutral-900 px-2 py-1 text-right font-extrabold">TOTAL</td>
              <td className="border border-neutral-900 px-2 py-1 text-right font-extrabold">{rupiah(pengadaan.grandTotal)}</td>
              <td className="border border-neutral-900" />
            </tr>
          </tfoot>
        </table>
        <div className="mt-10 grid grid-cols-2 gap-6 text-center">
          <div>
            <p className="text-center">Diajukan oleh,</p>
            <div className="h-16" />
            <div className="flex justify-center">
              <p className="w-56 max-w-full border-t border-neutral-900 px-3 pt-1 text-center font-semibold">( {pengadaan.pemohon} )</p>
            </div>
            <p className="text-center">GA</p>
          </div>
          <div>
            <p className="text-center">Disetujui oleh,</p>
            <div className="h-16" />
            <div className="flex justify-center">
              <p className="w-56 max-w-full border-t border-neutral-900 px-3 pt-1 text-center font-semibold">( ……………………… )</p>
            </div>
            <p className="text-center">Manager / Finance</p>
          </div>
        </div>
        <p className="mt-8 text-center text-[10px] text-neutral-500">Dicetak dari Sistem Manajemen GA — PT Pintu Tiga Raharja · {tanggalID(new Date().toISOString().slice(0, 10))}</p>
      </div>
    </div>
  );
}

/* Foto dari kamera HP bisa 3–8 MB: kecilkan dulu ke sisi terpanjang
   1600 px (JPEG 0.85) sebelum diunggah — cukup terbaca untuk form TTD
   maupun foto aset, dan satu request tetap jauh di bawah batas body
   Vercel 4.5 MB. */
async function kompresFoto(file: File): Promise<{ dataBase64: string; mimeType: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error("File foto tidak bisa dibaca"));
      im.src = url;
    });
    const skala = Math.min(1, 1600 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * skala));
    canvas.height = Math.max(1, Math.round(img.height * skala));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Gagal memproses foto");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    const dataBase64 = dataUrl.split(",")[1] ?? "";
    if (!dataBase64) throw new Error("Gagal memproses foto");
    return { dataBase64, mimeType: "image/jpeg" };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function PengadaanView({ pengadaan, barang, permintaan, namaHrga, notify }: { pengadaan: Pengadaan[]; barang: StokBarang[]; permintaan: Permintaan[]; namaHrga: string; notify: (m: string) => void }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterDivisi, setFilterDivisi] = useState("");
  const [panelFilterTerbuka, setPanelFilterTerbuka] = useState(false);
  const [urut, setUrut] = useState<Urutan>({ kunci: "tanggalPengajuan", arah: "turun" });
  const [halaman, setHalaman] = useState(1);
  const [perHalaman, setPerHalaman] = useState(10);
  const [form, setForm] = useState<PengadaanFormState | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [hapusTarget, setHapusTarget] = useState<Pengadaan | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [cetak, setCetak] = useState<Pengadaan | null>(null);
  const [unggahFoto, setUnggahFoto] = useState(false);
  const [errorFoto, setErrorFoto] = useState("");
  const [confirmHapusFotoTtd, setConfirmHapusFotoTtd] = useState(false);
  /* Modal Barang Diterima (Zan, 17 Des 2026): qty per item default
     sisa belum diterima; kunci idempoten dibuat sekali saat modal
     dibuka supaya dobel klik/retry tidak menggandakan stok. */
  const [terimaTerbuka, setTerimaTerbuka] = useState(false);
  const [terimaTanggal, setTerimaTanggal] = useState("");
  const [terimaCatatan, setTerimaCatatan] = useState("");
  const [terimaQty, setTerimaQty] = useState<Record<number, string>>({});
  const [terimaKunci, setTerimaKunci] = useState("");
  const [terimaError, setTerimaError] = useState("");
  /* Gabung Permintaan ke Pengadaan (Zan, 11 Des 2026): pilih minggu +
     centang permintaan, barang yang sama qty-nya dijumlah jadi satu
     pengadaan baru. */
  const [gabungTerbuka, setGabungTerbuka] = useState(false);
  const [mingguGabung, setMingguGabung] = useState(() => seninMinggu(new Date().toISOString().slice(0, 10)));
  const [gabungTerpilih, setGabungTerpilih] = useState<Set<number>>(new Set());
  const [gabungPeriode, setGabungPeriode] = useState("");
  const [gabungDivisi, setGabungDivisi] = useState("GA");
  const [gabungPemohon, setGabungPemohon] = useState("");
  const [gabungError, setGabungError] = useState("");

  /* Item Diajukan (acc, stok kosong) adalah yang masuk gabungan
     pengadaan (Zan, 14 Des 2026) — tampilkan paling atas di modal,
     disusul Disetujui, lalu status lain yang tidak bisa dipilih. */
  const permintaanMinggu = useMemo(() => {
    const urut = (p: Permintaan) => (p.status === "DIAJUKAN" ? 0 : p.status === "DISETUJUI" ? 1 : 2);
    return [...permintaanDalamMinggu(permintaan, mingguGabung)].sort((a, b) => urut(a) - urut(b) || a.tanggal.localeCompare(b.tanggal) || a.id - b.id);
  }, [permintaan, mingguGabung]);
  const gabungDipilih = useMemo(() => permintaanMinggu.filter((p) => gabungTerpilih.has(p.id)), [permintaanMinggu, gabungTerpilih]);
  const gabungPratinjau = useMemo(() => gabungPratinjauPermintaan(gabungDipilih, barang), [gabungDipilih, barang]);

  /* Buka modal gabung: minggu berjalan, item Diajukan (acc, stok
     kosong) langsung tercentang — itu yang masuk gabungan pengadaan
     (Zan, 14 Des 2026). Disetujui bisa dicentang manual; Menunggu
     Analisa belum boleh digabung. */
  function bukaGabung() {
    const senin = seninMinggu(new Date().toISOString().slice(0, 10));
    const layak = permintaanDalamMinggu(permintaan, senin).filter((p) => p.status === "DIAJUKAN");
    setMingguGabung(senin);
    setGabungTerpilih(new Set(layak.map((p) => p.id)));
    setGabungPeriode(labelMinggu(senin));
    setGabungDivisi("GA");
    setGabungPemohon(namaHrga);
    setGabungError("");
    setGabungTerbuka(true);
  }
  /* Ganti minggu di dalam modal (tanggal apa pun dijepit ke Senin awal
     minggu): centang ulang yang layak minggu itu. */
  function aturMingguGabung(tanggal: string) {
    if (!tanggal) return;
    const senin = seninMinggu(tanggal);
    const layak = permintaanDalamMinggu(permintaan, senin).filter((p) => p.status === "DIAJUKAN");
    setMingguGabung(senin);
    setGabungTerpilih(new Set(layak.map((p) => p.id)));
    setGabungPeriode(labelMinggu(senin));
  }
  function toggleGabung(id: number) {
    setGabungTerpilih((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const gabung = useMutation({
    mutationFn: async () => {
      if (!gabungPeriode.trim()) throw new Error("Periode kebutuhan wajib diisi");
      if (!gabungDivisi.trim()) throw new Error("Divisi wajib diisi");
      if (!gabungPemohon.trim()) throw new Error("Nama pemohon wajib diisi");
      const res = await api.gabungPermintaanKePengadaan({
        token: sesiToken(),
        permintaanIds: [...gabungTerpilih],
        tanggalPengajuan: new Date().toISOString().slice(0, 10),
        periodeKebutuhan: gabungPeriode.trim(),
        divisi: gabungDivisi.trim(),
        pemohon: gabungPemohon.trim(),
      });
      return res as { id: number; jumlahPermintaan: number; jumlahItem: number };
    },
    onMutate: () => {
      const idSementara = -Date.now();
      const sebelumnya = queryClient.getQueryData<Data>(["data", sesiEpoch()]);
      const subtotal = gabungPratinjau.reduce((s, it) => s + it.qty * (it.hargaSatuan ?? 0), 0);
      const baris: Pengadaan = {
        id: idSementara,
        tanggalPengajuan: new Date().toISOString().slice(0, 10),
        periodeKebutuhan: gabungPeriode.trim(),
        divisi: gabungDivisi.trim(),
        pemohon: gabungPemohon.trim(),
        status: "DIAJUKAN",
        keterangan: `Gabungan ${gabungTerpilih.size} permintaan divisi`,
        items: gabungPratinjau.map((it, i) => ({ id: idSementara - i - 1, barangId: it.barangId ?? null, namaBarang: it.namaBarang, merkSpesifikasi: null, satuan: it.satuan ?? null, qty: it.qty, qtyDiterima: 0, sisaBelumDiterima: it.qty, hargaSatuan: it.hargaSatuan ?? null, keterangan: null })),
        subtotal,
        grandTotal: subtotal,
        fotoTtdUrl: null,
        verifikasiFoto: null,
        alasanVerifikasi: null,
        statusPenerimaan: "BELUM_DITERIMA",
        penerimaan: [],
      };
      queryClient.setQueryData<Data>(["data", sesiEpoch()], (lama) => (lama ? optimisPengadaan(lama, { jenis: "gabung", baris, permintaanIds: [...gabungTerpilih] }) : lama));
      return { sebelumnya, idSementara };
    },
    onSuccess: (res, _v, ctx) => {
      if (ctx?.idSementara != null) {
        queryClient.setQueryData<Data>(["data", sesiEpoch()], (lama) => (lama ? optimisPengadaan(lama, { jenis: "gantiId", lama: ctx.idSementara, baru: res.id }) : lama));
      }
      notify(`Pengadaan gabungan dibuat dari ${res.jumlahPermintaan} permintaan (${res.jumlahItem} item) — silakan tinjau & tambah item bila perlu`);
      setGabungTerbuka(false);
      setGabungError("");
      setDetailId(res.id);
    },
    onError: (e, _v, ctx) => {
      if (ctx?.sebelumnya) queryClient.setQueryData(["data", sesiEpoch()], ctx.sebelumnya);
      setGabungError(e instanceof Error ? e.message : "Gagal menggabungkan permintaan");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
    },
  });

  /* Cetak: setelah form cetak ter-render, buka dialog print browser.
     afterprint menutup kembali form cetak. Di beberapa browser dialog
     print tidak selalu memicu afterprint (mis. ditutup paksa) — event
     focus saat kembali ke halaman dipakai sebagai cadangan supaya state
     cetak tidak nyangkut dan tombol "Kembali ke Daftar" tetap bisa
     ditekan (Zan, 11 Des 2026). */
  useEffect(() => {
    if (!cetak) return;
    const selesai = () => setCetak(null);
    const t = setTimeout(() => {
      window.addEventListener("focus", selesai);
      window.print();
    }, 150);
    window.addEventListener("afterprint", selesai);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", selesai); window.removeEventListener("focus", selesai); };
  }, [cetak]);

  const q = search.trim().toLowerCase();
  const dasar = pengadaan.filter((g) => {
    if (q && ![g.pemohon, g.divisi, labelDivisiPengadaan(g.divisi), g.periodeKebutuhan, ...g.items.map((i) => i.namaBarang)].join(" ").toLowerCase().includes(q)) return false;
    if (filterStatus && g.status !== filterStatus) return false;
    if (filterDivisi && g.divisi !== filterDivisi) return false;
    return true;
  });
  const jumlahFilterAktif = (filterStatus ? 1 : 0) + (filterDivisi ? 1 : 0);
  const tampil = useMemo(() => urutkan(dasar, urut.kunci, urut.arah, (g, k) => {
    if (k === "grandTotal") return g.grandTotal;
    if (k === "subtotal") return g.subtotal;
    if (k === "jmlItem") return g.items.length;
    return (g as unknown as Record<string, string | number | null>)[k] ?? null;
  }), [dasar, urut]);

  useEffect(() => { setHalaman(1); }, [search, filterStatus, filterDivisi]);
  const totalHalaman = Math.max(1, Math.ceil(tampil.length / perHalaman));
  const halamanAktif = Math.min(halaman, totalHalaman);
  const tampilHalaman = tampil.slice((halamanAktif - 1) * perHalaman, halamanAktif * perHalaman);
  const tampilDari = tampil.length === 0 ? 0 : (halamanAktif - 1) * perHalaman + 1;
  const tampilSampai = Math.min(halamanAktif * perHalaman, tampil.length);

  const jmlDiajukan = dasar.filter((g) => g.status === "DIAJUKAN").length;
  const totalDisetujui = dasar.filter((g) => g.status === "DISETUJUI").reduce((s, g) => s + g.grandTotal, 0);
  const detail = detailId == null ? null : pengadaan.find((g) => g.id === detailId) ?? null;

  const set = (k: keyof Omit<PengadaanFormState, "items">) => (v: string) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const setItem = (i: number, k: keyof PengadaanItemForm, v: string) => setForm((f) => (f ? { ...f, items: f.items.map((it, j) => (j === i ? { ...it, [k]: v } : it)) } : f));
  const tambahItem = () => setForm((f) => (f ? { ...f, items: [...f.items, { ...ITEM_PENGADAAN_KOSONG }] } : f));
  const hapusItem = (i: number) => setForm((f) => (f ? { ...f, items: f.items.filter((_, j) => j !== i) } : f));
  function pilihBarangItem(i: number, nama: string) {
    /* Ketik nama yang cocok persis dengan katalog -> tautkan barangId-nya
       (satuan + harga ikut terisi). Ketik nama lain -> lepas tautan
       (item jadi manual). */
    const b = barang.find((x) => x.namaBarang.toLowerCase() === nama.trim().toLowerCase());
    setForm((f) => {
      if (!f) return f;
      return { ...f, items: f.items.map((it, j) => (j === i ? { ...it, namaBarang: nama, barangId: b?.id ?? null, satuan: b?.satuan ?? it.satuan, hargaSatuan: b?.hargaSatuan == null ? it.hargaSatuan : String(b.hargaSatuan) } : it)) };
    });
  }

  /* Tambah baris dari picker katalog. Duplikat ditolak dengan pesan jelas
     (Zan, 11 Des 2026): ubah qty baris yang sudah ada, bukan tambah lagi. */
  function tambahDariPicker(b: StokBarang) {
    if (!form) return;
    if (form.items.some((it) => it.barangId === b.id)) {
      setError(`"${b.namaBarang}" sudah ada di daftar — ubah qty-nya saja.`);
      return;
    }
    setError("");
    setForm({
      ...form,
      items: [
        ...form.items.filter((it) => it.namaBarang.trim() !== ""),
        { ...ITEM_PENGADAAN_KOSONG, barangId: b.id, namaBarang: b.namaBarang, satuan: b.satuan ?? "Pcs", hargaSatuan: b.hargaSatuan == null ? "" : String(b.hargaSatuan), qty: "1" },
      ],
    });
  }

  /* Ubah field item yang bukan string (barangId / simpanKeMaster / jenisBarang). */
  const setItemField = (i: number, patch: Partial<PengadaanItemForm>) => setForm((f) => (f ? { ...f, items: f.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) } : f));

  const simpan = useMutation({
    mutationFn: async () => {
      if (!form) return;
      const items = form.items
        .filter((it) => it.namaBarang.trim() !== "")
        .map((it) => ({
          namaBarang: it.namaBarang.trim(),
          barangId: it.barangId ?? null,
          simpanKeMaster: it.simpanKeMaster || undefined,
          jenisBarang: it.jenisBarang || undefined,
          merkSpesifikasi: it.merkSpesifikasi.trim() || undefined,
          satuan: it.satuan.trim() || undefined,
          qty: Number(it.qty),
          hargaSatuan: it.hargaSatuan === "" ? null : Number(it.hargaSatuan),
          keterangan: it.keterangan.trim() || undefined,
        }));
      if (items.length === 0) throw new Error("Minimal satu item barang");
      if (items.some((it) => !(it.qty > 0))) throw new Error("Qty tiap item harus lebih dari 0");
      if (items.some((it) => it.simpanKeMaster && !it.jenisBarang)) throw new Error("Pilih jenis barang untuk item yang disimpan ke master");
      const idsTerpilih = items.map((it) => it.barangId).filter((x): x is number => x != null);
      if (new Set(idsTerpilih).size !== idsTerpilih.length) throw new Error("Ada barang yang dipilih dua kali — hapus salah satunya, lalu ubah qty-nya.");
      const base = {
        tanggalPengajuan: form.tanggalPengajuan,
        periodeKebutuhan: form.periodeKebutuhan.trim(),
        divisi: form.divisi.trim(),
        pemohon: form.pemohon.trim(),
        keterangan: form.keterangan.trim() || undefined,
        items,
      };
      if (editingId != null) await api.updatePengadaan({ token: sesiToken(), id: editingId, ...base });
      else await api.createPengadaan({ token: sesiToken(), ...base });
    },
    onMutate: () => {
      if (!form) return { sebelumnya: undefined as Data | undefined };
      const sebelumnya = queryClient.getQueryData<Data>(["data", sesiEpoch()]);
      const items: PengadaanItem[] = form.items
        .filter((it) => it.namaBarang.trim() !== "")
        .map((it, i) => ({ id: -Date.now() - i, barangId: it.barangId ?? null, namaBarang: it.namaBarang.trim(), merkSpesifikasi: it.merkSpesifikasi.trim() || null, satuan: it.satuan.trim() || null, qty: Number(it.qty) || 0, qtyDiterima: 0, sisaBelumDiterima: Number(it.qty) || 0, hargaSatuan: it.hargaSatuan === "" ? null : Number(it.hargaSatuan), keterangan: it.keterangan.trim() || null }));
      const subtotal = items.reduce((s, it) => s + it.qty * (it.hargaSatuan ?? 0), 0);
      if (editingId != null) {
        queryClient.setQueryData<Data>(["data", sesiEpoch()], (lama) => (lama ? optimisPengadaan(lama, { jenis: "ubah", id: editingId, patch: { tanggalPengajuan: form.tanggalPengajuan, periodeKebutuhan: form.periodeKebutuhan.trim(), divisi: form.divisi.trim(), pemohon: form.pemohon.trim(), keterangan: form.keterangan.trim() || null, items, subtotal, grandTotal: subtotal } }) : lama));
      } else {
        const baris: Pengadaan = { id: -Date.now(), tanggalPengajuan: form.tanggalPengajuan, periodeKebutuhan: form.periodeKebutuhan.trim(), divisi: form.divisi.trim(), pemohon: form.pemohon.trim(), status: "DIAJUKAN", keterangan: form.keterangan.trim() || null, items, subtotal, grandTotal: subtotal, fotoTtdUrl: null, verifikasiFoto: null, alasanVerifikasi: null, statusPenerimaan: "BELUM_DITERIMA", penerimaan: [] };
        queryClient.setQueryData<Data>(["data", sesiEpoch()], (lama) => (lama ? optimisPengadaan(lama, { jenis: "tambah", baris }) : lama));
      }
      return { sebelumnya };
    },
    onSuccess: () => {
      notify(editingId != null ? "Pengadaan berhasil diubah" : "Pengadaan berhasil diajukan");
      setForm(null);
      setEditingId(null);
      setError("");
    },
    onError: (e, _v, ctx) => {
      if (ctx?.sebelumnya) queryClient.setQueryData(["data", sesiEpoch()], ctx.sebelumnya);
      setError(e instanceof Error ? e.message : "Gagal menyimpan pengadaan");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
    },
  });

  /* DISETUJUI tidak bisa diubah manual: hanya foto form bertanda tangan
     yang lolos validasi server yang menyetujui (Zan, 11 Des 2026). */
  const ubahStatus = useMutation({
    mutationFn: ({ id, status }: { id: number; status: "DIAJUKAN" | "DITOLAK" }) =>
      api.updateStatusPengadaan({ token: sesiToken(), id, status }),
    onMutate: (v: { id: number; status: "DIAJUKAN" | "DITOLAK" }) => {
      const sebelumnya = queryClient.getQueryData<Data>(["data", sesiEpoch()]);
      queryClient.setQueryData<Data>(["data", sesiEpoch()], (lama) => (lama ? optimisPengadaan(lama, { jenis: "ubah", id: v.id, patch: { status: v.status } }) : lama));
      return { sebelumnya };
    },
    onSuccess: () => {
      notify("Pengadaan ditolak");
    },
    onError: (e, _v, ctx) => {
      if (ctx?.sebelumnya) queryClient.setQueryData(["data", sesiEpoch()], ctx.sebelumnya);
      notify(e instanceof Error ? e.message : "Gagal mengubah status");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
    },
  });

  const uploadFotoTtd = useMutation({
    mutationFn: (args: { id: number; foto: { dataBase64: string; mimeType: string } }) =>
      api.uploadFotoTtdPengadaan({ token: sesiToken(), ...args }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
      if (res.verifikasiFoto === "VALID") notify("Foto terverifikasi — pengajuan disetujui Manager/Finance");
      else if (res.verifikasiFoto === "TIDAK_VALID") notify(res.alasanVerifikasi || "Foto tidak valid");
      else notify("Foto tersimpan — menunggu verifikasi");
    },
    onError: (e) => setErrorFoto(e instanceof Error ? e.message : "Gagal mengunggah foto"),
    onSettled: () => setUnggahFoto(false),
  });

  const hapusFotoTtd = useMutation({
    mutationFn: (id: number) => api.hapusFotoTtdPengadaan({ token: sesiToken(), id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
      setConfirmHapusFotoTtd(false);
      notify("Foto form dihapus — status pengajuan tidak berubah");
    },
    onError: (e) => setErrorFoto(e instanceof Error ? e.message : "Gagal menghapus foto"),
  });

  const terimaBarang = useMutation({
    mutationFn: async () => {
      if (!detail) throw new Error("Pengajuan tidak ditemukan");
      const items = detail.items.map((it) => ({
        pengadaanItemId: it.id,
        qtyDiterima: Number(terimaQty[it.id] ?? 0) || 0,
      }));
      if (items.every((it) => it.qtyDiterima <= 0)) throw new Error("Isi qty diterima minimal satu item");
      const apiTerima = api as unknown as {
        terimaBarangPengadaan: (args: Record<string, unknown>) => Promise<{ ok: boolean; duplikat: boolean; statusPenerimaan: StatusPenerimaan }>;
      };
      return apiTerima.terimaBarangPengadaan({
        token: sesiToken(),
        id: detail.id,
        tanggalTerima: terimaTanggal,
        catatan: terimaCatatan.trim() || undefined,
        kunciIdempoten: terimaKunci,
        items,
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
      setTerimaTerbuka(false);
      setTerimaError("");
      notify(res.duplikat
        ? "Penerimaan ini sudah tercatat sebelumnya — stok tidak digandakan"
        : res.statusPenerimaan === "LENGKAP"
          ? "Barang diterima lengkap — stok gudang sudah bertambah"
          : "Penerimaan sebagian tercatat — stok gudang sudah bertambah");
    },
    onError: (e) => setTerimaError(e instanceof Error ? e.message : "Gagal mencatat penerimaan"),
  });

  function bukaTerima() {
    if (!detail) return;
    setTerimaTanggal(new Date().toISOString().slice(0, 10));
    setTerimaCatatan("");
    setTerimaQty(Object.fromEntries(detail.items.map((it) => [it.id, String(it.sisaBelumDiterima)])));
    setTerimaKunci(typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `terima-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
    setTerimaError("");
    setTerimaTerbuka(true);
  }

  async function pilihFotoTtd(file: File | undefined) {
    if (!file || !detail) return;
    setErrorFoto("");
    setUnggahFoto(true);
    try {
      const foto = await kompresFoto(file);
      uploadFotoTtd.mutate({ id: detail.id, foto });
    } catch (e) {
      setUnggahFoto(false);
      setErrorFoto(e instanceof Error ? e.message : "Gagal mengunggah foto");
    }
  }

  const hapus = useMutation({
    mutationFn: (id: number) => api.deletePengadaan({ token: sesiToken(), id }),
    onMutate: (id: number) => {
      const sebelumnya = queryClient.getQueryData<Data>(["data", sesiEpoch()]);
      queryClient.setQueryData<Data>(["data", sesiEpoch()], (lama) => (lama ? optimisPengadaan(lama, { jenis: "hapus", id }) : lama));
      return { sebelumnya };
    },
    onSuccess: () => {
      notify("Pengadaan dihapus");
      setHapusTarget(null);
      setDetailId(null);
    },
    onError: (e, _v, ctx) => {
      if (ctx?.sebelumnya) queryClient.setQueryData(["data", sesiEpoch()], ctx.sebelumnya);
      notify(e instanceof Error ? e.message : "Gagal menghapus pengadaan");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setError("");
    if (!form.tanggalPengajuan) return setError("Tanggal pengajuan wajib diisi");
    if (!form.periodeKebutuhan.trim()) return setError("Periode kebutuhan wajib diisi");
    if (!form.divisi.trim()) return setError("Divisi wajib diisi");
    if (!form.pemohon.trim()) return setError("Nama pemohon wajib diisi");
    simpan.mutate();
  }

  async function ekspor() {
    const semuaPengadaan = [...pengadaan].sort((a, b) => b.tanggalPengajuan.localeCompare(a.tanggalPengajuan) || b.id - a.id);
    const barisFlat: Array<Record<string, string | number | null | undefined>> = [];
    semuaPengadaan.forEach((g, gi) => {
      g.items.forEach((it, ii) => {
        barisFlat.push({
          tanggalPengajuan: g.tanggalPengajuan, periode: g.periodeKebutuhan, divisi: labelDivisiPengadaan(g.divisi),
          pemohon: g.pemohon, no: ii + 1, namaBarang: it.namaBarang, merk: it.merkSpesifikasi,
          satuan: it.satuan, qty: it.qty, hargaSatuan: it.hargaSatuan,
          total: it.hargaSatuan == null ? null : it.qty * it.hargaSatuan, status: g.status,
        });
      });
      void gi;
    });
    await eksporExcel({
      namaFile: `pengadaan-barang-semua-periode-${tanggalFile()}.xlsx`,
      judul: "Pengadaan Barang — Sistem Manajemen GA",
      subjudul: `PT Pintu Tiga Raharja · Semua periode · ${semuaPengadaan.length} pengajuan · Diunduh ${tanggalFile()}`,
      namaSheet: "Pengadaan Barang",
      kolom: [
        { header: "Tanggal Pengajuan", lebar: 14, kunci: "tanggalPengajuan", tipe: "tanggal" },
        { header: "Periode Kebutuhan", lebar: 14, kunci: "periode" },
        { header: "Divisi", lebar: 12, kunci: "divisi" },
        { header: "Nama Pemohon", lebar: 18, kunci: "pemohon" },
        { header: "No", lebar: 6, kunci: "no", tipe: "angka" },
        { header: "Nama Barang", lebar: 28, kunci: "namaBarang" },
        { header: "Merk / Spesifikasi", lebar: 20, kunci: "merk" },
        { header: "Satuan", lebar: 9, kunci: "satuan" },
        { header: "Qty", lebar: 8, kunci: "qty", tipe: "angka" },
        { header: "Harga Satuan (Rp)", lebar: 16, kunci: "hargaSatuan", tipe: "rupiah" },
        { header: "Total Harga (Rp)", lebar: 16, kunci: "total", tipe: "rupiah" },
        { header: "Status", lebar: 22, kunci: "status" },
      ],
      baris: barisFlat,
      total: { total: semuaPengadaan.reduce((s, g) => s + g.subtotal, 0) },
    });
  }

  /* Kembali ke daftar pengadaan (Zan, 11 Des 2026): bersihkan juga
     state cetak yang nyangkut (mis. dialog print ditutup tanpa
     afterprint) dan gulir ke atas supaya daftar terlihat dari awal. */
  function kembaliKeDaftar() {
    setCetak(null);
    setDetailId(null);
    window.scrollTo({ top: 0 });
  }

  /* ----- Tampilan detail satu pengajuan ----- */
  if (detail) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={kembaliKeDaftar} className={`flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm font-bold text-[var(--text)] ${btnOutline}`}>
            <ArrowRight size={16} className="rotate-180" /> Kembali ke Daftar
          </button>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--dim)]">Formulir Pengadaan Barang</p>
              <h2 className="mt-1 text-xl font-extrabold text-[var(--text)]">{labelDivisiPengadaan(detail.divisi)} — {detail.periodeKebutuhan}</h2>
              <p className="mt-1 text-sm text-[var(--dim)]">Diajukan {tanggalID(detail.tanggalPengajuan)} oleh {detail.pemohon}</p>
            </div>
            <span className="flex flex-wrap gap-1.5">
              <PillStatus status={detail.status} />
              {detail.status === "DISETUJUI" && <PillPenerimaan status={detail.statusPenerimaan} />}
            </span>
          </div>
          <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
            <p className="text-[var(--dim)]">Tanggal Pengajuan: <strong className="text-[var(--text)]">{tanggalID(detail.tanggalPengajuan)}</strong></p>
            <p className="text-[var(--dim)]">Periode Kebutuhan: <strong className="text-[var(--text)]">{detail.periodeKebutuhan}</strong></p>
            <p className="text-[var(--dim)]">Divisi / Departemen: <strong className="text-[var(--text)]">{labelDivisiPengadaan(detail.divisi)}</strong></p>
            <p className="text-[var(--dim)]">Nama Pemohon: <strong className="text-[var(--text)]">{detail.pemohon}</strong></p>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                  <th className="py-2 pr-2">No</th>
                  <th className="py-2 pr-2">Nama Barang</th>
                  <th className="py-2 pr-2">Merk / Spesifikasi</th>
                  <th className="py-2 pr-2">Satuan</th>
                  <th className="py-2 pr-2 text-right">Qty</th>
                  <th className="py-2 pr-2 text-right">Diterima</th>
                  <th className="py-2 pr-2 text-right">Harga Satuan</th>
                  <th className="py-2 pr-2 text-right">Total Harga</th>
                  <th className="py-2">Keterangan / Urgensi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {detail.items.map((it, i) => (
                  <tr key={it.id}>
                    <td className="py-2.5 pr-2 text-[var(--text)]">{i + 1}</td>
                    <td className="py-2.5 pr-2 font-semibold text-[var(--text)]">{it.namaBarang}</td>
                    <td className="py-2.5 pr-2 text-[var(--text)]">{it.merkSpesifikasi ?? "—"}</td>
                    <td className="py-2.5 pr-2 text-[var(--text)]">{it.satuan ?? "—"}</td>
                    <td className="py-2.5 pr-2 text-right text-[var(--text)]">{it.qty}</td>
                    <td className="py-2.5 pr-2 text-right text-[var(--text)]">{it.qtyDiterima}{it.sisaBelumDiterima > 0 && detail.status === "DISETUJUI" ? <span className="block text-[11px] font-semibold text-[var(--dim)]">sisa {it.sisaBelumDiterima}</span> : null}</td>
                    <td className="py-2.5 pr-2 text-right text-[var(--text)]">{it.hargaSatuan == null ? "—" : rupiah(it.hargaSatuan)}</td>
                    <td className="py-2.5 pr-2 text-right font-semibold text-[var(--text)]">{it.hargaSatuan == null ? "—" : rupiah(it.qty * it.hargaSatuan)}</td>
                    <td className="py-2.5 text-[var(--text)]">{it.keterangan ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-[var(--border)] font-extrabold text-[var(--text)]">
                  <td colSpan={7} className="py-2 pr-2 text-right">TOTAL</td>
                  <td className="py-2 pr-2 text-right">{rupiah(detail.grandTotal)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
          {detail.keterangan && <p className="mt-3 text-sm text-[var(--dim)]">Catatan: {detail.keterangan}</p>}

          {/* Foto form bertanda tangan (Zan, 11 Des 2026): diunggah di sini,
             divalidasi server (benar form + ada tanda tangan Finance),
             kalau lolos status otomatis DISETUJUI. */}
          <div className="mt-5 rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-4">
            <h3 className="font-extrabold text-[var(--text)]">Foto Form Bertanda Tangan</h3>
            <p className="mt-0.5 text-sm text-[var(--dim)]">
              Unggah foto form yang sudah ditandatangani Finance. Sistem memeriksa otomatis: foto harus form pengajuan dan ada tanda tangan di kotak "Disetujui oleh (Manager/Finance)". Kalau lolos, status langsung berubah menjadi Disetujui.
            </p>
            {detail.fotoTtdUrl && (
              <a href={detail.fotoTtdUrl} target="_blank" rel="noreferrer" title="Klik untuk memperbesar" className="mt-3 block w-fit">
                <img src={detail.fotoTtdUrl} alt="Foto form pengajuan bertanda tangan" className="max-h-72 w-auto max-w-full rounded-xl border border-[var(--border)] object-contain" />
                <span className="mt-1 block text-xs font-semibold text-[var(--dim)]">Klik foto untuk memperbesar</span>
              </a>
            )}
            {detail.verifikasiFoto === "VALID" && (
              <p role="status" className="mt-3 rounded-lg bg-green-50 px-3 py-2 text-sm font-semibold text-green-800 dark:bg-green-950 dark:text-green-200">
                ✓ Terverifikasi — {detail.alasanVerifikasi ?? "tanda tangan Manager/Finance ada."}
              </p>
            )}
            {detail.verifikasiFoto === "TIDAK_VALID" && (
              <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">
                Foto tidak valid: {detail.alasanVerifikasi ?? "periksa kembali fotonya."} Foto ulang form yang sudah ditandatangani Finance, lalu unggah lagi.
              </p>
            )}
            {detail.verifikasiFoto === "MENUNGGU" && (
              <p role="status" className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-200">
                Menunggu Verifikasi — {detail.alasanVerifikasi ?? "foto belum tervalidasi."} Status pengajuan belum berubah.
              </p>
            )}
            {detail.status !== "DITOLAK" && (
              <div className="mt-3 flex flex-wrap gap-2">
                <label className={`flex cursor-pointer items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white ${unggahFoto ? "pointer-events-none opacity-60" : ""} ${btnAksi}`}>
                  <Camera size={16} />
                  {unggahFoto ? "Mengunggah & memvalidasi…" : detail.fotoTtdUrl ? "Ganti foto form" : "Foto Form (sudah ditandatangani Finance)"}
                  <input
                    aria-label="Foto form bertanda tangan"
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={unggahFoto}
                    onChange={(e) => { void pilihFotoTtd(e.target.files?.[0]); e.target.value = ""; }}
                  />
                </label>
                {detail.fotoTtdUrl && !confirmHapusFotoTtd && (
                  <button type="button" onClick={() => setConfirmHapusFotoTtd(true)} className={`flex items-center gap-1.5 rounded-xl border border-[var(--border)] px-4 py-2.5 text-sm font-bold text-[var(--text)] ${btnOutline}`}>
                    <Trash2 size={15} /> Hapus foto
                  </button>
                )}
              </div>
            )}
            {confirmHapusFotoTtd && (
              <div className="mt-3 rounded-xl bg-red-50 p-3 dark:bg-red-950">
                <p className="text-sm font-semibold text-red-800 dark:text-red-200">
                  Hapus foto form ini? Status pengajuan TIDAK berubah.
                </p>
                <div className="mt-3 flex gap-2">
                  <button type="button" disabled={hapusFotoTtd.isPending} onClick={() => hapusFotoTtd.mutate(detail.id)} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60">
                    {hapusFotoTtd.isPending ? "Menghapus…" : "Ya, hapus foto"}
                  </button>
                  <button type="button" onClick={() => setConfirmHapusFotoTtd(false)} className={`rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-bold text-[var(--text)] ${btnOutline}`}>
                    Batal
                  </button>
                </div>
              </div>
            )}
            {errorFoto && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">{errorFoto}</p>}
          </div>

          {detail.status === "DISETUJUI" && (
            <div className="mt-5 rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-extrabold text-[var(--text)]">Penerimaan Barang</h3>
                <PillPenerimaan status={detail.statusPenerimaan} />
              </div>
              <p className="mt-0.5 text-sm text-[var(--dim)]">
                {detail.statusPenerimaan === "LENGKAP"
                  ? "Semua item sudah diterima dan stok gudang sudah bertambah. Distribusikan ke divisi lewat menu Permintaan Divisi (tombol Setujui)."
                  : "Barang tiba di HO? Konfirmasi jumlah yang benar-benar diterima — stok gudang langsung bertambah dan tercatat sebagai transaksi MASUK. Boleh diterima sebagian."}
              </p>
              {detail.penerimaan.length > 0 && (
                <ul className="mt-3 space-y-1.5 text-sm text-[var(--text)]">
                  {detail.penerimaan.map((r) => (
                    <li key={r.id} className="flex flex-wrap gap-x-2">
                      <span className="font-semibold">{tanggalID(r.tanggal)}</span>
                      <span>{r.namaBarang} × {r.qty}</span>
                      {r.oleh && <span className="text-[var(--dim)]">oleh {r.oleh}</span>}
                      {r.catatan && <span className="text-[var(--dim)]">— {r.catatan}</span>}
                    </li>
                  ))}
                </ul>
              )}
              {detail.statusPenerimaan !== "LENGKAP" && (
                <button type="button" onClick={bukaTerima} className={`mt-3 flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white ${btnAksi}`}>
                  <Package size={16} /> Barang Diterima
                </button>
              )}
            </div>
          )}

          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" onClick={() => setCetak(detail)} className={`flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white ${btnAksi}`}>
              <Printer size={16} /> Cetak Form Pengajuan
            </button>
            {detail.status === "DIAJUKAN" && (
              <button type="button" disabled={ubahStatus.isPending} onClick={() => ubahStatus.mutate({ id: detail.id, status: "DITOLAK" })} className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">Tolak</button>
            )}
            <button type="button" onClick={() => { setEditingId(detail.id); setError(""); setForm({ tanggalPengajuan: detail.tanggalPengajuan, periodeKebutuhan: detail.periodeKebutuhan, divisi: labelDivisiPengadaan(detail.divisi), pemohon: detail.pemohon, keterangan: detail.keterangan ?? "", items: detail.items.map((it) => ({ namaBarang: it.namaBarang, barangId: it.barangId ?? null, simpanKeMaster: false, jenisBarang: "", merkSpesifikasi: it.merkSpesifikasi ?? "", satuan: it.satuan ?? "", qty: String(it.qty), hargaSatuan: it.hargaSatuan == null ? "" : String(it.hargaSatuan), keterangan: it.keterangan ?? "" })) }); }} className={`rounded-xl border border-[var(--border)] px-4 py-2.5 text-sm font-bold text-[var(--text)] ${btnOutline}`}>
              Edit Pengajuan
            </button>
            <button type="button" onClick={() => setHapusTarget(detail)} className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white">Hapus</button>
          </div>
        </div>

        {terimaTerbuka && (
          <ModalForm judul="Barang Diterima" onClose={() => { setTerimaTerbuka(false); setTerimaError(""); }} lebar="lg">
            <p className="mt-1 text-sm text-[var(--dim)]">Konfirmasi jumlah yang benar-benar tiba di HO. Stok gudang langsung bertambah dan tercatat sebagai transaksi MASUK. Item yang belum datang isi 0.</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Tanggal Terima">
                <input type="date" aria-label="Tanggal terima" value={terimaTanggal} onChange={(e) => setTerimaTanggal(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Catatan (opsional)">
                <input aria-label="Catatan penerimaan" value={terimaCatatan} onChange={(e) => setTerimaCatatan(e.target.value)} placeholder="No. nota / kondisi barang…" className={inputCls} />
              </Field>
            </div>
            <div className="mt-4 space-y-2">
              {detail.items.map((it) => (
                <div key={it.id} className="grid grid-cols-1 items-center gap-x-4 gap-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[var(--text)]">{it.namaBarang}</p>
                    <p className="text-xs text-[var(--dim)]">Diajukan {it.qty} {it.satuan ?? ""} · sudah diterima {it.qtyDiterima} · sisa {it.sisaBelumDiterima}</p>
                  </div>
                  <label className="grid grid-cols-[4.5rem_5rem_3.5rem] items-center gap-2 text-sm font-semibold text-[var(--text)]">
                    <span>Diterima</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={it.sisaBelumDiterima}
                      step="any"
                      aria-label={`Qty diterima ${it.namaBarang}`}
                      value={terimaQty[it.id] ?? ""}
                      onChange={(e) => setTerimaQty((prev) => ({ ...prev, [it.id]: e.target.value }))}
                      className={`${inputCls} w-20 text-center tabular-nums`}
                    />
                    <span className="truncate text-[var(--dim)]">{it.satuan ?? ""}</span>
                  </label>
                </div>
              ))}
            </div>
            {terimaError && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">{terimaError}</p>}
            <div className="mt-4 flex gap-2">
              <button type="button" disabled={terimaBarang.isPending} onClick={() => terimaBarang.mutate()} className={`rounded-xl bg-[var(--accent)] px-5 py-2.5 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
                {terimaBarang.isPending ? "Menyimpan…" : "Simpan Penerimaan"}
              </button>
              <button type="button" onClick={() => { setTerimaTerbuka(false); setTerimaError(""); }} className={`rounded-xl border border-[var(--border)] px-5 py-2.5 font-bold text-[var(--text)] ${btnOutline}`}>Batal</button>
            </div>
          </ModalForm>
        )}

        {form && (
          <ModalForm judul="Edit Pengajuan" onClose={() => { setForm(null); setEditingId(null); setError(""); }} lebar="xl">
          <form onSubmit={submit}>
            <FormPengadaanFields form={form} set={set} setItem={setItem} pilihBarangItem={pilihBarangItem} barang={barang} tambahItem={tambahItem} hapusItem={hapusItem} tambahDariPicker={tambahDariPicker} setItemField={setItemField} />
            {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
            <div className="mt-4 flex gap-2">
              <button type="submit" disabled={simpan.isPending} className={`rounded-xl bg-[var(--accent)] px-5 py-2.5 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
                {simpan.isPending ? "Menyimpan…" : "Simpan Perubahan"}
              </button>
              <button type="button" onClick={() => { setForm(null); setEditingId(null); setError(""); }} className={`rounded-xl border border-[var(--border)] px-5 py-2.5 font-bold text-[var(--text)] ${btnOutline}`}>Batal</button>
            </div>
          </form>
          </ModalForm>
        )}

        {hapusTarget && (
          <ModalHapusStok
            judul="Hapus Pengajuan?"
            isi={<>Pengajuan <strong className="text-[var(--text)]">{labelDivisiPengadaan(hapusTarget.divisi)} — {hapusTarget.periodeKebutuhan}</strong> ({hapusTarget.items.length} item, {rupiah(hapusTarget.grandTotal)}) akan dihapus permanen beserta semua itemnya.</>}
            pending={hapus.isPending}
            onYa={() => hapus.mutate(hapusTarget.id)}
            onBatal={() => setHapusTarget(null)}
          />
        )}
        {cetak && <FormCetakPengadaan pengadaan={cetak} />}
      </div>
    );
  }

  /* ----- Tampilan daftar ----- */
  return (
    <div className="space-y-4">
      <HeaderStok
        atas="Manajemen Stok"
        judul={`Pengadaan Barang — ${pengadaan.length} pengajuan`}
        deskripsi="Pengadaan barang dengan alur persetujuan 2 langkah: Diajukan (Staff) → Disetujui (Manager/Finance). Persetujuan terjadi saat foto form yang sudah ditandatangani Finance diunggah di detail dan lolos validasi otomatis. Form pengadaan bisa dicetak A4 dari halaman detail."
        aksi={
          <>
            <button onClick={() => void ekspor()} disabled={pengadaan.length === 0} className="flex items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-bold text-white transition duration-200 ease-out hover:-translate-y-px hover:border-white/60 hover:bg-white/20 hover:shadow-lg active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:shadow-none">
              <FileSpreadsheet size={16} /> Ekspor Excel
            </button>
            <button onClick={bukaGabung} className={`flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white shadow ${btnAksi}`}>
              <ArrowLeftRight size={16} /> Gabung Permintaan
            </button>
            <button onClick={() => { setEditingId(null); setError(""); setDetailId(null); setForm({ tanggalPengajuan: new Date().toISOString().slice(0, 10), periodeKebutuhan: "", divisi: "GA", pemohon: namaHrga, keterangan: "", items: [{ ...ITEM_PENGADAAN_KOSONG }] }); }} className={`flex items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-bold text-white ${btnAksi}`}>
              <Plus size={16} /> Buat Pengajuan
            </button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <KartuRingkasan icon={<ShoppingCart size={20} />} label="Total Pengajuan" value={String(dasar.length)} />
        <KartuRingkasan icon={<ClipboardList size={20} />} label="Diajukan" value={String(jmlDiajukan)} />
        <KartuRingkasan icon={<Wallet size={20} />} label="Total Disetujui" value={rupiah(totalDisetujui)} />
      </div>

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-[var(--text)]">
            Daftar Pengajuan <span className="text-sm font-semibold text-[var(--dim)]">({tampil.length} dari {pengadaan.length})</span>
          </h2>
        </div>
        <div className="mt-4 flex items-start gap-2">
          <div className="relative min-w-0 flex-1">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
            <input aria-label="Cari pengadaan" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari pemohon / divisi / barang…" className={`${inputCls} pl-9`} />
          </div>
          <button
            type="button"
            onClick={() => setPanelFilterTerbuka((v) => !v)}
            aria-expanded={panelFilterTerbuka}
            aria-label={`${panelFilterTerbuka ? "Tutup" : "Buka"} panel filter${jumlahFilterAktif > 0 ? `, ${jumlahFilterAktif} filter aktif` : ""}`}
            title="Filter"
            className={`relative mt-1 shrink-0 rounded-lg border p-2.5 ${jumlahFilterAktif > 0 ? "border-[var(--accent)] bg-[var(--surface)] text-[var(--accent)]" : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"} ${btnOutline}`}
          >
            <Filter size={17} />
            {jumlahFilterAktif > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[11px] font-extrabold text-white ring-2 ring-[var(--surface)]">
                {jumlahFilterAktif}
              </span>
            )}
          </button>
        </div>
        {panelFilterTerbuka && (
          <div className="animasi-buka mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3 sm:p-4">
            <div className="grid gap-2 sm:grid-cols-2">
              <select aria-label="Filter status pengadaan" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className={inputCls}>
                <option value="">Semua Status</option>
                <option value="DIAJUKAN">Diajukan</option>
                <option value="DISETUJUI">Disetujui</option>
                <option value="DITOLAK">Ditolak</option>
              </select>
              <select aria-label="Filter divisi pengadaan" value={filterDivisi} onChange={(e) => setFilterDivisi(e.target.value)} className={inputCls}>
                <option value="">Semua Divisi</option>
                {[...new Set(pengadaan.map((g) => g.divisi))].sort().map((d) => (
                  <option key={d} value={d}>{labelDivisiPengadaan(d)}</option>
                ))}
              </select>
            </div>
            <div className="mt-3 flex justify-end">
              <button type="button" onClick={() => { setFilterStatus(""); setFilterDivisi(""); }} disabled={jumlahFilterAktif === 0} className={`flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-bold text-[var(--dim)] disabled:opacity-40 ${btnOutline}`}>
                <X size={15} /> Reset Filter
              </button>
            </div>
          </div>
        )}

        {form && editingId == null && (
          <ModalForm judul="Buat Pengajuan Baru" onClose={() => { setForm(null); setError(""); }} lebar="xl">
          <form onSubmit={submit}>
            <FormPengadaanFields form={form} set={set} setItem={setItem} pilihBarangItem={pilihBarangItem} barang={barang} tambahItem={tambahItem} hapusItem={hapusItem} tambahDariPicker={tambahDariPicker} setItemField={setItemField} />
            {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
            <div className="mt-4 flex gap-2">
              <button type="submit" disabled={simpan.isPending} className={`rounded-xl bg-[var(--accent)] px-5 py-2.5 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
                {simpan.isPending ? "Menyimpan…" : "Ajukan Pengadaan"}
              </button>
              <button type="button" onClick={() => { setForm(null); setError(""); }} className={`rounded-xl border border-[var(--border)] px-5 py-2.5 font-bold text-[var(--text)] ${btnOutline}`}>Batal</button>
            </div>
          </form>
          </ModalForm>
        )}

        {gabungTerbuka && (
          <ModalForm judul="Gabung Permintaan ke Pengadaan" onClose={() => { setGabungTerbuka(false); setGabungError(""); }} lebar="xl">
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Minggu Permintaan">
                <input type="date" aria-label="Pilih minggu permintaan" value={mingguGabung} onChange={(e) => aturMingguGabung(e.target.value)} className={inputCls} />
                <p className="mt-1 text-xs text-[var(--dim)]">{labelMinggu(mingguGabung)} — tanggal apa pun dijepit ke Senin awal minggu.</p>
              </Field>
              <Field label="Periode Kebutuhan">
                <input value={gabungPeriode} onChange={(e) => setGabungPeriode(e.target.value)} placeholder={labelMinggu(mingguGabung)} className={inputCls} />
              </Field>
              <Field label="Divisi / Departemen">
                <input value={gabungDivisi} onChange={(e) => setGabungDivisi(e.target.value)} className={inputCls} />
              </Field>
              {/* Pemohon pengadaan SELALU HRGA (Zan, 11 Des 2026) —
                  read-only; server memaksa nama akun ADMIN yang aktif. */}
              <Field label="Nama Pemohon">
                <input value={gabungPemohon} readOnly aria-readonly title="Pemohon pengadaan selalu GA" className={`${inputCls} bg-[var(--surface)]`} />
              </Field>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[var(--dim)]">Item Diajukan (acc GA, stok gudang kosong) tampil paling atas dan langsung tercentang — itulah yang digabung ke pengadaan. Item Disetujui juga bisa dicentang manual; yang masih Menunggu Analisa, ditolak, dan yang sudah digabung tidak bisa dipilih. Barang yang sama dari beberapa divisi qty-nya dijumlah jadi satu item.</p>
            {permintaanMinggu.length === 0 ? (
              <p className="mt-3 rounded-xl bg-[var(--surface2)] px-4 py-3 text-sm font-semibold text-[var(--dim)]">Belum ada permintaan pada minggu ini.</p>
            ) : (
              <div className="mt-3 max-h-72 overflow-y-auto rounded-xl border border-[var(--border)]">
                <table className="tabel-aksi-sticky w-full min-w-[620px] text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                      <th className="w-10 py-2 pl-3 pr-2"><span className="sr-only">Pilih</span></th>
                      <th className="py-2 pr-2">Tanggal</th>
                      <th className="py-2 pr-2">Divisi</th>
                      <th className="py-2 pr-2">Barang</th>
                      <th className="py-2 pr-2 text-right">Qty</th>
                      <th className="py-2 pr-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {permintaanMinggu.map((p) => {
                      const layak = p.status === "DIAJUKAN" || p.status === "DISETUJUI";
                      return (
                        <tr key={p.id} className={layak ? "hover:bg-[var(--surface2)]" : "opacity-60"}>
                          <td className="py-2.5 pl-3 pr-2">
                            <input type="checkbox" aria-label={`Pilih permintaan ${p.namaBarang} (${p.divisi})`} checked={gabungTerpilih.has(p.id)} disabled={!layak} onChange={() => toggleGabung(p.id)} className="h-4 w-4 accent-[var(--accent)]" />
                          </td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{tanggalID(p.tanggal)}</td>
                          <td className="whitespace-nowrap py-2.5 pr-2 font-semibold text-[var(--text)]">{p.divisi}</td>
                          <td className="py-2.5 pr-2 text-[var(--text)]">{p.namaBarang} <span className="text-xs text-[var(--dim)]">· {p.diajukanOleh ?? p.pemohon ?? "—"}</span></td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{p.jumlah == null ? "—" : `${p.jumlah} ${p.satuan ?? ""}`}</td>
                          <td className="whitespace-nowrap py-2.5 pr-2">
                            <PillStatus status={p.status} permintaan />
                            {p.status === "DALAM PENGADAAN" && p.pengadaanId != null && <span className="mt-0.5 block text-[11px] font-semibold text-[var(--dim)]">Pengadaan #{p.pengadaanId}</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {gabungPratinjau.length > 0 && (
              <div className="mt-4">
                <h4 className="font-extrabold text-[var(--text)]">Pratinjau Item Gabungan ({gabungPratinjau.length} item dari {gabungTerpilih.size} permintaan)</h4>
                <div className="mt-2 overflow-x-auto rounded-xl border border-[var(--border)]">
                  <table className="w-full min-w-[520px] text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                        <th className="py-2 pl-3 pr-2">Nama Barang</th>
                        <th className="py-2 pr-2 text-right">Qty</th>
                        <th className="py-2 pr-2">Satuan</th>
                        <th className="py-2 pr-2 text-right">Harga Satuan</th>
                        <th className="py-2 pr-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {gabungPratinjau.map((it) => (
                        <tr key={it.barangId != null ? `id:${it.barangId}` : `nama:${it.namaBarang.toLowerCase()}`}>
                          <td className="py-2.5 pl-3 pr-2 font-semibold text-[var(--text)]">{it.namaBarang}</td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{it.qty}</td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{it.satuan ?? "—"}</td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{it.hargaSatuan == null ? "—" : rupiah(it.hargaSatuan)}</td>
                          <td className="whitespace-nowrap py-2.5 pr-2 text-right font-semibold text-[var(--text)]">{it.hargaSatuan == null ? "—" : rupiah(it.qty * it.hargaSatuan)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-[var(--border)] font-extrabold text-[var(--text)]">
                        <td colSpan={4} className="py-2 pl-3 pr-2 text-right">TOTAL</td>
                        <td className="py-2 pr-2 text-right">{rupiah(gabungPratinjau.reduce((s, it) => s + it.qty * (it.hargaSatuan ?? 0), 0))}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )}
            {gabungError && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">{gabungError}</p>}
            <div className="mt-4 flex gap-2">
              <button type="button" disabled={gabung.isPending || gabungTerpilih.size === 0 || gabungPratinjau.length === 0} onClick={() => gabung.mutate()} className={`rounded-xl bg-[var(--accent)] px-5 py-2.5 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
                {gabung.isPending ? "Menggabungkan…" : `Buat Pengadaan dari ${gabungTerpilih.size} Permintaan`}
              </button>
              <button type="button" onClick={() => { setGabungTerbuka(false); setGabungError(""); }} className={`rounded-xl border border-[var(--border)] px-5 py-2.5 font-bold text-[var(--text)] ${btnOutline}`}>Batal</button>
            </div>
          </ModalForm>
        )}

        {tampil.length === 0 ? (
          <div className="py-14 text-center">
            <ShoppingCart size={36} className="mx-auto text-[var(--dim)]" />
            <p className="mt-3 font-bold text-[var(--text)]">{pengadaan.length === 0 ? "Belum ada pengajuan pengadaan" : "Tidak ada pengajuan yang cocok"}</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--dim)]">
              {pengadaan.length === 0 ? "Buat pengajuan pertama lewat tombol di atas — isi barang yang dibutuhkan, lalu cetak formnya untuk ditandatangani." : "Coba ubah kata kunci atau filter di atas."}
            </p>
          </div>
        ) : (
          <>
            <div className="mt-4 space-y-3 sm:hidden">
              {tampilHalaman.map((g) => (
                <div key={g.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-[var(--text)]">{labelDivisiPengadaan(g.divisi)} — {g.periodeKebutuhan}</p>
                      <p className="text-xs text-[var(--dim)]">{tanggalID(g.tanggalPengajuan)} · {g.pemohon} · {g.items.length} item</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                      {g.fotoTtdUrl && <span title="Ada foto form bertanda tangan" className="text-[var(--dim)]"><Camera size={15} /></span>}
                      <PillStatus status={g.status} />
                      {g.status === "DISETUJUI" && <PillPenerimaan status={g.statusPenerimaan} />}
                    </div>
                  </div>
                  <p className="mt-2 text-right text-sm font-bold text-[var(--text)]">Total: {rupiah(g.grandTotal)}</p>
                  <div className="mt-3 flex flex-wrap justify-end gap-2">
                    <button type="button" onClick={() => setDetailId(g.id)} className={`flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-bold text-[var(--text)] ${btnOutline}`}>
                      <Eye size={14} /> Detail
                    </button>
                    <button type="button" onClick={() => setCetak(g)} aria-label={`Cetak form ${labelDivisiPengadaan(g.divisi)}`} title="Cetak Form Pengajuan" className={`flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-bold text-[var(--text)] ${btnOutline}`}>
                      <Printer size={14} /> Cetak Form
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 hidden overflow-x-auto sm:block">
              <table className="tabel-aksi-sticky w-full min-w-[920px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                    <ThUrut label="Tanggal" kunci="tanggalPengajuan" urut={urut} onUrut={setUrut} />
                    <th className="py-2 pr-2">Periode</th>
                    <ThUrut label="Divisi" kunci="divisi" urut={urut} onUrut={setUrut} />
                    <th className="py-2 pr-2">Pemohon</th>
                    <ThUrut label="Item" kunci="jmlItem" urut={urut} onUrut={setUrut} kanan />
                    <ThUrut label="Subtotal" kunci="subtotal" urut={urut} onUrut={setUrut} kanan />
                    <ThUrut label="Total" kunci="grandTotal" urut={urut} onUrut={setUrut} kanan />
                    <ThUrut label="Status" kunci="status" urut={urut} onUrut={setUrut} />
                    <th className="py-2">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {tampilHalaman.map((g) => (
                    <tr key={g.id} className="cursor-pointer hover:bg-[var(--surface2)]" onClick={() => setDetailId(g.id)}>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{tanggalID(g.tanggalPengajuan)}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{g.periodeKebutuhan}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 font-semibold text-[var(--text)]">{labelDivisiPengadaan(g.divisi)}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{g.pemohon}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{g.items.length}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[var(--text)]">{rupiah(g.subtotal)}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-right font-bold text-[var(--text)]">{rupiah(g.grandTotal)}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2"><span className="flex flex-wrap items-center gap-1.5"><PillStatus status={g.status} />{g.status === "DISETUJUI" && <PillPenerimaan status={g.statusPenerimaan} />}{g.fotoTtdUrl && <span title="Ada foto form bertanda tangan" className="text-[var(--dim)]"><Camera size={14} /></span>}</span></td>
                      <td className="whitespace-nowrap py-2.5">
                        <div className="flex gap-1.5" onClick={(e) => e.stopPropagation()}>
                          <button type="button" onClick={() => setDetailId(g.id)} aria-label={`Detail ${labelDivisiPengadaan(g.divisi)}`} title="Detail" className={`rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--text)] ${btnOutline}`}>
                            <Eye size={15} />
                          </button>
                          <button type="button" onClick={() => setCetak(g)} aria-label={`Cetak form ${labelDivisiPengadaan(g.divisi)}`} title="Cetak Form Pengajuan" className={`rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--text)] ${btnOutline}`}>
                            <Printer size={15} />
                          </button>
                          <BtnHapus label={`Hapus pengajuan ${labelDivisiPengadaan(g.divisi)}`} onClick={() => setHapusTarget(g)} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <BarPaginasi
          ringkasan={<>Menampilkan {tampilDari}–{tampilSampai} dari {tampil.length} pengajuan · Halaman {halamanAktif} dari {totalHalaman}</>}
          label="pengadaan"
          halamanAktif={halamanAktif}
          totalHalaman={totalHalaman}
          perHalaman={perHalaman}
          onHalaman={setHalaman}
          onPerHalaman={(n) => { setPerHalaman(n); setHalaman(1); }}
        />
      </div>

      {hapusTarget && (
        <ModalHapusStok
          judul="Hapus Pengajuan?"
          isi={<>Pengajuan <strong className="text-[var(--text)]">{labelDivisiPengadaan(hapusTarget.divisi)} — {hapusTarget.periodeKebutuhan}</strong> ({hapusTarget.items.length} item, {rupiah(hapusTarget.grandTotal)}) akan dihapus permanen beserta semua itemnya.</>}
          pending={hapus.isPending}
          onYa={() => hapus.mutate(hapusTarget.id)}
          onBatal={() => setHapusTarget(null)}
        />
      )}
      {cetak && <FormCetakPengadaan pengadaan={cetak} />}
    </div>
  );
}

/* Field form pengadaan (dipakai form tambah & edit) — header + item dinamis. */
function FormPengadaanFields({ form, set, setItem, pilihBarangItem, barang, tambahItem, hapusItem, tambahDariPicker, setItemField }: {
  form: PengadaanFormState;
  set: (k: keyof Omit<PengadaanFormState, "items">) => (v: string) => void;
  setItem: (i: number, k: keyof PengadaanItemForm, v: string) => void;
  pilihBarangItem: (i: number, nama: string) => void;
  barang: StokBarang[];
  tambahItem: () => void;
  hapusItem: (i: number) => void;
  tambahDariPicker: (b: StokBarang) => void;
  setItemField: (i: number, patch: Partial<PengadaanItemForm>) => void;
}) {
  const [cariPicker, setCariPicker] = useState("");
  const [filterJenisPicker, setFilterJenisPicker] = useState("");
  const qPicker = cariPicker.trim().toLowerCase();
  const barangPicker = barang.filter((b) => {
    if (filterJenisPicker && (b.jenisBarang ?? "") !== filterJenisPicker) return false;
    if (qPicker && ![b.kodeBarang, b.namaBarang].join(" ").toLowerCase().includes(qPicker)) return false;
    return true;
  });
  const subtotal = form.items.reduce((s, it) => s + (Number(it.qty) || 0) * (Number(it.hargaSatuan) || 0), 0);
  return (
    <>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Tanggal Pengajuan">
          <input type="date" value={form.tanggalPengajuan} onChange={(e) => set("tanggalPengajuan")(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Periode Kebutuhan">
          <input value={form.periodeKebutuhan} onChange={(e) => set("periodeKebutuhan")(e.target.value)} placeholder="Desember" className={inputCls} />
        </Field>
        <Field label="Divisi / Departemen">
          <input value={form.divisi} onChange={(e) => set("divisi")(e.target.value)} list="divisi-pengadaan" placeholder="GA / UFS / …" className={inputCls} />
          <datalist id="divisi-pengadaan">
            {[...DIVISI_STOK, "GA"].map((d) => (
              <option key={d} value={d} />
            ))}
          </datalist>
        </Field>
        {/* Pemohon pengadaan SELALU HRGA (Zan, 11 Des 2026) — read-only;
            server memaksa nama akun ADMIN yang aktif. */}
        <Field label="Nama Pemohon">
          <input value={form.pemohon} readOnly aria-readonly placeholder="Rifa Alya Yunizar" title="Pemohon pengadaan selalu GA" className={`${inputCls} bg-[var(--surface)]`} />
        </Field>
        <Field label="Keterangan">
          <input value={form.keterangan} onChange={(e) => set("keterangan")(e.target.value)} className={inputCls} />
        </Field>
      </div>

      {/* Picker barang dari katalog stok (Zan, 11 Des 2026): cari + filter
          jenis, ketuk baris untuk menambahkannya sebagai baris pengadaan. */}
      <div className="mt-5 rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3">
        <h4 className="font-extrabold text-[var(--text)]">Pilih Barang dari Katalog Stok</h4>
        <p className="mt-0.5 text-xs text-[var(--dim)]">Ketuk baris untuk menambahkannya ke daftar di bawah. Barang yang sudah ada di daftar tidak bisa dipilih dua kali.</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_180px]">
          <input aria-label="Cari barang katalog" value={cariPicker} onChange={(e) => setCariPicker(e.target.value)} placeholder="Cari nama / kode barang…" className={inputCls} />
          <select aria-label="Filter jenis barang" value={filterJenisPicker} onChange={(e) => setFilterJenisPicker(e.target.value)} className={inputCls}>
            <option value="">Semua Jenis</option>
            {JENIS_BARANG.map((j) => (
              <option key={j.kode} value={j.kode}>{j.kode} — {j.nama}</option>
            ))}
          </select>
        </div>
        <div className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface)]">
          {barangPicker.length === 0 ? (
            <p className="p-3 text-sm text-[var(--dim)]">Tidak ada barang yang cocok.</p>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {barangPicker.map((b) => {
                const sudah = form.items.some((it) => it.barangId === b.id);
                return (
                  <li key={b.id}>
                    <button type="button" disabled={sudah} onClick={() => tambahDariPicker(b)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left disabled:opacity-50">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-[var(--text)]">{b.namaBarang}</span>
                        <span className="block text-xs text-[var(--dim)]">{b.kodeBarang} · {b.satuan ?? "—"} · {b.hargaSatuan == null ? "Harga belum diisi" : rupiah(b.hargaSatuan)}</span>
                      </span>
                      <span className="shrink-0 text-xs font-bold text-[var(--accent)]">{sudah ? "Sudah dipilih ✓" : "＋ Tambah"}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <p className="mt-2 text-sm text-[var(--dim)]">{form.items.filter((it) => it.namaBarang.trim() !== "").length} barang dipilih</p>
      </div>

      <h4 className="mt-5 font-extrabold text-[var(--text)]">Daftar Item</h4>
      <div className="mt-2 space-y-3">
        {form.items.map((it, i) => {
          const totalBaris = (Number(it.qty) || 0) * (Number(it.hargaSatuan) || 0);
          return (
            <div key={i} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-extrabold text-[var(--text)]">Item {i + 1}</span>
                {it.barangId != null ? (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">Dari master: {barang.find((b) => b.id === it.barangId)?.kodeBarang ?? ""}</span>
                ) : (
                  <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[11px] font-bold text-[var(--dim)]">Manual</span>
                )}
                {form.items.length > 1 && (
                  <button type="button" onClick={() => hapusItem(i)} className={`flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300 ${btnOutline}`}>
                    <Trash2 size={13} /> Hapus Item
                  </button>
                )}
              </div>
              <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Nama Barang">
                  <input value={it.namaBarang} onChange={(e) => pilihBarangItem(i, e.target.value)} list="daftar-barang-stok" placeholder="Ketik / pilih dari katalog" className={inputCls} />
                </Field>
                <Field label="Merk / Spesifikasi">
                  <input value={it.merkSpesifikasi} onChange={(e) => setItem(i, "merkSpesifikasi", e.target.value)} className={inputCls} />
                </Field>
                <Field label="Satuan">
                  <input value={it.satuan} onChange={(e) => setItem(i, "satuan", e.target.value)} list="satuan-stok" className={inputCls} />
                </Field>
                <Field label="Qty">
                  <input type="number" inputMode="decimal" min={0} step="any" value={it.qty} onChange={(e) => setItem(i, "qty", e.target.value)} className={inputCls} />
                </Field>
                <Field label="Harga Satuan (Rp)">
                  <input type="number" inputMode="numeric" min={0} value={it.hargaSatuan} onChange={(e) => setItem(i, "hargaSatuan", e.target.value)} placeholder="Kosong = tanpa harga" className={inputCls} />
                </Field>
                <Field label="Keterangan / Urgensi">
                  <input value={it.keterangan} onChange={(e) => setItem(i, "keterangan", e.target.value)} className={inputCls} />
                </Field>
              </div>
              {it.barangId == null && (
                <label className="mt-2 flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
                  <input type="checkbox" checked={it.simpanKeMaster} onChange={(e) => setItemField(i, { simpanKeMaster: e.target.checked })} className="h-4 w-4 accent-[var(--accent)]" />
                  Simpan juga ke master stok
                </label>
              )}
              {it.barangId == null && it.simpanKeMaster && (
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <Field label="Jenis Barang (untuk kode otomatis)">
                    <select value={it.jenisBarang} onChange={(e) => setItemField(i, { jenisBarang: e.target.value })} className={inputCls}>
                      <option value="">— Pilih jenis —</option>
                      {JENIS_BARANG.map((j) => (
                        <option key={j.kode} value={j.kode}>{j.kode} — {j.nama}</option>
                      ))}
                    </select>
                  </Field>
                </div>
              )}
              <p className="mt-2 text-right text-sm font-bold text-[var(--text)]">Total: {it.hargaSatuan === "" ? "—" : rupiah(totalBaris)}</p>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={tambahItem} className={`flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-bold text-[var(--text)] ${btnOutline}`}>
          <Plus size={15} /> Tambah Barang Manual
        </button>
        <p className="text-sm text-[var(--dim)]">
          Total <strong className="text-[var(--text)]">{rupiah(subtotal)}</strong>
        </p>
      </div>
    </>
  );
}

/* ---------------- Riwayat Perubahan / audit log (Zan, 17 Des 2026) ----
   Hanya Super Admin + Owner (server menolak peran lain). Filter
   tanggal, pengguna, entitas. */
type BarisAudit = {
  id: number; waktu: string; pengguna: string | null; email: string | null;
  peran: string | null; aksi: string; entitas: string;
  entitasId: string | null; entitasNama: string | null; ringkasan: string;
  perubahan: { sebelum?: unknown; sesudah?: unknown } | null;
};
const apiAudit = api as unknown as {
  listAuditLog: (args: { token: string; tanggalDari?: string; tanggalSampai?: string; pengguna?: string; entitas?: string }) =>
    Promise<{ tabelAda: boolean; riwayat: BarisAudit[] }>;
};
const ENTITAS_AUDIT = ["Aset", "Stok Barang", "Transaksi Stok", "Permintaan", "Pengadaan", "Kendaraan", "Servis Kendaraan", "Data Master", "Gudang", "Pengguna"];
const LABEL_PERAN_AUDIT: Record<string, string> = { SUPER_ADMIN: "Super Admin", OWNER: "Owner", ADMIN: "GA", WAKIL_DIVISI: "Wakil Divisi" };

/* Detail perubahan sebagai log yang jelas, bukan array/JSON
   (Zan, 17 Des 2026 screenshot Riwayat Perubahan): hanya field
   yang berubah, label manusiawi, nilai lama → nilai baru.
   Data audit: "sebelum" baris database (snake_case, lengkap),
   "sesudah" argumen aksi (camelCase, sebagian) — kunci disamakan
   tanpa garis bawah/huruf besar (nama_barang = namaBarang) dan
   nilai dibandingkan longgar (angka vs teks angka, kosong vs
   null) supaya yang tampil benar-benar perubahan nyata. Field
   yang tidak ada di "sesudah" berarti tidak disentuh aksi itu,
   bukan dihapus, jadi tidak ditampilkan. */
const LABEL_FIELD_AUDIT: Record<string, string> = {
  nama: "Nama", namabarang: "Nama Barang", namaaset: "Nama Aset",
  kode: "Kode", kodeaset: "Kode Aset", kodebarang: "Kode Barang",
  jenis: "Jenis", jenisbarang: "Jenis Barang", kategori: "Kategori",
  divisi: "Divisi", lokasi: "Lokasi", ruangan: "Ruangan", gudang: "Gudang",
  pengguna: "Pengguna", pemohon: "Pemohon", diajukanoleh: "Diajukan Oleh",
  kondisi: "Kondisi", status: "Status", statussebelumgabung: "Status Sebelum Gabung",
  jumlah: "Jumlah", qty: "Jumlah", satuan: "Satuan", spesifikasi: "Spesifikasi",
  hargasatuan: "Harga Satuan", hargabeli: "Harga Beli", hargapasar: "Harga Pasar",
  harga: "Harga", total: "Total", grandtotal: "Grand Total", nilai: "Nilai",
  tanggal: "Tanggal", tanggalmasuk: "Tanggal Masuk", tanggalbeli: "Tanggal Beli",
  tanggalpengajuan: "Tanggal Pengajuan", tanggalservis: "Tanggal Servis",
  stokawal: "Stok Awal", stokminimum: "Stok Minimum", sisa: "Sisa Stok",
  supplier: "Supplier", keterangan: "Keterangan", catatan: "Catatan",
  nomorpolisi: "Nomor Polisi", nopol: "Nomor Polisi", merk: "Merk",
  tipe: "Tipe", model: "Model", tahun: "Tahun", warna: "Warna",
  email: "Email", emailbaru: "Email Baru", role: "Peran", peran: "Peran",
  aktif: "Status Aktif", isaktif: "Status Aktif",
  items: "Item", barangid: "Barang", pengadaanid: "Pengadaan",
  odometer: "Odometer", kilometer: "Kilometer", bengkel: "Bengkel",
  biayaservis: "Biaya Servis", biaya: "Biaya", namagudang: "Nama Gudang",
  alamat: "Alamat", telepon: "Telepon", foto: "Foto",
};
const KUNCI_SEMBUNYI_AUDIT = new Set([
  "id", "userid", "grupid", "createdat", "updatedat", "token",
  "password", "passwordlama", "passwordbaru", "hash", "salt",
]);
const kunciNormAudit = (k: string) => k.replace(/_/g, "").toLowerCase();
function labelFieldAudit(kunci: string): string {
  const norm = kunciNormAudit(kunci);
  if (LABEL_FIELD_AUDIT[norm]) return LABEL_FIELD_AUDIT[norm];
  return kunci
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
function formatNilaiAudit(kunci: string, nilai: unknown): string {
  const norm = kunciNormAudit(kunci);
  if (nilai == null || nilai === "") return "(kosong)";
  if (typeof nilai === "boolean") {
    if (norm.includes("aktif")) return nilai ? "Aktif" : "Nonaktif";
    return nilai ? "Ya" : "Tidak";
  }
  if (typeof nilai === "number" || (typeof nilai === "string" && /^-?\d+(\.\d+)?$/.test(nilai.trim()))) {
    const n = Number(nilai);
    if (/harga|total|nilai|biaya/.test(norm)) return rupiah(n);
    if (norm === "tahun") return String(n);
    return n.toLocaleString("id-ID");
  }
  if (typeof nilai === "string") {
    if (LABEL_PERAN_AUDIT[nilai]) return LABEL_PERAN_AUDIT[nilai];
    if (/^\d{4}-\d{2}-\d{2}$/.test(nilai)) return tanggalID(nilai);
    if (/^\d{4}-\d{2}-\d{2}T/.test(nilai)) return formatWaktuSesi(nilai);
    return nilai;
  }
  if (Array.isArray(nilai)) {
    return nilai.length ? nilai.map((v) => formatNilaiAudit(kunci, v)).join(", ") : "(kosong)";
  }
  return String(nilai);
}
function samaNilaiAudit(a: unknown, b: unknown): boolean {
  const kosong = (v: unknown) => v == null || v === "";
  if (kosong(a) && kosong(b)) return true;
  if (kosong(a) || kosong(b)) return false;
  const angka = (v: unknown) => typeof v === "number"
    || (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim()));
  if (angka(a) && angka(b)) return Number(a) === Number(b);
  if (typeof a === "boolean" || typeof b === "boolean") {
    return String(a).toLowerCase() === String(b).toLowerCase();
  }
  if (typeof a === "string" && typeof b === "string"
    && /^\d{4}-\d{2}-\d{2}/.test(a) && /^\d{4}-\d{2}-\d{2}/.test(b)) {
    return a.slice(0, 10) === b.slice(0, 10);
  }
  return String(a).trim() === String(b).trim();
}
type BarisPerubahanAudit = { label: string; lama?: string; baru?: string };
const objekBiasaAudit = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
/* Ratakan nilai baru/dihapus jadi baris label: nilai, termasuk
   objek/array bersarang (Item 1 — Nama Barang: …). */
function ratakanAudit(
  nilai: unknown, awalan: string, jenis: "baru" | "lama",
  hasil: BarisPerubahanAudit[],
) {
  if (objekBiasaAudit(nilai)) {
    for (const [k, v] of Object.entries(nilai)) {
      if (KUNCI_SEMBUNYI_AUDIT.has(kunciNormAudit(k))) continue;
      ratakanAudit(v, awalan ? `${awalan} — ${labelFieldAudit(k)}` : labelFieldAudit(k), jenis, hasil);
    }
    return;
  }
  if (Array.isArray(nilai)) {
    if (!nilai.length) return;
    if (nilai.every((v) => !objekBiasaAudit(v) && !Array.isArray(v))) {
      hasil.push({ label: awalan || "Nilai", [jenis]: formatNilaiAudit(awalan, nilai) });
      return;
    }
    nilai.forEach((v, i) => ratakanAudit(v, `${awalan || "Item"} ${i + 1}`, jenis, hasil));
    return;
  }
  if (nilai == null || nilai === "") return;
  hasil.push({ label: awalan || "Nilai", [jenis]: formatNilaiAudit(awalan, nilai) });
}
function kumpulkanPerubahanAudit(
  sebelum: unknown, sesudah: unknown, awalan = "",
): BarisPerubahanAudit[] {
  const hasil: BarisPerubahanAudit[] = [];
  if (objekBiasaAudit(sesudah)) {
    const petaSebelum = new Map<string, unknown>();
    if (objekBiasaAudit(sebelum)) {
      for (const [k, v] of Object.entries(sebelum)) petaSebelum.set(kunciNormAudit(k), v);
    }
    for (const [k, vBaru] of Object.entries(sesudah)) {
      const norm = kunciNormAudit(k);
      if (KUNCI_SEMBUNYI_AUDIT.has(norm)) continue;
      const label = awalan ? `${awalan} — ${labelFieldAudit(k)}` : labelFieldAudit(k);
      const adaLama = petaSebelum.has(norm);
      const vLama = petaSebelum.get(norm);
      if (objekBiasaAudit(vBaru) || Array.isArray(vBaru)) {
        if (Array.isArray(vBaru) && Array.isArray(vLama)) {
          if (vBaru.length !== vLama.length) {
            hasil.push({ label: `Jumlah ${label}`, lama: String(vLama.length), baru: String(vBaru.length) });
          }
          vBaru.forEach((item, i) => {
            if (i < vLama.length) {
              hasil.push(...kumpulkanPerubahanAudit(vLama[i], item, `${label} ${i + 1}`));
            } else {
              ratakanAudit(item, `${label} ${i + 1}`, "baru", hasil);
            }
          });
          for (let i = vBaru.length; i < vLama.length; i++) {
            ratakanAudit(vLama[i], `${label} ${i + 1}`, "lama", hasil);
          }
        } else if (objekBiasaAudit(vBaru) && objekBiasaAudit(vLama)) {
          hasil.push(...kumpulkanPerubahanAudit(vLama, vBaru, label));
        } else if (!adaLama || vLama == null) {
          ratakanAudit(vBaru, label, "baru", hasil);
        } else {
          hasil.push({ label, lama: formatNilaiAudit(k, vLama), baru: formatNilaiAudit(k, vBaru) });
        }
        continue;
      }
      if (!adaLama) {
        if (vBaru != null && vBaru !== "") {
          hasil.push({ label, baru: formatNilaiAudit(k, vBaru) });
        }
      } else if (!samaNilaiAudit(vLama, vBaru)) {
        hasil.push({ label, lama: formatNilaiAudit(k, vLama), baru: formatNilaiAudit(k, vBaru) });
      }
    }
    return hasil;
  }
  if (sesudah == null && sebelum != null) {
    ratakanAudit(sebelum, awalan, "lama", hasil);
    return hasil;
  }
  if (sesudah != null && !samaNilaiAudit(sebelum, sesudah)) {
    hasil.push({
      label: awalan || "Nilai",
      ...(sebelum != null ? { lama: formatNilaiAudit(awalan, sebelum) } : {}),
      baru: formatNilaiAudit(awalan, sesudah),
    });
  }
  return hasil;
}
function DetailPerubahanAudit({ perubahan }: { perubahan: { sebelum?: unknown; sesudah?: unknown } }) {
  const baris = kumpulkanPerubahanAudit(perubahan.sebelum ?? null, perubahan.sesudah ?? null);
  if (!baris.length) {
    return (
      <p className="mt-2 rounded-xl bg-[var(--bg)] p-3 text-xs text-[var(--dim)]">
        Tidak ada field yang berubah — data disimpan apa adanya.
      </p>
    );
  }
  return (
    <ul className="mt-2 divide-y divide-[var(--border)] rounded-xl bg-[var(--bg)] px-3 py-1">
      {baris.map((b, i) => (
        <li key={i} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 py-2 text-sm">
          <span className="min-w-36 font-semibold text-[var(--dim)]">{b.label}</span>
          {b.lama != null && b.baru != null ? (
            <>
              <span className="text-[var(--dim)] line-through decoration-[var(--dim)]/60">{b.lama}</span>
              <span aria-hidden className="font-bold text-[var(--accent)]">→</span>
              <span className="font-bold text-[var(--text)]">{b.baru}</span>
            </>
          ) : b.baru != null ? (
            <span className="font-bold text-[var(--text)]">{b.baru}</span>
          ) : (
            <span className="text-[var(--dim)] line-through decoration-[var(--dim)]/60">{b.lama}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

function RiwayatPerubahanView() {
  const [dari, setDari] = useState("");
  const [sampai, setSampai] = useState("");
  const [cariPengguna, setCariPengguna] = useState("");
  const [entitas, setEntitas] = useState("");
  const [terbuka, setTerbuka] = useState<number | null>(null);
  const q = useQuery({
    queryKey: ["audit", sesiEpoch(), dari, sampai, cariPengguna, entitas],
    queryFn: () => apiAudit.listAuditLog({
      token: sesiToken(),
      ...(dari ? { tanggalDari: dari } : {}),
      ...(sampai ? { tanggalSampai: sampai } : {}),
      ...(cariPengguna.trim() ? { pengguna: cariPengguna.trim() } : {}),
      ...(entitas ? { entitas } : {}),
    }),
  });
  const riwayat = q.data?.riwayat ?? [];
  const inputCls = "w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--text)] outline-none focus:border-[var(--accent)]";
  return (
    <section className="space-y-4">
      <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-5">
        <h2 className="text-lg font-bold text-[var(--text)]">Riwayat Perubahan</h2>
        <p className="mt-1 text-sm text-[var(--dim)]">Siapa menambah, mengubah, atau menghapus data apa dan kapan. Hanya Super Admin dan Owner yang bisa melihat halaman ini.</p>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-semibold text-[var(--dim)]">Dari tanggal
            <input type="date" value={dari} onChange={(e) => setDari(e.target.value)} className={`${inputCls} mt-1`} />
          </label>
          <label className="text-xs font-semibold text-[var(--dim)]">Sampai tanggal
            <input type="date" value={sampai} onChange={(e) => setSampai(e.target.value)} className={`${inputCls} mt-1`} />
          </label>
          <label className="text-xs font-semibold text-[var(--dim)]">Pengguna
            <input type="search" value={cariPengguna} onChange={(e) => setCariPengguna(e.target.value)} placeholder="Nama atau email" className={`${inputCls} mt-1`} />
          </label>
          <label className="text-xs font-semibold text-[var(--dim)]">Jenis data
            <select value={entitas} onChange={(e) => setEntitas(e.target.value)} className={`${inputCls} mt-1`}>
              <option value="">Semua</option>
              {ENTITAS_AUDIT.map((e) => <option key={e} value={e}>{e}</option>)}
            </select>
          </label>
        </div>
      </div>
      {q.isLoading ? (
        <p role="status" className="text-sm text-[var(--dim)]">Memuat riwayat…</p>
      ) : q.error ? (
        <p className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-sm font-semibold text-red-600">
          {q.error instanceof Error ? q.error.message : "Gagal memuat riwayat"}
        </p>
      ) : q.data && !q.data.tabelAda ? (
        <p className="rounded-2xl border border-yellow-500/50 bg-yellow-500/10 p-4 text-sm font-semibold text-yellow-700 dark:text-yellow-300">
          Tabel audit log belum dibuat di database. Jalankan migrasi 202612170004_audit_log.sql di Supabase, sesudah itu perubahan data mulai tercatat di sini.
        </p>
      ) : riwayat.length === 0 ? (
        <p className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm text-[var(--dim)]">Belum ada perubahan tercatat untuk filter ini.</p>
      ) : (
        <ol className="space-y-2">
          {riwayat.map((r) => (
            <li key={r.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="rounded-full bg-[var(--accent)]/15 px-2 py-0.5 text-xs font-bold text-[var(--accent)]">{r.aksi}</span>
                <span className="text-sm font-bold text-[var(--text)]">{r.ringkasan}</span>
              </div>
              <p className="mt-1 text-xs text-[var(--dim)]">
                {formatWaktuSesi(r.waktu)} · {r.pengguna ?? "—"}{r.peran ? ` (${LABEL_PERAN_AUDIT[r.peran] ?? r.peran})` : ""}{r.email ? ` · ${r.email}` : ""}
              </p>
              {r.perubahan && (r.perubahan.sebelum != null || r.perubahan.sesudah != null) && (
                <>
                  <button type="button" onClick={() => setTerbuka(terbuka === r.id ? null : r.id)}
                    className="mt-2 text-xs font-bold text-[var(--accent)]">
                    {terbuka === r.id ? "Sembunyikan detail" : "Lihat detail perubahan"}
                  </button>
                  {terbuka === r.id && <DetailPerubahanAudit perubahan={r.perubahan} />}
                </>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/* ---------------- Kelola Pengguna (Zan 11 Des 2026) --------------
   HRGA/Owner membuat akun wakil divisi di sini; Super Admin juga bisa
   membuat/mengubah akun Owner/HRGA/Super Admin (mis. mempromosikan
   akun Pak Yudha yang daftar sendiri jadi Owner). Aturan yang
   ditegakkan server (dan dicerminkan di tombol): tidak bisa
   menghapus/menonaktifkan diri sendiri, tidak bisa
   menghapus/menonaktifkan/menurunkan peran Super Admin terakhir.
   Akun nonaktif tidak bisa login. */
/* ---------------- Pengaturan Profil (Zan, 17 Des 2026) ----------------
   Seperti NHC: Informasi Profil (foto + nama), Keamanan Akun
   (email + password), Perangkat Login (daftar sesi). Hanya akun
   sendiri; identitas diambil server dari sesi. */
type SesiPerangkat = {
  id: number; perangkat: string; ip: string | null;
  dibuat: string | null; terakhirOnline: string | null; saatIni: boolean;
};
type ProfilSaya = {
  id: number; nama: string; email: string; role: string;
  divisi: string | null; fotoUrl: string | null;
};
const apiProfil = api as unknown as {
  getProfil: (args: { token: string }) => Promise<{ profil: ProfilSaya; sesi: SesiPerangkat[] }>;
  updateProfil: (args: { token: string; nama: string; foto?: { dataBase64: string; mimeType: string }; hapusFoto?: boolean }) => Promise<{ ok: boolean; nama: string; fotoUrl: string | null }>;
  gantiEmail: (args: { token: string; emailBaru: string; password: string }) => Promise<{ ok: boolean; email: string }>;
  gantiPassword: (args: { token: string; passwordLama: string; passwordBaru: string }) => Promise<{ ok: boolean; sesiLainKeluar: number }>;
  logoutSemuaSesiLain: (args: { token: string }) => Promise<{ ok: boolean; keluar: number }>;
};

function formatWaktuSesi(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function ProfilView({ pengguna, notify, onNamaBerubah }: {
  pengguna: { id: number; nama: string; email: string; role: string; divisi: string | null; fotoUrl?: string | null } | null;
  notify: (m: string) => void;
  onNamaBerubah: (nama: string) => void;
}) {
  const queryClient = useQueryClient();
  const profilQ = useQuery({ queryKey: ["profil", sesiEpoch()], queryFn: () => apiProfil.getProfil({ token: sesiToken() }) });
  const profil = profilQ.data?.profil ?? null;
  const sesi = profilQ.data?.sesi ?? [];

  const [nama, setNama] = useState("");
  const [namaAwal, setNamaAwal] = useState("");
  const [fileFoto, setFileFoto] = useState<File | null>(null);
  const [pratinjauFoto, setPratinjauFoto] = useState<string | null>(null);
  const [hapusFoto, setHapusFoto] = useState(false);
  const [errorProfil, setErrorProfil] = useState("");

  const [formEmailTerbuka, setFormEmailTerbuka] = useState(false);
  const [emailBaru, setEmailBaru] = useState("");
  const [passwordEmail, setPasswordEmail] = useState("");
  const [errorEmail, setErrorEmail] = useState("");

  const [formPasswordTerbuka, setFormPasswordTerbuka] = useState(false);
  const [passwordLama, setPasswordLama] = useState("");
  const [passwordBaru, setPasswordBaru] = useState("");
  const [passwordKonfirmasi, setPasswordKonfirmasi] = useState("");
  const [errorPassword, setErrorPassword] = useState("");

  const [konfirmasiKeluarSemua, setKonfirmasiKeluarSemua] = useState(false);
  const [errorSesi, setErrorSesi] = useState("");

  useEffect(() => {
    if (profil && namaAwal === "") {
      setNama(profil.nama);
      setNamaAwal(profil.nama);
    }
  }, [profil, namaAwal]);

  function segarkan() {
    void queryClient.invalidateQueries({ queryKey: ["profil", sesiEpoch()] });
    void queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
  }

  function pilihFoto(file: File | undefined) {
    setErrorProfil("");
    if (!file) return;
    if (!["image/png", "image/jpeg"].includes(file.type)) {
      setErrorProfil("Foto profil harus berformat PNG atau JPG/JPEG");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setErrorProfil("Ukuran foto profil maksimal 2 MB");
      return;
    }
    setFileFoto(file);
    setHapusFoto(false);
    setPratinjauFoto(URL.createObjectURL(file));
  }

  const simpanProfil = useMutation({
    mutationFn: async () => {
      const foto = fileFoto ? await kompresFoto(fileFoto) : undefined;
      return apiProfil.updateProfil({ token: sesiToken(), nama: nama.trim(), foto, hapusFoto: hapusFoto || undefined });
    },
    onSuccess: (r) => {
      setNamaAwal(r.nama);
      setFileFoto(null);
      setPratinjauFoto(null);
      setHapusFoto(false);
      onNamaBerubah(r.nama);
      segarkan();
      notify("Profil berhasil disimpan");
    },
    onError: (e) => setErrorProfil(e instanceof Error ? e.message : "Gagal menyimpan profil"),
  });

  const simpanEmail = useMutation({
    mutationFn: () => apiProfil.gantiEmail({ token: sesiToken(), emailBaru: emailBaru.trim(), password: passwordEmail }),
    onSuccess: () => {
      setFormEmailTerbuka(false);
      setEmailBaru("");
      setPasswordEmail("");
      segarkan();
      notify("Email berhasil diganti. Sesi ini tetap masuk.");
    },
    onError: (e) => setErrorEmail(e instanceof Error ? e.message : "Gagal mengganti email"),
  });

  const simpanPassword = useMutation({
    mutationFn: () => apiProfil.gantiPassword({ token: sesiToken(), passwordLama, passwordBaru }),
    onSuccess: (r) => {
      setFormPasswordTerbuka(false);
      setPasswordLama("");
      setPasswordBaru("");
      setPasswordKonfirmasi("");
      segarkan();
      notify(r.sesiLainKeluar > 0
        ? `Password berhasil diganti. ${r.sesiLainKeluar} sesi perangkat lain dikeluarkan.`
        : "Password berhasil diganti.");
    },
    onError: (e) => setErrorPassword(e instanceof Error ? e.message : "Gagal mengganti password"),
  });

  const keluarSemua = useMutation({
    mutationFn: () => apiProfil.logoutSemuaSesiLain({ token: sesiToken() }),
    onSuccess: (r) => {
      setKonfirmasiKeluarSemua(false);
      segarkan();
      notify(r.keluar > 0
        ? `${r.keluar} sesi perangkat lain dikeluarkan. Sesi ini tetap masuk.`
        : "Tidak ada sesi perangkat lain.");
    },
    onError: (e) => setErrorSesi(e instanceof Error ? e.message : "Gagal mengeluarkan sesi lain"),
  });

  const fotoTampil = hapusFoto ? null : (pratinjauFoto ?? profil?.fotoUrl ?? pengguna?.fotoUrl ?? null);
  const inisial = (profil?.nama ?? pengguna?.nama ?? "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");
  const adaPerubahanProfil = nama.trim() !== namaAwal || fileFoto != null || hapusFoto;
  const kartuCls = "rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5";
  const judulKartuCls = "text-base font-bold text-[var(--text)]";
  const tombolUtamaCls = `rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60 ${btnAksi}`;
  const tombolGarisCls = `rounded-xl border border-[var(--border)] px-4 py-2.5 text-sm font-bold text-[var(--text)] disabled:opacity-60 ${btnOutline}`;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-[var(--text)]">Pengaturan Profil</h2>
        <p className="mt-0.5 text-sm text-[var(--dim)]">Kelola informasi profil, keamanan akun, dan perangkat yang sedang login.</p>
      </div>

      {profilQ.isLoading && <p className="text-sm text-[var(--dim)]">Memuat profil…</p>}
      {profilQ.isError && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">
          Gagal memuat profil. Coba muat ulang halaman.
        </p>
      )}

      <section className={kartuCls} aria-label="Informasi Profil">
        <h3 className={judulKartuCls}>Informasi Profil</h3>
        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
          {fotoTampil ? (
            <img src={fotoTampil} alt="Foto profil" className="h-20 w-20 shrink-0 rounded-full object-cover" />
          ) : (
            <span aria-hidden className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-2xl font-bold text-white">{inisial}</span>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap gap-2">
              <label className={`${tombolGarisCls} cursor-pointer`}>
                Ganti Foto
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  aria-label="Ganti foto profil"
                  className="hidden"
                  onChange={(e) => { pilihFoto(e.target.files?.[0]); e.target.value = ""; }}
                />
              </label>
              {(profil?.fotoUrl || fileFoto) && !hapusFoto && (
                <button type="button" onClick={() => { setFileFoto(null); setPratinjauFoto(null); setHapusFoto(true); }} className="rounded-xl px-4 py-2.5 text-sm font-bold text-red-600 hover:bg-[var(--surface2)] dark:text-red-400">
                  Hapus Foto
                </button>
              )}
            </div>
            <p className="mt-2 text-xs text-[var(--dim)]">Format PNG atau JPG/JPEG, ukuran di bawah 2 MB.</p>
          </div>
        </div>
        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            setErrorProfil("");
            if (nama.trim().length < 2) return setErrorProfil("Nama lengkap wajib diisi");
            simpanProfil.mutate();
          }}
        >
          <Field label="Nama Lengkap">
            <input value={nama} onChange={(e) => setNama(e.target.value)} className={inputCls} autoComplete="name" />
          </Field>
          {errorProfil && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">{errorProfil}</p>}
          <div className="mt-4 flex justify-end">
            <button type="submit" disabled={!adaPerubahanProfil || simpanProfil.isPending} className={tombolUtamaCls}>
              {simpanProfil.isPending ? "Menyimpan…" : "Simpan"}
            </button>
          </div>
        </form>
      </section>

      <section className={kartuCls} aria-label="Keamanan Akun">
        <h3 className={judulKartuCls}>Keamanan Akun</h3>
        <div className="mt-2 divide-y divide-[var(--border)]">
          <div className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--text)]">Email</p>
                <p className="truncate text-sm text-[var(--dim)]">{profil?.email ?? pengguna?.email ?? "—"}</p>
              </div>
              <button type="button" onClick={() => { setFormEmailTerbuka((b) => !b); setErrorEmail(""); }} className={tombolGarisCls}>
                Ganti Email
              </button>
            </div>
            {formEmailTerbuka && (
              <form
                className="animasi-buka mt-3 grid gap-3 sm:grid-cols-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  setErrorEmail("");
                  if (!emailBaru.trim()) return setErrorEmail("Email baru wajib diisi");
                  if (!passwordEmail) return setErrorEmail("Password saat ini wajib diisi");
                  simpanEmail.mutate();
                }}
              >
                <Field label="Email Baru">
                  <input type="email" value={emailBaru} onChange={(e) => setEmailBaru(e.target.value)} className={inputCls} autoComplete="email" />
                </Field>
                <Field label="Password Saat Ini">
                  <input type="password" value={passwordEmail} onChange={(e) => setPasswordEmail(e.target.value)} className={inputCls} autoComplete="current-password" />
                </Field>
                {errorEmail && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-300 sm:col-span-2">{errorEmail}</p>}
                <div className="flex justify-end gap-2 sm:col-span-2">
                  <button type="button" onClick={() => setFormEmailTerbuka(false)} className={tombolGarisCls}>Batal</button>
                  <button type="submit" disabled={simpanEmail.isPending} className={tombolUtamaCls}>
                    {simpanEmail.isPending ? "Menyimpan…" : "Simpan Email"}
                  </button>
                </div>
              </form>
            )}
          </div>
          <div className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[var(--text)]">Password</p>
                <p className="text-sm text-[var(--dim)]">••••••••</p>
              </div>
              <button type="button" onClick={() => { setFormPasswordTerbuka((b) => !b); setErrorPassword(""); }} className={tombolGarisCls}>
                Ganti Password
              </button>
            </div>
            {formPasswordTerbuka && (
              <form
                className="animasi-buka mt-3 grid gap-3 sm:grid-cols-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  setErrorPassword("");
                  if (!passwordLama) return setErrorPassword("Password lama wajib diisi");
                  if (!/^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9\s]).{8,}$/.test(passwordBaru)) {
                    return setErrorPassword("Password minimal 8 karakter dan harus mengandung huruf besar, angka, dan simbol");
                  }
                  if (passwordBaru !== passwordKonfirmasi) return setErrorPassword("Konfirmasi password baru tidak sama");
                  simpanPassword.mutate();
                }}
              >
                <Field label="Password Lama">
                  <input type="password" value={passwordLama} onChange={(e) => setPasswordLama(e.target.value)} className={inputCls} autoComplete="current-password" />
                </Field>
                <Field label="Password Baru">
                  <input type="password" value={passwordBaru} onChange={(e) => setPasswordBaru(e.target.value)} className={inputCls} autoComplete="new-password" />
                </Field>
                <Field label="Konfirmasi Password Baru">
                  <input type="password" value={passwordKonfirmasi} onChange={(e) => setPasswordKonfirmasi(e.target.value)} className={inputCls} autoComplete="new-password" />
                </Field>
                <p className="self-end text-xs text-[var(--dim)]">Minimal 8 karakter, ada huruf besar, angka, dan simbol. Sesi perangkat lain akan dikeluarkan.</p>
                {errorPassword && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-300 sm:col-span-2">{errorPassword}</p>}
                <div className="flex justify-end gap-2 sm:col-span-2">
                  <button type="button" onClick={() => setFormPasswordTerbuka(false)} className={tombolGarisCls}>Batal</button>
                  <button type="submit" disabled={simpanPassword.isPending} className={tombolUtamaCls}>
                    {simpanPassword.isPending ? "Menyimpan…" : "Simpan Password"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </section>

      <section className={kartuCls} aria-label="Perangkat Login">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className={judulKartuCls}>Perangkat Login</h3>
            <p className="mt-0.5 text-sm text-[var(--dim)]">Sesi yang sedang masuk ke akun ini.</p>
          </div>
          {sesi.some((s) => !s.saatIni) && !konfirmasiKeluarSemua && (
            <button type="button" onClick={() => { setKonfirmasiKeluarSemua(true); setErrorSesi(""); }} className="rounded-xl border border-red-300 px-4 py-2.5 text-sm font-bold text-red-600 disabled:opacity-60 dark:border-red-900 dark:text-red-400">
              Keluar dari Semua Perangkat Lain
            </button>
          )}
        </div>
        {konfirmasiKeluarSemua && (
          <div className="animasi-buka mt-3 rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-3">
            <p className="text-sm text-[var(--text)]">Semua sesi perangkat lain akan dikeluarkan. Sesi perangkat ini tetap masuk.</p>
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => setKonfirmasiKeluarSemua(false)} className={tombolGarisCls}>Batal</button>
              <button type="button" disabled={keluarSemua.isPending} onClick={() => keluarSemua.mutate()} className="rounded-xl bg-red-600 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60">
                {keluarSemua.isPending ? "Mengeluarkan…" : "Ya, Keluarkan"}
              </button>
            </div>
          </div>
        )}
        {errorSesi && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">{errorSesi}</p>}
        <div className="mt-2 divide-y divide-[var(--border)]">
          {sesi.length === 0 && !profilQ.isLoading && (
            <p className="py-3 text-sm text-[var(--dim)]">Tidak ada sesi tercatat.</p>
          )}
          {sesi.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--text)]">
                  {s.perangkat}
                  {s.saatIni && (
                    <span className="rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-bold text-green-800 dark:bg-green-950 dark:text-green-200">SESI SAAT INI</span>
                  )}
                </p>
                <p className="mt-0.5 text-xs text-[var(--dim)]">
                  {s.ip ? `IP ${s.ip} · ` : ""}Terakhir online {formatWaktuSesi(s.terakhirOnline)}
                </p>
              </div>
              <p className="text-xs text-[var(--dim)]">Masuk {formatWaktuSesi(s.dibuat)}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function KelolaPenggunaView({ penggunaSaya, notify }: { penggunaSaya: { id: number; nama: string; email: string; role: string; divisi: string | null } | null; notify: (m: string) => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<{ nama: string; email: string; password: string; role: Peran; divisi: string } | null>(null);
  const [editing, setEditing] = useState<Pengguna | null>(null);
  const [editNama, setEditNama] = useState("");
  const [editRole, setEditRole] = useState<Peran>("WAKIL_DIVISI");
  const [editDivisi, setEditDivisi] = useState("");
  const [resetTarget, setResetTarget] = useState<Pengguna | null>(null);
  const [passwordBaru, setPasswordBaru] = useState("");
  const [hapusTarget, setHapusTarget] = useState<Pengguna | null>(null);
  const [error, setError] = useState("");

  const daftar = useQuery({ queryKey: ["pengguna", sesiEpoch()], queryFn: () => api.listPengguna({ token: sesiToken() }) });
  const penggunaList: Pengguna[] = (daftar.data as unknown as { pengguna: Pengguna[] } | undefined)?.pengguna ?? [];
  /* Hak penuh setara Super Admin: Super Admin dan Owner (keputusan
     final Zan, 12 Des 2026) untuk Kelola Pengguna + opsi peran.
     Pengecualian: kolom Online/Terakhir Aktif hanya Super Admin. */
  const sayaSuper = penggunaSaya?.role === "SUPER_ADMIN" || penggunaSaya?.role === "OWNER";
  const lihatStatusOnline = penggunaSaya?.role === "SUPER_ADMIN";
  const jumlahSuperAdminAktif = penggunaList.filter((u) => u.role === "SUPER_ADMIN" && u.aktif).length;
  const adalahSaya = (u: Pengguna) => penggunaSaya != null && u.id === penggunaSaya.id;
  /* Super Admin terakhir yang masih aktif: tombol hapus/nonaktif/
     turun-peran dimatikan (server juga menolak bila dipaksa). */
  const superAdminTerakhir = (u: Pengguna) => u.role === "SUPER_ADMIN" && u.aktif && jumlahSuperAdminAktif <= 1;
  /* HRGA hanya boleh mengelola akun Wakil Divisi; akun OWNER /
     ADMIN / SUPER_ADMIN hanya bisa dikelola Super Admin/Owner. */
  const bolehKelolaAkun = (u: Pengguna) => sayaSuper || u.role === "WAKIL_DIVISI";

  const muatUlang = () => queryClient.invalidateQueries({ queryKey: ["pengguna", sesiEpoch()] });

  const simpanBaru = useMutation({
    mutationFn: async () => {
      if (!form) return;
      if (!form.nama.trim()) throw new Error("Nama lengkap wajib diisi");
      if (!form.email.trim()) throw new Error("Email wajib diisi");
      if (form.role === "WAKIL_DIVISI" && !form.divisi) throw new Error("Divisi wajib dipilih untuk Wakil Divisi");
      await api.createPengguna({
        token: sesiToken(),
        nama: form.nama.trim(),
        email: form.email.trim(),
        password: form.password,
        role: form.role,
        divisi: form.role === "WAKIL_DIVISI" ? form.divisi : null,
      });
    },
    onMutate: () => {
      if (!form) return { sebelumnya: undefined as { pengguna: Pengguna[] } | undefined };
      const sebelumnya = queryClient.getQueryData<{ pengguna: Pengguna[] }>(["pengguna", sesiEpoch()]);
      const baris: Pengguna = { id: -Date.now(), nama: form.nama.trim(), email: form.email.trim(), role: form.role, divisi: form.role === "WAKIL_DIVISI" ? form.divisi : null, aktif: true, dibuat: new Date().toISOString() };
      queryClient.setQueryData<{ pengguna: Pengguna[] }>(["pengguna", sesiEpoch()], (lama) => (lama ? { ...lama, pengguna: optimisPengguna(lama.pengguna, { jenis: "tambah", baris }) } : lama));
      return { sebelumnya };
    },
    onSuccess: () => {
      notify(`Akun ${form?.nama ?? ""} berhasil dibuat — bagikan email & passwordnya ke yang bersangkutan`);
      setForm(null);
      setError("");
    },
    onError: (e, _v, ctx) => {
      if (ctx?.sebelumnya) queryClient.setQueryData(["pengguna", sesiEpoch()], ctx.sebelumnya);
      setError(e instanceof Error ? e.message : "Gagal membuat akun");
    },
    onSettled: () => muatUlang(),
  });

  const simpanEdit = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      if (!editNama.trim()) throw new Error("Nama lengkap wajib diisi");
      if (editRole === "WAKIL_DIVISI" && !editDivisi) throw new Error("Divisi wajib dipilih untuk Wakil Divisi");
      await api.updatePengguna({
        token: sesiToken(),
        id: editing.id,
        nama: editNama.trim(),
        role: editRole,
        divisi: editRole === "WAKIL_DIVISI" ? editDivisi : null,
      });
    },
    onMutate: () => {
      if (!editing) return { sebelumnya: undefined as { pengguna: Pengguna[] } | undefined };
      const sebelumnya = queryClient.getQueryData<{ pengguna: Pengguna[] }>(["pengguna", sesiEpoch()]);
      queryClient.setQueryData<{ pengguna: Pengguna[] }>(["pengguna", sesiEpoch()], (lama) => (lama ? { ...lama, pengguna: optimisPengguna(lama.pengguna, { jenis: "ubah", id: editing.id, patch: { nama: editNama.trim(), role: editRole, divisi: editRole === "WAKIL_DIVISI" ? editDivisi : null } }) } : lama));
      return { sebelumnya };
    },
    onSuccess: () => {
      notify("Pengguna berhasil diubah");
      setEditing(null);
      setError("");
    },
    onError: (e, _v, ctx) => {
      if (ctx?.sebelumnya) queryClient.setQueryData(["pengguna", sesiEpoch()], ctx.sebelumnya);
      setError(e instanceof Error ? e.message : "Gagal mengubah pengguna");
    },
    onSettled: () => muatUlang(),
  });

  const resetPassword = useMutation({
    mutationFn: async () => {
      if (!resetTarget) return;
      await api.resetPasswordPengguna({ token: sesiToken(), id: resetTarget.id, password: passwordBaru });
    },
    onSuccess: () => {
      muatUlang();
      notify(`Password ${resetTarget?.nama ?? ""} berhasil direset — bagikan password barunya ke yang bersangkutan`);
      setResetTarget(null);
      setPasswordBaru("");
      setError("");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Gagal mereset password"),
  });

  const setAktif = useMutation({
    mutationFn: ({ u, aktif }: { u: Pengguna; aktif: boolean }) =>
      api.setAktifPengguna({ token: sesiToken(), id: u.id, aktif }),
    onMutate: (v: { u: Pengguna; aktif: boolean }) => {
      const sebelumnya = queryClient.getQueryData<{ pengguna: Pengguna[] }>(["pengguna", sesiEpoch()]);
      queryClient.setQueryData<{ pengguna: Pengguna[] }>(["pengguna", sesiEpoch()], (lama) => (lama ? { ...lama, pengguna: optimisPengguna(lama.pengguna, { jenis: "ubah", id: v.u.id, patch: { aktif: v.aktif } }) } : lama));
      return { sebelumnya };
    },
    onSuccess: (_d, v) => {
      notify(v.aktif ? `Akun ${v.u.nama} diaktifkan kembali` : `Akun ${v.u.nama} dinonaktifkan — tidak bisa login lagi`);
    },
    onError: (e, _v, ctx) => {
      if (ctx?.sebelumnya) queryClient.setQueryData(["pengguna", sesiEpoch()], ctx.sebelumnya);
      notify(e instanceof Error ? e.message : "Gagal mengubah status akun");
    },
    onSettled: () => muatUlang(),
  });

  const hapus = useMutation({
    mutationFn: (id: number) => api.deletePengguna({ token: sesiToken(), id }),
    onMutate: (id: number) => {
      const sebelumnya = queryClient.getQueryData<{ pengguna: Pengguna[] }>(["pengguna", sesiEpoch()]);
      queryClient.setQueryData<{ pengguna: Pengguna[] }>(["pengguna", sesiEpoch()], (lama) => (lama ? { ...lama, pengguna: optimisPengguna(lama.pengguna, { jenis: "hapus", id }) } : lama));
      return { sebelumnya };
    },
    onSuccess: () => {
      notify("Pengguna dihapus");
      setHapusTarget(null);
    },
    onError: (e, _v, ctx) => {
      if (ctx?.sebelumnya) queryClient.setQueryData(["pengguna", sesiEpoch()], ctx.sebelumnya);
      notify(e instanceof Error ? e.message : "Gagal menghapus pengguna");
    },
    onSettled: () => muatUlang(),
  });

  function bukaEdit(u: Pengguna) {
    setEditing(u);
    setEditNama(u.nama);
    setEditRole(u.role);
    setEditDivisi(u.divisi ?? "");
    setError("");
  }

  return (
    <div className="space-y-4">
      <HeaderStok
        atas="Data Master"
        judul={`Kelola Pengguna — ${penggunaList.length} akun`}
        deskripsi="Super Admin mengelola semua akun; GA dan Owner hanya bisa mengelola akun Wakil Divisi. Wakil divisi hanya bisa membuat permintaan untuk divisinya sendiri. Akun yang dinonaktifkan tidak bisa login."
        aksi={
          <button onClick={() => { setError(""); setForm({ nama: "", email: "", password: "", role: "WAKIL_DIVISI", divisi: "" }); }} className={`flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white shadow ${btnAksi}`}>
            <Plus size={16} /> Tambah Pengguna
          </button>
        }
      />

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
        {daftar.isPending && <p className="py-10 text-center text-[var(--dim)]">Memuat daftar pengguna…</p>}
        {daftar.error && (
          <div className="py-10 text-center">
            <p className="font-semibold text-red-600">Gagal memuat daftar pengguna.</p>
            <button onClick={() => daftar.refetch()} className={`mt-3 rounded-lg bg-[var(--accent)] px-4 py-2.5 font-bold text-white ${btnAksi}`}>Coba Lagi</button>
          </div>
        )}
        {daftar.data && penggunaList.length === 0 && (
          <p className="py-10 text-center text-[var(--dim)]">Belum ada pengguna lain — tambah wakil divisi lewat tombol di atas.</p>
        )}
        {daftar.data && penggunaList.length > 0 && (
          <>
            <div className="space-y-3 sm:hidden">
              {penggunaList.map((u) => (
                <div key={u.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-[var(--text)]">{u.nama}{adalahSaya(u) && <span className="ml-1 text-xs font-semibold text-[var(--dim)]">(Anda)</span>}</p>
                      <p className="truncate text-xs text-[var(--dim)]">{u.email}</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${u.aktif ? "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300" : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"}`}>{u.aktif ? "Aktif" : "Nonaktif"}</span>
                  </div>
                  <p className="mt-2 text-sm text-[var(--text)]">{labelPeran(u.role, u.divisi)}</p>
                  {lihatStatusOnline && <p className="mt-1 text-xs"><StatusOnlinePengguna u={u} /></p>}
                  <div className="mt-3 flex flex-wrap justify-end gap-2">
                    <button type="button" disabled={!bolehKelolaAkun(u)} title={bolehKelolaAkun(u) ? "Edit pengguna" : "Hanya Super Admin/Owner yang bisa mengubah akun Owner/Admin/Super Admin"} onClick={() => bukaEdit(u)} className={`rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-bold text-[var(--text)] disabled:opacity-40 ${btnOutline}`}>Edit</button>
                    <button type="button" disabled={!bolehKelolaAkun(u)} title={bolehKelolaAkun(u) ? "Reset password" : "Hanya Super Admin yang bisa mereset password akun Owner/Admin/Super Admin"} onClick={() => { setResetTarget(u); setPasswordBaru(""); setError(""); }} className={`rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-bold text-[var(--text)] disabled:opacity-40 ${btnOutline}`}>Reset Password</button>
                    <button type="button" disabled={adalahSaya(u) || superAdminTerakhir(u) || !bolehKelolaAkun(u) || setAktif.isPending} onClick={() => setAktif.mutate({ u, aktif: !u.aktif })} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-bold text-[var(--text)] disabled:opacity-40">
                      {u.aktif ? "Nonaktifkan" : "Aktifkan"}
                    </button>
                    {!adalahSaya(u) && !superAdminTerakhir(u) && bolehKelolaAkun(u) && <BtnHapus label={`Hapus pengguna ${u.nama}`} onClick={() => setHapusTarget(u)} />}
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden overflow-x-auto sm:block">
              <table className="tabel-aksi-sticky w-full min-w-[760px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                    <th className="py-2 pr-2">Nama</th>
                    <th className="py-2 pr-2">Email</th>
                    <th className="py-2 pr-2">Peran</th>
                    <th className="py-2 pr-2">Divisi</th>
                    <th className="py-2 pr-2">Status</th>
                    {lihatStatusOnline && <th className="py-2 pr-2">Online / Terakhir Aktif</th>}
                    <th className="py-2 pr-2">Dibuat</th>
                    <th className="py-2">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {penggunaList.map((u) => (
                    <tr key={u.id} className="hover:bg-[var(--surface2)]">
                      <td className="py-2.5 pr-2 font-semibold text-[var(--text)]">{u.nama}{adalahSaya(u) && <span className="ml-1 text-xs font-semibold text-[var(--dim)]">(Anda)</span>}</td>
                      <td className="py-2.5 pr-2 text-[var(--text)]">{u.email}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{labelPeran(u.role, u.divisi)}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{u.divisi ?? "—"}</td>
                      <td className="whitespace-nowrap py-2.5 pr-2"><span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${u.aktif ? "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300" : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"}`}>{u.aktif ? "Aktif" : "Nonaktif"}</span></td>
                      {lihatStatusOnline && <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]"><StatusOnlinePengguna u={u} /></td>}
                      <td className="whitespace-nowrap py-2.5 pr-2 text-[var(--text)]">{u.dibuat ? tanggalID(u.dibuat.slice(0, 10)) : "—"}</td>
                      <td className="whitespace-nowrap py-2.5">
                        <div className="aksi-pengguna-grid flex items-center gap-1.5">
                          {bolehKelolaAkun(u) ? (
                            <BtnEdit label={`Edit pengguna ${u.nama}`} onClick={() => bukaEdit(u)} />
                          ) : (
                            <span title="Hanya Super Admin/Owner yang bisa mengubah akun Owner/Admin/Super Admin" aria-label="Edit tidak tersedia" className="inline-block rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--dim)] opacity-50">
                              <Pencil size={15} />
                            </span>
                          )}
                          <button type="button" disabled={!bolehKelolaAkun(u)} onClick={() => { setResetTarget(u); setPasswordBaru(""); setError(""); }} title={bolehKelolaAkun(u) ? "Reset password" : "Hanya Super Admin yang bisa mereset password akun Owner/Admin/Super Admin"} aria-label={`Reset password ${u.nama}`} className={`rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--text)] disabled:opacity-40 ${btnOutline}`}>Reset</button>
                          <button type="button" disabled={adalahSaya(u) || superAdminTerakhir(u) || !bolehKelolaAkun(u) || setAktif.isPending} onClick={() => setAktif.mutate({ u, aktif: !u.aktif })} title={u.aktif ? "Nonaktifkan akun (tidak bisa login)" : "Aktifkan kembali"} className={`rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-xs font-bold text-[var(--text)] disabled:opacity-40 ${btnOutline}`}>
                            {u.aktif ? "Nonaktifkan" : "Aktifkan"}
                          </button>
                          {!adalahSaya(u) && !superAdminTerakhir(u) && bolehKelolaAkun(u) ? (
                            <BtnHapus label={`Hapus pengguna ${u.nama}`} onClick={() => setHapusTarget(u)} />
                          ) : (
                            <span aria-hidden="true" className="aksi-pengguna-kosong" />
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {form && (
        <ModalForm judul="Tambah Pengguna Baru" onClose={() => { setForm(null); setError(""); }} lebar="md">
          <form onSubmit={(e) => { e.preventDefault(); setError(""); simpanBaru.mutate(); }}>
            <div className="mt-4 grid gap-4">
              <Field label="Nama Lengkap">
                <input value={form.nama} onChange={(e) => setForm({ ...form, nama: e.target.value })} placeholder="Nama wakil divisi" className={inputCls} />
              </Field>
              <Field label="Email">
                <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="nama@contoh.com" className={inputCls} />
              </Field>
              <Field label="Password">
                <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Min. 8 karakter, huruf besar + angka + simbol" className={inputCls} />
              </Field>
              <Field label="Peran">
                <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Peran, divisi: e.target.value === "WAKIL_DIVISI" ? form.divisi : "" })} className={inputCls}>
                  <option value="WAKIL_DIVISI">Wakil Divisi</option>
                  {sayaSuper && <option value="OWNER">Owner</option>}
                  {sayaSuper && <option value="ADMIN">GA</option>}
                  {sayaSuper && <option value="SUPER_ADMIN">Super Admin</option>}
                </select>
              </Field>
              {form.role === "WAKIL_DIVISI" && (
                <Field label="Divisi">
                  <select value={form.divisi} onChange={(e) => setForm({ ...form, divisi: e.target.value })} className={inputCls}>
                    <option value="">Pilih divisi…</option>
                    {DIVISI_STOK.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </Field>
              )}
            </div>
            <p className="mt-2 text-xs text-[var(--dim)]">Wakil divisi login dengan email & password ini, lalu hanya bisa membuat permintaan untuk divisinya. Bagikan passwordnya langsung ke yang bersangkutan (password tidak ditampilkan lagi setelah disimpan).</p>
            {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
            <div className="mt-4 flex gap-2">
              <button type="submit" disabled={simpanBaru.isPending} className={`rounded-xl bg-[var(--accent)] px-5 py-2.5 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
                {simpanBaru.isPending ? "Menyimpan…" : "Buat Akun"}
              </button>
              <button type="button" onClick={() => { setForm(null); setError(""); }} className={`rounded-xl border border-[var(--border)] px-5 py-2.5 font-bold text-[var(--text)] ${btnOutline}`}>Batal</button>
            </div>
          </form>
        </ModalForm>
      )}

      {editing && (
        <ModalForm judul={`Edit Pengguna — ${editing.nama}`} onClose={() => { setEditing(null); setError(""); }} lebar="md">
          <form onSubmit={(e) => { e.preventDefault(); setError(""); simpanEdit.mutate(); }}>
            <div className="mt-4 grid gap-4">
              <Field label="Nama Lengkap">
                <input value={editNama} onChange={(e) => setEditNama(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Email">
                <input value={editing.email} readOnly aria-readonly className={`${inputCls} bg-[var(--surface)]`} title="Email tidak bisa diubah" />
              </Field>
              <Field label="Peran">
                <select value={editRole} disabled={adalahSaya(editing) || !bolehKelolaAkun(editing)} onChange={(e) => setEditRole(e.target.value as Peran)} className={inputCls}>
                  <option value="WAKIL_DIVISI">Wakil Divisi</option>
                  {sayaSuper && <option value="OWNER">Owner</option>}
                  {sayaSuper && <option value="ADMIN">GA</option>}
                  {sayaSuper && <option value="SUPER_ADMIN">Super Admin</option>}
                </select>
                {adalahSaya(editing) && <p className="mt-1 text-xs text-[var(--dim)]">Peran akun sendiri tidak bisa diubah di sini.</p>}
                {!bolehKelolaAkun(editing) && <p className="mt-1 text-xs text-[var(--dim)]">Hanya Super Admin/Owner yang bisa mengubah akun Owner/Admin/Super Admin.</p>}
                {superAdminTerakhir(editing) && <p className="mt-1 text-xs font-semibold text-amber-700 dark:text-amber-300">Ini Super Admin terakhir yang aktif — perannya tidak bisa diturunkan.</p>}
              </Field>
              {editRole === "WAKIL_DIVISI" && (
                <Field label="Divisi">
                  <select value={editDivisi} onChange={(e) => setEditDivisi(e.target.value)} className={inputCls}>
                    <option value="">Pilih divisi…</option>
                    {DIVISI_STOK.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </Field>
              )}
            </div>
            {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
            <div className="mt-4 flex gap-2">
              <button type="submit" disabled={simpanEdit.isPending} className={`rounded-xl bg-[var(--accent)] px-5 py-2.5 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
                {simpanEdit.isPending ? "Menyimpan…" : "Simpan Perubahan"}
              </button>
              <button type="button" onClick={() => { setEditing(null); setError(""); }} className={`rounded-xl border border-[var(--border)] px-5 py-2.5 font-bold text-[var(--text)] ${btnOutline}`}>Batal</button>
            </div>
          </form>
        </ModalForm>
      )}

      {resetTarget && (
        <ModalForm judul={`Reset Password — ${resetTarget.nama}`} onClose={() => { setResetTarget(null); setPasswordBaru(""); setError(""); }} lebar="sm">
          <form onSubmit={(e) => { e.preventDefault(); setError(""); resetPassword.mutate(); }}>
            <div className="mt-4 grid gap-4">
              <Field label="Password Baru">
                <input type="password" value={passwordBaru} onChange={(e) => setPasswordBaru(e.target.value)} placeholder="Min. 8 karakter, huruf besar + angka + simbol" className={inputCls} autoFocus />
              </Field>
            </div>
            <p className="mt-2 text-xs text-[var(--dim)]">Password lama langsung tidak berlaku. Bagikan password baru ini ke {resetTarget.nama}.</p>
            {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
            <div className="mt-4 flex gap-2">
              <button type="submit" disabled={resetPassword.isPending} className={`rounded-xl bg-[var(--accent)] px-5 py-2.5 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
                {resetPassword.isPending ? "Menyimpan…" : "Reset Password"}
              </button>
              <button type="button" onClick={() => { setResetTarget(null); setPasswordBaru(""); setError(""); }} className={`rounded-xl border border-[var(--border)] px-5 py-2.5 font-bold text-[var(--text)] ${btnOutline}`}>Batal</button>
            </div>
          </form>
        </ModalForm>
      )}

      {hapusTarget && (
        <ModalHapusStok
          judul="Hapus Pengguna?"
          isi={<>Akun <strong className="text-[var(--text)]">{hapusTarget.nama}</strong> ({hapusTarget.email}) akan dihapus permanen dan tidak bisa login lagi. Permintaan yang pernah diajukannya tetap ada di daftar (tanpa nama pengaju).</>}
          pending={hapus.isPending}
          onYa={() => hapus.mutate(hapusTarget.id)}
          onBatal={() => setHapusTarget(null)}
        />
      )}
    </div>
  );
}

/* ---------------- App utama ---------------- */

export function App() {
  useAksiStickyOverflow();
  const [user, setUser] = useState<string | null>(() =>
    localStorage.getItem("ptr-token") ? localStorage.getItem("ptr-user") : null,
  );
  const [view, setView] = useState<View>("dashboard");
  /* Geser sentuh nav bawah ala iOS (Zan, 17 Des 2026): pil mengikuti
     jari real-time; posisi = indeks menu pecahan, regang = regangan air. */
  const [geserNav, setGeserNav] = useState<{ posisi: number; regang: number } | null>(null);
  const navBawahRef = useRef<HTMLDivElement | null>(null);
  const geserNavRef = useRef<{ pointerId: number; x0: number; y0: number; xTerakhir: number; tTerakhir: number; bergerak: boolean } | null>(null);
  const abaikanKlikNavRef = useRef(false);
  const [editing, setEditing] = useState<Asset | null>(null);
  const [detail, setDetail] = useState<Asset | null>(null);
  const [hapusTarget, setHapusTarget] = useState<Asset | null>(null);
  const [notice, setNotice] = useState("");
  const [noticeKeluar, setNoticeKeluar] = useState(false);
  const [search, setSearch] = useState("");
  const [filterDivisi, setFilterDivisi] = useState("");
  const [filterLokasi, setFilterLokasi] = useState("");
  const [filterJenis, setFilterJenis] = useState("");
  const [filterRuangan, setFilterRuangan] = useState("");
  const [filterPengguna, setFilterPengguna] = useState("");
  const [filterKondisi, setFilterKondisi] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  /* Rentang harga beli + tanggal masuk (panel filter NHC, Zan 10 Des 2026). */
  const [filterHargaDari, setFilterHargaDari] = useState("");
  const [filterHargaSampai, setFilterHargaSampai] = useState("");
  const [filterTglDari, setFilterTglDari] = useState("");
  const [filterTglSampai, setFilterTglSampai] = useState("");
  /* Panel filter collapsible (default tertutup, gaya NHC). */
  const [panelFilterTerbuka, setPanelFilterTerbuka] = useState(false);
  /* Pagination Daftar Aset: 10 aset per halaman (Zan, 9 Des 2026). */
  const [halaman, setHalaman] = useState(1);
  /* Jumlah grup per halaman (Zan, 10 Des 2026): 10/25/50/100, default 10. */
  const [perHalamanAset, setPerHalamanAset] = useState(10);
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
  /* Grup Daftar Aset yang sedang dibuka (kunciGrup). */
  const [grupUnitTerbuka, setGrupUnitTerbuka] = useState<Set<string>>(new Set());
  const [printPending, setPrintPending] = useState<"" | "terpilih" | "all">("");
  const [konfirmasiHapusTerpilih, setKonfirmasiHapusTerpilih] = useState(false);
  /* Kartu Service yang sedang dibuka (plat kendaraan). */
  const [kartuPlat, setKartuPlat] = useState<string | null>(null);
  /* Grup menu sidebar/drawer yang dibuka manual (true/false eksplisit).
     Bila belum pernah di-toggle, grup halaman aktif yang terbuka. */
  const [grupTerbuka, setGrupTerbuka] = useState<Record<string, boolean>>({});
  /* Drawer menu di HP (di dalamnya menu grup yang sama dengan sidebar).
     Buka/tutup halus (Zan, 11 Des 2026): geser masuk/keluar + backdrop
     fade; reduced motion langsung buka/tutup. */
  const [drawerTerbuka, setDrawerTerbuka] = useState(false);
  /* Nav bawah hilang saat scroll ke bawah, tampil lagi scroll ke atas
     seperti iOS (Zan, 17 Des 2026). Ambang kumulatif anti-jitter. */
  const [navBawahSembunyi, setNavBawahSembunyi] = useState(false);
  const scrollTerakhirRef = useRef({ y: 0, kumulatif: 0 });
  useEffect(() => {
    const padaScroll = () => {
      const y = window.scrollY;
      const st = scrollTerakhirRef.current;
      const delta = y - st.y;
      st.y = y;
      const adaDialog = document.querySelector('[role="dialog"][aria-modal="true"]');
      if (y < 80 || adaDialog || geserNavRef.current?.bergerak) {
        st.kumulatif = 0; setNavBawahSembunyi(false); return;
      }
      if ((delta > 0) !== (st.kumulatif > 0)) st.kumulatif = 0;
      st.kumulatif += delta;
      if (st.kumulatif > 28 && y > 140) { setNavBawahSembunyi(true); st.kumulatif = 0; }
      else if (st.kumulatif < -14) { setNavBawahSembunyi(false); st.kumulatif = 0; }
    };
    window.addEventListener("scroll", padaScroll, { passive: true });
    return () => window.removeEventListener("scroll", padaScroll);
  }, []);
  const [drawerKeluar, setDrawerKeluar] = useState(false);
  /* Mode terang/gelap sesudah login (Zan, 17 Des 2026): pilihan di
     navbar tersimpan di localStorage; belum pernah memilih = ikuti
     sistem (termasuk saat sistem berubah). Hanya .ga-shell yang
     memakai data-theme ini — halaman login tidak ikut berubah. */
  const [tema, setTema] = useState<"terang" | "gelap">(() => {
    try {
      const tersimpan = localStorage.getItem("ptr-tema");
      if (tersimpan === "terang" || tersimpan === "gelap") return tersimpan;
    } catch { /* abaikan */ }
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "gelap" : "terang";
  });
  /* Perpindahan terang/gelap halus tanpa kedip (Zan, 17 Des 2026):
     kelas tema-berpindah menyalakan transisi warna seluruh UI
     sesaat, lalu dilepas supaya animasi lain tidak terganggu. */
  const [temaBerpindah, setTemaBerpindah] = useState(false);
  const temaTimerRef = useRef<number | null>(null);
  function tandaiTemaBerpindah() {
    setTemaBerpindah(true);
    if (temaTimerRef.current) window.clearTimeout(temaTimerRef.current);
    temaTimerRef.current = window.setTimeout(() => setTemaBerpindah(false), 450);
  }
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const ikutiSistem = () => {
      try {
        if (localStorage.getItem("ptr-tema")) return;
      } catch { /* abaikan */ }
      tandaiTemaBerpindah();
      setTema(mq.matches ? "gelap" : "terang");
    };
    mq.addEventListener("change", ikutiSistem);
    return () => mq.removeEventListener("change", ikutiSistem);
  }, []);
  function gantiTema() {
    tandaiTemaBerpindah();
    setTema((t) => {
      const berikut = t === "gelap" ? "terang" : "gelap";
      try { localStorage.setItem("ptr-tema", berikut); } catch { /* abaikan */ }
      return berikut;
    });
  }
  /* Menu nama pengguna di navbar (dropdown berisi Keluar). */
  const [menuPenggunaTerbuka, setMenuPenggunaTerbuka] = useState(false);
  const menuPenggunaRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!menuPenggunaTerbuka) return;
    const klikLuar = (e: MouseEvent) => {
      if (menuPenggunaRef.current && !menuPenggunaRef.current.contains(e.target as Node)) {
        setMenuPenggunaTerbuka(false);
      }
    };
    const tombolEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuPenggunaTerbuka(false);
    };
    document.addEventListener("mousedown", klikLuar);
    document.addEventListener("keydown", tombolEscape);
    return () => {
      document.removeEventListener("mousedown", klikLuar);
      document.removeEventListener("keydown", tombolEscape);
    };
  }, [menuPenggunaTerbuka]);
  const timerDrawer = useRef<number | null>(null);
  const bukaDrawer = () => {
    if (timerDrawer.current != null) window.clearTimeout(timerDrawer.current);
    setDrawerKeluar(false);
    setDrawerTerbuka(true);
  };
  const tutupDrawer = () => {
    if (drawerKeluar) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setDrawerTerbuka(false); return; }
    setDrawerKeluar(true);
    timerDrawer.current = window.setTimeout(() => { setDrawerTerbuka(false); setDrawerKeluar(false); }, 200);
  };
  /* Pesan di layar login setelah auto-logout idle / sesi berakhir. */
  const [pesanLogin, setPesanLogin] = useState("");
  const [peringatanIdle, setPeringatanIdle] = useState(false);
  const aktivitasTerakhirRef = useRef(Date.now());
  const pingTerakhirRef = useRef(0);
  const peringatanIdleRef = useRef(false);
  const keluarRef = useRef<(pesan?: string) => void>(() => undefined);
  const queryClient = useQueryClient();

  const data = useQuery({ queryKey: ["data", sesiEpoch()], queryFn: () => api.getData({ token: sesiToken() }), enabled: !!user });
  /* Preload grafik dashboard paralel dengan getData sesudah login,
     supaya chunk recharts sudah siap saat dashboard tampil. */
  useEffect(() => { if (user) void muatRecharts(); }, [user]);

  /* Peran pengguna dari server (getData.pengguna): ADMIN = HRGA,
     WAKIL_DIVISI = wakil satu divisi. Wakil hanya melihat Permintaan
     Divisi (viewAktif dipaksa ke sana di bawah + di render). */
  const pengguna = data.data?.pengguna ?? null;
  const isWakil = pengguna?.role === "WAKIL_DIVISI";
  const viewAktif: View = isWakil && view !== "profil" ? "stok-permintaan" : view;

  /* Ganti akun (logout/login) tidak boleh mewariskan apa pun dari
     pengguna sebelumnya: cache query dibuang (prefix ["data"] &
     ["pengguna"] mencakup semua epoch) dan state layar direset.
     Dipanggil SEBELUM setUser berganti supaya frame pertama pengguna
     baru tidak pernah menampilkan menu/data/harga pengguna lama. */
  function bersihkanCachePengguna() {
    void queryClient.cancelQueries({ queryKey: ["data"] });
    void queryClient.cancelQueries({ queryKey: ["pengguna"] });
    queryClient.removeQueries({ queryKey: ["data"] });
    queryClient.removeQueries({ queryKey: ["pengguna"] });
  }

  function resetStatePengguna() {
    setView("dashboard");
    setEditing(null);
    setDetail(null);
    setHapusTarget(null);
    setNotice("");
    setSearch("");
    setFilterDivisi("");
    setFilterLokasi("");
    setFilterJenis("");
    setFilterRuangan("");
    setFilterPengguna("");
    setFilterKondisi("");
    setFilterStatus("");
    setFilterHargaDari("");
    setFilterHargaSampai("");
    setFilterTglDari("");
    setFilterTglSampai("");
    setPanelFilterTerbuka(false);
    setHalaman(1);
    setSortKey(null);
    setSortArah("asc");
    setTerpilihPrint([]);
    setGrupUnitTerbuka(new Set());
    setPrintPending("");
    setKonfirmasiHapusTerpilih(false);
    setKartuPlat(null);
    setGrupTerbuka({});
    setDrawerTerbuka(false);
    setDrawerKeluar(false);
    setMenuPenggunaTerbuka(false);
  }

  /* Keluar (manual / auto-logout idle / sesi ditolak server). HARUS
     didefinisikan + dipasang ke keluarRef DI SINI, sebelum early return
     login/gerbang identitas: pada muat pertama dengan sesi tersimpan
     yang sudah kedaluwarsa, pengguna tidak pernah termuat sehingga
     render berhenti di gerbang identitas — bila keluarRef baru dipasang
     setelah gerbang itu, efek "sesi berakhir" memanggil fungsi kosong
     dan yang tampil layar "Gagal memuat data." (bug Zan, 13 Des 2026). */
  function keluar(pesan?: string) {
    /* onClick={keluar} meneruskan event klik — hanya string yang
       dianggap pesan layar login (auto-logout idle / sesi berakhir). */
    setPesanLogin(typeof pesan === "string" ? pesan : "");
    peringatanIdleRef.current = false;
    setPeringatanIdle(false);
    const token = sesiToken();
    if (token) void api.logout({ token }).catch(() => undefined);
    /* Buang cache + state pengguna ini sekarang juga — jangan tunggu
       login berikutnya; data (termasuk harga) tidak boleh tertinggal
       di memori browser untuk akun lain yang masuk sesudahnya. */
    bersihkanCachePengguna();
    resetStatePengguna();
    setScanDetailTunda(null);
    localStorage.removeItem("ptr-user");
    localStorage.removeItem("ptr-token");
    localStorage.removeItem("ptr-sesi-epoch");
    localStorage.removeItem("ptr-aktivitas-terakhir");
    setUser(null);
  }
  keluarRef.current = keluar;

  /* Pesan layar login untuk sesi yang ditolak server: idle memakai
     pesan idle yang sudah ada, akun dinonaktifkan diteruskan apa
     adanya, sisanya pesan ramah generik. */
  function pesanSesiBerakhir(pesanServer: string): string {
    if (pesanServer.includes("tidak ada aktivitas")) return PESAN_SESI_IDLE;
    if (pesanServer.includes("dinonaktifkan")) return pesanServer;
    return "Sesi berakhir, silakan login lagi.";
  }

  /* 401 dari request terautentikasi mana pun (pemuatan data, mutasi,
     ping sesi): shim API mengirim event ini — langsung kembali ke
     layar login. Penjaga anti-loop: hanya jalan bila masih ada user;
     keluar() mengosongkan user sehingga event berikutnya diabaikan,
     dan logout sendiri dikecualikan di shim. */
  useEffect(() => {
    if (!user) return;
    const saatSesiBerakhir = (e: Event) => {
      const pesan = (e as CustomEvent<{ pesan?: string }>).detail?.pesan ?? "";
      keluarRef.current(pesanSesiBerakhir(pesan));
    };
    window.addEventListener("ptr-sesi-berakhir", saatSesiBerakhir);
    return () => window.removeEventListener("ptr-sesi-berakhir", saatSesiBerakhir);
  }, [user]);

  /* Toast/notice: muncul halus, memudar keluar sesaat sebelum hilang
     (total tetap 5 detik seperti sebelumnya). */
  useEffect(() => {
    if (!notice) return;
    setNoticeKeluar(false);
    const tKeluar = setTimeout(() => setNoticeKeluar(true), 4820);
    const t = setTimeout(() => setNotice(""), 5000);
    return () => { clearTimeout(tKeluar); clearTimeout(t); };
  }, [notice]);

  /* Pencarian/filter/urutan berubah → kembali ke halaman 1. */
  useEffect(() => {
    setHalaman(1);
  }, [search, filterDivisi, filterLokasi, filterJenis, filterRuangan, filterPengguna, filterKondisi, filterStatus, filterHargaDari, filterHargaSampai, filterTglDari, filterTglSampai, sortKey, sortArah]);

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

  /* Grup halaman aktif otomatis terbuka saat pindah halaman. HARUS di sini
     (sebelum early return login) — hook tidak boleh ada setelah return. */
  useEffect(() => {
    const g = GRUP_VIEW[viewAktif];
    if (g) setGrupTerbuka((prev) => (prev[g] ? prev : { ...prev, [g]: true }));
  }, [viewAktif]);

  /* Wakil divisi: halaman awal adalah Permintaan Divisi, dan itu
     satu-satunya halaman kerja wakil — tetapi Pengaturan Profil
     tetap boleh dibuka wakil seperti peran lain (Zan, 17 Des 2026).
     Efek ini menjaga wakil tetap di Permintaan/Profil walau view
     sempat berubah (mis. setelah login yang awalnya membuka
     dashboard). */
  useEffect(() => {
    if (isWakil && view !== "stok-permintaan" && view !== "profil") setView("stok-permintaan");
  }, [isWakil, view]);

  /* Sesi idle timeout 20 menit (Zan, 11 Des 2026): aktivitas pengguna
     mereset timer + ping sentuhSesi ter-throttle ke server; idle
     melewati batas -> logout sendiri (purge cache seperti logout
     manual) dengan pesan di layar login. Peringatan muncul 1 menit
     sebelum batas (atau separuh batas bila batas diperkecil untuk QA)
     dengan tombol "Tetap masuk". Aktivitas di tab lain ikut mereset
     lewat localStorage + storage event, supaya tab yang ditinggal
     tidak me-logout pengguna yang sedang aktif di tab sebelah. */
  useEffect(() => {
    if (!user) return;
    const maks = sesiIdleMaksMs();
    const peringatanMs = Math.min(60_000, Math.floor(maks / 2));
    const pingMinMs = Math.min(50_000, Math.floor(maks / 4));
    aktivitasTerakhirRef.current = Date.now();
    pingTerakhirRef.current = Date.now();
    let tulisTerakhir = 0;
    const pingServer = (paksa = false) => {
      const sekarang = Date.now();
      if (!paksa && sekarang - pingTerakhirRef.current < pingMinMs) return;
      pingTerakhirRef.current = sekarang;
      void apiSesi.sentuhSesi({ token: sesiToken() }).catch(() => undefined);
    };
    const catatAktivitas = () => {
      const sekarang = Date.now();
      if (sekarang - aktivitasTerakhirRef.current < 1000 && !peringatanIdleRef.current) return;
      aktivitasTerakhirRef.current = sekarang;
      if (peringatanIdleRef.current) {
        peringatanIdleRef.current = false;
        setPeringatanIdle(false);
      }
      if (sekarang - tulisTerakhir >= 5000) {
        tulisTerakhir = sekarang;
        try { localStorage.setItem("ptr-aktivitas-terakhir", String(sekarang)); } catch { /* abaikan */ }
      }
      pingServer();
    };
    const cekIdle = () => {
      const idle = Date.now() - aktivitasTerakhirRef.current;
      if (idle > maks) {
        keluarRef.current(PESAN_SESI_IDLE);
      } else if (idle >= maks - peringatanMs && !peringatanIdleRef.current) {
        peringatanIdleRef.current = true;
        setPeringatanIdle(true);
      }
    };
    const saatTerlihat = () => {
      if (document.visibilityState !== "visible") return;
      /* Kembali ke tab: bila sudah melewati batas, logout sekarang
         juga (timer tab tersembunyi bisa ter-throttle browser);
         bila belum, kehadiran pengguna adalah aktivitas. */
      if (Date.now() - aktivitasTerakhirRef.current > maks) cekIdle();
      else catatAktivitas();
    };
    const saatStorage = (e: StorageEvent) => {
      if (e.key !== "ptr-aktivitas-terakhir" || !e.newValue) return;
      const t = Number(e.newValue);
      if (t > aktivitasTerakhirRef.current) {
        aktivitasTerakhirRef.current = t;
        if (peringatanIdleRef.current) {
          peringatanIdleRef.current = false;
          setPeringatanIdle(false);
        }
      }
    };
    const peristiwa = ["pointerdown", "keydown", "touchstart", "wheel", "mousemove"] as const;
    for (const nama of peristiwa) window.addEventListener(nama, catatAktivitas, { passive: true });
    window.addEventListener("scroll", catatAktivitas, { passive: true, capture: true });
    document.addEventListener("visibilitychange", saatTerlihat);
    window.addEventListener("storage", saatStorage);
    const interval = setInterval(cekIdle, 1000);
    return () => {
      for (const nama of peristiwa) window.removeEventListener(nama, catatAktivitas);
      window.removeEventListener("scroll", catatAktivitas, { capture: true });
      document.removeEventListener("visibilitychange", saatTerlihat);
      window.removeEventListener("storage", saatStorage);
      clearInterval(interval);
    };
  }, [user]);

  /* Sesi ditolak server (idle >20 menit / berakhir): jangan tampilkan
     "Gagal memuat data" — langsung kembali ke layar login dengan
     pesan yang jelas. Ini juga jalur tutup-tab-lalu-buka-lagi setelah
     >20 menit: getData pertama ditolak server, pengguna masuk lagi. */
  useEffect(() => {
    if (!user) return;
    const err = data.error as (Error & { status?: number }) | null;
    const pesan = err instanceof Error ? err.message : "";
    if (err?.status === 401 || pesan.includes("Sesi berakhir") || pesan.includes("dinonaktifkan")) {
      keluarRef.current(pesanSesiBerakhir(pesan));
    }
  }, [user, data.error]);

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
    /* Judul tab per view (Zan, 11 Des 2026): keenam view Stok sempat
       tidak ada di map ini sehingga judul tab jadi "undefined | PT
       Pintu Tiga Raharja". Fallback ?? menjaga view baru di masa
       depan tidak pernah menampilkan "undefined" lagi. */
    const judul: Record<View, string> = {
      dashboard: "Dashboard Aset",
      aset: "Aset",
      "dashboard-kendaraan": "Dashboard Kendaraan",
      kendaraan: "Data Kendaraan",
      "monitoring-service": "Monitoring Service",
      "kartu-service": "Kartu Service",
      tambah: "Tambah Aset",
      master: "Master Data",
      "kelola-pengguna": "Kelola Pengguna",
      "riwayat-perubahan": "Riwayat Perubahan",
      profil: "Pengaturan Profil",
      "stok-barang": "Stok Gudang",
      "stok-transaksi": "Keluar Masuk Barang",
      "stok-permintaan": "Permintaan Divisi",
      "stok-summary-bulanan": "Summary Bulanan",
      "stok-summary-mingguan": "Summary Mingguan",
      "stok-pengadaan": "Pengadaan Barang",
    };
    document.title = `${judul[viewAktif] ?? "Sistem Manajemen GA"} | ${BRAND}`;
  }, [scanId, user, detail, editing, viewAktif]);

  const hapusAset = useMutation({
    mutationFn: (id: number) => api.deleteAsset({ token: sesiToken(), id }),
    onSuccess: (_res, id) => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
      setNotice(`Aset ${hapusTarget?.kode ?? id} dihapus`);
      setTerpilihPrint((prev) => prev.filter((x) => x !== id));
      setHapusTarget(null);
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "Gagal menghapus aset"),
  });

  const hapusTerpilih = useMutation({
    mutationFn: (ids: number[]) => api.deleteAssets({ token: sesiToken(), ids }),
    onSuccess: (res, ids) => {
      queryClient.invalidateQueries({ queryKey: ["data", sesiEpoch()] });
      setNotice(`${res.dihapus} aset terpilih dihapus`);
      setTerpilihPrint((prev) => prev.filter((id) => !ids.includes(id)));
      setKonfirmasiHapusTerpilih(false);
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "Gagal menghapus aset terpilih"),
  });

  const assets = useMemo(() => data.data?.assets ?? [], [data.data]);
  const masters = data.data?.masters ?? [];
  const stats = data.data?.stats;
  /* Filter cascading (Zan, 10 Des 2026): opsi tiap dropdown dihitung dari
     unit yang cocok dengan pencarian + filter lain yang aktif (bukan
     dirinya sendiri), jadi opsi yang tampil hanya yang masih ada datanya.
     Filter diterapkan ke UNIT; grup dibentuk setelah filter. */
  const qCari = search.trim().toLowerCase();
  const cocokCari = (a: Asset) =>
    !qCari ||
    [a.kode, a.nama, a.spesifikasi ?? "", a.jenis, a.divisi, a.ruangan ?? "", a.pengguna ?? ""]
      .join(" ")
      .toLowerCase()
      .includes(qCari);
  function cocokFilter(
    a: Asset,
    kecuali?: "divisi" | "lokasi" | "jenis" | "ruangan" | "pengguna" | "kondisi" | "status",
  ) {
    if (kecuali !== "divisi" && filterDivisi && a.divisi !== filterDivisi) return false;
    if (kecuali !== "lokasi" && filterLokasi && (a.lokasi ?? "") !== filterLokasi) return false;
    if (kecuali !== "jenis" && filterJenis && a.jenis !== filterJenis) return false;
    if (kecuali !== "ruangan" && filterRuangan && (a.ruangan ?? "") !== filterRuangan) return false;
    if (kecuali !== "pengguna" && filterPengguna && (a.pengguna ?? "") !== filterPengguna) return false;
    if (kecuali !== "kondisi" && filterKondisi && a.keterangan !== filterKondisi) return false;
    if (kecuali !== "status" && filterStatus && a.status !== filterStatus) return false;
    /* Rentang harga beli + tanggal masuk (bukan dropdown — selalu ikut
       menyempitkan opsi dropdown lain, tapi tidak punya opsi sendiri). */
    const dari = filterHargaDari === "" ? null : Number(filterHargaDari);
    const sampai = filterHargaSampai === "" ? null : Number(filterHargaSampai);
    if (dari != null && a.hargaBeli < dari) return false;
    if (sampai != null && a.hargaBeli > sampai) return false;
    if (filterTglDari && a.tanggalMasuk < filterTglDari) return false;
    if (filterTglSampai && a.tanggalMasuk > filterTglSampai) return false;
    return true;
  }
  const dasarCari = assets.filter(cocokCari);
  const filtered = dasarCari.filter((a) => cocokFilter(a));
  const opsiDivisi = opsiFilter(dasarCari.filter((a) => cocokFilter(a, "divisi")), (a) => a.divisi);
  const opsiLokasi = opsiFilter(dasarCari.filter((a) => cocokFilter(a, "lokasi")), (a) => a.lokasi);
  const opsiJenis = opsiFilter(dasarCari.filter((a) => cocokFilter(a, "jenis")), (a) => a.jenis);
  const opsiRuangan = opsiFilter(dasarCari.filter((a) => cocokFilter(a, "ruangan")), (a) => a.ruangan);
  const opsiPengguna = opsiFilter(dasarCari.filter((a) => cocokFilter(a, "pengguna")), (a) => a.pengguna);
  const opsiKondisi = opsiFilter(dasarCari.filter((a) => cocokFilter(a, "kondisi")), (a) => a.keterangan);
  const opsiStatus = opsiFilter(dasarCari.filter((a) => cocokFilter(a, "status")), (a) => a.status);

  /* Pilihan filter yang jadi tidak valid karena filter lain berubah
     dibersihkan otomatis — jangan biarkan keadaan buntu 0 baris karena
     opsi basi. Menghapus satu filter mengembalikan opsi filter lain. */
  useEffect(() => {
    if (filterDivisi && !opsiDivisi.includes(filterDivisi)) setFilterDivisi("");
    if (filterLokasi && !opsiLokasi.includes(filterLokasi)) setFilterLokasi("");
    if (filterJenis && !opsiJenis.includes(filterJenis)) setFilterJenis("");
    if (filterRuangan && !opsiRuangan.includes(filterRuangan)) setFilterRuangan("");
    if (filterPengguna && !opsiPengguna.includes(filterPengguna)) setFilterPengguna("");
    if (filterKondisi && !opsiKondisi.includes(filterKondisi)) setFilterKondisi("");
    if (filterStatus && !opsiStatus.includes(filterStatus)) setFilterStatus("");
  }, [search, filterDivisi, filterLokasi, filterJenis, filterRuangan, filterPengguna, filterKondisi, filterStatus, filterHargaDari, filterHargaSampai, filterTglDari, filterTglSampai]);

  /* Jumlah filter aktif di panel (untuk badge tombol filter). */
  const jumlahFilterAktif = [
    filterDivisi, filterLokasi, filterJenis, filterRuangan, filterPengguna,
    filterKondisi, filterStatus, filterHargaDari, filterHargaSampai, filterTglDari, filterTglSampai,
  ].filter(Boolean).length;
  function resetFilterAset() {
    setFilterDivisi("");
    setFilterLokasi("");
    setFilterJenis("");
    setFilterRuangan("");
    setFilterPengguna("");
    setFilterKondisi("");
    setFilterStatus("");
    setFilterHargaDari("");
    setFilterHargaSampai("");
    setFilterTglDari("");
    setFilterTglSampai("");
  }
  const terurut = useMemo(
    () => urutkanAset(filtered, sortKey, sortArah),
    [filtered, sortKey, sortArah],
  );
  /* Pagination: 10 GRUP per halaman (unit dihitung di dalam grup).
     "Pilih Semua"/Print All tetap memakai `filtered`/`terurut` utuh
     (bukan halaman aktif), jadi pilihan tidak hilang saat pindah halaman. */
  const grup = kelompokkanAset(terurut);
  const totalHalaman = Math.max(1, Math.ceil(grup.length / perHalamanAset));
  const halamanAktif = Math.min(halaman, totalHalaman);
  const grupHalaman = grup.slice(
    (halamanAktif - 1) * perHalamanAset,
    halamanAktif * perHalamanAset,
  );
  const tampilDari = grup.length === 0 ? 0 : (halamanAktif - 1) * perHalamanAset + 1;
  const tampilSampai = Math.min(halamanAktif * perHalamanAset, grup.length);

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

  /* Centang grup = semua unit di dalamnya (indeterminate bila sebagian). */
  function toggleGrupUnit(kunci: string) {
    setGrupUnitTerbuka((prev) => {
      const next = new Set(prev);
      if (next.has(kunci)) next.delete(kunci);
      else next.add(kunci);
      return next;
    });
  }
  function grupSemuaTerpilih(g: GrupAset) {
    return g.units.every((u) => terpilihPrint.includes(u.id));
  }
  function grupSebagianTerpilih(g: GrupAset) {
    const n = g.units.filter((u) => terpilihPrint.includes(u.id)).length;
    return n > 0 && n < g.units.length;
  }
  function toggleGrupTerpilih(g: GrupAset) {
    const ids = g.units.map((u) => u.id);
    if (grupSemuaTerpilih(g)) setTerpilihPrint((prev) => prev.filter((id) => !ids.includes(id)));
    else setTerpilihPrint((prev) => [...new Set([...prev, ...ids])]);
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
        pesanAwal={pesanLogin}
        onLogin={(nama, token) => {
          setPesanLogin("");
          /* Pengguna baru mulai dari nol: buang cache + state pengguna
             sebelumnya dan buat epoch sesi baru SEBELUM setUser, supaya
             query pertama pengguna ini tidak pernah membaca data lama.
             scanDetailTunda sengaja dipertahankan (detail dari QR publik
             dibuka begitu login + data termuat). */
          bersihkanCachePengguna();
          resetStatePengguna();
          localStorage.setItem("ptr-user", nama);
          localStorage.setItem("ptr-token", token);
          localStorage.setItem("ptr-sesi-epoch", epochBaru());
          setUser(nama);
        }}
      />
    );
  }

  /* Gerbang identitas: selama profil pengguna saat ini belum termuat
     dari server, JANGAN render shell aplikasi sama sekali — menu,
     chip peran, dan data semuanya bergantung pada peran, dan menebak
     (mis. menu lengkap + chip "HRGA") adalah persis flicker/bocor
     tampilan yang diperbaiki di sini. Layar ini juga yang tampil pada
     muat pertama sesi tersimpan dan sesaat setelah ganti akun. */
  /* Error sesi (401) tidak pernah ditampilkan sebagai "Gagal memuat
     data." — efek di atas sedang mengalihkan ke layar login; layar
     error generik hanya untuk kegagalan non-sesi (jaringan/server). */
  const errData = data.error as (Error & { status?: number }) | null;
  const errSesi =
    errData?.status === 401 ||
    (errData instanceof Error &&
      (errData.message.includes("Sesi berakhir") || errData.message.includes("dinonaktifkan")));

  if (!pengguna) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[var(--bg)] px-4 text-center">
        <LogoPtr className="h-14 w-14" />
        {data.error && !errSesi ? (
          <>
            <p className="font-semibold text-red-600">Gagal memuat data.</p>
            <div className="flex gap-2">
              <button onClick={() => data.refetch()} className={`rounded-lg bg-[var(--accent)] px-4 py-2.5 font-bold text-white ${btnAksi}`}>
                Coba Lagi
              </button>
              <button onClick={keluar} className={`flex items-center gap-2 rounded-lg border border-[var(--border)] px-4 py-2.5 font-bold text-[var(--text)] ${btnOutline}`}>
                <LogOut size={15} /> Keluar
              </button>
            </div>
          </>
        ) : (
          <p role="status" className="text-[var(--dim)]">Memuat data…</p>
        )}
      </div>
    );
  }

  /* Sub menu: grup Aset dan grup Kendaraan, masing-masing punya
     dashboard dan daftarnya sendiri. Nav bawah HP menampilkan
     subsetnya (Dashboard Kendaraan dibuka dari sidebar desktop atau
     tombol di Data Kendaraan). Menu Scan QR TIDAK ditambahkan kembali
     (dihapus atas permintaan Zan, 9 Des 2026; halaman publik /scan/<id>
     tetap bisa dibuka dari QR label). */
  const nav: Array<{ view: View; label: string; short: string; icon: ReactNode; grup: string; bawah?: boolean }> = [
    /* Grup Aset di ATAS Stok (Zan, 11 Des 2026; sebelumnya Stok di atas
       Aset, 10 Des 2026): urutan array menentukan urutan grup di sidebar
       — Aset paling atas, lalu Stok, Kendaraan, Lainnya. Bottom
       navigation 5 item (Zan, 11 Des 2026): Dash, Aset, Kendaraan,
       Stok, Master — urutan eksplisit di URUTAN_BAWAH, TIDAK berubah.
       "Tambah" dihapus dari nav bawah DAN sidebar (Zan, 11 Des 2026):
       tombol Tambah Aset sudah ada di dalam menu Aset (Daftar Aset dan
       Dashboard); "Stok" membuka Stok Gudang. View "tambah" sendiri
       tetap ada untuk alur tambah/edit aset. */
    { view: "dashboard", label: "Dashboard Aset", short: "Dash", icon: <LayoutDashboard size={18} />, grup: "Aset", bawah: true },
    { view: "aset", label: "Daftar Aset", short: "Aset", icon: <ClipboardList size={18} />, grup: "Aset", bawah: true },
    { view: "stok-barang", label: "Stok Gudang", short: "Stok", icon: <Package size={18} />, grup: "Stok", bawah: true },
    { view: "stok-transaksi", label: "Keluar Masuk Barang", short: "Keluar Masuk", icon: <ArrowLeftRight size={18} />, grup: "Stok" },
    { view: "stok-permintaan", label: "Permintaan Divisi", short: "Permintaan", icon: <ClipboardList size={18} />, grup: "Stok" },
    { view: "stok-summary-bulanan", label: "Summary Bulanan", short: "Summary Bln", icon: <CalendarDays size={18} />, grup: "Stok" },
    { view: "stok-summary-mingguan", label: "Summary Mingguan", short: "Summary Mgg", icon: <CalendarRange size={18} />, grup: "Stok" },
    { view: "stok-pengadaan", label: "Pengadaan Barang", short: "Pengadaan", icon: <ShoppingCart size={18} />, grup: "Stok" },
    { view: "dashboard-kendaraan", label: "Dashboard Kendaraan", short: "Dash Kend.", icon: <LayoutDashboard size={18} />, grup: "Kendaraan" },
    { view: "kendaraan", label: "Data Kendaraan", short: "Kendaraan", icon: <Car size={18} />, grup: "Kendaraan", bawah: true },
    { view: "monitoring-service", label: "Monitoring Service", short: "Servis", icon: <Wrench size={18} />, grup: "Kendaraan" },
    { view: "master", label: "Data Master", short: "Master", icon: <Database size={18} />, grup: "Lainnya", bawah: true },
    { view: "kelola-pengguna", label: "Kelola Pengguna", short: "Pengguna", icon: <Users size={18} />, grup: "Lainnya" },
    { view: "riwayat-perubahan", label: "Riwayat Perubahan", short: "Riwayat", icon: <History size={18} />, grup: "Lainnya" },
  ];

  /* Wakil divisi hanya melihat Permintaan Divisi (Zan, 11 Des 2026):
     sidebar/drawer/nav bawah difilter di sini; penegakan sesungguhnya
     ada di server (getData + aksi admin-only). */
  const bolehRiwayat = pengguna?.role === "SUPER_ADMIN" || pengguna?.role === "OWNER";
  const navTampil = isWakil
    ? nav.filter((n) => n.view === "stok-permintaan")
    : nav.filter((n) => n.view !== "riwayat-perubahan" || bolehRiwayat);

  /* Urutan bottom navigation mobile (Zan, 11 Des 2026): Dash, Aset,
     Kendaraan, Stok, Master. Dipisah dari urutan array nav (yang mengatur
     sidebar: Aset di atas Stok) supaya nav bawah tetap ke-4 untuk Stok. */
  const URUTAN_BAWAH: View[] = ["dashboard", "aset", "kendaraan", "stok-barang", "master"];

  /* Nav bawah wakil: hanya Permintaan (1 kolom — jumlah kolom harus sama
     dengan jumlah tombol, seperti pelajaran grid-cols-5 di atas). */
  const bawahTampil: View[] = isWakil ? ["stok-permintaan"] : URUTAN_BAWAH;

  /* keluar() didefinisikan sebelum early return (lihat di atas) supaya
     sesi kedaluwarsa pada muat pertama langsung ke layar login. */

  /* Tombol "Tetap masuk" di peringatan idle: aktivitas + ping paksa
     ke server supaya last_seen_at ikut segar saat itu juga. */
  function tetapMasuk() {
    aktivitasTerakhirRef.current = Date.now();
    peringatanIdleRef.current = false;
    setPeringatanIdle(false);
    pingTerakhirRef.current = Date.now();
    void apiSesi.sentuhSesi({ token: sesiToken() }).catch(() => undefined);
    try { localStorage.setItem("ptr-aktivitas-terakhir", String(Date.now())); } catch { /* abaikan */ }
  }

  function go(v: View) {
    /* Wakil divisi tidak bisa pindah ke menu kerja lain (pengaman UI;
       server juga menolak aksinya). Pengaturan Profil pengecualian:
       semua peran yang login boleh membuka profilnya sendiri. */
    if (isWakil && v !== "stok-permintaan" && v !== "profil") return;
    if (v !== "tambah") setEditing(null);
    if (v !== "kartu-service") setKartuPlat(null);
    setView(v);
  }

  /* --- Geser jari di nav bawah (iOS Liquid Glass) ---
     Pointer Events + setPointerCapture: pil mengikuti sentuhan selama
     jari belum lepas; lepas = menetap ke menu terdekat; cancel/keluar
     jauh dari bar = batal, kembali ke menu aktif. Tap biasa tetap klik. */
  const kurangiGerak = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function posisiDariSentuhan(clientX: number) {
    const el = navBawahRef.current;
    if (!el || bawahTampil.length < 2) return null;
    const r = el.getBoundingClientRect();
    const lebarSel = r.width / bawahTampil.length;
    const mentah = (clientX - r.left) / lebarSel - 0.5;
    return Math.min(bawahTampil.length - 1, Math.max(0, mentah));
  }
  function navPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (bawahTampil.length < 2 || kurangiGerak()) return;
    geserNavRef.current = { pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, xTerakhir: e.clientX, tTerakhir: e.timeStamp, bergerak: false };
  }
  function navPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const g = geserNavRef.current;
    if (!g || e.pointerId !== g.pointerId) return;
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    if (!g.bergerak) {
      if (Math.abs(dx) < 6) return;
      if (Math.abs(dy) > Math.abs(dx) * 1.4) { geserNavRef.current = null; return; }
      g.bergerak = true;
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* abaikan */ }
    }
    const posisi = posisiDariSentuhan(e.clientX);
    if (posisi === null) return;
    const dt = Math.max(1, e.timeStamp - g.tTerakhir);
    const kecepatan = Math.abs(e.clientX - g.xTerakhir) / dt; // px/ms
    g.xTerakhir = e.clientX; g.tTerakhir = e.timeStamp;
    setGeserNav({ posisi, regang: Math.min(0.22, kecepatan * 0.14) });
  }
  function navPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const g = geserNavRef.current;
    if (!g || e.pointerId !== g.pointerId) return;
    geserNavRef.current = null;
    if (!g.bergerak) return; // tap biasa: biarkan onClick tombol jalan
    abaikanKlikNavRef.current = true;
    const el = navBawahRef.current;
    const r = el?.getBoundingClientRect();
    const diDalamBar = r && e.clientX >= r.left - 24 && e.clientX <= r.right + 24 && e.clientY >= r.top - 56 && e.clientY <= r.bottom + 24;
    const posisi = posisiDariSentuhan(e.clientX);
    setGeserNav(null);
    if (diDalamBar && posisi !== null) go(bawahTampil[Math.round(posisi)]);
  }
  function navPointerCancel(e: React.PointerEvent<HTMLDivElement>) {
    if (geserNavRef.current?.pointerId !== e.pointerId) return;
    geserNavRef.current = null;
    setGeserNav(null);
  }

  /* Grup halaman aktif otomatis terbuka saat pindah halaman — efeknya ada
     di atas (sebelum early return login), di sini hanya toggle manual. */
  function toggleGrup(g: string) {
    setGrupTerbuka((prev) => {
      const terbuka = prev[g] ?? g === GRUP_VIEW[view];
      return { ...prev, [g]: !terbuka };
    });
  }

  function bukaKartuService(plat: string) {
    setKartuPlat(plat);
    setView("kartu-service");
  }

  /* Judul halaman aktif untuk navbar atas. */
  const judulHalaman =
    viewAktif === "profil" ? "Pengaturan Profil"
    : viewAktif === "tambah" ? "Tambah Aset"
    : viewAktif === "kartu-service" ? "Kartu Service"
    : nav.find((n) => n.view === viewAktif)?.label ?? "Sistem Manajemen GA";
  const inisialPengguna = user.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");

  return (
    /* overflow-x-clip: pengaman terakhir supaya sisa konten yang meluber
       tidak memperlebar viewport layout HP (gejala "kepotong di kanan").
       clip (bukan hidden) supaya sticky header tetap jalan. */
    <div className={`ga-shell min-h-dvh overflow-x-clip bg-[var(--bg)] text-[var(--text)] lg:flex${temaBerpindah ? " tema-berpindah" : ""}`} data-theme={tema === "gelap" ? "dark" : "light"}>
      {/* Sidebar desktop */}
      <aside className="kaca-sidebar sticky top-0 hidden h-dvh w-64 shrink-0 flex-col bg-[var(--navy)] text-white lg:flex">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <LogoPtr className="h-10 w-10" />
          <div>
            <p className="whitespace-nowrap text-sm font-extrabold leading-tight">Sistem Manajemen GA</p>
            <p className="whitespace-nowrap text-xs text-slate-300">PT Pintu Tiga Raharja</p>
          </div>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3" aria-label="Menu utama">
          <MenuGrup nav={navTampil} view={viewAktif} go={go} grupTerbuka={grupTerbuka} toggleGrup={toggleGrup} />
        </nav>
      </aside>

      <div className="min-w-0 flex-1">
        {/* Navbar atas (Zan, 17 Des 2026): judul halaman aktif, toggle
            mode terang/gelap, dan menu nama pengguna berisi Keluar
            (mekanisme keluar() yang sama, purge cache sesi). Di HP
            tombol drawer + logo tetap; sidebar, drawer, dan menu
            bawah tidak dihapus. Sticky, tidak menutupi konten. */}
        <header className="kaca-navbar sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--surface)] text-[var(--text)]">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 pb-2.5 pt-[max(10px,env(safe-area-inset-top))] sm:px-6 lg:py-3">
            <div className="flex min-w-0 items-center gap-2">
              <button
                aria-label="Buka menu"
                onClick={bukaDrawer}
                className={`shrink-0 rounded-lg border border-[var(--border)] p-2 text-[var(--text)] lg:hidden ${btnOutline}`}
              >
                <Menu size={17} />
              </button>
              <div className="flex min-w-0 items-center gap-2.5 lg:hidden">
                <LogoPtr className="h-9 w-9 shrink-0" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold leading-tight">Sistem Manajemen GA</p>
                  <p className="truncate text-[11px] text-[var(--dim)]">{judulHalaman}</p>
                </div>
              </div>
              <p className="hidden truncate text-base font-bold lg:block">{judulHalaman}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={gantiTema}
                aria-label={tema === "gelap" ? "Ganti ke mode terang" : "Ganti ke mode gelap"}
                title={tema === "gelap" ? "Mode terang" : "Mode gelap"}
                className={`rounded-lg border border-[var(--border)] p-2 text-[var(--text)] ${btnOutline}`}
              >
                {tema === "gelap" ? <Sun size={17} /> : <Moon size={17} />}
              </button>
              <div className="relative" ref={menuPenggunaRef}>
                <button
                  type="button"
                  onClick={() => setMenuPenggunaTerbuka((b) => !b)}
                  aria-haspopup="menu"
                  aria-expanded={menuPenggunaTerbuka}
                  className={`flex items-center gap-2 rounded-lg border border-[var(--border)] py-1.5 pl-1.5 pr-2 text-sm font-semibold text-[var(--text)] ${btnOutline}`}
                >
                  {(pengguna as { fotoUrl?: string | null } | null)?.fotoUrl ? (
                    <img src={(pengguna as { fotoUrl?: string | null }).fotoUrl ?? undefined} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" />
                  ) : (
                    <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-xs font-bold text-white">
                      {inisialPengguna}
                    </span>
                  )}
                  <span className="hidden max-w-40 truncate sm:block">{user}</span>
                  <ChevronDown size={15} className="shrink-0 text-[var(--dim)]" />
                </button>
                {menuPenggunaTerbuka && (
                  <div role="menu" className="animasi-buka absolute right-0 top-full z-40 mt-2 w-60 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-xl">
                    <div className="border-b border-[var(--border)] px-3 pb-2.5 pt-1.5">
                      <p className="truncate text-sm font-bold text-[var(--text)]">{user}</p>
                      <p className="truncate text-xs text-[var(--dim)]">{pengguna ? labelPeran(pengguna.role, pengguna.divisi) : "Memuat…"}</p>
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => { setMenuPenggunaTerbuka(false); setView("profil"); }}
                      className={`mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-[var(--text)] hover:bg-[var(--surface2)] ${btnTeks}`}
                    >
                      <User size={16} /> Pengaturan Profil
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => { setMenuPenggunaTerbuka(false); keluar(); }}
                      className={`mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-red-600 hover:bg-[var(--surface2)] dark:text-red-400 ${btnTeks}`}
                    >
                      <LogOut size={16} /> Keluar
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 pb-28 pt-4 sm:px-6 lg:pb-10 lg:pt-6">
          {notice && (
            <p role="status" className={`${noticeKeluar ? "animasi-toast-keluar" : "animasi-toast"} mb-4 rounded-xl bg-green-100 px-4 py-3 text-sm font-semibold text-green-900 dark:bg-green-950 dark:text-green-200`}>
              {notice}
            </p>
          )}
          {data.isFetching && data.data && (
            <p role="status" className="animasi-toast mb-4 rounded-xl bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-200">
              Memuat ulang data…
            </p>
          )}

          {data.isPending && <p className="py-16 text-center text-[var(--dim)]">Memuat data aset…</p>}
          {data.error && !errSesi && (
            <div className="py-16 text-center">
              <p className="font-semibold text-red-600">Gagal memuat data.</p>
              <button onClick={() => data.refetch()} className={`mt-3 rounded-lg bg-[var(--accent)] px-4 py-2.5 font-bold text-white ${btnAksi}`}>
                Coba Lagi
              </button>
            </div>
          )}

          {/* Perpindahan menu: konten masuk halus (fade + geser naik
              ringan). Key per view memutar ulang animasi tiap ganti menu;
              "tambah" disamakan dengan "aset" supaya daftar aset di
              belakang modal tidak ter-remount. */}
          <div key={viewAktif === "tambah" ? "aset" : viewAktif} className="animasi-konten">
          {data.data && viewAktif === "dashboard" && (
            <DashboardView
              assets={assets}
              stats={stats}
              user={user}
              onGo={go}
              onDetail={setDetail}
              onFilterDivisi={(divisi) => { setFilterDivisi(divisi); setView("aset"); }}
            />
          )}

          {/* Daftar aset tetap dirender di belakang modal tambah/ubah
              (view "tambah") supaya ada konteks saat mengisi form. */}
          {data.data && (viewAktif === "aset" || viewAktif === "tambah") && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[
                  { icon: <Boxes size={20} />, label: "Total Unit Aset", value: String(stats?.totalUnit ?? 0) },
                  { icon: <Wallet size={20} />, label: "Total Harga Beli", value: rupiah(stats?.totalHargaBeli ?? 0) },
                  { icon: <MapPin size={20} />, label: "Divisi Terdaftar", value: String(stats?.jumlahDivisi ?? 0) },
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
                    Daftar Aset <span className="text-sm font-semibold text-[var(--dim)]">({grup.length} grup · {filtered.length} dari {assets.length} unit)</span>
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => eksporCsvAset(assets)} disabled={assets.length === 0} className={`flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3.5 py-2.5 text-sm font-bold text-[var(--text)] disabled:opacity-60 ${btnOutline}`}>
                      <Download size={16} /> Ekspor CSV
                    </button>
                    <button onClick={() => void eksporExcelAset(assets)} disabled={assets.length === 0} className={`flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3.5 py-2.5 text-sm font-bold text-[var(--text)] disabled:opacity-60 ${btnOutline}`}>
                      <FileSpreadsheet size={16} /> Ekspor Excel
                    </button>
                    <button onClick={() => go("tambah")} className={`flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white ${btnAksi}`}>
                      <Plus size={16} /> Tambah Aset
                    </button>
                  </div>
                </div>

                {/* Baris pencarian + tombol filter (panel gaya NHC,
                    default tertutup supaya daftar tetap ringkas). */}
                <div className="mt-4 flex items-start gap-2">
                  <div className="relative min-w-0 flex-1">
                    <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
                    <input
                      aria-label="Cari aset"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Cari kode, nama, spesifikasi, ruangan…"
                      className={`${inputCls} pl-9`}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setPanelFilterTerbuka((v) => !v)}
                    aria-expanded={panelFilterTerbuka}
                    aria-label={`${panelFilterTerbuka ? "Tutup" : "Buka"} panel filter${jumlahFilterAktif > 0 ? `, ${jumlahFilterAktif} filter aktif` : ""}`}
                    title="Filter"
                    className={`relative mt-1 shrink-0 rounded-lg border p-2.5 ${jumlahFilterAktif > 0 ? "border-[var(--accent)] bg-[var(--surface)] text-[var(--accent)]" : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"} ${btnOutline}`}
                  >
                    <Filter size={17} />
                    {jumlahFilterAktif > 0 && (
                      <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[11px] font-extrabold text-white ring-2 ring-[var(--surface)]">
                        {jumlahFilterAktif}
                      </span>
                    )}
                  </button>
                </div>
                {panelFilterTerbuka && (
                  <div className="animasi-buka mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3 sm:p-4">
                    <div className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      <select aria-label="Filter divisi" value={filterDivisi} onChange={(e) => setFilterDivisi(e.target.value)} className={inputCls}>
                        <option value="">Semua Divisi</option>
                        {opsiDivisi.map((v) => (
                          <option key={v} value={v}>{v}</option>
                        ))}
                      </select>
                      <select aria-label="Filter lokasi" value={filterLokasi} onChange={(e) => setFilterLokasi(e.target.value)} className={inputCls}>
                        <option value="">Semua Lokasi</option>
                        {opsiLokasi.map((v) => (
                          <option key={v} value={v}>{v}</option>
                        ))}
                      </select>
                      <select aria-label="Filter jenis" value={filterJenis} onChange={(e) => setFilterJenis(e.target.value)} className={inputCls}>
                        <option value="">Semua Jenis</option>
                        {opsiJenis.map((v) => (
                          <option key={v} value={v}>{v}</option>
                        ))}
                      </select>
                      <select aria-label="Filter ruangan" value={filterRuangan} onChange={(e) => setFilterRuangan(e.target.value)} className={inputCls}>
                        <option value="">Semua Ruangan</option>
                        {opsiRuangan.map((v) => (
                          <option key={v} value={v}>{v}</option>
                        ))}
                      </select>
                      <select aria-label="Filter pengguna" value={filterPengguna} onChange={(e) => setFilterPengguna(e.target.value)} className={inputCls}>
                        <option value="">Semua Pengguna</option>
                        {opsiPengguna.map((v) => (
                          <option key={v} value={v}>{v}</option>
                        ))}
                      </select>
                      <select aria-label="Filter kondisi" value={filterKondisi} onChange={(e) => setFilterKondisi(e.target.value)} className={inputCls}>
                        <option value="">Semua Kondisi</option>
                        {opsiKondisi.map((v) => (
                          <option key={v} value={v}>{v}</option>
                        ))}
                      </select>
                      <select aria-label="Filter status" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className={inputCls}>
                        <option value="">Semua Status</option>
                        {opsiStatus.map((v) => (
                          <option key={v} value={v}>{v}</option>
                        ))}
                      </select>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
                      <label className="block text-xs font-bold text-[var(--text)]">
                        Harga Beli Dari
                        <input type="number" inputMode="numeric" min={0} aria-label="Harga beli dari" value={filterHargaDari} onChange={(e) => setFilterHargaDari(e.target.value)} placeholder="Rp" className={inputCls} />
                      </label>
                      <label className="block text-xs font-bold text-[var(--text)]">
                        Harga Beli Sampai
                        <input type="number" inputMode="numeric" min={0} aria-label="Harga beli sampai" value={filterHargaSampai} onChange={(e) => setFilterHargaSampai(e.target.value)} placeholder="Rp" className={inputCls} />
                      </label>
                      <label className="block text-xs font-bold text-[var(--text)]">
                        Dari Tanggal
                        <input type="date" aria-label="Dari tanggal masuk" value={filterTglDari} onChange={(e) => setFilterTglDari(e.target.value)} className={inputCls} />
                      </label>
                      <label className="block text-xs font-bold text-[var(--text)]">
                        Sampai Tanggal
                        <input type="date" aria-label="Sampai tanggal masuk" value={filterTglSampai} onChange={(e) => setFilterTglSampai(e.target.value)} className={inputCls} />
                      </label>
                    </div>
                    <div className="mt-3 flex justify-end">
                      <button
                        type="button"
                        onClick={resetFilterAset}
                        disabled={jumlahFilterAktif === 0}
                        className={`flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-bold text-[var(--dim)] disabled:opacity-40 ${btnOutline}`}
                      >
                        <X size={15} /> Reset Filter
                      </button>
                    </div>
                  </div>
                )}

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
                      Centang grup untuk memilih semua unit di dalamnya (atau buka grup dan centang per unit), atau Print All untuk semua yang sedang tampil. Hasil print-nya satu PDF label 58 × 40 mm, satu halaman per aset.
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
                      <table data-tanpa-scrollbar-atas="" className="w-full min-w-[860px] text-left text-[13px]">
                        <thead>
                          <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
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
                            {(
                              [
                                { key: "nama", label: "Nama" },
                                { key: null, label: "QTY" },
                                { key: "hargaBeli", label: "Harga Satuan" },
                                { key: null, label: "Harga Total" },
                                { key: "divisi", label: "Divisi" },
                                { key: null, label: "Kondisi" },
                                { key: null, label: "Status" },
                              ] as Array<{ key: SortKey | null; label: string }>
                            ).map((col) => {
                              const aktif = col.key !== null && sortKey === col.key;
                              return (
                                <th
                                  key={col.label}
                                  aria-sort={col.key ? (aktif ? (sortArah === "asc" ? "ascending" : "descending") : undefined) : undefined}
                                  className="py-1 pr-2"
                                >
                                  {col.key ? (
                                    <button
                                      type="button"
                                      onClick={() => klikHeaderUrut(col.key as SortKey)}
                                      aria-label={`Urutkan berdasarkan ${col.label}${aktif ? (sortArah === "asc" ? ", sekarang naik" : ", sekarang turun") : ""}`}
                                      title={`Urutkan berdasarkan ${col.label}`}
                                      className={`flex items-center gap-1 rounded-md px-0.5 py-1.5 text-left uppercase ${aktif ? "text-[var(--accent)]" : "text-[var(--dim)] hover:text-[var(--text)]"} ${btnTeks}`}
                                    >
                                      {col.label}
                                      {aktif ? (
                                        sortArah === "asc" ? <ArrowUp size={14} aria-hidden /> : <ArrowDown size={14} aria-hidden />
                                      ) : (
                                        <ArrowUpDown size={13} aria-hidden className="opacity-50" />
                                      )}
                                    </button>
                                  ) : (
                                    <span className="block py-1.5 uppercase">{col.label}</span>
                                  )}
                                </th>
                              );
                            })}
                            <th className="w-10 py-2" aria-label="Buka grup">
                              <span className="sr-only">Buka grup</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border)]">
                          {grupHalaman.map((g) => {
                            const w = g.units[0];
                            const qty = g.units.length;
                            const terbuka = grupUnitTerbuka.has(g.kunci);
                            const totalHarga = g.units.reduce((s, u) => s + u.hargaBeli, 0);
                            const kondisi = ringkasanNilai(g.units, (u) => u.keterangan);
                            const status = ringkasanNilai(g.units, (u) => u.status);
                            const semua = grupSemuaTerpilih(g);
                            const sebagian = grupSebagianTerpilih(g);
                            return (
                              <Fragment key={g.kunci}>
                                <tr
                                  className={`cursor-pointer hover:bg-[var(--surface2)] ${terbuka ? "baris-aktif" : semua || sebagian ? "bg-orange-50 dark:bg-orange-950/40" : ""}`}
                                  aria-expanded={terbuka}
                                  onClick={() => toggleGrupUnit(g.kunci)}
                                >
                                  <td className="py-2.5 pr-2" onClick={(e) => e.stopPropagation()}>
                                    <input
                                      type="checkbox"
                                      aria-label={`Pilih grup ${w.nama} (${qty} unit) untuk di-print atau dihapus`}
                                      checked={semua}
                                      ref={(el) => { if (el) el.indeterminate = sebagian; }}
                                      onChange={() => toggleGrupTerpilih(g)}
                                      className="h-5 w-5 accent-[var(--accent)]"
                                    />
                                  </td>
                                  <td className="py-2.5 pr-2">
                                    <span className="block font-semibold text-[var(--text)]">{w.nama}</span>
                                    <span className="block text-xs text-[var(--dim)]">
                                      {w.jenis}{w.spesifikasi ? ` · ${w.spesifikasi}` : ""}
                                    </span>
                                  </td>
                                  <td className="whitespace-nowrap py-2.5 pr-2">
                                    <span className="inline-flex items-center justify-center whitespace-nowrap rounded-full bg-[var(--accent)] px-2.5 py-1 text-sm font-extrabold text-white">{qty} unit</span>
                                  </td>
                                  <td className="whitespace-nowrap py-2.5 pr-2 font-medium text-[var(--text)]">{rupiah(w.hargaBeli)}</td>
                                  <td className="whitespace-nowrap py-2.5 pr-2 font-bold text-[var(--text)]">{rupiah(totalHarga)}</td>
                                  <td className="py-2.5 pr-2 text-[var(--text)]">
                                    {w.divisi}
                                    {(w.lokasi || w.ruangan) && (
                                      <span className="block text-xs text-[var(--dim)]">
                                        {[w.lokasi, w.ruangan].filter(Boolean).join(" · ")}
                                      </span>
                                    )}
                                  </td>
                                  <td className="whitespace-nowrap py-2.5 pr-2">
                                    {kondisi.seragam ? (
                                      <Badge text={kondisi.seragam} />
                                    ) : (
                                      <span className="text-xs font-semibold text-[var(--text)]">{kondisi.teks}</span>
                                    )}
                                  </td>
                                  <td className="whitespace-nowrap py-2.5 pr-2">
                                    {status.seragam ? (
                                      <Badge text={status.seragam} />
                                    ) : (
                                      <span className="text-xs font-semibold text-[var(--text)]">{status.teks}</span>
                                    )}
                                  </td>
                                  <td className="py-2.5 text-right">
                                    <ChevronDown size={18} aria-hidden className={`inline-block ${terbuka ? "text-[var(--accent)]" : "text-[var(--dim)]"} transition-transform ${terbuka ? "rotate-180" : ""}`} />
                                  </td>
                                </tr>
                                {terbuka && (
                                  <tr className="bg-[var(--surface2)]">
                                    <td colSpan={9} className="px-3 py-3">
                                      <table data-tanpa-scrollbar-atas="" className="tabel-aksi-sticky tabel-detail-bersarang animasi-buka w-full text-left text-[13px]">
                                        <thead>
                                          <tr className="text-xs uppercase text-[var(--dim)]">
                                            <th className="w-10 py-1 pr-2" aria-label="Pilih unit">
                                              <span className="sr-only">Pilih unit</span>
                                            </th>
                                            <th className="py-1 pr-2">Kode</th>
                                            <th className="py-1 pr-2">Kondisi</th>
                                            <th className="py-1 pr-2">Status</th>
                                            <th className="py-1 pr-2">Pengguna</th>
                                            <th className="py-1 pr-2">Tgl Masuk</th>
                                            <th className="py-1 pr-2 text-right">Harga Satuan</th>
                                            <th className="py-1 text-right">Aksi</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-[var(--border)]">
                                          {g.units.map((a) => (
                                            <tr key={a.id} className={`cursor-pointer hover:bg-[var(--surface)] ${terpilihPrint.includes(a.id) ? "bg-orange-50 dark:bg-orange-950/40" : ""}`} onClick={() => setDetail(a)}>
                                              <td className="py-2 pr-2" onClick={(e) => e.stopPropagation()}>
                                                <input
                                                  type="checkbox"
                                                  aria-label={`Pilih ${a.kode} untuk di-print atau dihapus`}
                                                  checked={terpilihPrint.includes(a.id)}
                                                  onChange={() => toggleTerpilih(a.id)}
                                                  className="h-5 w-5 accent-[var(--accent)]"
                                                />
                                              </td>
                                              <td className="whitespace-nowrap py-2 pr-2 font-mono text-xs font-bold text-[var(--accent)]">{a.kode}</td>
                                              <td className="whitespace-nowrap py-2 pr-2"><Badge text={a.keterangan} /></td>
                                              <td className="whitespace-nowrap py-2 pr-2"><Badge text={a.status} /></td>
                                              <td className="py-2 pr-2 text-[var(--text)]">{a.pengguna ?? "—"}</td>
                                              <td className="whitespace-nowrap py-2 pr-2 text-[var(--text)]">{tanggalID(a.tanggalMasuk)}</td>
                                              <td className="whitespace-nowrap py-2 pr-2 text-right font-medium text-[var(--text)]">{rupiah(a.hargaBeli)}</td>
                                              <td className="py-2">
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
                                    </td>
                                  </tr>
                                )}
                              </Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    {/* Kartu mobile */}
                    <ul className="mt-4 space-y-2.5 md:hidden">
                      {grupHalaman.map((g) => {
                        const w = g.units[0];
                        const qty = g.units.length;
                        const terbuka = grupUnitTerbuka.has(g.kunci);
                        const totalHarga = g.units.reduce((s, u) => s + u.hargaBeli, 0);
                        const kondisi = ringkasanNilai(g.units, (u) => u.keterangan);
                        const semua = grupSemuaTerpilih(g);
                        const sebagian = grupSebagianTerpilih(g);
                        return (
                          <li key={g.kunci}>
                            <div className={`flex items-center gap-2 rounded-xl border p-3 ${terbuka ? "kartu-aktif" : semua || sebagian ? "border-[var(--accent)] bg-orange-50 dark:bg-orange-950/40" : "border-[var(--border)] bg-[var(--surface2)]"}`}>
                              <input
                                type="checkbox"
                                aria-label={`Pilih grup ${w.nama} (${qty} unit) untuk di-print atau dihapus`}
                                checked={semua}
                                ref={(el) => { if (el) el.indeterminate = sebagian; }}
                                onChange={() => toggleGrupTerpilih(g)}
                                className="h-6 w-6 shrink-0 accent-[var(--accent)]"
                              />
                              <button
                                onClick={() => toggleGrupUnit(g.kunci)}
                                aria-expanded={terbuka}
                                aria-label={`${terbuka ? "Tutup" : "Buka"} grup ${w.nama}, ${qty} unit`}
                                className={`flex min-w-0 flex-1 items-center gap-3 text-left ${btnTeks}`}
                              >
                                {w.fotoUrl ? (
                                  <img src={w.fotoUrl} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover" />
                                ) : (
                                  <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-[var(--navy)] text-white">
                                    <Boxes size={22} />
                                  </span>
                                )}
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate font-bold text-[var(--text)]">{w.nama}</span>
                                  <span className="block truncate text-xs text-[var(--dim)]">
                                    {w.jenis}{w.spesifikasi ? ` · ${w.spesifikasi}` : ""}
                                  </span>
                                  <span className="block truncate text-xs text-[var(--dim)]">
                                    {w.divisi}{w.lokasi ? ` · ${w.lokasi}` : ""}{w.ruangan ? ` · ${w.ruangan}` : ""}
                                  </span>
                                  <span className="block text-xs font-bold text-[var(--text)]">
                                    Total {rupiah(totalHarga)} · {rupiah(w.hargaBeli)}/unit
                                  </span>
                                </span>
                                <span className="flex shrink-0 flex-col items-end gap-1">
                                  <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-xs font-extrabold text-white">{qty} unit</span>
                                  {kondisi.seragam ? (
                                    <Badge text={kondisi.seragam} />
                                  ) : (
                                    <span className="max-w-24 text-right text-[11px] font-semibold leading-tight text-[var(--text)]">{kondisi.teks}</span>
                                  )}
                                </span>
                                <ChevronDown size={18} aria-hidden className={`shrink-0 ${terbuka ? "text-[var(--accent)]" : "text-[var(--dim)]"} transition-transform ${terbuka ? "rotate-180" : ""}`} />
                              </button>
                            </div>
                            {terbuka && (
                              <ul className="animasi-buka mt-1.5 space-y-1.5 pl-9">
                                {g.units.map((a) => (
                                  <li key={a.id}>
                                    <div className={`flex items-center gap-2 rounded-xl border p-2.5 ${terpilihPrint.includes(a.id) ? "border-[var(--accent)] bg-orange-50 dark:bg-orange-950/40" : "border-[var(--border)] bg-[var(--surface)]"}`}>
                                      <input
                                        type="checkbox"
                                        aria-label={`Pilih ${a.kode} untuk di-print atau dihapus`}
                                        checked={terpilihPrint.includes(a.id)}
                                        onChange={() => toggleTerpilih(a.id)}
                                        className="h-5 w-5 shrink-0 accent-[var(--accent)]"
                                      />
                                      <button
                                        onClick={() => setDetail(a)}
                                        aria-label={`Lihat detail ${a.nama} ${a.kode}`}
                                        className={`min-w-0 flex-1 text-left ${btnTeks}`}
                                      >
                                        <span className="block font-mono text-xs font-bold text-[var(--accent)]">{a.kode}</span>
                                        <span className="block truncate text-xs text-[var(--dim)]">
                                          {a.pengguna ? `${a.pengguna} · ` : ""}{rupiah(a.hargaBeli)} · {tanggalID(a.tanggalMasuk)}
                                        </span>
                                      </button>
                                      <Badge text={a.keterangan} />
                                    </div>
                                    <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                                      <button type="button" aria-label={`Lihat detail ${a.kode}`} onClick={() => setDetail(a)} className={`flex items-center justify-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2 text-xs font-bold text-[var(--text)] ${btnOutline}`}><Search size={14} /> Detail</button>
                                      <button type="button" aria-label={`Edit aset ${a.kode}`} onClick={() => { setEditing(a); setView("tambah"); }} className={`flex items-center justify-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2 text-xs font-bold text-[var(--accent)] ${btnOutline}`}><Pencil size={14} /> Edit</button>
                                      <button type="button" aria-label={`Hapus aset ${a.kode}`} onClick={() => setHapusTarget(a)} className={`flex items-center justify-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2 text-xs font-bold text-red-600 ${btnOutline}`}><Trash2 size={14} /> Hapus</button>
                                    </div>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </li>
                        );
                      })}
                    </ul>

                    {/* Pagination: tabel desktop + kartu HP menampilkan
                        halaman yang sama. Bar selalu tampil (walau 1
                        halaman, tombol prev/next disabled) supaya user
                        bisa melihatnya. Jumlah baris = GRUP. */}
                    <BarPaginasi
                      ringkasan={
                        <>
                          Menampilkan {tampilDari}–{tampilSampai} dari {grup.length} grup ({terurut.length} unit) · Halaman {halamanAktif} dari {totalHalaman}
                        </>
                      }
                      label="daftar aset"
                      halamanAktif={halamanAktif}
                      totalHalaman={totalHalaman}
                      perHalaman={perHalamanAset}
                      onHalaman={setHalaman}
                      onPerHalaman={(n) => { setPerHalamanAset(n); setHalaman(1); }}
                    />
                  </>
                )}
              </div>
            </>
          )}

          {data.data && viewAktif === "tambah" && (
            <ModalForm judul={editing ? `Edit Aset ${editing.kode}` : "Tambah Aset Baru"} onClose={() => { setEditing(null); setView("aset"); }} lebar="xl">
            <AssetForm
              key={editing ? `edit-${editing.id}` : "baru"}
              masters={masters}
              editing={editing}
              onDone={(msg) => { setNotice(msg); setEditing(null); setView("aset"); }}
              onCancel={() => { setEditing(null); setView("aset"); }}
            />
            </ModalForm>
          )}
          {data.data && viewAktif === "dashboard-kendaraan" && (
            <DashboardKendaraanView kendaraan={data.data.kendaraan} onGo={go} notify={setNotice} />
          )}
          {data.data && viewAktif === "kendaraan" && (
            <KendaraanView kendaraan={data.data.kendaraan} servis={data.data.servis} onGo={go} onKartuService={bukaKartuService} notify={setNotice} />
          )}
          {data.data && viewAktif === "monitoring-service" && (
            <MonitoringServiceView kendaraan={data.data.kendaraan} servis={data.data.servis} onKartuService={bukaKartuService} />
          )}
          {data.data && viewAktif === "stok-barang" && (
            <StokBarangView barang={data.data.stokBarang ?? []} transaksi={data.data.stokTransaksi ?? []} notify={setNotice} />
          )}
          {data.data && viewAktif === "stok-transaksi" && (
            <StokTransaksiView transaksi={data.data.stokTransaksi ?? []} barang={data.data.stokBarang ?? []} gudang={data.data.gudang ?? []} notify={setNotice} />
          )}
          {data.data && viewAktif === "stok-permintaan" && (
            <PermintaanView permintaan={data.data.permintaan ?? []} barang={data.data.stokBarang ?? []} transaksi={data.data.stokTransaksi ?? []} notify={setNotice} pengguna={pengguna} isWakil={isWakil} />
          )}
          {data.data && viewAktif === "stok-summary-bulanan" && (
            <SummaryBulananView permintaan={data.data.permintaan ?? []} pengadaan={data.data.pengadaan ?? []} />
          )}
          {data.data && viewAktif === "stok-summary-mingguan" && (
            <SummaryMingguanView permintaan={data.data.permintaan ?? []} pengadaan={data.data.pengadaan ?? []} />
          )}
          {data.data && viewAktif === "stok-pengadaan" && (
            <PengadaanView pengadaan={data.data.pengadaan ?? []} barang={data.data.stokBarang ?? []} permintaan={data.data.permintaan ?? []} namaHrga={data.data.namaHrga ?? user} notify={setNotice} />
          )}
          {data.data && viewAktif === "kartu-service" && kartuPlat && (
            <KartuServiceView plat={kartuPlat} kendaraan={data.data.kendaraan} servis={data.data.servis} onKembali={() => go("monitoring-service")} notify={setNotice} />
          )}
          {data.data && viewAktif === "master" && <MasterView masters={masters} gudang={data.data?.gudang ?? []} barang={data.data?.stokBarang ?? []} notify={setNotice} />}
          {data.data && viewAktif === "kelola-pengguna" && !isWakil && (
            <KelolaPenggunaView penggunaSaya={pengguna} notify={setNotice} />
          )}
          {data.data && viewAktif === "riwayat-perubahan" && bolehRiwayat && <RiwayatPerubahanView />}
          {viewAktif === "profil" && (
            <ProfilView
              pengguna={pengguna as { id: number; nama: string; email: string; role: string; divisi: string | null; fotoUrl?: string | null } | null}
              notify={setNotice}
              onNamaBerubah={(nama) => { localStorage.setItem("ptr-user", nama); setUser(nama); }}
            />
          )}
          </div>
        </main>

        {/* Nav bawah mobile */}
        <nav
          aria-label="Menu utama"
          aria-hidden={navBawahSembunyi && !geserNav ? true : undefined}
          className={`kaca-navbawah fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--surface)] pb-safe lg:hidden ${navBawahSembunyi && !geserNav ? "navbawah-sembunyi" : ""}`}
        >
          {/* grid-cols-5: 5 menu × sel sama lebar — jumlah kolom harus
              sama dengan jumlah tombol supaya tetap center (pelajaran
              dari menu Scan QR yang dihapus dulu: grid-cols-5 dengan
              4 tombol membuat kolom ke-5 kosong dan menu condong kiri).
              Susunan: Dash, Aset, Kendaraan, Stok, Master (Zan, 11 Des 2026). */}
          <div
            ref={navBawahRef}
            onPointerDown={navPointerDown}
            onPointerMove={navPointerMove}
            onPointerUp={navPointerUp}
            onPointerCancel={navPointerCancel}
            style={{ touchAction: "pan-y" }}
            className={`relative grid select-none ${isWakil ? "grid-cols-1" : "grid-cols-5"}`}
          >
            {/* Filter refraksi lensa (Zan, 17 Des 2026): Apple asli
                membiaskan latar secara native; di web didekati dengan
                feDisplacementMap pada backdrop-filter (Chromium),
                fallback blur kaca halus di browser lain. Pil/lensa
                berada DI ATAS ikon supaya ikon ikut membias. */}
            <svg aria-hidden width="0" height="0" style={{ position: "absolute" }}>
              <defs>
                <filter id="refraksi-lensa" x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
                  <feImage href={PETA_REFRAKSI_LENSA} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="peta" />
                  <feDisplacementMap in="SourceGraphic" in2="peta" scale="12" xChannelSelector="R" yChannelSelector="G" />
                </filter>
              </defs>
            </svg>
            {/* Pil kaca iOS Liquid Glass (Zan, 17 Des 2026): saat jari
                menggeser, pil mengikuti sentuhan real-time + meregang
                seperti air; lepas jari, spring menetap ke menu terdekat. */}
            {(geserNav !== null || bawahTampil.indexOf(viewAktif) >= 0) && (
              <span
                aria-hidden
                className={`pil-navbawah ${geserNav ? "pil-navbawah-geser lensa-navbawah" : ""}`}
                style={{
                  width: `${100 / bawahTampil.length}%`,
                  /* Saat digeser pil jadi lensa oval besar ala iOS:
                     scaleX/scaleY membesarkan gelembung kaca melewati
                     tinggi bar, regang kecepatan menambah regangan air. */
                  transform: geserNav
                    ? `translateX(${geserNav.posisi * 100}%) scaleX(${1.16 + geserNav.regang}) scaleY(${1.24 - geserNav.regang * 0.3})`
                    : `translateX(${bawahTampil.indexOf(viewAktif) * 100}%)`,
                }}
              />
            )}
            {bawahTampil.map((v) => navTampil.find((x) => x.view === v)!).map((n, i) => {
              const tersorot = geserNav ? Math.round(geserNav.posisi) === i : viewAktif === n.view;
              /* Kedekatan ikon ke pusat lensa (1 = tepat di bawah lensa,
                 0 = sel tetangga): menggerakkan fill + pembesaran ikon
                 mengikuti posisi lensa, bukan lompat antar menu. */
              const dekatLensa = geserNav ? Math.max(0, 1 - Math.abs(geserNav.posisi - i)) : 0;
              /* Ikon aktif tetap terisi penuh sesudah jari dilepas
                 (Zan, 17 Des 2026), bukan cuma selama gestur. */
              const isiIkon = geserNav ? dekatLensa : viewAktif === n.view ? 1 : 0;
              return (
              <button
                key={n.view}
                onClick={() => { if (abaikanKlikNavRef.current) { abaikanKlikNavRef.current = false; return; } go(n.view); }}
                aria-current={viewAktif === n.view ? "page" : undefined}
                style={{
                  color: geserNav
                    ? `color-mix(in srgb, var(--aksen-lensa) ${Math.round(dekatLensa * 100)}%, var(--dim))`
                    : viewAktif === n.view ? "var(--aksen-lensa)" : undefined,
                  ["--isi-ikon" as string]: isiIkon.toFixed(3),
                } as React.CSSProperties}
                className={`group relative z-10 flex min-w-0 flex-col items-center gap-0.5 px-0.5 py-2.5 text-[10px] font-bold ${
                  tersorot && !geserNav ? "" : "text-[var(--dim)] hover:text-[var(--text)]"
                } ${btnTeks}`}
              >
                <span
                  aria-hidden
                  className="navbawah-ikon shrink-0"
                  style={geserNav ? { transform: `translateY(${(-3 * dekatLensa).toFixed(2)}px) scale(${(1 + 0.5 * dekatLensa).toFixed(3)})` } : undefined}
                >{n.icon}</span>
                <span className={`w-full truncate text-center ${!geserNav && viewAktif === n.view ? "font-extrabold" : ""}`} style={geserNav ? { opacity: 0.55 + 0.45 * dekatLensa } : undefined}>{n.short}</span>
              </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Drawer menu HP: menu grup yang sama dengan sidebar desktop
          (collapsible), supaya Monitoring Service & Dashboard Kendaraan
          juga bisa dibuka dari HP. */}
      {drawerTerbuka && (
        <PortalKeShell>
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu utama">
          <div className={`${drawerKeluar ? "animasi-backdrop-keluar" : "animasi-backdrop"} absolute inset-0 bg-black/50`} onClick={tutupDrawer} />
          <div className={`${drawerKeluar ? "animasi-drawer-keluar" : "animasi-drawer"} kaca-drawer absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-[var(--navy)] text-white shadow-2xl`}>
            <div className="flex items-center justify-between gap-2 px-4 py-4">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <LogoPtr className="h-9 w-9 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-extrabold leading-tight">Sistem Manajemen GA</p>
                  <p className="truncate text-xs text-slate-300">PT Pintu Tiga Raharja</p>
                </div>
              </div>
              <button
                aria-label="Tutup menu"
                onClick={tutupDrawer}
                className={`shrink-0 rounded-lg border border-white/20 p-2 text-white ${btnOutlineNavy}`}
              >
                <X size={17} />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto px-3" aria-label="Menu utama">
              <MenuGrup nav={navTampil} view={viewAktif} go={go} grupTerbuka={grupTerbuka} toggleGrup={toggleGrup} onNavigasi={tutupDrawer} />
            </nav>
          </div>
        </div>
        </PortalKeShell>
      )}

      {hapusTarget && (
        <PortalKeShell>
        <div className="animasi-backdrop fixed inset-0 z-50 flex items-end bg-black/50 sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-label={`Konfirmasi hapus ${hapusTarget.kode}`}>
          <div className={panelKonfirmasiHapus}>
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-[var(--text)]">
              <Trash2 size={19} className="text-red-600" /> Hapus Aset?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
              <strong className="text-[var(--text)]">{hapusTarget.nama}</strong> ({hapusTarget.kode}) akan dihapus permanen dari daftar aset.
            </p>
            <div className="mt-6 flex gap-3">
              <button type="button" disabled={hapusAset.isPending} onClick={() => hapusAset.mutate(hapusTarget.id)} className={`flex-1 rounded-xl bg-red-600 px-4 py-3 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
                {hapusAset.isPending ? "Menghapus…" : "Ya, Hapus"}
              </button>
              <button type="button" onClick={() => setHapusTarget(null)} className={`flex-1 rounded-xl border border-[var(--border)] px-4 py-3 font-bold text-[var(--text)] ${btnOutline}`}>Batal</button>
            </div>
          </div>
        </div>
        </PortalKeShell>
      )}

      {konfirmasiHapusTerpilih && asetTerpilih.length > 0 && (
        <PortalKeShell>
        <div className="animasi-backdrop fixed inset-0 z-50 flex items-end bg-black/50 sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-label={`Konfirmasi hapus ${asetTerpilih.length} aset terpilih`}>
          <div className={panelKonfirmasiHapus}>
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
            <div className="mt-6 flex gap-3">
              <button type="button" disabled={hapusTerpilih.isPending} onClick={() => hapusTerpilih.mutate(asetTerpilih.map((a) => a.id))} className={`flex-1 rounded-xl bg-red-600 px-4 py-3 font-bold text-white disabled:opacity-60 ${btnAksi}`}>
                {hapusTerpilih.isPending ? "Menghapus…" : `Ya, Hapus ${asetTerpilih.length} Aset`}
              </button>
              <button type="button" disabled={hapusTerpilih.isPending} onClick={() => setKonfirmasiHapusTerpilih(false)} className={`flex-1 rounded-xl border border-[var(--border)] px-4 py-3 font-bold text-[var(--text)] disabled:opacity-60 ${btnOutline}`}>Batal</button>
            </div>
          </div>
        </div>
        </PortalKeShell>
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

      {/* Peringatan idle timeout (Zan, 11 Des 2026): muncul 1 menit
          sebelum auto-logout supaya form yang sedang diisi tidak
          hilang tiba-tiba. Aktivitas apa pun (termasuk klik tombol
          ini) mereset timer; diabaikan -> logout di menit ke-20. */}
      {peringatanIdle && (
        <PortalKeShell>
        <div className="animasi-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4" role="alertdialog" aria-modal="true" aria-label="Sesi akan berakhir">
          <div className="animasi-panel-modal w-full max-w-sm rounded-2xl bg-[var(--surface)] p-6 shadow-2xl">
            <h2 className="text-lg font-extrabold text-[var(--text)]">Sesi akan berakhir</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
              Tidak ada aktivitas terdeteksi. Kamu akan logout otomatis karena tidak ada
              aktivitas selama 20 menit. Tekan tombol di bawah untuk tetap masuk.
            </p>
            <button
              type="button"
              autoFocus
              onClick={tetapMasuk}
              className={`mt-5 w-full rounded-xl bg-[var(--accent)] px-5 py-3 font-bold text-white ${btnAksi}`}
            >
              Tetap masuk
            </button>
          </div>
        </div>
        </PortalKeShell>
      )}
    </div>
  );
}


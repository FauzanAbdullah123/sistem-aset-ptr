/* Peta refraksi lensa nav bawah (Zan, 17 Des 2026): PNG kecil
   yang kanal R/G-nya mengkodekan vektor bias kapsul — nol di
   tengah, membesar ke tepi, arah menarik sampel ke pusat lensa.
   Dipakai feDisplacementMap pada backdrop-filter supaya latar dan
   ikon di dalam gelembung benar-benar membias seperti kaca air
   Apple, bukan sekadar blur. Dibangkitkan sekali dari SDF kapsul. */
export const PETA_REFRAKSI_LENSA =
  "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";

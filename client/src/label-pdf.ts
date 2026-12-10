/* PDF label satu halaman dengan ukuran halaman persis ukuran labelnya
   (58 × 40 mm), gambar label memenuhi seluruh halaman. Dicetak pada 100%
   hasilnya pas di sticker label 58 mm, tanpa perlu atur skala. */
export function buatPdfLabel(
  jpeg: Uint8Array,
  lebarPx: number,
  tinggiPx: number,
  lebarMm: number,
  tinggiMm: number,
  judul: string,
): Uint8Array {
  const lebarPt = ((lebarMm / 25.4) * 72).toFixed(3);
  const tinggiPt = ((tinggiMm / 25.4) * 72).toFixed(3);
  const judulAman = judul.replace(/[()\\]/g, " ").replace(/[^\x20-\x7e]/g, "");
  const isi = `q ${lebarPt} 0 0 ${tinggiPt} 0 0 cm /Im1 Do Q`;

  const enc = new TextEncoder();
  const potongan: Uint8Array[] = [];
  let panjang = 0;
  const tambah = (data: Uint8Array) => {
    potongan.push(data);
    panjang += data.length;
  };
  const tambahTeks = (teks: string) => tambah(enc.encode(teks));

  tambahTeks("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
  const offset: number[] = [];
  const objek = (nomor: number, badan: string) => {
    offset[nomor] = panjang;
    tambahTeks(`${nomor} 0 obj\n${badan}\nendobj\n`);
  };

  objek(1, "<< /Type /Catalog /Pages 2 0 R >>");
  objek(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  objek(
    3,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${lebarPt} ${tinggiPt}] ` +
      "/Resources << /XObject << /Im1 4 0 R >> >> /Contents 5 0 R >>",
  );
  offset[4] = panjang;
  tambahTeks(
    "4 0 obj\n" +
      `<< /Type /XObject /Subtype /Image /Width ${lebarPx} /Height ${tinggiPx} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
  );
  tambah(jpeg);
  tambahTeks("\nendstream\nendobj\n");
  objek(5, `<< /Length ${isi.length} >>\nstream\n${isi}\nendstream`);
  objek(6, `<< /Title (${judulAman}) /Producer (Sistem Manajemen GA — PT Pintu Tiga Raharja) >>`);

  const mulaiXref = panjang;
  let xref = "xref\n0 7\n0000000000 65535 f \n";
  for (let i = 1; i <= 6; i++) {
    xref += `${String(offset[i] ?? 0).padStart(10, "0")} 00000 n \n`;
  }
  tambahTeks(
    xref +
      `trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${mulaiXref}\n%%EOF\n`,
  );

  const hasil = new Uint8Array(panjang);
  let posisi = 0;
  for (const p of potongan) {
    hasil.set(p, posisi);
    posisi += p.length;
  }
  return hasil;
}

export interface HalamanLabel {
  jpeg: Uint8Array;
  lebarPx: number;
  tinggiPx: number;
}

/* PDF banyak label sekaligus: satu halaman 58 × 40 mm per label, urut
   sesuai daftar yang dipilih. Dicetak pada 100% di printer sticker label,
   tiap halaman keluar sebagai satu label. */
export function buatPdfLabelBanyak(
  halaman: HalamanLabel[],
  lebarMm: number,
  tinggiMm: number,
  judul: string,
): Uint8Array {
  const lebarPt = ((lebarMm / 25.4) * 72).toFixed(3);
  const tinggiPt = ((tinggiMm / 25.4) * 72).toFixed(3);
  const judulAman = judul.replace(/[()\\]/g, " ").replace(/[^\x20-\x7e]/g, "");
  const isi = `q ${lebarPt} 0 0 ${tinggiPt} 0 0 cm /Im1 Do Q`;

  const enc = new TextEncoder();
  const potongan: Uint8Array[] = [];
  let panjang = 0;
  const tambah = (data: Uint8Array) => {
    potongan.push(data);
    panjang += data.length;
  };
  const tambahTeks = (teks: string) => tambah(enc.encode(teks));

  /* Objek: 1 katalog, 2 daftar halaman, lalu per label 3 objek
     (halaman, gambar, isi), terakhir info dokumen. */
  const totalObjek = 2 + halaman.length * 3 + 1;
  const infoObjek = totalObjek;
  const kids = halaman.map((_, i) => `${3 + i * 3} 0 R`).join(" ");

  tambahTeks("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
  const offset: number[] = [];
  const objek = (nomor: number, badan: string) => {
    offset[nomor] = panjang;
    tambahTeks(`${nomor} 0 obj\n${badan}\nendobj\n`);
  };

  objek(1, "<< /Type /Catalog /Pages 2 0 R >>");
  objek(2, `<< /Type /Pages /Kids [${kids}] /Count ${halaman.length} >>`);
  halaman.forEach((h, i) => {
    const halamanObjek = 3 + i * 3;
    const gambarObjek = halamanObjek + 1;
    const isiObjek = halamanObjek + 2;
    objek(
      halamanObjek,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${lebarPt} ${tinggiPt}] ` +
        `/Resources << /XObject << /Im1 ${gambarObjek} 0 R >> >> /Contents ${isiObjek} 0 R >>`,
    );
    offset[gambarObjek] = panjang;
    tambahTeks(
      `${gambarObjek} 0 obj\n` +
        `<< /Type /XObject /Subtype /Image /Width ${h.lebarPx} /Height ${h.tinggiPx} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${h.jpeg.length} >>\nstream\n`,
    );
    tambah(h.jpeg);
    tambahTeks("\nendstream\nendobj\n");
    objek(isiObjek, `<< /Length ${isi.length} >>\nstream\n${isi}\nendstream`);
  });
  objek(infoObjek, `<< /Title (${judulAman}) /Producer (Sistem Manajemen GA — PT Pintu Tiga Raharja) >>`);

  const mulaiXref = panjang;
  let xref = `xref\n0 ${totalObjek + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= totalObjek; i++) {
    xref += `${String(offset[i] ?? 0).padStart(10, "0")} 00000 n \n`;
  }
  tambahTeks(
    xref +
      `trailer\n<< /Size ${totalObjek + 1} /Root 1 0 R /Info ${infoObjek} 0 R >>\nstartxref\n${mulaiXref}\n%%EOF\n`,
  );

  const hasil = new Uint8Array(panjang);
  let posisi = 0;
  for (const p of potongan) {
    hasil.set(p, posisi);
    posisi += p.length;
  }
  return hasil;
}

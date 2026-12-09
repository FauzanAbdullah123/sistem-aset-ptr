/* Atribut input form untuk build deploy.
   Di Muse nilai ini dihasilkan macro actionFields dari skema server;
   di sini ditulis manual mengikuti batas yang sama persis dengan
   validasi di serverless function (deploy/api/index.js dan
   deploy/netlify/functions/api.mjs). */
const teks = (maxLength: number) => ({ maxLength, required: true });
const teksOpsional = (maxLength: number) => ({ maxLength });
const angka = (min: number, max: number) => ({ min, max, required: true });
const angkaOpsional = (min: number, max: number) => ({ min, max });

export const FIELDS = {
  register: {
    nama: teks(80),
    email: teks(100),
    password: { maxLength: 100, minLength: 8, required: true },
  },
  login: {
    email: teks(100),
    password: { maxLength: 100, required: true },
  },
  addMaster: {
    name: teks(120),
    code: teksOpsional(6),
    harga: angkaOpsional(0, 999999999999),
  },
  createAsset: {
    grup: teks(80),
    hargaBeli: angka(0, 999999999999),
    hargaPasar: angkaOpsional(0, 999999999999),
    jumlah: angka(1, 100),
    catatan: teksOpsional(500),
  },
  jualAsset: {
    hargaJual: angka(1, 999999999999),
    pembeli: teksOpsional(120),
  },
};

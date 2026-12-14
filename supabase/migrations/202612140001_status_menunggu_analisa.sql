-- Status permintaan MENUNGGU ANALISA (Teh Rifa via Zan, 14 Des 2026).
-- Makna status permintaan setelah perubahan ini:
--   MENUNGGU ANALISA : permintaan baru dari divisi, belum dianalisa HRGA.
--   DISETUJUI        : acc HRGA, stok ada (baris KELUAR otomatis).
--   DIAJUKAN         : acc HRGA tapi stok gudang kosong (ditunda) —
--                      item inilah yang digabung ke Pengadaan.
--   DITOLAK          : keputusan HRGA setelah analisa.
--   DALAM PENGADAAN  : sudah digabung ke pengadaan.
-- Data lama TIDAK diubah: baris DIAJUKAN existing berasal dari Excel /
-- alur lama dan menurut Teh Rifa memang berarti acc-stok-kosong.
-- Aman dijalankan ulang. Jalankan di Supabase SQL Editor SEBELUM kode
-- baru di-deploy (kode baru menyimpan MENUNGGU ANALISA untuk permintaan
-- baru; constraint lama akan menolaknya).

begin;

alter table public.permintaan_barang
  drop constraint if exists permintaan_barang_status_check;

alter table public.permintaan_barang
  add constraint permintaan_barang_status_check
  check (status in ('MENUNGGU ANALISA', 'DIAJUKAN', 'DISETUJUI', 'DITOLAK', 'DALAM PENGADAAN'));

commit;

-- Verifikasi: hitungan per status (data lama tidak berubah) dan
-- tidak ada status di luar daftar baru.
select status, count(*) as jumlah
from public.permintaan_barang
group by status
order by status;

select 'status_tidak_dikenal' as cek, count(*) as jumlah
from public.permintaan_barang
where status not in ('MENUNGGU ANALISA', 'DIAJUKAN', 'DISETUJUI', 'DITOLAK', 'DALAM PENGADAAN');

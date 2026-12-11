-- Seed kendaraan Pengiriman — DATA_KENDARAAN_PENGIRIMAN_PT_PINTU_TIGA_RAHARJA.xlsx
-- 59 unit, kategori 'Pengiriman', divisi sesuai kolom DIVISI file.
-- Kolom file yang tidak ada (STNK/pajak/KIR-tanggal, tanggal beli, harga, PIC) -> NULL.
-- KONDISI NULL di file -> 'BAIK' (kolom NOT NULL). Idempoten (ON CONFLICT DO NOTHING).
-- 3 plat lama (B 9787 BXI, B 9857 SCM, D 8764 GL) sudah ada dari migrasi FFI:
--   INSERT di-skip oleh ON CONFLICT; UPDATE di bawah hanya mengisi kategori+divisi
--   (field lain dibiarkan apa adanya — data FFI lebih lengkap, mis. STNK B 9787 BXI).
insert into public.kendaraan (pic, nomor_polisi, merk, jenis_kendaraan, tahun, no_rangka, no_mesin, no_bpkb, tgl_perpanjang_stnk, tgl_pajak, no_kir, tgl_kir, kondisi, tanggal_beli, harga, catatan, kategori, divisi) values
  (NULL, 'D 8468 XV', 'Mitsubishi', 'Engkel', 2013, 'MHMFE71P1DK045793', '4D34TJ07762', 'T00981486', NULL, NULL, 'BD182145', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'FFI'),
  (NULL, 'D 8040 OE', 'Mitsubishi', 'Engkel', 2008, 'MHMFE71P18K008034', '4D34TD70940', 'O02789543', NULL, NULL, 'JKT722774', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'FFI'),
  (NULL, 'D 8410 XT', 'Mitsubishi', 'Engkel', 2014, 'MHMFE71P1EK047244', '4D34JY7561', 'T04802967', NULL, NULL, 'BD60443A', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'FFI'),
  (NULL, 'D 8641 DQ', 'Mitsubishi', 'Engkel', 2011, 'MHMFE71P1BK026787', '4D34TG74362', 'N01362675', NULL, NULL, 'BD164400', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'FFI'),
  (NULL, 'D 8254 CN', 'Mitsubishi', 'Engkel', 2003, 'MHMFE304B3R027939', '4D31302588', 'N10176658', NULL, NULL, 'BD130086', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'FFI'),
  (NULL, 'D 8134 ZU', 'Mitsubishi', 'Engkel', 2013, 'MHMFE71P1DK044453', '4D34TJ86733', 'R02378370', NULL, NULL, 'JKT1342429', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'FFI'),
  (NULL, 'D 8615 CV', 'Mitsubishi', 'Engkel', 2005, 'MHMFE304B5R042694', '4D31A00454', 'L08970556', NULL, NULL, 'BD141115', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'FFI'),
  (NULL, 'D 8306 DL', 'Mitsubishi', 'Engkel', 2010, 'MHMFE71P1AK017620', '4D34TF40909', 'L00826279', NULL, NULL, 'BD157404', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'FFI'),
  (NULL, 'D 8154 DN', 'Mitsubishi', 'Engkel', 2010, 'MHMFE71P1AK020322', '4D3TF88700', 'O03299431', NULL, NULL, NULL, NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'FFI'),
  (NULL, 'D 8418 DJ', 'Mitsubishi', 'Engkel', 2009, 'MHMFE71P19K014452', 'D4D34TEX4105', 'N10176845', NULL, NULL, 'BD155367', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'FFI'),
  (NULL, 'D 8284 OS', 'Mitsubishi', 'Engkel', 2007, 'MHMFE71P17K004322', '4D34TCY5520', 'N06186445', NULL, NULL, 'BC07CMI2068', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'FFI'),
  (NULL, 'D 8826 EC', 'Daihatsu', 'BV Grand Max', 2012, 'MHKP3BA1JCK044875', 'DL73027', 'N10176509', NULL, NULL, 'BD171869', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'FFI'),
  (NULL, 'D 8809 XW', 'Mitsubishi', 'Double', 2013, 'MHMFE74P4DK070835', '4D34TJ90536', 'T05603826', NULL, NULL, 'JKT1344832', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'FFI'),
  (NULL, 'D 8352 OC', 'Mitsubishi', 'Engkel', 2011, 'MHMFE71P1BK025481', '4D34TG55475', 'N0715560', NULL, NULL, 'BB0411053247', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'FFI'),
  (NULL, 'D 8136 ZU', 'Mitsubishi', 'Double', 2013, 'MHMFE74P4DK070771', '4D34TJ90528', 'R02378132', NULL, NULL, 'JKT1344845', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'FFI'),
  (NULL, 'D 8543 DD', 'Mitsubishi', 'Engkel', 2003, 'MHMFE71P18K006850', '4D34TD54130', 'N05734401', NULL, NULL, 'BD149286', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'FFI'),
  (NULL, 'D 8277 CW', 'Mitsubishi', 'Engkel', 2006, 'MHMFE304B6R043780', '4D31B21996', 'N02502310', NULL, NULL, 'BD142207', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Unilever'),
  (NULL, 'D 8082 CS', 'Mitsubishi', 'Engkel', 2004, 'MHMFE304B4R036693', '4D314X8223', 'N00817273', NULL, NULL, 'BD136210', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Unilever'),
  (NULL, 'D 8825 ED', 'Mitsubishi', 'Engkel', 2012, 'MHMFE71P1CK038530', '4D34THX3917', 'N06068193', NULL, NULL, 'BD173384', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Unilever'),
  (NULL, 'D 8122 UJ', 'Suzuki', 'Blind Van', 2023, 'MHYHDC61TPJ215940', 'K15BT1504601', 'T06212037', NULL, NULL, 'BC17C24005540', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Unilever'),
  (NULL, 'D 8199 OC', 'Daihatsu', 'BV Grand Max', 2012, 'MHKP3BA1JCK035219', 'DK33156', 'N05657326', NULL, NULL, 'BCO7CMI3592', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Unilever'),
  (NULL, 'D 8194 HL', 'Mitsubishi', 'Double', 2011, 'MHMFE74P5BK044354', '4D34TG22112', 'L02097786', NULL, NULL, 'BB041052337', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Unilever'),
  (NULL, 'D 8014 DV', 'Mitsubishi', 'Double', 2012, 'MHMFE74P4CK058381', '4D34TH23242', 'N05822602', NULL, NULL, NULL, NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Unilever'),
  (NULL, 'B 9857 SCM', 'Mitsubishi', 'L300 25 Box', 2022, 'PAEL67MYNNB000158', '4N14UBC1405', NULL, NULL, NULL, NULL, NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'UFS'),
  (NULL, 'B 9787 BXI', 'Daihatsu', 'Blind/Del. Van', 2026, 'MHKB3BA1JTK130324', 'K3MK05585', 'AC00173697', NULL, NULL, NULL, NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'UFS'),
  (NULL, 'D 8602 DO', 'Mitsubishi', 'Engkel', 2011, 'MHMFE71P1BK023314', '4D34TG1559', 'N00886805', NULL, NULL, 'BD161640', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'UFS'),
  (NULL, 'D 8041 DA', 'Mitsubishi', 'Engkel', 2007, 'MHMFE71P17K001618', '4D34TC58172', 'O03041551', NULL, NULL, 'BD145608', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'UFS'),
  (NULL, 'D 8075 EE', 'Mitsubishi', 'Engkel', 2012, 'MHMFE71P1CK038631', '4D34THX4054', 'N06068346', NULL, NULL, 'BD173586', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'UFS'),
  (NULL, 'D 8260 EJ', 'Daihatsu', 'BV Grand Max', 2013, 'MHKP3BA1JDK067385', 'MC79021', 'K06382525', NULL, NULL, 'BD179986', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'UFS'),
  (NULL, 'D 8828 DU', 'Daihatsu', 'BV Grand Max', 2012, 'MHKP3BA1JCK034211', 'DK22449', 'I09176648', NULL, NULL, 'BD168135', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'UFS'),
  (NULL, 'D 8165 EB', 'Daihatsu', 'BV Grand Max', 2012, 'MHKP3BA1JCK041159', 'DL18419', NULL, NULL, NULL, 'BD169812', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Kino GT HPC'),
  (NULL, 'D 8583 DS', 'Mitsubishi', 'L300', 2011, 'MHKL0PU39BK076957', '4D56CG94919', 'N08000262', NULL, NULL, NULL, NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Cadangan'),
  (NULL, 'D 8764 GL', 'Mitsubishi', 'Engkel', 2005, 'MHMFE304B5R040987', 'K06354614', 'K06354614', NULL, NULL, NULL, NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'UFS'),
  (NULL, 'D 8096 CD', 'Mitsubishi', 'Engkel', 2006, 'MHMFE304B1R009963', NULL, 'L00826174', NULL, NULL, 'BD118732', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Kino GT HPC'),
  (NULL, 'D 8481 XW', 'Mitsubishi', 'Engkel', 2015, 'MHMFE71P1FK053922', '4D34TL15036', 'W00163240', NULL, NULL, 'BD64969a', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Kino GT HPC'),
  (NULL, 'D 8868 FM', 'Mitsubishi', 'Double', 2008, 'MHMFE74P48K017938', '4D34TD79236', 'M13375699', NULL, NULL, 'BD150074', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Kino GT HPC'),
  (NULL, 'D 8364 XP', 'Mitsubishi', 'Double', 2013, 'MHMFE74P4DK065871', '4D34TJ26967', 'WOO629328', NULL, NULL, 'BD57087A', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Kino GT HPC'),
  (NULL, 'D 8174 EQ', 'Mitsubishi', 'Engkel', 2014, 'MHMFE71P1EK052279', '4D34TK00704', 'L08893059', NULL, NULL, 'BD186628', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Kino GT HPC'),
  (NULL, 'D 8673 CT', 'Mitsubishi', 'Double', 2005, 'MHMFE349E5R082231', '4D34A46399', 'N05657430', NULL, NULL, 'BD138412', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Kino GT HPC'),
  (NULL, 'D 8259 CZ', 'Mitsubishi', 'Engkel', 2006, 'MHMFE304B6RO47357', '4D31BX8328', 'O02359095', NULL, NULL, 'BD144830', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Kino GT HPC'),
  (NULL, 'D 8868 RT', 'Mitsubishi', 'Engkel', 2009, 'MHMFE71P19K012193', '4D34TE50170', 'N03123652', NULL, NULL, 'BD153605', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Kino GT HPC'),
  (NULL, 'D 8792 CQ', 'Mitsubishi', 'Engkel', 2004, 'MHMFE30484R034991', '4D31495366', 'KD6347118', NULL, NULL, 'BD134492', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Kino GT HPC'),
  (NULL, 'D 8417 XH', 'Mitsubishi', 'Double', 2012, 'MHMFE73P2CK020208', '4D34TH55225', 'W03935018', NULL, NULL, NULL, NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Kino GT HPC'),
  (NULL, 'D 8330 AH', 'Mitsubishi', 'Engkel', 2001, 'MHKFE304B1R012748', '4D31183730', 'L08822986', NULL, NULL, 'BD12135', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Kino GT HPC'),
  (NULL, 'D 8119 CY', 'Mitsubishi', 'Engkel', 2006, 'MHMFE304B6R045297', '4D1B74703', 'N07915740', NULL, NULL, NULL, NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Kino MT'),
  (NULL, 'D 8925 YU', 'Toyota', 'Double', 2005, 'MHFC1BU4350013060', '14B1768716', 'J06110039', NULL, NULL, NULL, NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Kino MT'),
  (NULL, 'D 8137 ZU', 'Mitsubishi', 'Engkel', 2013, 'MHMFE71P1DK042610', '4D34TJ56199', 'R02378125', NULL, NULL, NULL, NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Kino MT'),
  (NULL, 'D 8138 ZU', 'Mitsubishi', 'Engkel', 2013, 'MHMFE71P1DK044429', '4D34TJ86740', '4D34TJ86740', NULL, NULL, NULL, NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Kino MT'),
  (NULL, 'D 8135 ZU', 'Mitsubishi', 'Engkel', 2013, 'MHMFE71P1DK043168', '4D34TJ56670', 'R02378133', NULL, NULL, NULL, NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Kino MT'),
  (NULL, 'D 8133 ZU', 'Mitsubishi', 'Engkel', 2013, 'MHMFE71P1DK044452', '4D34TJ86979', 'R02378166', NULL, NULL, NULL, NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Kino MT'),
  (NULL, 'D 8728 DU', 'Daihatsu', 'BV Grand Max', 2012, 'MHPK3BA1JCK035313', 'DK32411', 'I08761192', NULL, NULL, NULL, NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Kino MT'),
  (NULL, 'D 8582 XW', 'Mitsubishi', 'Engkel', 2005, 'MHMFE304B5R042691', '4D31A00427', 'TO5517083', NULL, NULL, NULL, NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Kino MT'),
  (NULL, 'D 8682 BC', 'Mitsubishi', 'Double', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'Harus Turun Mesin', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Cadangan'),
  (NULL, 'D 8469 CD', 'Mitsubishi', 'Engkel', 2001, 'MHMFE304B1R010297', '4D31159598', 'N05734485', NULL, NULL, NULL, NULL, 'Harus Turun Mesin', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Cadangan'),
  (NULL, 'D 8854 XW', 'Mitsubishi', 'Engkel', 1990, NULL, NULL, 'T05603890', NULL, NULL, NULL, NULL, 'Mobil Sudah Tua', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Cadangan'),
  (NULL, 'D 8693 CK', 'Mitsubishi', 'Engkel', 2003, 'MHMFE304B3R025596', '4D31357500', 'N03123660', NULL, NULL, NULL, NULL, 'Harus Turun Mesin', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Cadangan'),
  (NULL, 'D 8657 CR', 'Mitsubishi', 'Engkel', 2004, 'MHMFE304B4R036015', '4D31407065', 'L08822945', NULL, NULL, 'BD135715', NULL, 'Baik', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Kino GT HPC'),
  (NULL, 'D 8388 AA', 'Mitsubishi', 'Colt T 120 SS', 2004, 'MHMT120SP4R071263', '4G17C471000', 'L02098059', NULL, NULL, NULL, NULL, 'Non Aktif', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Cadangan'),
  (NULL, 'D 8196 CA', 'Suzuki', 'Carry ST100', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'Storing Bengkel', NULL, NULL, 'Migrasi Kendaraan Pengiriman', 'Pengiriman', 'Cadangan')
on conflict (nomor_polisi) do nothing;

-- Backfill kategori + divisi untuk 3 plat yang sudah ada (ketiganya UFS, koreksi 10 Des 2026).
update public.kendaraan set kategori = coalesce(kategori, 'Pengiriman'), divisi = 'UFS'
where nomor_polisi in ('B 9787 BXI', 'B 9857 SCM', 'D 8764 GL');

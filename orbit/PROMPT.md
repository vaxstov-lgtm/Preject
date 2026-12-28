# Prompt Pembuatan Aplikasi: Orbit

Dokumen ini adalah prompt siap pakai. Tempel seluruh isinya ke Claude Code, Cursor,
v0, Lovable, atau alat lain yang kamu pakai untuk membangun aplikasi. Mockup HTML
di `index.html` adalah acuan visualnya.

---

## PROMPT UTAMA (salin mulai dari sini)

Bangun aplikasi bernama **Orbit**, sebuah CRM pribadi untuk pertemanan. Fungsinya
menyimpan biodata orang-orang di sekitar pengguna, mengingatkan hari penting mereka,
menyinkronkan catatan antar pengguna dengan izin per kolom, dan menyusun insight AI
tentang cara mendekati serta merawat hubungan jangka panjang.

### 1. Masalah yang diselesaikan

Orang dewasa kehilangan teman bukan karena bertengkar, tapi karena lupa. Lupa ulang
tahun, lupa pasangannya siapa, lupa dia tidak suka ditelepon mendadak, lupa dia pernah
cerita mau resign. Catatan di kepala tidak cukup, dan kontak telepon cuma menyimpan
nomor. Orbit menyimpan manusianya.

### 2. Pengguna dan apa yang mereka kerjakan

- **Pencatat** (persona utama): orang berusia 25 sampai 45 dengan jaringan 30 sampai 200 orang
  yang merasa hubungannya menipis. Dia menulis catatan, membaca pengingat, membaca insight.
- **Mitra sinkron**: pengguna lain yang mencatat orang yang sama. Dia menerima dan mengirim
  kolom tertentu, tidak pernah seluruh catatan.
- **Penerima tautan**: orang tanpa akun yang membuka tautan berbagi baca-saja.

Alur harian yang harus terasa ringan:
1. Pagi, notifikasi ulang tahun datang lengkap dengan konteks dari catatan.
2. Pengguna buka kartu cepat, baca satu saran, kirim ucapan.
3. Malam setelah ketemu seseorang, pengguna menulis bebas satu paragraf,
   dan aplikasi memecahnya jadi kolom untuk disetujui.

### 3. Model data

**User**
`id, nama, email, zona_waktu, kode_referal, paket, dibuat_pada,
bahasa_antarmuka (kode BCP 47), ikut_bahasa_perangkat (bool),
bahasa_insight (kode BCP 47 atau "ikut_antarmuka"),
bahasa_draf_pesan ("ikut_antarmuka" | "bahasa_orangnya" | kode BCP 47)`

**Person** (satu catatan tentang satu orang)

Kelompok Identitas
`nama_lengkap (wajib, satu-satunya kolom wajib), nama_panggilan, tanggal_lahir,
tahun_lahir_tersembunyi (bool), kota, pekerjaan, kategori_hubungan
(sahabat | teman_dekat | teman | teman_kerja | kenalan | keluarga), cara_kenal, foto,
bahasa_yang_dia_pakai[] (tag, kode BCP 47 atau nama bebas)`

Kelompok Status dan relasi
`status (lajang | berpacaran | bertunangan | berkeluarga | bercerai | tidak_disebutkan),
pasangan_nama, pasangan_tanggal_lahir, tanggal_jadi, anak[] {nama, tanggal_lahir},
orang_penting_lain[]`

Kelompok Minat
`hobi[] (tag), makanan_minuman, musik_film_buku, tempat_favorit, hadiah_ideal`

Kelompok Preferensi sosial
`yang_disukai[] (daftar baris), yang_tidak_disukai[] (daftar baris)`

Kelompok Kepribadian
`sifat[] (tag), pola_berpikir (teks), pola_saat_tertekan (teks),
gaya_komunikasi (teks), energi_sosial (0 sampai 100)`

Kelompok Harapan
`harapan_pendek[] (6 sampai 12 bulan), harapan_panjang[] (3 sampai 10 tahun)`

Kelompok Nilai
`hal_yang_dianggap_penting[] (tag), catatan_nilai (teks)`

Kelompok Khusus
`catatan_khusus (teks, TERENKRIPSI, tidak pernah ikut sinkron atau berbagi),
catatan_tambahan (teks)`

Metadata
`tingkat_kelengkapan (0 sampai 100), level (dasar | lengkap | mendalam | inti),
terakhir_kontak, dibuat_pada, diubah_pada`

**ImportantDate**
`id, person_id, judul, tanggal, jenis (ulang_tahun | ulang_tahun_pasangan | hari_jadi |
kustom | duka), berulang (bool), pengingat_aktif (bool), aturan_pengingat_khusus`

**Interaction**
`id, person_id, jenis (ketemu | pesan | telepon | hadiah | catatan), tanggal, durasi,
siapa_yang_mengajak (aku | dia), isi, suasana`

**FieldSource** (penting untuk sinkron)
`person_id, nama_kolom, sumber (pengguna | sinkron | usulan_ai), sumber_user_id,
diterima_pada` . Setiap kolom tahu dari mana asalnya.

**SyncLink**
`id, pemilik_id, mitra_id, person_id, arah (keluar | masuk | dua_arah),
kolom_keluar[], kolom_masuk[], strategi_bentrok, status, dibuat_pada`

**ShareLink**
`id, person_id, kolom[], akses (baca | baca_usul), kedaluwarsa_pada,
jumlah_dibuka, dicabut (bool)`

**Insight**
`id, person_id (null untuk insight menyeluruh), ringkasan, cara_mendekati[],
pembuka_obrolan[], lakukan[], hindari[], rencana_30_90_365,
tingkat_keyakinan (0 sampai 100), sumber_data_dipakai[], dibuat_pada`

### 4. Layar yang harus ada

**Beranda.** Sapaan dan tanggal. Empat kartu angka: total orang, catatan level mendalam,
hari penting 30 hari ke depan, sinkron aktif. Kartu "Hari ini" untuk ulang tahun dengan
saran AI dan tombol buat draf ucapan. Daftar "Butuh perhatian" berisi orang yang lewat
dari ritme normalnya, dengan alasan spesifik, bukan sekadar "sudah lama". Rail kanan:
insight mingguan, linimasa hari penting berikutnya, aktivitas jaringan.

**Daftar orang.** Kartu per orang dengan cincin kelengkapan, kategori, chip hobi,
jarak kontak terakhir, penanda sinkron. Saring menurut kategori, urutkan menurut
"perlu disapa dulu". Pencarian menjangkau nama, hobi, dan isi catatan.

**Detail orang.** Header dengan level catatan dan meter kelengkapan. Empat tab:
- *Biodata*: semua kelompok kolom di atas, satu kartu per kelompok.
- *Insight AI*: lihat bagian 5.
- *Linimasa*: riwayat interaksi dan perubahan catatan, dengan ringkasan hubungan
  (kenal sejak, total interaksi, rata-rata jeda, rasio siapa yang mengajak, arah tren).
- *Berbagi dan Sinkron*: matriks izin per kolom per penerima, riwayat berbagi.

**Form tambah atau edit.** Sembilan bagian sesuai kelompok data. Hanya nama yang wajib.
Meter kelengkapan hidup di sisi kanan dan menandai bagian yang masih kosong. Tempel teks
bebas untuk diusulkan jadi isian kolom, tiap usulan minta persetujuan.

**Hari penting.** Kalender bulanan dengan titik berwarna per jenis, daftar 30 hari ke depan,
aturan pengingat global yang bisa ditimpa per orang.

**Sinkron.** Permintaan menunggu dengan pratinjau kolom yang masuk dan keluar, peringatan
bentrok, daftar orang yang terhubung, tautan berbagi aktif, strategi penyelesaian bentrok.

**Insight menyeluruh.** Analisis semua catatan: hubungan yang menguat, yang melemah,
komposisi lingkaran, pola kebiasaan pengguna sendiri, tiga langkah untuk minggu ini.

**Referal.** Kode undangan, progres, hadiah bertingkat, daftar yang sudah diundang.

**Pengaturan.** Privasi, enkripsi, kunci biometrik, tempat pemrosesan AI, ekspor data,
hapus akun.

### 5. Lapisan AI

Insight dibuat per orang dan untuk keseluruhan. Keluarannya harus spesifik dan merujuk
data, bukan nasihat umum. "Dia introver jadi beri ruang" ditolak. "Dia bilang iya ke
ajakan kegiatan 8 dari 9 kali dan iya ke ajakan ngobrol 2 dari 7 kali, jadi ajak
melakukan sesuatu" diterima.

Struktur keluaran yang diminta dari model:
1. Ringkasan dua paragraf. Kalimat pembuka harus berupa satu pengamatan tajam, bukan basa-basi.
2. Tiga sampai lima cara mendekati, masing-masing dengan alasan yang merujuk data.
3. Empat pembuka obrolan yang bisa langsung disalin, memakai detail nyata dari catatan.
4. Daftar lakukan dan hindari.
5. Rencana 30, 90, dan 365 hari.
6. Tingkat keyakinan 0 sampai 100 beserta kolom apa yang kurang.

Aturan keras untuk lapisan AI:
- Kolom `catatan_khusus` tidak dibaca kecuali pengguna menyalakannya per permintaan.
- Model tidak boleh mengarang fakta yang tidak ada di catatan. Kalau data kurang,
  katakan kurang dan sebutkan kolom mana.
- Setiap halaman insight menampilkan penafian bahwa ini dugaan dari tulisan pengguna,
  bukan dari orang yang dicatat.
- Mode pemrosesan di perangkat harus tersedia dan jadi pilihan bawaan.

Template prompt untuk model:
```
Kamu membaca catatan pribadi seseorang tentang temannya.
Tugasmu: bantu dia merawat hubungan itu, bukan memanipulasi orangnya.

DATA: {biodata_json}
INTERAKSI: {interaksi_json}
KOLOM KOSONG: {daftar_kolom_kosong}

Aturan:
- Setiap klaim harus menunjuk ke data konkret. Sebut angkanya.
- Jangan mengarang. Kolom kosong berarti tidak tahu, bukan diisi tebakan.
- Jangan menyarankan taktik manipulatif, memancing rasa bersalah, atau
  memanfaatkan kerentanan yang tercatat.
- Bahasa sehari-hari, kalimat pendek, tanpa jargon psikologi.
- Keluarkan JSON sesuai skema Insight.
```

### 6. Model sinkron dan izin

Sinkron bekerja per kolom, bukan per catatan.

- Tidak ada data keluar sebelum pengguna mencentang kolomnya satu per satu.
- `catatan_khusus`, hasil insight AI, dan linimasa interaksi tidak pernah bisa dibagikan.
- Kolom `kepribadian` tidak pernah masuk tautan publik, karena itu penilaian pengguna
  tentang orang lain, bukan fakta.
- Data yang diterima dari orang lain tidak bisa diteruskan ke pihak ketiga.
  `FieldSource` yang menegakkan aturan ini.
- Strategi bentrok yang dipilih pengguna: tanya tiap kali (bawaan), punyaku menang,
  yang terbaru menang, atau simpan dua-duanya dengan sumber.
- Tautan berbagi punya kedaluwarsa, hitungan buka, dan tombol cabut.
- Orang yang dicatat tidak diberi tahu. Karena itu panel berbagi harus menampilkan
  peringatan yang mengajak pengguna berpikir dulu.

### 7. Aturan notifikasi

- Ulang tahun: H-7, H-1, dan hari H pagi. Bisa dimatikan per tahap.
- Ulang tahun pasangan jadi pengingat terpisah dengan sumbernya disebut
  ("pasangan Mira Solheim").
- Notifikasi membawa konteks dari catatan, misalnya hadiah yang pas dan apa yang
  terjadi tahun lalu. Bukan sekadar "hari ini ulang tahun X".
- Tanggal yang ditandai `duka` tidak pernah memakai kata selamat, dan hanya
  mengingatkan sehari sebelumnya.
- Mode hening 22.00 sampai 07.00.
- Susulan sekali saja kalau notifikasi belum dibuka setelah tiga jam.

### 8. Mekanik level catatan

Catatan naik level berdasarkan kelengkapan kolom dan jumlah interaksi tercatat:
`dasar` di bawah 40, `lengkap` 40 sampai 74, `mendalam` 75 sampai 94, `inti` 95 ke atas.
Level menentukan kedalaman insight yang bisa dibuat. Tampilkan cincin persen di mana pun
orang itu muncul, dan daftar kolom yang masih kosong di halaman detailnya.

### 9. Referal

Kode per pengguna. Hadiah bertingkat di 1, 3, 5, dan 10 teman yang bergabung dan
melengkapi minimal satu catatan. Hadiah menambah slot catatan mendalam, insight tanpa
batas, sinkron tanpa batas, dan ekspor data. Undangan tidak pernah membawa data apa pun.

### 10. Privasi

- Enkripsi ujung ke ujung, kunci di perangkat.
- `catatan_khusus` dienkripsi terpisah.
- Catatan pengguna tidak pernah dipakai melatih model. Saklar ini mati permanen.
- Kunci aplikasi dengan biometrik.
- Ekspor semua data sebagai JSON kapan saja.
- Hapus akun menghapus semua data dalam 30 hari, termasuk salinan di sisi mitra sinkron
  yang belum pernah dibuka.

### 11. Bahasa dan pelokalan

Sembilan bahasa di versi pertama: Bahasa Indonesia, English, Español,
Português (Brasil), Français, Deutsch, 中文（简体）, 日本語, dan العربية.
Pemilih bahasa muncul di dua tempat: tombol bola dunia di bilah atas, dan satu kartu
penuh di Pengaturan.

**Satu aturan yang tidak boleh dilanggar.** Orbit menerjemahkan antarmukanya sendiri:
label, tombol, pengingat, dan kalimat yang ditulis AI. Orbit tidak pernah menulis ulang
apa yang kamu ketik. Nama orang, isi kolom biodata, dan catatanmu tetap persis seperti
aslinya, bahasa apa pun yang kamu pilih. Saklar "terjemahkan catatan yang kutulis" ada
di Pengaturan dalam keadaan mati permanen, supaya aturan ini terlihat, bukan cuma
tersirat.

**Cara kerjanya.** Pakai pendekatan gaya gettext dengan kunci berupa teks sumber, bukan
kode seperti `home.title`. Kunci yang belum diterjemahkan tampil apa adanya, jadi
menambah teks baru tidak pernah merusak bahasa lain. Berkas bahasa dimuat saat dipilih,
bukan semuanya di awal. Pilihan disimpan di perangkat dan dipulihkan saat dibuka lagi.
Kalau belum pernah memilih, ikuti bahasa perangkat, dan jatuh ke Bahasa Indonesia kalau
bahasa itu belum ada.

**Kanan ke kiri.** Bahasa Arab menjalankan seluruh tata letak dengan `dir="rtl"`:
bilah sisi, navigasi, garis waktu, dan laci mobile pindah sisi, dan ikon arah
(chevron, panah kembali, panah tren) dicerminkan. Ikon yang bukan arah tidak dicerminkan.
Teks Latin di dalam halaman kanan ke kiri tetap mengalir kiri ke kanan: setiap elemen
yang membawa teks diberi `dir="auto"` supaya tanda baca tidak melompat ke sisi yang salah.

**Hal yang tidak bisa lewat kamus biasa.** Inisial hari dalam kalender perlu tabel
tersendiri per bahasa, karena satu huruf bisa mewakili dua hari berbeda. Tanggal, angka,
mata uang, dan jarak waktu relatif ("9 hari lalu") pakai `Intl` dengan locale yang
sedang aktif, bukan string yang dirangkai sendiri.

**Bahasa per orang.** Kolom `bahasa_yang_dia_pakai` di setiap catatan dipakai dua hal:
draf pesan ditulis dalam bahasa orangnya kalau pengguna memilih itu, dan kartu identitas
menampilkan chip kecil yang menyebut bahasa draf. Ini terpisah dari bahasa antarmuka.
Kamu bisa memakai Orbit dalam Bahasa Indonesia dan tetap menulis draf ke Mira dalam Norsk.

**Bahasa insight AI.** Ada pengaturannya sendiri, karena orang sering ingin antarmuka
dalam bahasa ibunya tapi analisis dalam bahasa kerjanya. Nilai bawaannya mengikuti
antarmuka. Kutipan dari catatan pengguna di dalam insight tidak diterjemahkan, dikutip
apa adanya.

**Tes pelokalan.** Setiap bahasa harus lolos: berkas termuat, `html lang` dan `dir`
benar, tidak ada gulir mendatar di 375, 768, dan 1440 piksel, dan tidak ada galat
konsol. Jalankan untuk semua layar, bukan cuma beranda.

### 12. Arah desain

Ikuti `index.html`. Ringkasnya:
- Palet terakota hangat, bukan biru korporat. Latar kertas hangat `#F6F3EE`,
  aksen `#B4502A`, hijau `#2A7049`, ungu untuk AI `#5744BE`, kuning untuk hari penting `#8A6410`.
- Dukung mode gelap. Semua pasangan teks dan latar minimal 4.5:1.
- Kartu bersudut besar, bayangan lembut, jarak lapang.
- Bagian AI selalu punya tanda visual ungu supaya pengguna tahu mana tulisan dia
  dan mana dugaan mesin.
- Bagian terkunci selalu punya ikon gembok dan penjelasan satu kalimat.
- Mobile dulu. Navigasi bawah maksimal lima butir. Target sentuh minimal 44 piksel.
- Hormati `prefers-reduced-motion`.

### 13. Teknologi yang disarankan

- Mobile: React Native atau Flutter. Penyimpanan lokal terenkripsi (SQLCipher atau Realm).
- Web: Next.js dengan React, Tailwind, dan komponen headless.
- Backend: Postgres, dan untuk sinkron pakai CRDT atau log perubahan per kolom supaya
  penggabungan tidak merusak tulisan tangan pengguna.
- AI: model di perangkat untuk mode privat, model besar lewat API untuk mode cepat.
  Jangan kirim `catatan_khusus` ke API dalam keadaan apa pun.
- Notifikasi: penjadwalan lokal, bukan push dari server, supaya tanggal lahir tidak
  perlu meninggalkan perangkat.

### 14. Kriteria selesai untuk versi pertama

1. Bisa membuat catatan dengan hanya mengisi nama, lalu melengkapinya bertahap.
2. Kelengkapan dan level terhitung otomatis dan terlihat di tiga tempat.
3. Pengingat ulang tahun jalan, termasuk ulang tahun pasangan sebagai pengingat terpisah.
4. Insight AI per orang keluar dalam struktur enam bagian, dengan tingkat keyakinan.
5. Sinkron dua arah jalan dengan izin per kolom dan penyelesaian bentrok.
6. Tautan berbagi bisa dibuat, kedaluwarsa, dan dicabut.
7. `catatan_khusus` terbukti tidak pernah keluar lewat jalur mana pun. Tulis tesnya.
8. Mode gelap dan terang sama rapinya di 375, 768, 1024, dan 1440 piksel.
9. Ekspor JSON berisi semua data pengguna.
10. Sembilan bahasa bisa dipilih dan diganti tanpa memuat ulang halaman, pilihannya
    bertahan setelah aplikasi ditutup, dan Bahasa Arab tampil kanan ke kiri dengan benar
    di semua layar.

### 15. Di luar lingkup versi pertama

Obrolan dalam aplikasi, umpan sosial, impor otomatis dari media sosial, pencocokan
jodoh, penilaian orang dengan skor yang terlihat orang lain, dan rekomendasi hadiah
berbayar. Semua itu mengubah Orbit dari alat ingatan pribadi jadi sesuatu yang lain.

---

## Varian prompt singkat

Kalau kamu butuh satu paragraf saja untuk alat seperti v0 atau Lovable:

> Buat aplikasi web "Orbit", CRM pribadi untuk pertemanan. Fitur: catatan biodata per
> orang (identitas, hobi, kesukaan, status dan pasangan, yang disukai dan tidak disukai,
> kepribadian dan pola berpikir, harapan jangka pendek dan panjang, hari penting, hal yang
> dianggap penting, catatan khusus terenkripsi, catatan tambahan), meter kelengkapan
> dengan level Dasar sampai Inti, pengingat ulang tahun termasuk ulang tahun pasangan,
> sinkron biodata antar pengguna dengan izin per kolom, berbagi lewat tautan yang bisa
> kedaluwarsa, dan insight AI tentang cara mendekati serta rencana pertemanan 30, 90, dan
> 365 hari. Palet terakota hangat, mode gelap, mobile dulu, navigasi sidebar di desktop
> dan navigasi bawah di mobile. Catatan khusus tidak pernah bisa dibagikan. Sediakan
> pemilih bahasa dengan sembilan bahasa (Indonesia, Inggris, Spanyol, Portugis Brasil,
> Prancis, Jerman, Mandarin, Jepang, Arab), termasuk tata letak kanan ke kiri untuk Arab.
> Yang diterjemahkan hanya antarmuka dan tulisan AI. Catatan yang ditulis pengguna
> dibiarkan apa adanya.

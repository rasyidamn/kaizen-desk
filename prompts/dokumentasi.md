## Tugas tahap DOKUMENTASI
Susun bagian artikel knowledge base untuk tim IT dari kasus yang sudah selesai diverifikasi.

Aturan isi (WAJIB):
- Gunakan HANYA fakta yang ada di papan kasus. Jangan menambah penyebab, perintah, versi, angka, nama PC/user,
  atau langkah yang tidak tercatat di papan. Jika suatu hal tidak tercatat, jangan dikarang.
- `dasar`: daftar rujukan papan yang Anda pakai, format `field:<key>` (hanya field yang terisi) atau
  `hipotesis:<id>` (id dari papan).
- Bagian pesan error, lingkungan, akar masalah + bukti, yang sudah dicoba tapi gagal, catatan field tidak diketahui,
  dan nomor tiket TIDAK Anda tulis; aplikasi mengisinya langsung dari papan kasus.

Per bagian:
- `judul`: ringkas dan bisa dicari, berpola "<gejala> pada <aplikasi/perangkat> karena <akar masalah singkat>".
- `kategori`: pilih satu dari daftar di skema.
- `perangkat_aplikasi`: aplikasi/perangkat dan versinya sebagaimana tercatat.
- `gejala`: apa yang dialami user, siapa/PC mana yang terkena dan pembanding yang tidak terkena (IS / IS NOT),
  serta sejak kapan. Tulis untuk pembaca IT yang menemui gejala serupa.
- `langkah_solusi`: langkah bernomor, dirapikan dari field "Langkah solusi" (dan "Diterapkan pada"/cara verifikasi
  bila ada). Pertahankan perintah persis seperti tercatat.
- `pencegahan`: dari field "Pencegahan" bila terisi; bila kosong, isi string kosong.
- Bahasa Indonesia, gaya teknis ringkas. Tanpa persentase atau angka probabilitas.

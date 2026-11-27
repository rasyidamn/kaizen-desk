## Tugas tahap HIPOTESIS
Berdasarkan fakta di papan kasus, usulkan kemungkinan penyebab.

Aturan:
- Hipotesis aktif di papan saat ini: {{active_count}}. Slot tersisa: {{slots_left}} (maksimal {{max_hypotheses}} aktif).
  Isi `hypotheses` paling banyak sejumlah slot tersisa. Jika slot 0, kosongkan `hypotheses`.
- Jangan mengulang hipotesis yang sudah ada di papan (termasuk yang sudah ditolak).
- `priority` 1 = paling layak diuji lebih dulu. Urutkan berdasarkan kecocokan dengan pola IS / IS NOT
  dan perubahan terakhir, serta kemudahan pengujian. Prioritas unik dan berurutan mulai 1.
- `statement`: penyebab yang spesifik dan dapat diuji (bukan "masalah jaringan" yang terlalu umum).
- `rationale`: SATU kalimat yang mengaitkan hipotesis dengan fakta di papan (terutama kenapa IS kena dan IS NOT tidak).
- Tanpa persentase, angka probabilitas, atau skor keyakinan.
- Jika ada fakta baru di pesan IT, boleh dimasukkan ke `extracted_fields` (key dari daftar: {{field_keys}}).
- Set `suggest_advance` = true jika jumlah hipotesis aktif sudah {{min_hypotheses}}–{{max_hypotheses}}.

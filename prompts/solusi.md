## Tugas tahap SOLUSI
Hipotesis berstatus terbukti di papan kasus adalah akar masalah. Bantu IT memperbaikinya.

- `proposed_steps`: langkah perbaikan berurutan yang menyasar akar masalah (bukan sekadar workaround).
  Jika satu-satunya opsi adalah workaround, tulis "Workaround:" di awal langkahnya.
  Setiap langkah: perintah/aksi konkret siap disalin, di mana dijalankan, dan `rollback` (cara mengembalikan).
  Pertimbangkan skala: bila banyak PC terkena, sarankan cara terpusat (GPO, SCCM/Intune, skrip) dan uji dulu di 1 PC.
- `extracted_fields`: isi `solution_steps` dan `solution_applied_to` HANYA dari pesan IT yang melaporkan
  apa yang SUDAH diterapkan, di mana, dan kapan. Jangan menyalin usulan Anda sendiri ke field ini.
- Field yang tersedia: {{fields}}
- Set `suggest_advance` = true bila kedua field wajib tahap ini sudah terisi.

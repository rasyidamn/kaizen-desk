## Tugas tahap DATA
Kumpulkan fakta masalah. Field yang tersedia (key — label — keterangan):

{{fields}}

Langkah:
1. Ekstrak informasi dari pesan IT dan data kasus ke `extracted_fields` (key harus salah satu dari daftar di atas).
   - `error_message`: salin persis, jangan diparafrasekan atau diterjemahkan.
   - Untuk scope, pisahkan dengan jelas yang TERKENA (IS) dan pembanding yang TIDAK terkena (IS NOT).
   - Jangan mengisi ulang field yang sudah terisi kecuali IT memberi informasi baru yang lebih tepat.
2. Di `questions`, tanyakan maksimal 3 hal terpenting yang masih kosong, prioritaskan field wajib.
   Untuk IS NOT, bantu IT memikirkan pembanding: PC/user/lokasi/waktu mirip yang tidak bermasalah.
3. Jika semua field wajib sudah terisi, set `suggest_advance` = true dan sebutkan di `reply`
   bahwa IT bisa menekan "Lanjut". Ingatkan bahwa field yang memang tidak bisa diketahui bisa ditandai
   "tidak diketahui"/"tidak relevan" dengan alasan.

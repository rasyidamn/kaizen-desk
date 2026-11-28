# Troubleshoot Copilot

Web app internal untuk tim IT support: menyelidiki masalah yang belum terdokumentasi dengan bantuan AI yang
mengikuti framework (CompTIA + Kepner-Tregoe "Is / Is Not"). Tahapan dikontrol kode; AI hanya mengekstrak fakta,
bertanya, dan mengusulkan. Aplikasi **tidak pernah** menjalankan perintah di PC mana pun.

Tahap: DATA → HIPOTESIS → UJI → SOLUSI → VERIFIKASI → DOKUMENTASI → SELESAI.

## Status fase
| Langkah | Isi | Status |
|---|---|---|
| a | Model data, state machine, test | selesai |
| b | Lapisan AI provider, validasi + retry, prompt DATA/HIPOTESIS, test prompt injection | selesai |
| c | UI halaman kasus (DATA, HIPOTESIS), daftar kasus, upload, seed contoh | selesai |
| d | UI & AI untuk UJI, SOLUSI, VERIFIKASI | selesai |
| e | Draf dokumentasi, halaman review, ekspor Markdown ke `kb/` | selesai |
| f | Metrik, backup & ekspor kasus | selesai |
| g1 | API JSON + frontend React (shadcn): kerangka & daftar kasus | selesai |
| g2 | Frontend: halaman kasus (stepper, chat, papan) | selesai |
| g3 | Frontend: dokumen & ringkasan; hapus UI lama | selesai |

## Setup
Butuh [uv](https://docs.astral.sh/uv/). Python ≥ 3.12 (uv akan mengunduhnya bila perlu).
Perintah di bawah dijalankan dari PowerShell (Windows). Bila folder yang sama juga dipakai dari WSL/Linux, pakai
venv terpisah di sisi itu (`export UV_PROJECT_ENVIRONMENT=.venv-wsl`). Satu `.venv` tidak bisa dipakai dua OS.

```bash
uv sync
cp .env.example .env        # lalu isi bagian AI (lihat di bawah)
uv run tc init-db
uv run tc seed              # 3 kasus contoh (data dummy)
uv run tc serve             # http://127.0.0.1:8000
```

**Mode pengembangan** (perubahan kode langsung aktif tanpa restart):

```bash
uv run tc dev               # buka http://localhost:5173
```
- Backend auto-reload bila file di `app/`, `prompts/`, atau `config/` berubah.
- Frontend lewat Vite dengan hot reload: perubahan di `frontend/src` langsung tampil tanpa refresh. `/api`
  diteruskan ke backend.
- Butuh Node + `frontend/node_modules` (`cd frontend && npm ci`). `--no-ui` = backend saja. Ctrl+C menghentikan
  keduanya.
- `frontend/dist` (yang disajikan `tc serve`) baru berubah setelah `npm run build`.

Opsi: `uv run tc serve --host 0.0.0.0 --port 8000 --reload`. Belum ada login: jalankan hanya di jaringan internal.

Test: `uv run pytest -q`

## Frontend (React)
UI baru ada di folder `frontend/` (Vite + React + TypeScript + Tailwind + shadcn/ui), di alamat
**http://127.0.0.1:8000**. UI lama (Jinja/HTMX) sudah dihapus.

- **Menjalankan app tidak butuh Node.** Hasil build (`frontend/dist`) ikut tersimpan di repo dan disajikan oleh
  FastAPI.
- **Mengubah UI butuh Node LTS** (`winget install OpenJS.NodeJS.LTS`). Di PowerShell pakai `npm.cmd`, karena
  `npm.ps1` diblokir execution policy bawaan Windows:
  ```powershell
  cd frontend
  npm.cmd ci                # sekali, atau setelah package.json berubah
  npm.cmd run dev           # http://localhost:5173     (API diteruskan ke tc serve di :8000)
  npm.cmd run lint; npm.cmd test -- --run; npm.cmd run build   # sebelum commit: perbarui dist/
  ```
- Jalankan `npm` hanya di Windows. `node_modules` berisi binary per OS, sama seperti `.venv`.
- API JSON ada di `/api/...` (lihat `app/api/routes.py`). Semua aksi tetap lewat fungsi domain yang sama, dan
  aktornya selalu IT.

## Detail kasus (metadata)
Saat membuat kasus atau lewat menu ⋯ → **Detail kasus…** (atau klik judul kasus), isi:
- pelapor + kontak;
- PC / hostname;
- departemen;
- prioritas (Rendah/Sedang/Tinggi/Kritis).

Semuanya opsional. Daftar departemen ada di `config/departments.yaml`. Field ini **tidak dikirim ke AI** dan
**tidak masuk artikel KB**, karena berisi data pribadi. Setiap perubahan dicatat di timeline. Di daftar kasus,
prioritas bisa di-sort, departemen bisa difilter, dan pencarian mencakup pelapor serta PC.

## Tutup tanpa solusi & buka kembali
Lewat menu ⋯ → **Tutup tanpa solusi…** (tahap Data s/d Verifikasi), pilih salah satu alasan dan isi keterangan:
- Duplikat;
- Hilang sendiri;
- Bukan masalah / salah lapor;
- Dibatalkan pelapor.

Kasus masuk ke Selesai tanpa artikel KB. Statusnya tampil sebagai alasan tersebut (mis. "Duplikat"), dan tahap yang
dilewati tampil redup. **Buka kembali…** mengembalikan kasus ke tahap terakhir sebelum ditutup; alasan wajib.
Di Ringkasan, median waktu selesai dan rata-rata hipotesis hanya dihitung dari kasus yang benar-benar terselesaikan.

## Kasus serupa
Di tahap Data dan Hipotesis, tab Fakta menampilkan maksimal 3 kasus tertutup yang mirip. Kemiripan dihitung dari
judul, gejala, pesan error, dan lingkungan, dengan kode error (mis. `0x80070005`) diberi bobot lebih. Kartu kasus
serupa menampilkan akar masalah, solusi, dan link artikel KB bila ada. Pencarian ini tanpa AI, dan hasilnya tidak
dikirim ke AI.

## Mengganti model AI
Semua lewat `.env`; logika aplikasi tidak berubah. Model **harus mendukung input gambar (vision)**.

| Provider | `AI_PROVIDER` | `AI_BASE_URL` | `AI_API_KEY` |
|---|---|---|---|
| Tanpa AI (jawaban contoh) | `fake` | – | – |
| Gemini (Google AI Studio) | `openai_compat` | `https://generativelanguage.googleapis.com/v1beta/openai/` | key AI Studio |
| OpenRouter | `openai_compat` | `https://openrouter.ai/api/v1` | key OpenRouter |
| Ollama (lokal) | `openai_compat` | `http://localhost:11434/v1` | kosong |

- `AI_MODEL`: nama model persis dari provider.
  - Gemini, teruji 27-11-2026: `gemini-3.5-flash` berjalan (±2–10 detik).
  - Gemini, teruji 27-11-2026: `gemini-3.8-flash` timeout di tier gratis.
- `AI_JSON_MODE=false` (default): JSON diminta lewat prompt lalu divalidasi. Set `true` hanya jika provider
  mendukung `response_format: json_object`.
- **Tier gratis Gemini**: data dapat dipakai Google untuk pengembangan produk. Pakai hanya untuk data dummy.
  Untuk data kantor sungguhan, gunakan API berbayar yang datanya tidak dipakai untuk melatih model.

Cek konfigurasi:

```bash
uv run tc ai-check
```

Perintah ini mengirim satu pesan plus screenshot contoh, memvalidasi JSON, dan melaporkan apakah pesan error di
gambar terbaca. Database utama tidak disentuh.

Respons mentah AI (termasuk yang gagal validasi) dicatat di tabel `ai_call_logs` dan `data/logs/ai_raw.jsonl`.

## Mengubah tahapan & field
- Field wajib/opsional, guard, dan izin mundur tahap: `config/stages.yaml`.
- Prompt sistem per tahap: `prompts/*.md`. `base.md` berisi aturan umum dan anti-injection.
- Guard baru: tambahkan fungsi di `app/domain/state_machine.py` → `GUARDS`.
- `ai_writable: false` pada field = hanya IT yang boleh mengisi (dipakai untuk `verification_result`).

## Dokumentasi (knowledge base)
1. Setelah verifikasi **berhasil**, kasus masuk tahap Dokumentasi → tombol **Buat draf dokumentasi**.
2. Bagian faktual diisi aplikasi langsung dari papan kasus (AI tidak bisa mengubahnya):
   - pesan error persis dan lingkungan;
   - akar masalah + bukti, dari hipotesis terbukti dan uji yang mendukung;
   - yang sudah dicoba tapi gagal;
   - catatan field "tidak diketahui" dan no. tiket.
3. Bagian yang dirapikan AI: judul, kategori, perangkat/aplikasi, gejala, langkah solusi, dan pencegahan. AI
   wajib menyebut dasar rujukannya di papan. Bila AI gagal, draf tetap dibuat dari papan saja.
4. Halaman **Review Dokumen** (`/docs`): semua bagian bisa diedit, lalu **Kirim untuk review**. Reviewer
   mengisi nama, lalu memilih salah satu:
   - **Setujui**: ekspor ke `kb/NNNN-judul.md` dan kasus selesai.
   - **Minta revisi** (alasan wajib): dokumen kembali menjadi draf.
   - **Tolak** (alasan wajib): kasus selesai tanpa artikel.
5. Hanya dokumen yang disetujui yang diekspor ke `kb/`.

## Lampiran
png, jpg, txt, log, json. Maksimal `MAX_UPLOAD_MB` (default 5 MB). Isi dicek: magic bytes untuk gambar dan JSON
valid. Lampiran disimpan di `data/attachments/<id_kasus>/` dengan nama acak.

## Ringkasan (metrik)
Halaman `/metrics` (menu **Ringkasan**). Semua angka dihitung dari data yang sudah ada:
- jumlah kasus terbuka/selesai, dan kasus terbuka per tahap;
- median waktu selesai, median waktu sampai akar masalah terbukti, dan median waktu per tahap;
- rata-rata hipotesis per kasus, berapa kali hipotesis prioritas 1 yang terbukti, dan kasus yang mundur tahap;
- AI: jumlah percobaan, output tidak valid, dan gagal setelah semua retry;
- dokumen: % disetujui = disetujui / (disetujui + ditolak).

Filter periode berdasarkan tanggal kasus dibuat (7/30/90 hari/semua). Waktu dihitung sebagai waktu kalender,
termasuk malam dan akhir pekan.

## Data, backup & restore
- Database: `data/app.db` (SQLite). Lampiran: `data/attachments/`. Log mentah AI: `data/logs/`. Artikel KB: `kb/`.
- Skema database dikelola **Alembic** (`app/migrations/`). `tc init-db` dan `tc serve` otomatis menjalankan
  migrasi yang belum diterapkan, jadi setelah update kode cukup jalankan ulang server. Database lama (sebelum
  Alembic) otomatis ditandai sebagai versi awal; datanya tidak berubah.
- Setelah mengubah `app/models.py`, buat migrasi lalu periksa isinya:
  `uv run alembic revision --autogenerate -m "tambah kolom x"`. Test `tests/test_migrations.py` gagal bila model
  berubah tanpa migrasi.

**Backup** (aman saat server berjalan; memakai SQLite backup API, bukan salin file):
```powershell
uv run tc backup                  # → backups\backup-YYYYMMDD-HHMMSS.zip
uv run tc backup --out D:\backup  # folder lain
```
Isi zip: `data/app.db`, `data/attachments/`, `data/logs/`, `kb/`, `manifest.json` (jumlah baris per tabel).
`.env` tidak ikut; simpan API key terpisah. Snapshot dicek dengan `PRAGMA integrity_check` sebelum di-zip.

**Restore:**
1. Hentikan server (`Ctrl+C` di jendela `tc serve`).
2. Amankan data sekarang: ganti nama `data\` → `data.lama\` dan `kb\` → `kb.lama\`.
3. Ekstrak zip di folder proyek:
   `Expand-Archive backups\backup-YYYYMMDD-HHMMSS.zip -DestinationPath .`
   Ini membuat ulang `data\app.db`, `data\attachments\`, `data\logs\`, dan `kb\`. `manifest.json` boleh dihapus.
4. Jalankan `uv run tc serve` dan cek daftar kasus. Bila sudah benar, hapus `data.lama\` dan `kb.lama\`.

Bila `DATABASE_URL` di `.env` menunjuk ke lokasi lain, salin `data\app.db` dari zip ke lokasi itu.

**Ekspor satu kasus** ke JSON: papan, chat, uji, timeline, transisi tahap, metrik, dan dokumen. Isinya
metadata lampiran (bukan file-nya) dan log AI tanpa respons mentah.
```powershell
uv run tc export-case 3           # → exports\kasus-0003.json
```
Bisa juga lewat tautan **Unduh JSON kasus** di halaman kasus, atau kolom JSON di halaman Ringkasan.

## Struktur
```
app/domain/      state machine, operasi papan kasus, tahapan (dari config)
app/ai/          provider (openai_compat, fake), skema output, validasi+retry, prompt builder, orchestrator
app/api/         API JSON untuk frontend React (/api)
frontend/        React + shadcn/ui; dist/ = hasil build yang disajikan di /
app/kb/          bagian artikel, draf+review, render/ekspor Markdown
app/metrics.py   metrik per kasus + ringkasan
app/backup.py    backup zip + ekspor JSON kasus
app/cli.py       tc init-db | seed | ai-check | serve | backup | export-case
seed/            kasus contoh dummy + screenshot placeholder (seed/make_placeholders.py)
```

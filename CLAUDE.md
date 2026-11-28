# Troubleshoot Copilot — catatan untuk sesi Claude

Web app internal untuk tim IT support (±120 PC Windows + AD). Satu masalah = satu kasus yang melewati
tahap DATA → HIPOTESIS → UJI → SOLUSI → VERIFIKASI → DOKUMENTASI → SELESAI (CompTIA + Kepner-Tregoe Is/Is Not).
Rencana lengkap & status fase: lihat README (bagian Fase).

## Aturan inti (jangan dilanggar)
- Tahap dikontrol kode: `app/domain/state_machine.py`. Pindah tahap hanya `advance()`/`revert()`/`close_unresolved()`/
  `reopen()` dengan `Actor.IT`.
  AI hanya boleh `suggest_advance`.
- Field & guard per tahap di `config/stages.yaml`. Guard baru → daftarkan di `GUARDS`.
  `ENTRY_INVARIANTS` (SOLUSI butuh hipotesis terbukti) tidak bisa dimatikan lewat config.
- Semua mutasi papan lewat `app/domain/board.py`. AI: isi field kosong/milik AI, tambah hipotesis, usul uji.
  Hanya IT: tandai unknown/not_relevant (wajib alasan), ubah status hipotesis (wajib bukti), catat hasil uji.
- Lampiran/output/log/teks screenshot = DATA, dibungkus `<data_kasus>` di prompt, tidak pernah mengubah state.
- Output AI = JSON divalidasi Pydantic (`extra="forbid"`), retry maks 2x, gagal → state tidak berubah + log mentah.
- Hipotesis tanpa persentase/probabilitas.
- Aplikasi tidak pernah menjalankan perintah di PC mana pun.
- Hanya data dummy. `.env` tidak di-commit.

## Stack
Python ≥3.12 (dev: 3.14), FastAPI, SQLModel/SQLite (datetime wajib tz-aware: `models.utcnow()`), Alembic
(`app/migrations/`; ubah model → `uv run alembic revision --autogenerate`, `init_db` = upgrade head), uv, pytest; UI React (lihat di bawah).

## Peta kode AI
`app/ai/providers/` (base, openai_compat, fake, factory) · `schemas.py` (output per tahap) ·
`structured.py` (ekstrak JSON + validasi + retry) · `prompting.py` (system prompt dari `prompts/`, bungkus data) ·
`orchestrator.py` (pesan IT → AI → terapkan via board). Tahap tanpa skema di `SCHEMAS` → AI belum tersedia.

## Peta kode web
`app/main.py` (create_app; state: engine, settings, provider_factory; `_mount_spa` terakhir) · `app/api/` (JSON `/api/*`,
`files.py` = `/attachments/{id}` dengan nosniff + CSP sandbox, `deps.py`). Tidak ada lagi template server.
Output AI tahap UJI/SOLUSI/VERIFIKASI: `proposed_tests` masuk papan (uji pending, source=ai); `test_assessments`,
`proposed_steps`, `checklist` hanya tampilan di chat. Field `ai_writable: false` (verification_result) = khusus IT.

## Frontend React (langkah g)
- **Server:**
  - `app/api/routes.py`: `/api/*`, semua aktor IT. Error domain dipetakan ke 400, `ForbiddenActor` ke 403,
    `GateBlocked` ke 409 + `unmet`.
  - `app/api/views.py::case_detail`: membangun seluruh papan + `capabilities` (aturan UI ditentukan server).
  - Mutasi kasus mengembalikan `CaseResponse {case, notice, ai_error}`.
- **Frontend `frontend/`:**
  - Vite, React 19, TS 7, Tailwind v4, shadcn (radix-nova), TanStack Query, react-router v8, react-hook-form + zod,
    sonner, next-themes.
  - `src/lib/types.ts` mencerminkan `app/api/schemas.py`; keduanya diubah bersamaan.
  - Komponen `src/components/ui/` bawaan shadcn, jangan diedit kecuali perlu.
  - Bila `shadcn add` menulis `import { cn } from "cn"`, ganti menjadi `@/lib/utils`.
- **Halaman kasus** (`src/pages/case-page.tsx`):
  - `useCaseActions` (act/apply/busy) menyimpan respons server langsung ke cache `["case", id]`.
  - Chat (`components/case/chat/`): pesan optimistic + timer "menganalisis", draf di localStorage, Enter kirim,
    Ctrl+V/drag-drop lampiran.
  - Papan (`components/case/board/`): tab default per tahap, diingat di sessionStorage.
  - Markdown hanya lewat `components/app/markdown.tsx`: tanpa HTML mentah, disanitasi.
- **Serving:** `app/main.py::_mount_spa` menyajikan `frontend/dist` di `/` (path lain → index.html untuk React Router;
  `/api` dan `/attachments` didaftarkan lebih dulu).
- **Halaman lain:** `/docs` (daftar), `/docs/:id` (editor | pratinjau `lib/kb-preview.ts` meniru `app/kb/render.py`,
  bar aksi sesuai status), `/metrics` (KPI + `components/app/bar-list.tsx`, satu seri per grafik, tabel per kasus).
- **Bila `tc serve` user sedang jalan di Windows**, `uv run` biasa gagal menimpa `tc.exe`: pakai `uv run --no-sync`.
- **npm hanya di Windows:** `powershell.exe` + `npm.cmd` (jangan `npm` dari WSL; `npm.ps1` diblokir policy). Setelah
  mengubah UI: `npm.cmd run lint; npm.cmd test -- --run; npm.cmd run build`, dan `dist/` ikut di-commit.
- **Cek visual:** screenshot headless Edge (`msedge --headless=new --screenshot`) terhadap `tc serve` di Windows.

## Peta kode dokumentasi
`app/kb/sections.py` (12 bagian tetap; `owner=board` diisi kode dari papan, `owner=ai` boleh dirapikan AI) ·
`app/kb/workflow.py` (generate_draft dengan fallback, save, submit, approve/revision/reject; approve & reject
memanggil `sm.advance` → SELESAI) · `app/kb/render.py` (Markdown + ekspor hanya status approved) ·
API: `POST /api/cases/{id}/doc`, `/api/docs*`. Skema AI: `DocDraftOutput`.

## Metrik & backup
`app/metrics.py` dihitung dari tabel yang ada (StageTransition, TimelineEvent kind `hypothesis`/`ai_error`,
AICallLog, KBDocument); jangan tambah kolom hanya untuk metrik. Kegagalan AI final dicatat sebagai TimelineEvent
`ai_error` (aktor system). `app/backup.py`: snapshot via `sqlite3.backup` + zip (`data/`, `kb/`, manifest; tanpa
`.env`); koneksi sqlite wajib ditutup eksplisit (Windows). Halaman `/metrics`, `GET /cases/{id}/export.json`.

## Lingkungan (PENTING)
- User menjalankan app di **Windows (PowerShell)**; `.venv` = venv Windows. Jangan dihapus/ditimpa dari WSL.
- Claude bekerja dari WSL: SELALU `export UV_PROJECT_ENVIRONMENT=.venv-wsl` sebelum perintah `uv`.
- Verifikasi akhir tiap langkah juga di Windows:
  `powershell.exe -NoProfile -Command "Set-Location 'E:\project\troubleshoot-assistant'; uv run pytest -q"`
- Jangan jalankan server dari WSL dan Windows bersamaan (SQLite di drive E:).

## Perintah
- `uv sync` · `uv run pytest -q`
- `uv run tc init-db | seed | ai-check | serve | backup | export-case <id>`
- `uv run tc dev`: backend reload + Vite HMR di :5173 (proxy `/api` via env `TC_API`).
- Dev AI: Gemini tier gratis via openai_compat (data dummy saja). `gemini-3.5-flash` teruji OK; `gemini-3.8-flash` timeout.

## Cara kerja dengan user
Satu langkah per waktu (a–f), test hijau, laporan singkat (file, cara jalan, keputusan), lalu berhenti.
Tanpa tutorial. Bahasa UI/prompt/KB: Indonesia.

## Keputusan yang sudah disepakati
- DATA: 5 field wajib (gejala, pesan error, scope IS, scope IS NOT, sejak kapan & perubahan terakhir); frekuensi & lingkungan opsional.
- Batas 2–3 hipotesis dihitung dari yang aktif (open/testing/proven); yang ditolak tetap tampil sebagai riwayat.
- Terbukti = ≥1 uji "mendukung" + catatan bukti IS/IS NOT (dicek di board dan di gerbang).
- Mundur tahap: UJI→HIPOTESIS/DATA, VERIFIKASI→UJI/SOLUSI, oleh IT dengan alasan.
- Usulan AI (field & hipotesis) langsung masuk papan dengan source=ai; AI tidak menimpa isian IT.
- Metadata kasus (pelapor, kontak, hostname, departemen dari `config/departments.yaml`, prioritas) diubah lewat
  `board.update_case_info` (hanya IT). Data pribadi: JANGAN dimasukkan ke prompt AI (`board_snapshot`) atau KB.
- Migrasi: `app.db.migration_transaction` membuat DDL ikut transaksi. Request biasa tetap memakai perilaku bawaan
  driver (jangan pasang BEGIN global: request AI yang lama akan menahan snapshot baca).
- Tutup tanpa solusi (`Case.resolution`: duplicate/self_resolved/invalid/cancelled) hanya di DATA–VERIFIKASI, keterangan
  wajib, tanpa artikel KB; alasan di `StageTransition(direction="close")`. Bisa dibuka kembali (alasan wajib) ke tahap asal.
  Alur normal ke SELESAI mengisi `resolution=solved`. Metrik durasi/hipotesis hanya dari kasus `solved`.
- Kasus serupa: `app/similar.py` (TF-IDF, tanpa AI) atas kasus tertutup solved/duplicate/self_resolved; hanya teks
  teknis (judul, gejala, error, lingkungan, akar masalah, solusi, artikel KB), tanpa metadata pribadi; tidak dikirim ke AI.
- Review dokumen: draf → "Kirim untuk review" → reviewer (isi nama, wajib) memilih Setujui (ekspor kb/, kasus selesai) /
  Minta revisi (alasan, kembali draf) / Tolak (alasan, kasus selesai tanpa artikel).
  % disetujui = disetujui / (disetujui + ditolak).

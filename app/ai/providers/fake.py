"""Provider palsu untuk demo dan test tanpa API key.

- Tanpa skrip: jawaban contoh berdasarkan skema yang diminta.
- Dengan skrip: mengembalikan respons berurutan (string atau callable(messages) -> string).
"""

import json
import re
from collections.abc import Callable

from app.ai.providers.base import ChatMessage, ImageInput

Scripted = str | Callable[[list[ChatMessage]], str]


class FakeProvider:
    name = "fake"

    def __init__(self, script: list[Scripted] | None = None):
        self.script = list(script or [])
        self.calls: list[dict] = []

    def chat(self, messages, images=None, response_schema=None) -> str:
        self.calls.append({"messages": list(messages), "images": list(images or []),
                           "schema": response_schema.__name__ if response_schema else None})
        if self.script:
            item = self.script.pop(0)
            return item(messages) if callable(item) else item
        return json.dumps(self._canned(messages, response_schema.__name__ if response_schema else ""), ensure_ascii=False)

    @staticmethod
    def _it_text(messages: list[ChatMessage]) -> str:
        last = next((m.content for m in reversed(messages) if m.role == "user"), "")
        m = re.search(r"<pesan_it>(.*?)</pesan_it>", last, re.S)
        return (m.group(1) if m else "").strip()

    def _canned(self, messages: list[ChatMessage], schema: str) -> dict:
        text = self._it_text(messages)
        if schema == "HypothesisOutput":
            return {
                "reply": "[FAKE] Berikut usulan hipotesis berdasarkan data kasus.",
                "hypotheses": [
                    {"priority": 1, "statement": "Perubahan terakhir pada PC terkena memicu masalah",
                     "rationale": "Masalah muncul setelah perubahan dan pembanding tanpa perubahan normal."},
                    {"priority": 2, "statement": "Izin akses (NTFS/share/registry) user tidak memadai",
                     "rationale": "Gejala berbeda antara user standar dan admin."},
                    {"priority": 3, "statement": "Konfigurasi jaringan atau GPO berbeda pada PC terkena",
                     "rationale": "Scope terbatas pada sekelompok PC tertentu."},
                ],
                "questions": [],
                "suggest_advance": True,
            }
        if schema == "DocDraftOutput":
            return {
                "judul": "[FAKE] Judul artikel dari papan kasus",
                "kategori": "Lainnya",
                "perangkat_aplikasi": "",
                "gejala": "[FAKE] Ringkasan gejala, scope terkena dan tidak terkena.",
                "langkah_solusi": "1. [FAKE] Langkah solusi sesuai field Langkah solusi.",
                "pencegahan": "",
                "dasar": ["field:symptom"],
            }
        if schema == "TestOutput":
            return {
                "reply": "[FAKE] Usulan uji untuk hipotesis prioritas 1. Jalankan, lalu tempel outputnya.",
                "proposed_tests": [{"hypothesis_priority": 1, "step": "whoami /groups (di PC terkena dan PC pembanding)",
                                    "expected_result": "Jika benar: grup berbeda antara IS dan IS NOT / Jika salah: grup sama",
                                    "changes_system": False}],
                "test_assessments": [],
                "suggest_advance": False,
            }
        if schema == "SolutionOutput":
            return {
                "reply": "[FAKE] Usulan langkah perbaikan berdasarkan hipotesis terbukti.",
                "proposed_steps": [{"step": "Terapkan perbaikan di 1 PC uji terlebih dahulu", "rollback": "Kembalikan konfigurasi awal"},
                                   {"step": "Sebarkan via GPO/SCCM setelah uji berhasil", "rollback": "Unlink GPO"}],
                "suggest_advance": False,
            }
        if schema == "VerificationOutput":
            return {
                "reply": "[FAKE] Checklist verifikasi.",
                "checklist": ["Ulangi gejala awal di PC terkena", "Pastikan PC pembanding (IS NOT) tetap normal",
                              "Cek lagi setelah logoff/login dan reboot"],
                "suggest_advance": False,
            }
        fields = [{"key": "symptom", "value": text[:500]}] if text else []
        return {
            "reply": "[FAKE] Terima kasih, data dicatat. Mohon lengkapi field yang masih kosong.",
            "extracted_fields": fields,
            "questions": ["Apa pesan error persisnya?", "PC/user mana yang TIDAK mengalami masalah?"],
            "suggest_advance": False,
        }

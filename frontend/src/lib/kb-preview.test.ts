import { describe, expect, it } from "vitest"

import { articleMarkdown } from "@/lib/kb-preview"
import type { SectionDef } from "@/lib/types"

const def = (key: string, label: string): SectionDef => ({ key, label, owner: "ai", rows: 3, required: false })

describe("articleMarkdown", () => {
  it("judul + metadata di atas, bagian lain sebagai sub-bab, pesan error dalam blok kode", () => {
    const md = articleMarkdown(
      [def("judul", "Judul"), def("kategori", "Kategori"), def("gejala", "Gejala"), def("pesan_error", "Pesan error persis")],
      { judul: "AkunPro gagal", kategori: "Aplikasi", gejala: "", pesan_error: "Access denied" }, "cadangan")
    expect(md).toMatch(/^# AkunPro gagal\n/)
    expect(md).toContain("**Kategori:** Aplikasi")
    expect(md).toContain("## Gejala\n\n-\n")
    expect(md).toContain("## Pesan error persis\n\n```\nAccess denied\n```")
    expect(md).not.toContain("## Judul")
  })

  it("judul kosong memakai judul kasus", () => {
    expect(articleMarkdown([def("judul", "Judul")], {}, "Judul kasus")).toMatch(/^# Judul kasus/)
  })
})

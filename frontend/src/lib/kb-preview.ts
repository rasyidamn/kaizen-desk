import type { SectionDef } from "@/lib/types"

// Bagian yang tampil sebagai judul/metadata, bukan sub-bab (sama dengan app/kb/render.py).
const META = new Set(["judul", "kategori", "perangkat_aplikasi", "no_tiket"])

/** Pratinjau isi artikel dari isian yang sedang diedit (belum disimpan). Bentuknya mengikuti render.py. */
export function articleMarkdown(defs: SectionDef[], sec: Record<string, string>, fallbackTitle: string): string {
  const v = (k: string) => (sec[k] ?? "").trim()
  const out = [`# ${v("judul") || fallbackTitle}`, ""]
  out.push(`**Kategori:** ${v("kategori") || "-"}  `)
  out.push(`**Perangkat/Aplikasi:** ${v("perangkat_aplikasi") || "-"}  `)
  if (v("no_tiket")) out.push(`**No. Tiket:** ${v("no_tiket")}  `)
  out.push("")
  for (const d of defs) {
    if (META.has(d.key)) continue
    let body = v(d.key) || "-"
    if (d.key === "pesan_error" && body !== "-" && !body.startsWith("(")) body = "```\n" + body + "\n```"
    out.push(`## ${d.label}`, "", body, "")
  }
  return out.join("\n").trimEnd() + "\n"
}

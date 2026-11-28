import type { CaseDetail } from "@/lib/types"

// Sama dengan app/similar.py:QUERY_FIELDS (judul ikut dipakai).
const QUERY_FIELDS = ["symptom", "error_message", "environment"]

/** Kunci query: berubah bila judul atau field yang dipakai pencarian berubah → refetch otomatis. */
export function similarKey(c: CaseDetail): string {
  const vals = c.field_groups.flatMap((g) => g.fields).filter((f) => QUERY_FIELDS.includes(f.key))
    .map((f) => (f.status === "filled" ? f.value ?? "" : ""))
  return [c.title, ...vals].join("\u0000")
}

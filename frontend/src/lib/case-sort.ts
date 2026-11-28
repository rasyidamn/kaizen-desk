export type SortKey = "id" | "stage" | "activity" | "priority"
export type SortDir = "asc" | "desc"
export interface CaseSort { key: SortKey; dir: SortDir }

// Sama dengan SORT_DEFAULT_DIR di app/api/routes.py.
export const SORT_DEFAULT_DIR: Record<SortKey, SortDir> = { id: "asc", stage: "asc", activity: "desc", priority: "desc" }
export const DEFAULT_SORT: CaseSort = { key: "activity", dir: "desc" }

export function parseSort(sort: string | null, dir: string | null): CaseSort {
  const key = sort && sort in SORT_DEFAULT_DIR ? (sort as SortKey) : DEFAULT_SORT.key
  const d = dir === "asc" || dir === "desc" ? dir : SORT_DEFAULT_DIR[key]
  return { key, dir: d }
}

/** Klik header: kolom lain → arah default kolom itu; kolom aktif → balik arah. */
export function nextSort(current: CaseSort, key: SortKey): CaseSort {
  if (current.key !== key) return { key, dir: SORT_DEFAULT_DIR[key] }
  return { key, dir: current.dir === "asc" ? "desc" : "asc" }
}

export const isDefaultSort = (s: CaseSort) => s.key === DEFAULT_SORT.key && s.dir === DEFAULT_SORT.dir

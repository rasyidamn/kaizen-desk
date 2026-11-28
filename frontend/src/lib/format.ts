import { formatDistanceToNowStrict } from "date-fns"
import { id as localeId } from "date-fns/locale"

import type { CasePriority, CaseResolution, CaseStatus, DocStatus, FieldStatus, HypStatus, Outcome, StageKey } from "@/lib/types"

const TZ = "Asia/Jakarta"

/** Server menyimpan UTC; SQLite kadang mengembalikan tanpa zona → anggap UTC. */
export function parseTs(ts: string): Date {
  return new Date(/[zZ]|[+-]\d\d:\d\d$/.test(ts) ? ts : `${ts}Z`)
}

export function fmtDateTime(ts: string | null | undefined): string {
  if (!ts) return "–"
  return new Intl.DateTimeFormat("id-ID", { timeZone: TZ, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    .format(parseTs(ts))
}

export function fmtTime(ts: string): string {
  return new Intl.DateTimeFormat("id-ID", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(parseTs(ts))
}

export function fmtDay(ts: string): string {
  return new Intl.DateTimeFormat("id-ID", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" })
    .format(parseTs(ts))
}

export function fmtRelative(ts: string | null | undefined): string {
  if (!ts) return "–"
  return formatDistanceToNowStrict(parseTs(ts), { addSuffix: true, locale: localeId })
}

export function fmtDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return "–"
  const m = Math.floor(seconds / 60)
  const d = Math.floor(m / 1440)
  const h = Math.floor((m % 1440) / 60)
  const mi = m % 60
  if (d) return `${d} h ${h} j`
  if (h) return `${h} j ${mi} m`
  return mi ? `${mi} m` : "< 1 m"
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

/** Kode kasus untuk user, mis. KS-0003. Cermin dari app/api/views.py:case_code. */
export function caseCode(id: number): string {
  return `KS-${String(id).padStart(4, "0")}`
}

export const STAGES: StageKey[] = ["DATA", "HIPOTESIS", "UJI", "SOLUSI", "VERIFIKASI", "DOKUMENTASI", "SELESAI"]

export const STAGE_LABEL: Record<StageKey, string> = {
  DATA: "Data", HIPOTESIS: "Hipotesis", UJI: "Uji", SOLUSI: "Solusi",
  VERIFIKASI: "Verifikasi", DOKUMENTASI: "Dokumentasi", SELESAI: "Selesai",
}

/** Warna lembut per tahap (badge). */
export const STAGE_TONE: Record<StageKey, string> = {
  DATA: "bg-sky-500/10 text-sky-700 dark:text-sky-300 ring-sky-500/20",
  HIPOTESIS: "bg-violet-500/10 text-violet-700 dark:text-violet-300 ring-violet-500/20",
  UJI: "bg-amber-500/10 text-amber-700 dark:text-amber-300 ring-amber-500/25",
  SOLUSI: "bg-blue-500/10 text-blue-700 dark:text-blue-300 ring-blue-500/20",
  VERIFIKASI: "bg-teal-500/10 text-teal-700 dark:text-teal-300 ring-teal-500/20",
  DOKUMENTASI: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 ring-indigo-500/20",
  SELESAI: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-emerald-500/20",
}

export const PRIORITIES: CasePriority[] = ["low", "medium", "high", "critical"]
export const PRIORITY_LABEL: Record<CasePriority, string> = { low: "Rendah", medium: "Sedang", high: "Tinggi", critical: "Kritis" }
export const PRIORITY_TONE: Record<CasePriority, string> = {
  low: "bg-muted text-muted-foreground ring-border",
  medium: "bg-sky-500/10 text-sky-700 dark:text-sky-300 ring-sky-500/20",
  high: "bg-amber-500/10 text-amber-700 dark:text-amber-300 ring-amber-500/25",
  critical: "bg-red-500/10 text-red-700 dark:text-red-300 ring-red-500/25",
}

export const RESOLUTIONS_UNRESOLVED: CaseResolution[] = ["duplicate", "self_resolved", "invalid", "cancelled"]
export const RESOLUTION_LABEL: Record<CaseResolution, string> = {
  solved: "Terselesaikan", duplicate: "Duplikat", self_resolved: "Hilang sendiri", invalid: "Bukan masalah / salah lapor",
  cancelled: "Dibatalkan pelapor",
}
/** Label pendek untuk badge status. */
export const RESOLUTION_SHORT: Record<CaseResolution, string> = {
  solved: "Selesai", duplicate: "Duplikat", self_resolved: "Hilang sendiri", invalid: "Salah lapor", cancelled: "Dibatalkan",
}
export const CASE_STATUS_LABEL: Record<CaseStatus, string> = { open: "Berjalan", closed: "Selesai" }
export const FIELD_STATUS_LABEL: Record<FieldStatus, string> = {
  empty: "kosong", filled: "terisi", unknown: "tidak diketahui", not_relevant: "tidak relevan",
}
export const HYP_STATUS_LABEL: Record<HypStatus, string> = {
  open: "terbuka", testing: "diuji", rejected: "ditolak", proven: "terbukti",
}
export const OUTCOME_LABEL: Record<Outcome, string> = {
  pending: "belum dicatat", supports: "mendukung", refutes: "membantah", inconclusive: "tidak meyakinkan",
}
export const DOC_STATUS_LABEL: Record<DocStatus, string> = {
  draft: "Draf", in_review: "Direview", approved: "Disetujui", rejected: "Ditolak",
}

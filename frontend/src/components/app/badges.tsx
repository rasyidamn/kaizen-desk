import { cn } from "@/lib/utils"
import {
  CASE_STATUS_LABEL, DOC_STATUS_LABEL, PRIORITY_LABEL, PRIORITY_TONE, RESOLUTION_LABEL, RESOLUTION_SHORT, STAGE_LABEL, STAGE_TONE,
} from "@/lib/format"
import type { CasePriority, CaseResolution, CaseStatus, DocStatus, StageKey } from "@/lib/types"

const pill = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap"

export function StageBadge({ stage, className }: { stage: StageKey; className?: string }) {
  return <span className={cn(pill, STAGE_TONE[stage], className)}>{STAGE_LABEL[stage]}</span>
}

export function PriorityBadge({ priority, className }: { priority: CasePriority; className?: string }) {
  return <span className={cn(pill, PRIORITY_TONE[priority], className)} title="Prioritas">{PRIORITY_LABEL[priority]}</span>
}

/** Status kasus. Kasus tertutup tanpa solusi tampil abu-abu dengan alasannya (mis. "Duplikat"). */
export function CaseStatusBadge({ status, resolution }: { status: CaseStatus; resolution?: CaseResolution | null }) {
  const unresolved = status === "closed" && !!resolution && resolution !== "solved"
  const tone = status === "open" ? "bg-primary/10 text-primary ring-primary/20"
    : unresolved ? "bg-muted text-muted-foreground ring-border" : "bg-success-soft text-success ring-success/25"
  const dot = status === "open" ? "bg-primary" : unresolved ? "bg-muted-foreground/60" : "bg-success"
  return (
    <span className={cn(pill, tone)} title={unresolved ? `Ditutup tanpa solusi: ${RESOLUTION_LABEL[resolution]}` : undefined}>
      <span className={cn("size-1.5 rounded-full", dot)} />
      {unresolved ? RESOLUTION_SHORT[resolution] : CASE_STATUS_LABEL[status]}
    </span>
  )
}

const DOC_TONE: Record<DocStatus, string> = {
  draft: "bg-muted text-muted-foreground ring-border",
  in_review: "bg-info-soft text-primary ring-primary/20",
  approved: "bg-success-soft text-success ring-success/25",
  rejected: "bg-danger-soft text-destructive ring-destructive/25",
}

export function DocStatusBadge({ status }: { status: DocStatus }) {
  return <span className={cn(pill, DOC_TONE[status])}>{DOC_STATUS_LABEL[status]}</span>
}

export function AiBadge({ label = "AI", className }: { label?: string; className?: string }) {
  return <span className={cn(pill, "bg-ai-soft text-ai ring-ai/25", className)}>{label}</span>
}

/** Progres tahap mini: 7 segmen. `unresolved`: ditutup tanpa solusi → abu-abu, bukan hijau. */
export function StageProgress({ index, closed, unresolved = false }: { index: number; closed: boolean; unresolved?: boolean }) {
  return (
    <div className="flex gap-0.5" aria-label={`tahap ${index + 1} dari 7`}>
      {Array.from({ length: 7 }, (_, i) => (
        <span key={i} className={cn("h-1.5 w-3 rounded-full",
          unresolved ? "bg-muted-foreground/30"
            : closed || i < index ? "bg-success/70" : i === index ? "bg-primary" : "bg-muted-foreground/20")} />
      ))}
    </div>
  )
}

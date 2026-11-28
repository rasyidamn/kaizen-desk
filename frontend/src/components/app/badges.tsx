import { cn } from "@/lib/utils"
import { CASE_STATUS_LABEL, DOC_STATUS_LABEL, PRIORITY_LABEL, PRIORITY_TONE, STAGE_LABEL, STAGE_TONE } from "@/lib/format"
import type { CasePriority, CaseStatus, DocStatus, StageKey } from "@/lib/types"

const pill = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap"

export function StageBadge({ stage, className }: { stage: StageKey; className?: string }) {
  return <span className={cn(pill, STAGE_TONE[stage], className)}>{STAGE_LABEL[stage]}</span>
}

export function PriorityBadge({ priority, className }: { priority: CasePriority; className?: string }) {
  return <span className={cn(pill, PRIORITY_TONE[priority], className)} title="Prioritas">{PRIORITY_LABEL[priority]}</span>
}

export function CaseStatusBadge({ status }: { status: CaseStatus }) {
  return (
    <span className={cn(pill, status === "open"
      ? "bg-primary/10 text-primary ring-primary/20"
      : "bg-success-soft text-success ring-success/25")}>
      <span className={cn("size-1.5 rounded-full", status === "open" ? "bg-primary" : "bg-success")} />
      {CASE_STATUS_LABEL[status]}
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

/** Progres tahap mini: 7 segmen. */
export function StageProgress({ index, closed }: { index: number; closed: boolean }) {
  return (
    <div className="flex gap-0.5" aria-label={`tahap ${index + 1} dari 7`}>
      {Array.from({ length: 7 }, (_, i) => (
        <span key={i} className={cn("h-1.5 w-3 rounded-full",
          closed || i < index ? "bg-success/70" : i === index ? "bg-primary" : "bg-muted-foreground/20")} />
      ))}
    </div>
  )
}

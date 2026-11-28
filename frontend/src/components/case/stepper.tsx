import { Check } from "lucide-react"
import { Fragment } from "react"

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { StageView } from "@/lib/types"
import { cn } from "@/lib/utils"

export function Stepper({ stages, className }: { stages: StageView[]; className?: string }) {
  return (
    // @container: bila ruang sempit, tahap selain yang aktif hanya tampil nomor (label tetap ada di tooltip).
    <div className={cn("@container", className)}>
      <ol className="stepper flex items-center overflow-x-auto py-1 [scrollbar-width:none]" aria-label="Tahapan kasus">
        {stages.map((s, i) => (
          <Fragment key={s.key}>
            {i > 0 && (
              <li aria-hidden className={cn("mx-1 h-px min-w-3 flex-1",
                s.state === "pending" || s.state === "skipped" ? "bg-border" : "bg-success/50")} />
            )}
            <li className="shrink-0">
              <Tooltip>
                <TooltipTrigger asChild>
                  <div aria-current={s.state === "active" ? "step" : undefined}
                    className={cn("flex items-center gap-1.5 rounded-full py-1 pr-2.5 pl-1 text-xs font-medium",
                      s.state !== "active" && "pr-1 @min-[42rem]:pr-2.5",
                      s.state === "active" && "bg-primary/10 text-primary ring-1 ring-primary/25",
                      s.state === "done" && "text-foreground",
                      s.state === "pending" && "text-muted-foreground",
                      s.state === "skipped" && "text-muted-foreground/60 line-through decoration-muted-foreground/40")}>
                    <span className={cn("flex size-5 items-center justify-center rounded-full text-[10px] tabular",
                      s.state === "done" && "bg-success text-white",
                      s.state === "active" && "bg-primary text-primary-foreground",
                      (s.state === "pending" || s.state === "skipped") && "border border-muted-foreground/30",
                      s.state === "skipped" && "border-dashed")}>
                      {s.state === "done" ? <Check className="size-3" strokeWidth={3} /> : i + 1}
                    </span>
                    <span className={cn(s.state !== "active" && "sr-only @min-[42rem]:not-sr-only")}>{s.label}</span>
                    {s.visits > 1 && <span className="rounded-full bg-warning-soft px-1 text-[10px] text-warning">{s.visits}×</span>}
                  </div>
                </TooltipTrigger>
                <TooltipContent>
                  {s.state === "done" ? "Selesai" : s.state === "active" ? "Tahap sekarang"
                    : s.state === "skipped" ? "Dilewati (kasus ditutup tanpa solusi)" : "Belum"}
                  {s.visits > 1 && ` · dimasuki ${s.visits}× (pernah kembali ke tahap ini)`}
                </TooltipContent>
              </Tooltip>
            </li>
          </Fragment>
        ))}
      </ol>
    </div>
  )
}

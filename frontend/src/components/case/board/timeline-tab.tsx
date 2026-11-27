import { Bot, FileText, FlaskConical, GitBranch, Lightbulb, ListChecks, OctagonAlert, StickyNote } from "lucide-react"

import { fmtDay, fmtTime } from "@/lib/format"
import type { CaseDetail, TimelineView } from "@/lib/types"
import { cn } from "@/lib/utils"

const ICON: Record<string, typeof GitBranch> = {
  stage: GitBranch, field: ListChecks, hypothesis: Lightbulb, test: FlaskConical, doc: FileText,
  ai_error: OctagonAlert, note: StickyNote,
}
const ACTOR: Record<string, string> = { it: "IT", ai: "AI", system: "Sistem" }

export function TimelineTab({ c }: { c: CaseDetail }) {
  const groups: { day: string; items: TimelineView[] }[] = []
  for (const ev of c.timeline) {
    const day = fmtDay(ev.ts)
    if (groups.at(-1)?.day !== day) groups.push({ day, items: [] })
    groups.at(-1)!.items.push(ev)
  }
  return (
    <div className="grid gap-5">
      {groups.map((g) => (
        <section key={g.day}>
          <h3 className="mb-2 text-xs font-medium text-muted-foreground">{g.day}</h3>
          <ol className="relative grid gap-3 border-l pl-5">
            {g.items.map((ev) => {
              const Icon = ICON[ev.kind] ?? (ev.actor === "ai" ? Bot : StickyNote)
              return (
                <li key={ev.id} className="relative">
                  <span className={cn("absolute top-0 -left-[31px] flex size-5 items-center justify-center rounded-full border bg-background",
                    ev.kind === "ai_error" && "border-destructive/40 text-destructive",
                    ev.kind === "stage" && "border-primary/40 text-primary")}>
                    <Icon className="size-3" />
                  </span>
                  <p className="text-sm">{ev.summary}</p>
                  <p className="text-xs text-muted-foreground">
                    {fmtTime(ev.ts)} · <span className={cn(ev.actor === "ai" && "text-ai")}>{ACTOR[ev.actor] ?? ev.actor}</span>
                  </p>
                </li>
              )
            })}
          </ol>
        </section>
      ))}
    </div>
  )
}

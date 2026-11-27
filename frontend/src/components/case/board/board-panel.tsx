import { useState } from "react"

import { AttachmentsTab } from "@/components/case/board/attachments-tab"
import { FactsTab } from "@/components/case/board/facts-tab"
import { HypothesesTab } from "@/components/case/board/hypotheses-tab"
import { TimelineTab } from "@/components/case/board/timeline-tab"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { CaseDetail, CaseResponse, StageKey } from "@/lib/types"
import { cn } from "@/lib/utils"

type Act = (key: string, fn: () => Promise<CaseResponse>, o?: { success?: string }) => Promise<CaseResponse | null>
export type BoardTab = "facts" | "hyps" | "files" | "timeline"

function defaultTab(stage: StageKey): BoardTab {
  return stage === "HIPOTESIS" || stage === "UJI" ? "hyps" : "facts"
}

/** Tab pilihan manual diingat per kasus + tahap (sessionStorage). */
function useBoardTab(caseId: number, stage: StageKey) {
  const key = `tc-tab-${caseId}-${stage}`
  const [state, setState] = useState<{ key: string; tab: BoardTab }>(() => ({
    key, tab: (sessionStorage.getItem(key) as BoardTab | null) ?? defaultTab(stage),
  }))
  const tab = state.key === key ? state.tab : (sessionStorage.getItem(key) as BoardTab | null) ?? defaultTab(stage)
  const set = (t: BoardTab) => { sessionStorage.setItem(key, t); setState({ key, tab: t }) }
  return [tab, set] as const
}

export function BoardPanel({ c, act, busy, className }: { c: CaseDetail; act: Act; busy: string | null; className?: string }) {
  const [tab, setTab] = useBoardTab(c.id, c.stage)
  const activeHyps = c.hypotheses.filter((h) => h.status !== "rejected").length
  const req = c.field_groups.reduce((a, g) => [a[0] + g.required_done, a[1] + g.required_total], [0, 0])

  return (
    <Tabs value={tab} onValueChange={(v) => setTab(v as BoardTab)} className={cn("flex min-h-0 flex-col gap-0 bg-muted/30", className)}>
      <div className="border-b bg-background px-3 pt-2.5 pb-2">
        <TabsList className="w-full">
          <TabsTrigger value="facts">Fakta <Pill n={`${req[0]}/${req[1]}`} warn={req[0] < req[1]} /></TabsTrigger>
          <TabsTrigger value="hyps">Hipotesis <Pill n={activeHyps} /></TabsTrigger>
          <TabsTrigger value="files">Lampiran <Pill n={c.attachments.length} /></TabsTrigger>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
        </TabsList>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3 scrollbar-thin">
        <TabsContent value="facts"><FactsTab c={c} act={act} busy={busy} /></TabsContent>
        <TabsContent value="hyps"><HypothesesTab c={c} act={act} busy={busy} /></TabsContent>
        <TabsContent value="files"><AttachmentsTab c={c} /></TabsContent>
        <TabsContent value="timeline"><TimelineTab c={c} /></TabsContent>
      </div>
    </Tabs>
  )
}

function Pill({ n, warn }: { n: number | string; warn?: boolean }) {
  return <span className={cn("ml-1 rounded-full px-1.5 text-[11px] tabular", warn ? "bg-warning-soft text-warning" : "bg-muted-foreground/10 text-muted-foreground")}>{n}</span>
}

import { useQuery } from "@tanstack/react-query"
import { useParams } from "react-router"

import { PageHeader } from "@/components/app/page-header"
import { ErrorState } from "@/components/app/states"
import { BoardPanel } from "@/components/case/board/board-panel"
import { CaseHeader } from "@/components/case/case-header"
import { ChatPanel } from "@/components/case/chat/chat-panel"
import { GateBar } from "@/components/case/gate-bar"
import { Stepper } from "@/components/case/stepper"
import { Skeleton } from "@/components/ui/skeleton"
import { useCaseActions } from "@/hooks/use-case-actions"
import { api } from "@/lib/api"

export function CasePage() {
  const id = Number(useParams().id)
  const q = useQuery({ queryKey: ["case", id], queryFn: () => api.case(id), enabled: Number.isFinite(id) })
  const { act, apply, busy } = useCaseActions(id)
  const crumbs = [{ label: "Kasus", to: "/cases" }, { label: q.data ? `#${id} ${q.data.title}` : `#${id}` }]

  if (q.isError) {
    return <><PageHeader crumbs={crumbs} /><div className="p-6"><ErrorState error={q.error} onRetry={() => q.refetch()} /></div></>
  }
  if (!q.data) {
    return (
      <>
        <PageHeader crumbs={crumbs} />
        <div className="grid gap-3 p-4"><Skeleton className="h-12" /><Skeleton className="h-9" /><Skeleton className="h-[60vh]" /></div>
      </>
    )
  }

  const c = q.data
  return (
    <div className="flex h-svh min-h-0 flex-col max-lg:h-auto">
      <PageHeader crumbs={crumbs} />
      <div className="grid gap-2.5 border-b bg-background px-4 pt-3 pb-3">
        <CaseHeader c={c} busy={busy === "revert"}
          onRevert={async (to, reason) => !!(await act("revert", () => api.revert(id, to, reason)))} />
        <Stepper stages={c.stages} />
        <GateBar c={c} busy={busy}
          onAdvance={() => act("advance", () => api.advance(id))}
          onGenerateDoc={() => act("doc", () => api.generateDoc(id))} />
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(380px,42%)] 2xl:grid-cols-[minmax(0,1fr)_620px]">
        <ChatPanel key={c.id} c={c} apply={apply} className="border-r max-lg:h-[75vh]" />
        <BoardPanel c={c} act={act} busy={busy} className="max-lg:min-h-[60vh]" />
      </div>
    </div>
  )
}

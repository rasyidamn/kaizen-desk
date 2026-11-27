import { Download, MoreHorizontal, Undo2 } from "lucide-react"
import { useState } from "react"

import { CaseStatusBadge } from "@/components/app/badges"
import { RevertDialog } from "@/components/case/revert-dialog"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { api } from "@/lib/api"
import { fmtDateTime } from "@/lib/format"
import type { CaseDetail } from "@/lib/types"

export function CaseHeader({ c, onRevert, busy }:
  { c: CaseDetail; onRevert: (to: string, reason: string) => Promise<boolean>; busy: boolean }) {
  const [revertOpen, setRevertOpen] = useState(false)
  return (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground tabular">#{c.id}</span>
          <h1 className="truncate text-lg font-semibold tracking-tight">{c.title}</h1>
          <CaseStatusBadge status={c.status} />
        </div>
        <p className="text-xs text-muted-foreground">
          {c.ticket_no && <>Tiket <span className="font-medium text-foreground">{c.ticket_no}</span> · </>}
          dibuat {fmtDateTime(c.created_at)}
          {c.closed_at && <> · selesai {fmtDateTime(c.closed_at)}</>}
        </p>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" aria-label="Aksi kasus"><MoreHorizontal /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuItem asChild>
            <a href={api.exportUrl(c.id)} download><Download /> Unduh JSON kasus</a>
          </DropdownMenuItem>
          {c.reverts.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setRevertOpen(true)}><Undo2 /> Kembali ke tahap sebelumnya…</DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <RevertDialog open={revertOpen} onOpenChange={setRevertOpen} c={c} onRevert={onRevert} busy={busy} />
    </div>
  )
}

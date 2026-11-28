import { Download, MoreHorizontal, Pencil, Undo2 } from "lucide-react"
import { useState } from "react"

import { CaseStatusBadge, PriorityBadge } from "@/components/app/badges"
import { RevertDialog } from "@/components/case/revert-dialog"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { api } from "@/lib/api"
import { fmtDateTime } from "@/lib/format"
import type { CaseDetail } from "@/lib/types"

function caseMeta(c: CaseDetail): string {
  return [c.ticket_no && `Tiket ${c.ticket_no}`, `dibuat ${fmtDateTime(c.created_at)}`,
    c.closed_at && `selesai ${fmtDateTime(c.closed_at)}`].filter(Boolean).join(" · ")
}

function reporterMeta(c: CaseDetail): string {
  const who = c.reporter_name && (c.reporter_contact ? `${c.reporter_name} (${c.reporter_contact})` : c.reporter_name)
  return [who && `Pelapor ${who}`, c.hostname, c.department].filter(Boolean).join(" · ")
}

/** Judul kasus untuk bar atas: kode, judul, status, prioritas, no. tiket. Klik judul = edit detail. */
export function CaseTitle({ c, onEdit }: { c: CaseDetail; onEdit: () => void }) {
  const tip = [`${c.code} ${c.title}`, caseMeta(c), reporterMeta(c), "Klik untuk melihat/ubah detail"].filter(Boolean).join("\n")
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="shrink-0 font-mono text-xs text-muted-foreground">{c.code}</span>
      <button type="button" onClick={onEdit} title={tip}
        className="min-w-0 truncate rounded-sm text-sm font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-ring">
        <h1 className="truncate">{c.title}</h1>
      </button>
      {c.priority !== "medium" && <PriorityBadge priority={c.priority} />}
      <CaseStatusBadge status={c.status} />
      {c.ticket_no && <span className="hidden shrink-0 text-xs text-muted-foreground md:inline">{c.ticket_no}</span>}
    </div>
  )
}

/** Menu ⋯ kasus: info kasus, detail, unduh JSON, mundur tahap. */
export function CaseMenu({ c, onRevert, onEdit, busy }:
  { c: CaseDetail; onRevert: (to: string, reason: string) => Promise<boolean>; onEdit: () => void; busy: boolean }) {
  const [revertOpen, setRevertOpen] = useState(false)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Aksi kasus"><MoreHorizontal /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel className="grid gap-0.5 text-xs font-normal text-muted-foreground">
            <span>{caseMeta(c)}</span>
            {reporterMeta(c) && <span>{reporterMeta(c)}</span>}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={onEdit}><Pencil /> Detail kasus…</DropdownMenuItem>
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
    </>
  )
}

import { Archive, ArchiveRestore, Download, MoreHorizontal, Pencil, Undo2 } from "lucide-react"
import { useState } from "react"

import { CaseStatusBadge, PriorityBadge } from "@/components/app/badges"
import { CloseCaseDialog, ReopenDialog } from "@/components/case/close-dialog"
import { RevertDialog } from "@/components/case/revert-dialog"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { api } from "@/lib/api"
import { fmtDateTime, RESOLUTION_LABEL } from "@/lib/format"
import type { CaseDetail, CaseResolution } from "@/lib/types"

function caseMeta(c: CaseDetail): string {
  return [c.ticket_no && `Tiket ${c.ticket_no}`, `dibuat ${fmtDateTime(c.created_at)}`,
    c.closed_at && `selesai ${fmtDateTime(c.closed_at)}`].filter(Boolean).join(" · ")
}

function closeMeta(c: CaseDetail): string {
  return c.resolution && c.resolution !== "solved"
    ? `Ditutup tanpa solusi: ${RESOLUTION_LABEL[c.resolution]}${c.close_reason ? ` — ${c.close_reason}` : ""}` : ""
}

function reporterMeta(c: CaseDetail): string {
  const who = c.reporter_name && (c.reporter_contact ? `${c.reporter_name} (${c.reporter_contact})` : c.reporter_name)
  return [who && `Pelapor ${who}`, c.hostname, c.department].filter(Boolean).join(" · ")
}

/** Judul kasus untuk bar atas: kode, judul, status, prioritas, no. tiket. Klik judul = edit detail. */
export function CaseTitle({ c, onEdit }: { c: CaseDetail; onEdit: () => void }) {
  const tip = [`${c.code} ${c.title}`, caseMeta(c), closeMeta(c), reporterMeta(c), "Klik untuk melihat/ubah detail"].filter(Boolean).join("\n")
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="shrink-0 font-mono text-xs text-muted-foreground">{c.code}</span>
      <button type="button" onClick={onEdit} title={tip}
        className="min-w-0 truncate rounded-sm text-sm font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-ring">
        <h1 className="truncate">{c.title}</h1>
      </button>
      {c.priority !== "medium" && <PriorityBadge priority={c.priority} />}
      <CaseStatusBadge status={c.status} resolution={c.resolution} />
      {c.ticket_no && <span className="hidden shrink-0 text-xs text-muted-foreground md:inline">{c.ticket_no}</span>}
    </div>
  )
}

/** Menu ⋯ kasus: info kasus, detail, unduh JSON, mundur tahap, tutup tanpa solusi / buka kembali. */
export function CaseMenu({ c, onRevert, onClose, onReopen, onEdit, busy }: {
  c: CaseDetail
  onRevert: (to: string, reason: string) => Promise<boolean>
  onClose: (resolution: CaseResolution, reason: string) => Promise<boolean>
  onReopen: (reason: string) => Promise<boolean>
  onEdit: () => void
  busy: string | null
}) {
  const [revertOpen, setRevertOpen] = useState(false)
  const [closeOpen, setCloseOpen] = useState(false)
  const [reopenOpen, setReopenOpen] = useState(false)
  const caps = c.capabilities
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
            {closeMeta(c) && <span className="text-foreground">{closeMeta(c)}</span>}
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
          {(caps.can_close || caps.can_reopen) && <DropdownMenuSeparator />}
          {caps.can_close && (
            <DropdownMenuItem onSelect={() => setCloseOpen(true)}><Archive /> Tutup tanpa solusi…</DropdownMenuItem>
          )}
          {caps.can_reopen && (
            <DropdownMenuItem onSelect={() => setReopenOpen(true)}><ArchiveRestore /> Buka kembali…</DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <RevertDialog open={revertOpen} onOpenChange={setRevertOpen} c={c} onRevert={onRevert} busy={busy === "revert"} />
      <CloseCaseDialog open={closeOpen} onOpenChange={setCloseOpen} c={c} onClose={onClose} busy={busy === "close"} />
      <ReopenDialog open={reopenOpen} onOpenChange={setReopenOpen} c={c} onReopen={onReopen} busy={busy === "reopen"} />
    </>
  )
}

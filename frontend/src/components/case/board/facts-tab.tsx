import { ChevronDown, CircleHelp, Loader2, Lock, Pencil } from "lucide-react"
import { useState } from "react"

import { AiBadge } from "@/components/app/badges"
import { SimilarCases } from "@/components/case/board/similar-cases"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { api } from "@/lib/api"
import { FIELD_STATUS_LABEL } from "@/lib/format"
import type { CaseDetail, CaseResponse, FieldGroup, FieldView } from "@/lib/types"
import { cn } from "@/lib/utils"

type Act = (key: string, fn: () => Promise<CaseResponse>, o?: { success?: string }) => Promise<CaseResponse | null>

export function FactsTab({ c, act, busy }: { c: CaseDetail; act: Act; busy: string | null }) {
  const groups = [...c.field_groups].reverse() // tahap sekarang di atas
  const showSimilar = c.status === "open" && (c.stage === "DATA" || c.stage === "HIPOTESIS")
  return (
    <div className="grid gap-4">
      {showSimilar && <SimilarCases c={c} />}
      {groups.map((g, i) => (
        <FieldGroupCard key={g.stage} g={g} c={c} act={act} busy={busy} defaultOpen={i === 0 || g.required_done < g.required_total} />
      ))}
    </div>
  )
}

function FieldGroupCard({ g, c, act, busy, defaultOpen }:
  { g: FieldGroup; c: CaseDetail; act: Act; busy: string | null; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  const pct = g.required_total ? Math.round((g.required_done / g.required_total) * 100) : 100
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="rounded-lg border bg-card">
      <CollapsibleTrigger className="flex w-full items-center gap-3 px-3 py-2.5 text-left">
        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", !open && "-rotate-90")} />
        <span className="font-medium">{g.label}</span>
        <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground tabular">
          {g.required_done}/{g.required_total} wajib
          <Progress value={pct} className={cn("h-1.5 w-16", pct === 100 && "[&>div]:bg-success")} />
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="divide-y border-t">
          {g.fields.map((f) => <FieldRow key={f.key} f={f} c={c} act={act} busy={busy} />)}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

const STATUS_TONE: Record<FieldView["status"], string> = {
  empty: "text-muted-foreground",
  filled: "text-success",
  unknown: "text-warning",
  not_relevant: "text-warning",
}

function FieldRow({ f, c, act, busy }: { f: FieldView; c: CaseDetail; act: Act; busy: string | null }) {
  const [editing, setEditing] = useState(false)
  const editable = c.capabilities.editable
  const missing = f.required && !f.satisfied
  return (
    <div className={cn("relative px-3 py-2.5", missing && "before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-destructive/60")}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-medium">{f.label}</span>
            {f.required && <span className="text-xs text-destructive" title="wajib">*</span>}
            <span className={cn("text-xs", STATUS_TONE[f.status])}>· {FIELD_STATUS_LABEL[f.status]}</span>
            {f.source === "ai" && f.status === "filled" && <AiBadge label="dari AI" />}
            {!f.ai_writable && <span className="inline-flex items-center gap-0.5 text-xs text-muted-foreground" title="Hanya IT yang boleh mengisi"><Lock className="size-3" /> khusus IT</span>}
          </div>
          {!editing && (
            <>
              {f.status === "filled" && <p className="mt-1 text-sm break-words whitespace-pre-wrap">{f.value}</p>}
              {f.reason && <p className="mt-1 text-xs text-muted-foreground"><CircleHelp className="mr-1 inline size-3" />Alasan: {f.reason}</p>}
              {f.status === "empty" && <p className="mt-0.5 text-xs text-muted-foreground">{f.description}</p>}
            </>
          )}
        </div>
        {editable && !editing && (
          <Button variant="ghost" size="icon-xs" aria-label={`Ubah ${f.label}`} onClick={() => setEditing(true)}><Pencil /></Button>
        )}
      </div>
      {editing && <FieldEditor f={f} c={c} act={act} busy={busy} onDone={() => setEditing(false)} />}
    </div>
  )
}

function FieldEditor({ f, c, act, busy, onDone }:
  { f: FieldView; c: CaseDetail; act: Act; busy: string | null; onDone: () => void }) {
  const [value, setValue] = useState(f.value ?? "")
  const [reason, setReason] = useState(f.reason ?? "")
  const [markOpen, setMarkOpen] = useState(f.status === "unknown" || f.status === "not_relevant")
  const k = (a: string) => `field:${f.key}:${a}`
  const run = async (a: string, fn: () => Promise<CaseResponse>) => { if (await act(k(a), fn)) onDone() }

  return (
    <div className="mt-2 grid gap-2">
      {f.choices ? (
        <Select value={value} onValueChange={setValue}>
          <SelectTrigger className="w-48"><SelectValue placeholder="Pilih…" /></SelectTrigger>
          <SelectContent>{f.choices.map((x) => <SelectItem key={x} value={x}>{x}</SelectItem>)}</SelectContent>
        </Select>
      ) : (
        <Textarea autoFocus rows={3} value={value} onChange={(e) => setValue(e.target.value)} placeholder={f.description}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && value.trim()) run("save", () => api.setField(c.id, f.key, value)) }} />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={!value.trim() || !!busy} onClick={() => run("save", () => api.setField(c.id, f.key, value))}>
          {busy === k("save") && <Loader2 className="animate-spin" />} Simpan
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>Batal</Button>
        <span className="flex-1" />
        <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setMarkOpen(!markOpen)}>Tidak bisa diisi?</Button>
        {f.status !== "empty" && (
          <Button size="sm" variant="ghost" className="text-destructive" disabled={!!busy}
            onClick={() => run("clear", () => api.clearField(c.id, f.key))}>Kosongkan</Button>
        )}
      </div>
      {markOpen && (
        <div className="grid gap-2 rounded-md border border-dashed p-2.5">
          <p className="text-xs text-muted-foreground">Tandai bila datanya memang tidak bisa didapat atau tidak relevan. Alasan wajib dan masuk ke artikel KB.</p>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Alasan (wajib)" />
          <div className="flex flex-wrap gap-2">
            {(["unknown", "not_relevant"] as const).map((st) => (
              <Button key={st} size="sm" variant="outline" disabled={!reason.trim() || !!busy}
                onClick={() => run(st, () => api.markField(c.id, f.key, st, reason))}>
                {busy === k(st) && <Loader2 className="animate-spin" />} {FIELD_STATUS_LABEL[st]}
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

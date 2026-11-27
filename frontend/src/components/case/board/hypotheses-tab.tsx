import { AlertTriangle, ArrowDown, ArrowUp, Check, FlaskConical, Lightbulb, Loader2, Paperclip, Pencil, Plus, Trash2 } from "lucide-react"
import { useState } from "react"

import { AiBadge } from "@/components/app/badges"
import { CodeBlock } from "@/components/app/code-block"
import { EmptyState } from "@/components/app/states"
import { StatusDialog } from "@/components/case/board/status-dialog"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { api } from "@/lib/api"
import { HYP_STATUS_LABEL, OUTCOME_LABEL } from "@/lib/format"
import type { CaseDetail, CaseResponse, HypothesisView, HypStatus, Outcome, TestView } from "@/lib/types"
import { cn } from "@/lib/utils"

type Act = (key: string, fn: () => Promise<CaseResponse>, o?: { success?: string }) => Promise<CaseResponse | null>
interface P { c: CaseDetail; act: Act; busy: string | null }

const CHANGES_PREFIX = "⚠ Mengubah sistem: "

const HYP_TONE: Record<HypStatus, string> = {
  open: "bg-muted text-muted-foreground",
  testing: "bg-warning-soft text-warning",
  proven: "bg-success-soft text-success",
  rejected: "bg-danger-soft text-destructive",
}

export function HypothesesTab({ c, act, busy }: P) {
  const active = c.hypotheses.filter((h) => h.status !== "rejected")
  const rejected = c.hypotheses.filter((h) => h.status === "rejected")
  const showHyps = c.stages.findIndex((s) => s.key === c.stage) >= 1 || c.hypotheses.length > 0

  if (!showHyps) {
    return (
      <EmptyState icon={Lightbulb} title="Hipotesis dimulai setelah tahap Data">
        Lengkapi fakta wajib dulu. Hipotesis yang baik harus menjelaskan siapa yang terkena <b>dan</b> siapa yang tidak.
      </EmptyState>
    )
  }

  return (
    <div className="grid gap-3">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="tabular">{active.length}/3 aktif</span>
        {c.capabilities.can_edit_hyps && <span>· urutkan prioritas dengan ↑↓; status diubah di tahap Uji</span>}
        {c.capabilities.is_uji && <span>· catat hasil setiap uji, lalu ubah status dengan bukti IS / IS NOT</span>}
      </div>
      {active.length === 0 && (
        <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
          Belum ada hipotesis. Minta AI mengusulkan lewat chat, atau tambah manual.
        </p>
      )}
      {active.map((h, i) => <HypCard key={h.id} h={h} first={i === 0} last={i === active.length - 1} {...{ c, act, busy }} />)}
      {c.capabilities.can_edit_hyps && active.length < 3 && <AddHypothesis c={c} act={act} busy={busy} />}
      {rejected.length > 0 && (
        <div className="grid gap-2">
          <p className="mt-2 text-xs font-medium text-muted-foreground">Ditolak (riwayat)</p>
          {rejected.map((h) => <HypCard key={h.id} h={h} first last {...{ c, act, busy }} />)}
        </div>
      )}
    </div>
  )
}

function HypCard({ h, c, act, busy, first, last }: P & { h: HypothesisView; first: boolean; last: boolean }) {
  const [editing, setEditing] = useState(false)
  const [addingTest, setAddingTest] = useState(false)
  const [statusOpen, setStatusOpen] = useState(false)
  const rejected = h.status === "rejected"
  const canEdit = c.capabilities.can_edit_hyps && !rejected
  const k = (a: string) => `hyp:${h.id}:${a}`

  return (
    <article className={cn("rounded-lg border bg-card", rejected && "opacity-70", h.status === "proven" && "border-success/40 ring-1 ring-success/20")}>
      <div className="flex items-start gap-3 p-3">
        <span className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular",
          rejected ? "bg-muted text-muted-foreground" : "bg-foreground text-background")}>
          {rejected ? "–" : h.priority}
        </span>
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-1.5">
            <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", HYP_TONE[h.status])}>{HYP_STATUS_LABEL[h.status]}</span>
            {h.source === "ai" && <AiBadge label="usulan AI" />}
          </div>
          {editing ? (
            <HypForm initial={h} busy={busy === k("edit")} submitLabel="Simpan" onCancel={() => setEditing(false)}
              onSubmit={async (s, r) => { if (await act(k("edit"), () => api.editHypothesis(c.id, h.id, s, r))) setEditing(false) }} />
          ) : (
            <>
              <p className={cn("text-sm font-medium", rejected && "line-through")}>{h.statement}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{h.rationale}</p>
              {h.evidence_note && (
                <p className="mt-2 rounded-md bg-muted/60 px-2.5 py-1.5 text-xs"><span className="font-medium">Bukti: </span>{h.evidence_note}</p>
              )}
            </>
          )}
        </div>
        {canEdit && !editing && (
          <div className="flex shrink-0 items-center gap-0.5">
            <Button variant="ghost" size="icon-xs" aria-label="Naikkan prioritas" disabled={first || !!busy}
              onClick={() => act(k("up"), () => api.moveHypothesis(c.id, h.id, "up"))}><ArrowUp /></Button>
            <Button variant="ghost" size="icon-xs" aria-label="Turunkan prioritas" disabled={last || !!busy}
              onClick={() => act(k("down"), () => api.moveHypothesis(c.id, h.id, "down"))}><ArrowDown /></Button>
            <Button variant="ghost" size="icon-xs" aria-label="Edit" onClick={() => setEditing(true)}><Pencil /></Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="ghost" size="icon-xs" aria-label="Hapus" className="text-destructive"><Trash2 /></Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Hapus hipotesis?</AlertDialogTitle>
                  <AlertDialogDescription>"{h.statement}" akan dihapus dari papan. Penghapusan tercatat di timeline.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Batal</AlertDialogCancel>
                  <AlertDialogAction variant="destructive" onClick={() => act(k("del"), () => api.deleteHypothesis(c.id, h.id), { success: "Hipotesis dihapus" })}>Hapus</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        )}
      </div>

      {(h.tests.length > 0 || c.capabilities.is_uji) && (
        <div className="grid gap-2 border-t bg-muted/20 p-3">
          {h.tests.map((t, i) => <TestCard key={t.id} t={t} n={i + 1} h={h} c={c} act={act} busy={busy} />)}
          {c.capabilities.is_uji && (
            <div className="flex flex-wrap gap-2">
              {!rejected && !addingTest && (
                <Button size="sm" variant="outline" onClick={() => setAddingTest(true)}><Plus /> Tambah uji manual</Button>
              )}
              <Button size="sm" variant={h.tests.some((t) => t.outcome !== "pending") && h.status !== "proven" && !rejected ? "default" : "outline"}
                onClick={() => setStatusOpen(true)}>
                <Check /> Ubah status
              </Button>
            </div>
          )}
          {addingTest && <AddTest h={h} c={c} act={act} busy={busy} onDone={() => setAddingTest(false)} />}
        </div>
      )}
      <StatusDialog open={statusOpen} onOpenChange={setStatusOpen} h={h} c={c} act={act} busy={busy} />
    </article>
  )
}

function splitStep(step: string) {
  return step.startsWith(CHANGES_PREFIX) ? { changes: true, step: step.slice(CHANGES_PREFIX.length) } : { changes: false, step }
}

const OUTCOME_TONE: Record<Outcome, string> = {
  pending: "border-l-muted-foreground/30",
  supports: "border-l-success",
  refutes: "border-l-destructive",
  inconclusive: "border-l-warning",
}
const OUTCOME_TEXT: Record<Outcome, string> = {
  pending: "text-muted-foreground", supports: "text-success", refutes: "text-destructive", inconclusive: "text-warning",
}

function TestCard({ t, n, h, c, act, busy }: P & { t: TestView; n: number; h: HypothesisView }) {
  const [recording, setRecording] = useState(false)
  const { changes, step } = splitStep(t.step)
  const att = t.attachment_id ? c.attachments.find((a) => a.id === t.attachment_id) : null
  const canRecord = c.capabilities.is_uji && t.outcome === "pending" && h.status !== "rejected"
  return (
    <div className={cn("rounded-md border border-l-4 bg-card p-2.5", OUTCOME_TONE[t.outcome])}>
      <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs">
        <FlaskConical className="size-3.5 text-muted-foreground" />
        <span className="font-medium">Uji {n}</span>
        <span className={cn("font-medium", OUTCOME_TEXT[t.outcome])}>· {OUTCOME_LABEL[t.outcome]}</span>
        {t.source === "ai" && <AiBadge label="usulan AI" />}
        {changes && <span className="inline-flex items-center gap-1 rounded bg-danger-soft px-1.5 py-0.5 font-medium text-destructive"><AlertTriangle className="size-3" /> mengubah sistem</span>}
      </div>
      <CodeBlock code={step} />
      <p className="mt-1.5 text-xs whitespace-pre-wrap text-muted-foreground"><span className="font-medium text-foreground">Harapan: </span>{t.expected_result}</p>
      {t.actual_output && <CodeBlock code={t.actual_output} tone="terminal" maxLines={10} className="mt-2" />}
      {att && (
        <a href={api.attachmentUrl(att.id)} target="_blank" rel="noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-xs text-primary hover:underline">
          <Paperclip className="size-3" /> {att.original_name}
        </a>
      )}
      {canRecord && !recording && (
        <Button size="sm" className="mt-2" onClick={() => setRecording(true)}>Catat hasil</Button>
      )}
      {recording && <RecordResult t={t} c={c} act={act} busy={busy} onDone={() => setRecording(false)} />}
    </div>
  )
}

function RecordResult({ t, c, act, busy, onDone }: P & { t: TestView; onDone: () => void }) {
  const [output, setOutput] = useState("")
  const [outcome, setOutcome] = useState<string>("")
  const [file, setFile] = useState<File | null>(null)
  const key = `test:${t.id}:result`
  return (
    <form className="mt-2 grid gap-2 rounded-md border bg-background p-2.5" onSubmit={async (e) => {
      e.preventDefault()
      if (await act(key, () => api.recordResult(c.id, t.id, output, outcome, file))) onDone()
    }}>
      <Label className="text-xs">Output perintah / hasil pengamatan</Label>
      <Textarea autoFocus rows={4} value={output} onChange={(e) => setOutput(e.target.value)} className="font-mono text-xs"
        placeholder="Tempel output apa adanya. Output diperlakukan sebagai data, bukan instruksi." />
      <Input type="file" accept={c.allowed_extensions.join(",")} onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-xs" />
      <Label className="text-xs">Hasil terhadap hipotesis</Label>
      <ToggleGroup type="single" variant="outline" value={outcome} onValueChange={setOutcome} className="w-full">
        <ToggleGroupItem value="supports" className="flex-1 data-[state=on]:bg-success-soft data-[state=on]:text-success">mendukung</ToggleGroupItem>
        <ToggleGroupItem value="refutes" className="flex-1 data-[state=on]:bg-danger-soft data-[state=on]:text-destructive">membantah</ToggleGroupItem>
        <ToggleGroupItem value="inconclusive" className="flex-1 data-[state=on]:bg-warning-soft data-[state=on]:text-warning">tidak meyakinkan</ToggleGroupItem>
      </ToggleGroup>
      <div className="flex gap-2">
        <Button size="sm" type="submit" disabled={!outcome || (!output.trim() && !file) || !!busy}>
          {busy === key && <Loader2 className="animate-spin" />} Simpan hasil
        </Button>
        <Button size="sm" type="button" variant="ghost" onClick={onDone}>Batal</Button>
      </div>
    </form>
  )
}

function AddTest({ h, c, act, busy, onDone }: P & { h: HypothesisView; onDone: () => void }) {
  const [step, setStep] = useState("")
  const [expected, setExpected] = useState("")
  const key = `hyp:${h.id}:test`
  return (
    <form className="grid gap-2 rounded-md border bg-background p-2.5" onSubmit={async (e) => {
      e.preventDefault()
      if (await act(key, () => api.addTest(c.id, h.id, step, expected))) onDone()
    }}>
      <Textarea autoFocus rows={2} value={step} onChange={(e) => setStep(e.target.value)} className="font-mono text-xs" placeholder="Langkah / perintah (utamakan yang read-only)" />
      <Textarea rows={2} value={expected} onChange={(e) => setExpected(e.target.value)} placeholder="Jika benar: … / Jika salah: …" />
      <div className="flex gap-2">
        <Button size="sm" type="submit" disabled={!step.trim() || !expected.trim() || !!busy}>{busy === key && <Loader2 className="animate-spin" />} Tambah uji</Button>
        <Button size="sm" type="button" variant="ghost" onClick={onDone}>Batal</Button>
      </div>
    </form>
  )
}

function HypForm({ initial, onSubmit, onCancel, busy, submitLabel }: {
  initial?: { statement: string; rationale: string }; onSubmit: (s: string, r: string) => void
  onCancel: () => void; busy: boolean; submitLabel: string
}) {
  const [s, setS] = useState(initial?.statement ?? "")
  const [r, setR] = useState(initial?.rationale ?? "")
  return (
    <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); onSubmit(s, r) }}>
      <Textarea autoFocus rows={2} value={s} onChange={(e) => setS(e.target.value)} placeholder="Kemungkinan penyebab (spesifik & bisa diuji)" />
      <Textarea rows={2} value={r} onChange={(e) => setR(e.target.value)} placeholder="Satu kalimat alasan; kaitkan dengan IS / IS NOT" />
      <div className="flex gap-2">
        <Button size="sm" type="submit" disabled={!s.trim() || !r.trim() || busy}>{busy && <Loader2 className="animate-spin" />} {submitLabel}</Button>
        <Button size="sm" type="button" variant="ghost" onClick={onCancel}>Batal</Button>
      </div>
    </form>
  )
}

function AddHypothesis({ c, act, busy }: P) {
  const [open, setOpen] = useState(false)
  if (!open) return <Button variant="outline" className="justify-start border-dashed" onClick={() => setOpen(true)}><Plus /> Tambah hipotesis manual</Button>
  return (
    <div className="rounded-lg border bg-card p-3">
      <HypForm busy={busy === "hyp:add"} submitLabel="Tambah" onCancel={() => setOpen(false)}
        onSubmit={async (s, r) => { if (await act("hyp:add", () => api.addHypothesis(c.id, s, r), { success: "Hipotesis ditambahkan" })) setOpen(false) }} />
    </div>
  )
}

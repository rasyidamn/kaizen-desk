import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  ArrowUpRight, CheckCircle2, ClipboardList, Database, FileDown, Loader2, MessageSquareWarning, Save, Send, Sparkles, XCircle,
} from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { Link, useParams } from "react-router"
import { toast } from "sonner"

import { DocStatusBadge } from "@/components/app/badges"
import { CodeBlock } from "@/components/app/code-block"
import { Markdown } from "@/components/app/markdown"
import { PageHeader } from "@/components/app/page-header"
import { ErrorState } from "@/components/app/states"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { showError } from "@/hooks/use-case-actions"
import { api } from "@/lib/api"
import { caseCode, fmtDateTime } from "@/lib/format"
import { articleMarkdown } from "@/lib/kb-preview"
import type { DocView } from "@/lib/types"
import { cn } from "@/lib/utils"

type Action = "save" | "submit" | "approve" | "revision" | "reject"
const DONE: Record<Action, string> = {
  save: "Perubahan disimpan",
  submit: "Dokumen dikirim untuk review",
  approve: "Disetujui dan diekspor ke kb/. Kasus selesai.",
  revision: "Revisi diminta; dokumen kembali menjadi draf",
  reject: "Dokumen ditolak. Kasus selesai tanpa artikel.",
}
const REVIEWER_KEY = "tc-reviewer"

export function DocReviewPage() {
  const id = Number(useParams().id)
  const q = useQuery({ queryKey: ["doc", id], queryFn: () => api.doc(id) })
  const crumbs = [{ label: "Review Dokumen", to: "/docs" }, { label: q.data?.sections.judul || q.data?.case_title || "Dokumen" }]

  if (q.isError) return <><PageHeader crumbs={crumbs} /><div className="p-6"><ErrorState error={q.error} onRetry={() => q.refetch()} /></div></>
  if (!q.data) return <><PageHeader crumbs={crumbs} /><div className="grid gap-3 p-6"><Skeleton className="h-16" /><Skeleton className="h-[60vh]" /></div></>
  // key: isian lokal dimulai ulang setiap versi server berubah
  return <Review key={`${q.data.id}-${q.data.updated_at}-${q.data.status}`} doc={q.data} crumbs={crumbs} />
}

function Review({ doc, crumbs }: { doc: DocView; crumbs: { label: string; to?: string }[] }) {
  const qc = useQueryClient()
  const keys = doc.section_defs.map((d) => d.key)
  const initial = useMemo(() => Object.fromEntries(keys.map((k) => [k, String(doc.sections[k] ?? "")])), [doc]) // eslint-disable-line
  const [sections, setSections] = useState<Record<string, string>>(initial)
  const [reviewer, setReviewer] = useState(() => localStorage.getItem(REVIEWER_KEY) ?? "")
  const [reason, setReason] = useState("")
  const dirty = keys.some((k) => (sections[k] ?? "") !== (initial[k] ?? ""))
  const missing = doc.section_defs.filter((d) => d.required && !(sections[d.key] ?? "").trim() || (d.required && (sections[d.key] ?? "").startsWith("(belum ada")))

  const m = useMutation({
    mutationFn: (a: Action) => a === "save"
      ? api.saveDoc(doc.id, sections)
      : api.docAction(doc.id, a, { reviewer_name: reviewer, reason, sections: doc.editable ? sections : undefined }),
    onSuccess: (d, a) => {
      qc.setQueryData(["doc", doc.id], d)
      qc.invalidateQueries({ queryKey: ["docs"] })
      qc.invalidateQueries({ queryKey: ["nav"] })
      qc.invalidateQueries({ queryKey: ["case", d.case_id] })
      qc.invalidateQueries({ queryKey: ["cases"] })
      if (reviewer.trim()) localStorage.setItem(REVIEWER_KEY, reviewer.trim())
      toast.success(DONE[a])
    },
    onError: showError,
  })
  const run = (a: Action) => m.mutate(a)
  const pending = m.isPending ? m.variables : null

  // jangan sampai suntingan hilang
  useEffect(() => {
    if (!dirty) return
    const h = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", h)
    return () => window.removeEventListener("beforeunload", h)
  }, [dirty])

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && doc.editable) {
        e.preventDefault()
        if (dirty && !m.isPending) m.mutate("save")
      }
    }
    window.addEventListener("keydown", h)
    return () => window.removeEventListener("keydown", h)
  }, [dirty, doc.editable, m])

  const preview = articleMarkdown(doc.section_defs, sections, doc.case_title)

  return (
    <div className="flex min-h-svh flex-col">
      <PageHeader crumbs={crumbs} actions={
        <Button variant="outline" size="sm" asChild><Link to={`/cases/${doc.case_id}`}>Kasus {caseCode(doc.case_id)} <ArrowUpRight /></Link></Button>
      } />

      <div className="mx-auto w-full max-w-[1600px] flex-1 px-4 pt-5 pb-28 md:px-6">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 flex-1 truncate text-xl font-semibold tracking-tight">{sections.judul || doc.case_title}</h1>
          <DocStatusBadge status={doc.status} />
          <span className="text-xs text-muted-foreground">diperbarui {fmtDateTime(doc.updated_at)}</span>
        </div>

        <div className="mb-4 grid gap-3">
          {doc.review_note && (
            <Alert className={cn(doc.status === "rejected" ? "border-destructive/30 bg-danger-soft" : "border-warning/30 bg-warning-soft")}>
              <MessageSquareWarning />
              <AlertTitle>{doc.status === "rejected" ? "Ditolak" : "Catatan revisi"}{doc.reviewer_name && ` dari ${doc.reviewer_name}`}</AlertTitle>
              <AlertDescription className="text-foreground">{doc.review_note}</AlertDescription>
            </Alert>
          )}
          {doc.exported_path && (
            <Alert className="border-success/30 bg-success-soft">
              <FileDown />
              <AlertTitle>Disetujui{doc.reviewer_name && ` oleh ${doc.reviewer_name}`} dan diekspor</AlertTitle>
              <AlertDescription className="text-foreground"><code className="rounded bg-background px-1.5">kb/{doc.exported_path}</code></AlertDescription>
            </Alert>
          )}
          {doc.editable && (
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <Database className="mt-0.5 size-3.5 shrink-0" />
              Bagian "dari papan kasus" diisi aplikasi langsung dari papan kasus (fakta, hipotesis terbukti, uji). Bila diubah di
              sini, pastikan tetap sesuai bukti. Bagian "dirapikan AI" wajib dibaca ulang sebelum dikirim.
            </p>
          )}
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-2">
          <div className="grid gap-3">
            {doc.section_defs.map((d) => (
              <div key={d.key} className={cn("rounded-lg border bg-card p-3",
                d.required && !(sections[d.key] ?? "").trim() && "border-destructive/40")}>
                <div className="mb-2 flex flex-wrap items-center gap-1.5">
                  <Label htmlFor={`s-${d.key}`} className="text-sm font-medium">{d.label}</Label>
                  {d.required && <span className="text-xs text-destructive">*</span>}
                  <span className={cn("ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                    d.owner === "board" ? "bg-muted text-muted-foreground" : "bg-ai-soft text-ai")}>
                    {d.owner === "board" ? <><Database className="size-3" /> dari papan kasus</> : <><Sparkles className="size-3" /> dirapikan AI</>}
                  </span>
                </div>
                {d.rows === 1 ? (
                  <Input id={`s-${d.key}`} value={sections[d.key] ?? ""} readOnly={!doc.editable}
                    onChange={(e) => setSections((s) => ({ ...s, [d.key]: e.target.value }))} />
                ) : (
                  <Textarea id={`s-${d.key}`} value={sections[d.key] ?? ""} readOnly={!doc.editable}
                    className={cn("max-h-[28rem] min-h-20 [field-sizing:content]", (d.key === "pesan_error" || d.key === "akar_masalah") && "font-mono text-xs")}
                    onChange={(e) => setSections((s) => ({ ...s, [d.key]: e.target.value }))} />
                )}
              </div>
            ))}
            {doc.sections._dasar && (
              <p className="text-xs text-muted-foreground">Rujukan papan yang dipakai AI: {String(doc.sections._dasar)}</p>
            )}
          </div>

          <Tabs defaultValue="view" className="lg:sticky lg:top-18">
            <TabsList>
              <TabsTrigger value="view">Pratinjau</TabsTrigger>
              <TabsTrigger value="md">Markdown tersimpan</TabsTrigger>
            </TabsList>
            <TabsContent value="view">
              <article className="max-h-[calc(100svh-12rem)] overflow-y-auto rounded-lg border bg-card px-6 py-5 scrollbar-thin">
                <Markdown className="[&_h1]:mt-0 [&_h1]:text-xl [&_h2]:border-b [&_h2]:pb-1">{preview}</Markdown>
              </article>
            </TabsContent>
            <TabsContent value="md">
              <div className="max-h-[calc(100svh-12rem)] overflow-y-auto scrollbar-thin">
                <CodeBlock code={doc.markdown} />
              </div>
              <p className="mt-2 text-xs text-muted-foreground">File yang diekspor saat disetujui, termasuk front matter. Perubahan yang belum disimpan tidak tampil di sini.</p>
            </TabsContent>
          </Tabs>
        </div>
      </div>

      <ActionBar doc={doc} dirty={dirty} missing={missing.map((d) => d.label)} pending={pending} run={run}
        reviewer={reviewer} setReviewer={setReviewer} reason={reason} setReason={setReason} />
    </div>
  )
}

function ActionBar({ doc, dirty, missing, pending, run, reviewer, setReviewer, reason, setReason }: {
  doc: DocView; dirty: boolean; missing: string[]; pending: Action | null | undefined; run: (a: Action) => void
  reviewer: string; setReviewer: (v: string) => void; reason: string; setReason: (v: string) => void
}) {
  const spin = (a: Action) => (pending === a ? <Loader2 className="animate-spin" /> : null)
  const busy = !!pending
  const noReviewer = !reviewer.trim()
  const noReason = !reason.trim()

  return (
    <div className="sticky bottom-0 z-20 border-t bg-background/95 px-4 py-3 backdrop-blur md:px-6">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-2">
        {doc.status === "draft" && (
          <>
            <p className="mr-auto text-sm text-muted-foreground">
              {dirty ? <span className="text-warning">Ada perubahan belum disimpan · <kbd className="rounded border px-1 text-[10px]">Ctrl</kbd>+<kbd className="rounded border px-1 text-[10px]">S</kbd></span>
                : missing.length ? <>Wajib diisi: {missing.join(", ")}</> : "Draf siap dikirim untuk review."}
            </p>
            <Button variant="outline" onClick={() => run("save")} disabled={!dirty || busy}>{spin("save") ?? <Save />} Simpan</Button>
            <Button onClick={() => run("submit")} disabled={busy || missing.length > 0}>{spin("submit") ?? <Send />} Kirim untuk review</Button>
          </>
        )}

        {doc.status === "in_review" && (
          <>
            <div className="grid min-w-48 flex-1 gap-1 sm:max-w-56">
              <Label htmlFor="reviewer" className="text-xs">Nama reviewer <span className="text-destructive">*</span></Label>
              <Input id="reviewer" value={reviewer} onChange={(e) => setReviewer(e.target.value)} placeholder="mis. Budi (lead IT)" />
            </div>
            <div className="grid min-w-64 flex-[2] gap-1">
              <Label htmlFor="reason" className="text-xs">Alasan <span className="text-muted-foreground">(wajib untuk revisi / tolak)</span></Label>
              <Input id="reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="mis. Langkah 2 perlu perintah persis" />
            </div>
            <div className="flex flex-wrap items-end gap-2 self-end">
              {dirty && <Button variant="outline" onClick={() => run("save")} disabled={busy}>{spin("save") ?? <Save />} Simpan</Button>}
              <Button variant="outline" onClick={() => run("revision")} disabled={busy || noReviewer || noReason}>
                {spin("revision") ?? <ClipboardList />} Minta revisi
              </Button>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive" disabled={busy || noReviewer || noReason}>{spin("reject") ?? <XCircle />} Tolak</Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Tolak dokumen?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Artikel tidak diekspor dan kasus ditutup tanpa artikel KB. Alasan: "{reason}"
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Batal</AlertDialogCancel>
                    <AlertDialogAction variant="destructive" onClick={() => run("reject")}>Tolak dokumen</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              <Button onClick={() => run("approve")} disabled={busy || noReviewer} className="bg-success text-white hover:bg-success/90">
                {spin("approve") ?? <CheckCircle2 />} Setujui & ekspor
              </Button>
            </div>
          </>
        )}

        {(doc.status === "approved" || doc.status === "rejected") && (
          <p className="text-sm text-muted-foreground">
            Dokumen final, hanya bisa dibaca. {doc.status === "approved" ? "Artikel sudah ada di folder kb/." : "Tidak ada artikel yang diekspor."}
          </p>
        )}
      </div>
    </div>
  )
}

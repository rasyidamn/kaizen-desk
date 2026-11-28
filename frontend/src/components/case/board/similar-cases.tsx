import { useQuery } from "@tanstack/react-query"
import { BookOpen, ChevronDown, History } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router"

import { CaseStatusBadge } from "@/components/app/badges"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Skeleton } from "@/components/ui/skeleton"
import { api } from "@/lib/api"
import { fmtRelative } from "@/lib/format"
import { similarKey } from "@/lib/similar"
import type { CaseDetail, SimilarCase } from "@/lib/types"
import { cn } from "@/lib/utils"

const OPEN_KEY = "tc-similar-open"

/** Kasus tertutup yang mirip (tahap DATA/HIPOTESIS). Hanya tampilan untuk IT; tidak dikirim ke AI. */
export function SimilarCases({ c }: { c: CaseDetail }) {
  const [open, setOpen] = useState(() => {
    try { return sessionStorage.getItem(OPEN_KEY) !== "0" } catch { return true }
  })
  const q = useQuery({
    queryKey: ["similar", c.id, similarKey(c)],
    queryFn: () => api.similar(c.id),
    staleTime: 60_000,
  })
  const toggle = (o: boolean) => {
    setOpen(o)
    try { sessionStorage.setItem(OPEN_KEY, o ? "1" : "0") } catch { /* abaikan */ }
  }
  const n = q.data?.length ?? 0

  return (
    <Collapsible open={open} onOpenChange={toggle} className="rounded-lg border border-dashed bg-card">
      <CollapsibleTrigger className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm">
        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", !open && "-rotate-90")} />
        <History className="size-4 text-muted-foreground" />
        <span className="font-medium">Kasus serupa</span>
        {q.data && (
          <span className={cn("rounded-full px-1.5 text-[11px] tabular",
            n ? "bg-primary/10 text-primary" : "bg-muted-foreground/10 text-muted-foreground")}>{n}</span>
        )}
        <span className="ml-auto text-xs text-muted-foreground">dari kasus yang sudah ditutup</span>
      </CollapsibleTrigger>
      <CollapsibleContent className="grid gap-2 px-3 pb-3">
        {q.isLoading ? <Skeleton className="h-16" />
          : q.isError ? <p className="text-xs text-destructive">Gagal memuat kasus serupa.</p>
          : n === 0 ? (
            <p className="text-xs text-muted-foreground">
              Belum ada kasus serupa. Pencarian memakai judul, gejala, pesan error, dan lingkungan; hasil diperbarui saat
              isian berubah.
            </p>
          ) : q.data!.map((s) => <SimilarCard key={s.id} s={s} />)}
      </CollapsibleContent>
    </Collapsible>
  )
}

function SimilarCard({ s }: { s: SimilarCase }) {
  const detail = s.root_cause ? ["Akar masalah", s.root_cause] : s.note ? ["Keterangan", s.note] : null
  return (
    <div className="grid gap-1.5 rounded-md border bg-background p-2.5 text-sm">
      <div className="flex min-w-0 items-center gap-2">
        <Link to={`/cases/${s.id}`} className="shrink-0 font-mono text-xs text-primary hover:underline">{s.code}</Link>
        <Link to={`/cases/${s.id}`} className="min-w-0 truncate font-medium hover:underline">{s.title}</Link>
        <span className="ml-auto shrink-0"><CaseStatusBadge status="closed" resolution={s.resolution} /></span>
      </div>
      {detail && (
        <p className="line-clamp-2 text-xs"><span className="text-muted-foreground">{detail[0]}: </span>{detail[1]}</p>
      )}
      {s.solution && (
        <p className="line-clamp-2 text-xs"><span className="text-muted-foreground">Solusi: </span>{s.solution}</p>
      )}
      <div className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
        <span>Sama:</span>
        {s.matched.map((t) => <span key={t} className="rounded bg-muted px-1 font-mono">{t}</span>)}
        <span className="ml-auto flex items-center gap-2">
          {s.closed_at && <span>ditutup {fmtRelative(s.closed_at)}</span>}
          {s.doc_id && (
            <Link to={`/docs/${s.doc_id}`} className="inline-flex items-center gap-1 text-primary hover:underline">
              <BookOpen className="size-3" /> Artikel KB
            </Link>
          )}
        </span>
      </div>
    </div>
  )
}

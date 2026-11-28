import { ArrowRight, CheckCircle2, ChevronDown, CircleDashed, FileText, Loader2, Sparkles } from "lucide-react"
import { Link } from "react-router"

import { DocStatusBadge } from "@/components/app/badges"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { RESOLUTION_LABEL, STAGE_LABEL } from "@/lib/format"
import type { CaseDetail } from "@/lib/types"

export function GateBar({ c, onAdvance, onGenerateDoc, busy }: {
  c: CaseDetail; onAdvance: () => void; onGenerateDoc: () => void; busy: string | null
}) {
  if (c.stage === "DOKUMENTASI" || c.stage === "SELESAI") return <DocBar c={c} onGenerateDoc={onGenerateDoc} busy={busy} />

  const next = c.stages[c.stages.findIndex((s) => s.key === c.stage) + 1]
  return (
    <div className="ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
      {c.gate.ok ? (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-success">
          <CheckCircle2 className="size-3.5" /> Syarat {STAGE_LABEL[c.stage]} terpenuhi
        </span>
      ) : (
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2.5 py-1 text-xs font-medium text-warning hover:bg-warning-soft/70 focus-visible:outline-2 focus-visible:outline-ring">
              <CircleDashed className="size-3.5" /> {c.gate.unmet.length} syarat belum terpenuhi
              <ChevronDown className="size-3.5" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 p-3">
            <p className="mb-2 text-xs font-medium text-muted-foreground">Syarat {STAGE_LABEL[c.stage]} yang belum terpenuhi</p>
            <ul className="grid gap-1.5 text-sm">
              {c.gate.unmet.map((u) => (
                <li key={u} className="flex gap-2"><CircleDashed className="mt-0.5 size-3.5 shrink-0 text-warning" />{u}</li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      )}
      {c.suggest_advance && c.gate.ok && (
        <span className="inline-flex items-center gap-1 text-xs text-ai">
          <Sparkles className="size-3.5" /> AI menyarankan lanjut, keputusan tetap di Anda
        </span>
      )}
      {c.capabilities.editable && next && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span tabIndex={c.gate.ok ? -1 : 0}>
              <Button size="sm" onClick={onAdvance} disabled={!c.gate.ok || busy === "advance"}>
                {busy === "advance" ? <Loader2 className="animate-spin" /> : null}
                Lanjut ke {next.label} <ArrowRight />
              </Button>
            </span>
          </TooltipTrigger>
          {!c.gate.ok && <TooltipContent>Penuhi syarat di sebelah kiri dulu</TooltipContent>}
        </Tooltip>
      )}
    </div>
  )
}

function DocBar({ c, onGenerateDoc, busy }: { c: CaseDetail; onGenerateDoc: () => void; busy: string | null }) {
  const generating = busy === "doc"
  return (
    <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-3">
      <FileText className="size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 text-sm">
        {c.doc ? (
          <span className="inline-flex items-center gap-2">Artikel KB <DocStatusBadge status={c.doc.status} /></span>
        ) : c.stage === "DOKUMENTASI" ? (
          <span className="text-muted-foreground">
            Masalah terverifikasi. Buat draf artikel KB: bagian faktual diambil dari papan, sisanya dirapikan AI.
          </span>
        ) : (
          <span className="text-muted-foreground">
            {c.resolution && c.resolution !== "solved"
              ? `Ditutup tanpa solusi: ${RESOLUTION_LABEL[c.resolution]}. Buka kembali lewat menu ⋯ bila perlu.`
              : "Kasus selesai."}
          </span>
        )}
      </div>
      {c.capabilities.can_generate_doc && (
        <Button size="sm" variant={c.doc ? "outline" : "default"} onClick={onGenerateDoc} disabled={generating}>
          {generating ? <Loader2 className="animate-spin" /> : <Sparkles />}
          {generating ? "AI menyusun draf…" : c.doc ? "Buat ulang draf" : "Buat draf dokumentasi"}
        </Button>
      )}
      {c.doc && (
        <Button size="sm" variant={c.capabilities.can_generate_doc ? "default" : "outline"} asChild>
          <Link to={`/docs/${c.doc.id}`}>Buka review <ArrowRight /></Link>
        </Button>
      )}
    </div>
  )
}

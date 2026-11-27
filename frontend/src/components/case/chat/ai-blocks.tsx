import { AlertTriangle, ClipboardCheck, FlaskConical, HelpCircle, Lightbulb, ListOrdered, MessageSquarePlus, Undo2 } from "lucide-react"
import { useState, type ReactNode } from "react"

import { CodeBlock, CopyButton } from "@/components/app/code-block"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import type { AiPayload, TestAssessment } from "@/lib/types"
import { cn } from "@/lib/utils"

function Block({ icon: Icon, title, note, children }:
  { icon: typeof Lightbulb; title: string; note?: string; children: ReactNode }) {
  return (
    <section className="mt-3 rounded-lg border bg-background/60 p-3">
      <header className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <Icon className="size-4 text-ai" />
        <h4 className="text-sm font-semibold">{title}</h4>
        {note && <span className="text-xs text-muted-foreground">{note}</span>}
      </header>
      {children}
    </section>
  )
}

const ASSESS_TONE: Record<TestAssessment["assessment"], string> = {
  mendukung: "bg-success-soft text-success",
  membantah: "bg-danger-soft text-destructive",
  tidak_meyakinkan: "bg-warning-soft text-warning",
}

export function AiBlocks({ p, onQuote }: { p: AiPayload; onQuote?: (text: string) => void }) {
  return (
    <>
      {!!p.questions?.length && (
        <Block icon={HelpCircle} title="Pertanyaan untuk dilengkapi">
          <ul className="grid gap-1.5">
            {p.questions.map((q, i) => (
              <li key={i} className="flex items-start gap-2 text-sm">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-ai/60" />
                <span className="flex-1">{q}</span>
                {onQuote && (
                  <Button variant="ghost" size="xs" className="shrink-0 text-muted-foreground" onClick={() => onQuote(q)}>
                    <MessageSquarePlus /> Jawab
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Block>
      )}

      {!!p.proposed_tests?.length && (
        <Block icon={FlaskConical} title="Usulan uji" note="Masuk ke papan bila hipotesisnya belum punya uji yang menunggu hasil">
          <ol className="grid gap-3">
            {p.proposed_tests.map((t, i) => (
              <li key={i} className="grid gap-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded bg-muted px-1.5 py-0.5 font-medium">Hipotesis #{t.hypothesis_priority}</span>
                  {t.changes_system && (
                    <span className="inline-flex items-center gap-1 rounded bg-danger-soft px-1.5 py-0.5 font-medium text-destructive">
                      <AlertTriangle className="size-3" /> Mengubah sistem
                    </span>
                  )}
                </div>
                <CodeBlock code={t.step} />
                <p className="text-xs whitespace-pre-wrap text-muted-foreground">{t.expected_result}</p>
              </li>
            ))}
          </ol>
        </Block>
      )}

      {!!p.test_assessments?.length && (
        <Block icon={Lightbulb} title="Saran penilaian AI" note="Bukan keputusan; catat hasil & ubah status di papan">
          <ul className="grid gap-2">
            {p.test_assessments.map((a, i) => (
              <li key={i} className="text-sm">
                <span className="mr-2 font-medium">Hipotesis #{a.hypothesis_priority}</span>
                <span className={cn("rounded px-1.5 py-0.5 text-xs font-medium", ASSESS_TONE[a.assessment])}>
                  {a.assessment.replace("_", " ")}
                </span>
                <p className="mt-1 text-muted-foreground">{a.reason}</p>
              </li>
            ))}
          </ul>
        </Block>
      )}

      {!!p.proposed_steps?.length && (
        <Block icon={ListOrdered} title="Usulan langkah perbaikan" note='Isi "Langkah solusi" dengan yang benar-benar diterapkan'>
          <ol className="grid gap-3">
            {p.proposed_steps.map((s, i) => (
              <li key={i} className="grid grid-cols-[1.5rem_1fr] gap-x-1 gap-y-1.5">
                <span className="mt-1.5 flex size-5 items-center justify-center rounded-full bg-muted text-[11px] font-semibold tabular">{i + 1}</span>
                <CodeBlock code={s.step} />
                {s.rollback && (
                  <div className="col-start-2 flex items-start gap-1.5 text-xs text-muted-foreground">
                    <Undo2 className="mt-0.5 size-3.5 shrink-0" />
                    <span className="flex-1 whitespace-pre-wrap"><span className="font-medium text-foreground">Rollback:</span> {s.rollback}</span>
                    <CopyButton text={s.rollback} label="Salin rollback" />
                  </div>
                )}
              </li>
            ))}
          </ol>
        </Block>
      )}

      {!!p.checklist?.length && <Checklist items={p.checklist} />}
    </>
  )
}

function Checklist({ items }: { items: string[] }) {
  const [done, setDone] = useState<boolean[]>(() => items.map(() => false))
  return (
    <Block icon={ClipboardCheck} title="Checklist verifikasi" note="Bantuan saja, tidak disimpan">
      <ul className="grid gap-2">
        {items.map((c, i) => (
          <li key={i}>
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <Checkbox className="mt-0.5" checked={done[i]}
                onCheckedChange={(v) => setDone((d) => d.map((x, j) => (j === i ? v === true : x)))} />
              <span className={cn(done[i] && "text-muted-foreground line-through")}>{c}</span>
            </label>
          </li>
        ))}
      </ul>
    </Block>
  )
}

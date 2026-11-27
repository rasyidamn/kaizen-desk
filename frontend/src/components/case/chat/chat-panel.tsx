import { AlertTriangle, ArrowDown, MessagesSquare, RotateCw, Upload } from "lucide-react"
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type DragEvent } from "react"
import { toast } from "sonner"

import { StageBadge } from "@/components/app/badges"
import { Composer } from "@/components/case/chat/composer"
import { Avatar, MessageBubble } from "@/components/case/chat/message-bubble"
import { Button } from "@/components/ui/button"
import { showError } from "@/hooks/use-case-actions"
import { api } from "@/lib/api"
import { checkFiles } from "@/lib/files"
import type { CaseDetail, CaseResponse } from "@/lib/types"
import { cn } from "@/lib/utils"

interface Pending { text: string; files: File[]; since: number; error?: string }

const draftKey = (id: number) => `tc-draft-${id}`

export function ChatPanel({ c, apply, className }:
  { c: CaseDetail; apply: (r: CaseResponse, o?: { aiErrorToast?: boolean; quiet?: boolean }) => void; className?: string }) {
  const [text, setText] = useState(() => localStorage.getItem(draftKey(c.id)) ?? "")
  const [files, setFiles] = useState<File[]>([])
  const [pending, setPending] = useState<Pending | null>(null)
  const [retrying, setRetrying] = useState<number | null>(null)
  const [aiError, setAiError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [focusKey, setFocusKey] = useState(0)
  const scroller = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)
  const [showJump, setShowJump] = useState(false)

  // draf tidak hilang saat pindah halaman / refresh
  useEffect(() => {
    if (text) localStorage.setItem(draftKey(c.id), text)
    else localStorage.removeItem(draftKey(c.id))
  }, [text, c.id])

  const scrollToBottom = useCallback((smooth = false) => {
    const el = scroller.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" })
  }, [])

  useLayoutEffect(() => {
    if (atBottom.current) scrollToBottom()
  }, [c.messages.length, pending, retrying, aiError, scrollToBottom])

  useEffect(() => { scrollToBottom() }, [c.id, scrollToBottom])

  const addFiles = (incoming: File[]) => {
    const { ok, errors } = checkFiles(incoming, c.allowed_extensions, c.max_upload_mb)
    errors.forEach((e) => toast.error(e))
    if (ok.length) {
      setFiles((f) => [...f, ...ok])
      setFocusKey((k) => k + 1)
    }
  }

  const send = async (override?: Pending) => {
    const payload = override ?? { text: text.trim(), files, since: Date.now() }
    if (pending && !pending.error && !override) return
    if (!payload.text && payload.files.length === 0) return
    setPending({ ...payload, since: Date.now(), error: undefined })
    setAiError(null)
    setText("")
    setFiles([])
    atBottom.current = true
    try {
      const res = await api.sendMessage(c.id, payload.text, payload.files)
      apply(res, { aiErrorToast: false })
      setAiError(res.ai_error)
      setPending(null)
    } catch (e) {
      setPending({ ...payload, error: e instanceof Error ? e.message : String(e) })
    }
  }

  const restoreFailed = () => {
    if (!pending) return
    setText((t) => (t ? `${pending.text}\n${t}` : pending.text))
    setFiles((f) => [...pending.files, ...f])
    setPending(null)
    setFocusKey((k) => k + 1)
  }

  const retry = async (mid: number) => {
    setRetrying(Date.now())
    setAiError(null)
    atBottom.current = true
    try {
      const res = await api.retry(c.id, mid)
      apply(res, { aiErrorToast: false })
      setAiError(res.ai_error)
    } catch (e) {
      showError(e)
    } finally {
      setRetrying(null)
    }
  }

  const quote = (q: string) => {
    setText((t) => `${t ? t.trimEnd() + "\n\n" : ""}${q}\n→ `)
    setFocusKey((k) => k + 1)
  }

  const onDrag = (e: DragEvent) => {
    if (!c.capabilities.editable || !e.dataTransfer.types.includes("Files")) return
    e.preventDefault()
    if (e.type === "dragover" || e.type === "dragenter") setDragging(true)
    if (e.type === "dragleave" && !e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false)
    if (e.type === "drop") {
      setDragging(false)
      addFiles(Array.from(e.dataTransfer.files))
    }
  }

  const waitingSince = pending && !pending.error ? pending.since : retrying
  const lastIt = c.messages.at(-1)?.role === "it"
  const canRetry = c.retry_message_id !== null && !waitingSince && !pending && lastIt

  return (
    <section className={cn("relative flex min-h-0 flex-col", className)} aria-label="Chat asisten"
      onDragEnter={onDrag} onDragOver={onDrag} onDragLeave={onDrag} onDrop={onDrag}>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto scrollbar-thin"
        onScroll={(e) => {
          const el = e.currentTarget
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
          setShowJump(!atBottom.current)
        }}>
        <div className="mx-auto flex max-w-4xl flex-col gap-5 px-4 py-5">
          {c.messages.length === 0 && !pending && <Intro c={c} />}
          {c.messages.map((m, i) => (
            <Fragment key={m.id}>
              {(i === 0 || c.messages[i - 1].stage !== m.stage) && <StageDivider stage={m.stage} />}
              <MessageBubble m={m} onQuote={c.capabilities.editable ? quote : undefined} />
            </Fragment>
          ))}
          {pending && <PendingBubble p={pending} onRetry={() => send(pending)} onEdit={restoreFailed} />}
          {waitingSince && <Thinking since={waitingSince} />}
          {canRetry && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-sm">
              <AlertTriangle className="size-4 text-warning" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">AI belum menjawab pesan terakhir</p>
                {aiError && <p className="truncate text-xs text-muted-foreground" title={aiError}>{aiError}</p>}
                <p className="text-xs text-muted-foreground">Papan kasus tidak berubah. Pesan Anda tetap tersimpan.</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => retry(c.retry_message_id!)}><RotateCw /> Jalankan AI lagi</Button>
            </div>
          )}
        </div>
      </div>

      {showJump && (
        <Button size="sm" variant="secondary" className="absolute bottom-36 left-1/2 z-10 -translate-x-1/2 rounded-full shadow-md"
          onClick={() => { atBottom.current = true; scrollToBottom(true) }}>
          <ArrowDown /> Pesan terbaru
        </Button>
      )}

      <div className="border-t bg-background/95 px-4 py-3">
        <div className="mx-auto max-w-4xl">
          {c.capabilities.editable ? (
            <Composer
              text={text} files={files} onText={setText} onAddFiles={addFiles}
              onRemoveFile={(i) => setFiles((f) => f.filter((_, j) => j !== i))}
              onSend={() => send()} sending={!!waitingSince}
              accept={c.allowed_extensions.join(",")} focusKey={focusKey}
              placeholder={PLACEHOLDER[c.stage] ?? "Tulis pesan…"}
              footnote={c.capabilities.ai_enabled ? undefined : "Asisten AI tidak aktif di tahap ini; pesan tetap dicatat."}
            />
          ) : (
            <p className="py-2 text-center text-sm text-muted-foreground">Kasus selesai, jadi chat hanya bisa dibaca.</p>
          )}
        </div>
      </div>

      {dragging && (
        <div className="pointer-events-none absolute inset-2 z-20 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary bg-primary/5 text-primary backdrop-blur-[1px]">
          <Upload className="size-8" />
          <p className="font-medium">Lepas untuk melampirkan</p>
          <p className="text-xs">{c.allowed_extensions.join(", ")} · maks {c.max_upload_mb} MB per file</p>
        </div>
      )}
    </section>
  )
}

const PLACEHOLDER: Partial<Record<string, string>> = {
  DATA: "Ceritakan masalahnya: gejala, pesan error, siapa yang kena & tidak, sejak kapan…",
  HIPOTESIS: "Minta usulan hipotesis, atau tambahkan fakta baru…",
  UJI: "Minta usulan uji, atau tempel output perintah yang sudah dijalankan…",
  SOLUSI: "Minta usulan perbaikan, atau laporkan langkah yang sudah diterapkan…",
  VERIFIKASI: "Minta checklist verifikasi, atau laporkan hasil pengecekan…",
}

function Intro({ c }: { c: CaseDetail }) {
  return (
    <div className="flex flex-col items-center gap-3 py-10 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-ai-soft text-ai"><MessagesSquare className="size-6" /></div>
      <div>
        <p className="font-medium">Mulai dari fakta</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
          Ceritakan gejala dan pesan error persis, siapa/PC mana yang terkena dan yang tidak, serta sejak kapan dan apa yang
          berubah. Tempel output perintah atau lampirkan screenshot/log bila ada. Asisten mengisi papan kasus dan bertanya bila ada yang kurang.
        </p>
      </div>
      <p className="text-xs text-muted-foreground">Lampiran yang diterima: {c.allowed_extensions.join(", ")}</p>
    </div>
  )
}

function StageDivider({ stage }: { stage: CaseDetail["stage"] }) {
  return (
    <div className="flex items-center gap-3 text-xs text-muted-foreground" role="separator">
      <span className="h-px flex-1 bg-border" /> <StageBadge stage={stage} /> <span className="h-px flex-1 bg-border" />
    </div>
  )
}

function PendingBubble({ p, onRetry, onEdit }: { p: Pending; onRetry: () => void; onEdit: () => void }) {
  return (
    <div className="flex flex-row-reverse gap-3">
      <Avatar role="it" />
      <div className="flex max-w-[85%] flex-col items-end">
        <div className={cn("rounded-2xl rounded-tr-sm bg-info-soft px-4 py-2.5 text-sm whitespace-pre-wrap", !p.error && "opacity-80",
          p.error && "ring-1 ring-destructive/40")}>
          {p.text || <span className="italic text-muted-foreground">(hanya lampiran)</span>}
          {p.files.length > 0 && <p className="mt-1 text-xs text-muted-foreground">📎 {p.files.map((f) => f.name).join(", ")}</p>}
        </div>
        {p.error ? (
          <div className="mt-1.5 flex flex-wrap items-center justify-end gap-2 text-xs">
            <span className="text-destructive">Gagal terkirim: {p.error}</span>
            <Button size="xs" variant="outline" onClick={onRetry}><RotateCw /> Coba lagi</Button>
            <Button size="xs" variant="ghost" onClick={onEdit}>Edit</Button>
          </div>
        ) : (
          <span className="mt-1 text-xs text-muted-foreground">Mengirim…</span>
        )}
      </div>
    </div>
  )
}

function Thinking({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const s = Math.max(0, Math.round((now - since) / 1000))
  return (
    <div className="flex gap-3" role="status" aria-live="polite">
      <Avatar role="ai" />
      <div className="rounded-2xl rounded-tl-sm border bg-card px-4 py-3">
        <div className="flex items-center gap-2 text-sm">
          <span className="flex gap-1" aria-hidden>
            {[0, 1, 2].map((i) => <span key={i} className="typing-dot size-1.5 rounded-full bg-ai" />)}
          </span>
          <span className="font-medium">Asisten sedang menganalisis</span>
          <span className="text-muted-foreground tabular">{s} dtk</span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {s < 30 ? "Biasanya 5–30 detik. Membaca papan kasus, pesan, dan lampiran."
            : s < 90 ? "Masih diproses; model sedang lambat atau output perlu divalidasi ulang."
            : "Lebih lama dari biasanya. Jika gagal, pesan tetap tersimpan dan bisa dijalankan ulang."}
        </p>
      </div>
    </div>
  )
}

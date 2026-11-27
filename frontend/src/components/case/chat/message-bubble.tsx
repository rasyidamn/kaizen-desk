import { FileText, Sparkles, UserRound } from "lucide-react"
import { useState } from "react"

import { Markdown } from "@/components/app/markdown"
import { AiBlocks } from "@/components/case/chat/ai-blocks"
import { ImageLightbox } from "@/components/case/image-lightbox"
import { api } from "@/lib/api"
import { fmtBytes, fmtDateTime, fmtTime } from "@/lib/format"
import type { AttachmentView, MessageView } from "@/lib/types"
import { cn } from "@/lib/utils"

const LONG = 14

export function Avatar({ role }: { role: "it" | "ai" }) {
  return (
    <div className={cn("flex size-8 shrink-0 items-center justify-center rounded-full",
      role === "ai" ? "bg-ai-soft text-ai" : "bg-primary text-primary-foreground")}>
      {role === "ai" ? <Sparkles className="size-4" /> : <UserRound className="size-4" />}
    </div>
  )
}

export function MessageBubble({ m, onQuote }: { m: MessageView; onQuote?: (t: string) => void }) {
  const ai = m.role === "ai"
  return (
    <div className={cn("flex gap-3", !ai && "flex-row-reverse")}>
      <Avatar role={ai ? "ai" : "it"} />
      <div className={cn("flex min-w-0 flex-col", ai ? "max-w-[min(100%,46rem)] flex-1 items-start" : "max-w-[85%] items-end")}>
        <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{ai ? "Asisten AI" : "IT"}</span>
          <span title={fmtDateTime(m.created_at)}>{fmtTime(m.created_at)}</span>
        </div>
        <div className={cn("w-full rounded-2xl px-4 py-2.5 text-sm",
          ai ? "rounded-tl-sm border bg-card" : "rounded-tr-sm bg-info-soft")}>
          {ai ? <Markdown>{m.content}</Markdown> : <ItText text={m.content} />}
          {ai && m.ai_payload && <AiBlocks p={m.ai_payload} onQuote={onQuote} />}
          {m.attachments.length > 0 && <Attachments items={m.attachments} />}
        </div>
      </div>
    </div>
  )
}

function ItText({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  if (!text) return <span className="text-muted-foreground italic">(hanya lampiran)</span>
  const lines = text.split("\n")
  const long = lines.length > LONG
  return (
    <div>
      <div className={cn("break-words whitespace-pre-wrap", lines.length > 3 && /[\\:{}[\]=]|\s{2,}/.test(text) && "font-mono text-[12.5px]")}>
        {long && !open ? lines.slice(0, LONG).join("\n") + "\n…" : text}
      </div>
      {long && (
        <button type="button" onClick={() => setOpen(!open)} className="mt-1 text-xs font-medium text-primary hover:underline">
          {open ? "Ringkas" : `Tampilkan semua (${lines.length} baris)`}
        </button>
      )}
    </div>
  )
}

function Attachments({ items }: { items: AttachmentView[] }) {
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {items.map((a) => a.is_image ? (
        <ImageLightbox key={a.id} att={a}>
          <img src={api.attachmentUrl(a.id)} alt={a.original_name} loading="lazy"
            className="h-28 max-w-56 cursor-zoom-in rounded-md border object-cover" />
        </ImageLightbox>
      ) : (
        <a key={a.id} href={api.attachmentUrl(a.id)} target="_blank" rel="noreferrer"
          className="flex items-center gap-2 rounded-md border bg-background px-2.5 py-1.5 text-xs hover:bg-muted">
          <FileText className="size-4 text-muted-foreground" />
          <span className="max-w-48 truncate font-medium">{a.original_name}</span>
          <span className="text-muted-foreground">{fmtBytes(a.size)}</span>
        </a>
      ))}
    </div>
  )
}

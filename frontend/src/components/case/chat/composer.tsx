import { ArrowUp, FileText, Loader2, Paperclip, X } from "lucide-react"
import { useEffect, useMemo, useRef, type ClipboardEvent, type KeyboardEvent } from "react"

import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { fmtBytes } from "@/lib/format"
import { isImage, namePastedImage } from "@/lib/files"
import { cn } from "@/lib/utils"

export interface ComposerProps {
  text: string
  files: File[]
  onText: (t: string) => void
  onAddFiles: (f: File[]) => void
  onRemoveFile: (i: number) => void
  onSend: () => void
  sending: boolean
  disabled?: boolean
  placeholder?: string
  accept: string
  footnote?: string
  focusKey?: unknown // berubah → fokus ke textarea
}

/** Enter = kirim · Shift+Enter = baris baru · Ctrl+V gambar = lampiran. */
export function Composer(p: ComposerProps) {
  const ta = useRef<HTMLTextAreaElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const canSend = !p.sending && !p.disabled && (p.text.trim().length > 0 || p.files.length > 0)

  useEffect(() => {
    if (p.focusKey !== undefined) ta.current?.focus()
  }, [p.focusKey])

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      if (canSend) p.onSend()
    }
  }

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const imgs = Array.from(e.clipboardData.files).filter(isImage)
    if (imgs.length) {
      e.preventDefault()
      p.onAddFiles(imgs.map((f) => namePastedImage(f)))
    }
  }

  return (
    <div className={cn("rounded-xl border bg-background shadow-xs transition-shadow focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/20",
      p.disabled && "opacity-60")}>
      {p.files.length > 0 && (
        <div className="flex flex-wrap gap-2 border-b p-2">
          {p.files.map((f, i) => <FileChip key={`${f.name}-${i}`} file={f} onRemove={() => p.onRemoveFile(i)} />)}
        </div>
      )}
      <textarea
        ref={ta}
        aria-label="Pesan untuk asisten"
        value={p.text}
        onChange={(e) => p.onText(e.target.value)}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        disabled={p.disabled}
        placeholder={p.placeholder}
        rows={1}
        className="block max-h-56 min-h-[52px] w-full resize-none bg-transparent px-3.5 py-3 text-sm outline-none [field-sizing:content] placeholder:text-muted-foreground"
      />
      <div className="flex items-center gap-2 px-2 pb-2">
        <input ref={input} type="file" multiple accept={p.accept} className="hidden"
          onChange={(e) => { p.onAddFiles(Array.from(e.target.files ?? [])); e.target.value = "" }} />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button type="button" variant="ghost" size="icon-sm" disabled={p.disabled} onClick={() => input.current?.click()}
              aria-label="Lampirkan file"><Paperclip /></Button>
          </TooltipTrigger>
          <TooltipContent>Lampirkan file ({p.accept}). Bisa juga tempel screenshot (Ctrl+V) atau seret file ke sini.</TooltipContent>
        </Tooltip>
        <p className="hidden min-w-0 flex-1 truncate text-xs text-muted-foreground sm:block">
          {p.footnote ?? <><Kbd>Enter</Kbd> kirim · <Kbd>Shift</Kbd>+<Kbd>Enter</Kbd> baris baru · <Kbd>Ctrl</Kbd>+<Kbd>V</Kbd> tempel screenshot</>}
        </p>
        <Button type="button" size="icon-sm" className="ml-auto rounded-full" disabled={!canSend} onClick={p.onSend}
          aria-label="Kirim">
          {p.sending ? <Loader2 className="animate-spin" /> : <ArrowUp />}
        </Button>
      </div>
    </div>
  )
}

export function Kbd({ children }: { children: string }) {
  return <kbd className="rounded border bg-muted px-1 font-sans text-[10px] font-medium">{children}</kbd>
}

function FileChip({ file, onRemove }: { file: File; onRemove: () => void }) {
  const url = useMemo(() => (isImage(file) ? URL.createObjectURL(file) : null), [file])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  return (
    <div className="flex items-center gap-2 rounded-lg border bg-muted/40 py-1 pr-1 pl-1">
      {url ? <img src={url} alt="" className="size-9 rounded object-cover" />
        : <span className="flex size-9 items-center justify-center rounded bg-background"><FileText className="size-4 text-muted-foreground" /></span>}
      <div className="min-w-0">
        <div className="max-w-40 truncate text-xs font-medium">{file.name}</div>
        <div className="text-[11px] text-muted-foreground">{fmtBytes(file.size)}</div>
      </div>
      <Button type="button" variant="ghost" size="icon-xs" onClick={onRemove} aria-label={`Hapus ${file.name}`}><X /></Button>
    </div>
  )
}

import { Check, Copy } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { copyText } from "@/lib/clipboard"
import { cn } from "@/lib/utils"

export function CopyButton({ text, className, label = "Salin" }: { text: string; className?: string; label?: string }) {
  const [done, setDone] = useState(false)
  return (
    <Button type="button" variant="ghost" size="icon-xs" className={className} aria-label={label} title={label}
      onClick={async (e) => {
        e.stopPropagation()
        if (await copyText(text)) {
          setDone(true)
          setTimeout(() => setDone(false), 1500)
        } else toast.error("Gagal menyalin ke clipboard")
      }}>
      {done ? <Check className="text-success" /> : <Copy />}
    </Button>
  )
}

/** Perintah/langkah: monospace + tombol salin. `tone="terminal"` untuk output perintah. */
export function CodeBlock({ code, tone = "code", className, maxLines }:
  { code: string; tone?: "code" | "terminal"; className?: string; maxLines?: number }) {
  const [expanded, setExpanded] = useState(false)
  const lines = code.split("\n")
  const clip = maxLines && !expanded && lines.length > maxLines
  return (
    <div className={cn("group relative rounded-md border text-[12.5px] leading-relaxed",
      tone === "terminal" ? "border-zinc-800 bg-zinc-950 text-zinc-100" : "bg-muted/60", className)}>
      <pre className="overflow-x-auto px-3 py-2 pr-9 font-mono whitespace-pre-wrap break-words scrollbar-thin">
        {clip ? lines.slice(0, maxLines).join("\n") : code}
      </pre>
      <CopyButton text={code} className={cn("absolute top-1 right-1 opacity-60 group-hover:opacity-100",
        tone === "terminal" && "text-zinc-300 hover:bg-zinc-800 hover:text-white")} />
      {maxLines && lines.length > maxLines && (
        <button type="button" onClick={() => setExpanded(!expanded)}
          className={cn("w-full border-t px-3 py-1 text-left text-xs",
            tone === "terminal" ? "border-zinc-800 text-zinc-400 hover:text-zinc-200" : "text-muted-foreground hover:text-foreground")}>
          {expanded ? "Ringkas" : `Tampilkan semua (${lines.length} baris)`}
        </button>
      )}
    </div>
  )
}

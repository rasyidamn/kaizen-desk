import { ExternalLink } from "lucide-react"
import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { api } from "@/lib/api"
import { fmtBytes, fmtDateTime } from "@/lib/format"
import type { AttachmentView } from "@/lib/types"

export function ImageLightbox({ att, children }: { att: AttachmentView; children: ReactNode }) {
  return (
    <Dialog>
      <DialogTrigger asChild><button type="button" className="rounded-md focus-visible:ring-2 focus-visible:ring-ring">{children}</button></DialogTrigger>
      <DialogContent className="max-h-[92vh] gap-3 sm:max-w-5xl">
        <DialogTitle className="truncate pr-8 text-sm">{att.original_name}</DialogTitle>
        <DialogDescription className="text-xs">{fmtBytes(att.size)} · {fmtDateTime(att.created_at)}</DialogDescription>
        <div className="flex min-h-0 justify-center overflow-auto rounded-md bg-muted/40">
          <img src={api.attachmentUrl(att.id)} alt={att.original_name} className="max-h-[72vh] object-contain" />
        </div>
        <Button variant="outline" size="sm" asChild className="justify-self-end">
          <a href={api.attachmentUrl(att.id)} target="_blank" rel="noreferrer">Buka ukuran asli <ExternalLink /></a>
        </Button>
      </DialogContent>
    </Dialog>
  )
}

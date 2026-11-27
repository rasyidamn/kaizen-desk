import { FileText, Paperclip } from "lucide-react"

import { EmptyState } from "@/components/app/states"
import { ImageLightbox } from "@/components/case/image-lightbox"
import { api } from "@/lib/api"
import { fmtBytes, fmtDateTime } from "@/lib/format"
import type { CaseDetail } from "@/lib/types"

export function AttachmentsTab({ c }: { c: CaseDetail }) {
  const images = c.attachments.filter((a) => a.is_image)
  const texts = c.attachments.filter((a) => !a.is_image)
  if (!c.attachments.length) {
    return <EmptyState icon={Paperclip} title="Belum ada lampiran">Lampirkan screenshot, log, atau output lewat chat atau saat mencatat hasil uji.</EmptyState>
  }
  return (
    <div className="grid gap-5">
      {images.length > 0 && (
        <section>
          <h3 className="mb-2 text-xs font-medium text-muted-foreground">Gambar ({images.length})</h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {images.map((a) => (
              <ImageLightbox key={a.id} att={a}>
                <figure className="overflow-hidden rounded-md border bg-card text-left">
                  <img src={api.attachmentUrl(a.id)} alt={a.original_name} loading="lazy" className="aspect-video w-full cursor-zoom-in object-cover" />
                  <figcaption className="truncate px-2 py-1 text-xs">{a.original_name}</figcaption>
                </figure>
              </ImageLightbox>
            ))}
          </div>
        </section>
      )}
      {texts.length > 0 && (
        <section>
          <h3 className="mb-2 text-xs font-medium text-muted-foreground">File teks ({texts.length})</h3>
          <ul className="divide-y rounded-md border bg-card">
            {texts.map((a) => (
              <li key={a.id}>
                <a href={api.attachmentUrl(a.id)} target="_blank" rel="noreferrer" className="flex items-center gap-3 px-3 py-2 hover:bg-muted/50">
                  <FileText className="size-4 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{a.original_name}</span>
                  <span className="text-xs text-muted-foreground">{fmtBytes(a.size)} · {fmtDateTime(a.created_at)}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

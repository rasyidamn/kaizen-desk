import { AlertTriangle, Loader2 } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Textarea } from "@/components/ui/textarea"
import { api } from "@/lib/api"
import type { CaseDetail, CaseResponse, HypothesisView, HypStatus } from "@/lib/types"

type Act = (key: string, fn: () => Promise<CaseResponse>, o?: { success?: string }) => Promise<CaseResponse | null>

const OPTIONS: { value: HypStatus; label: string; hint: string }[] = [
  { value: "testing", label: "Sedang diuji", hint: "Uji sedang berjalan atau hasil belum cukup." },
  { value: "proven", label: "Terbukti", hint: "Minimal 1 uji mendukung + bukti IS / IS NOT. Syarat masuk tahap Solusi." },
  { value: "rejected", label: "Ditolak", hint: "Bukti membantah. Tetap tampil sebagai riwayat dan masuk artikel KB." },
  { value: "open", label: "Buka lagi", hint: "Kembalikan ke status terbuka." },
]

export function StatusDialog(props: {
  open: boolean; onOpenChange: (o: boolean) => void; h: HypothesisView; c: CaseDetail; act: Act; busy: string | null
}) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <StatusForm {...props} onClose={() => props.onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function StatusForm({ h, c, act, busy, onClose }: {
  h: HypothesisView; c: CaseDetail; act: Act; busy: string | null; onClose: () => void
}) {
  const options = OPTIONS.filter((o) => o.value !== h.status)
  const hasSupport = h.tests.some((t) => t.outcome === "supports")
  const [status, setStatus] = useState<HypStatus>(hasSupport && h.status !== "proven" ? "proven" : options[0].value)
  const [note, setNote] = useState(h.evidence_note ?? "")
  const needNote = status === "proven" || (status === "rejected" && !h.tests.some((t) => t.outcome !== "pending"))
  const blocked = (status === "proven" && !hasSupport) || (needNote && !note.trim())
  const key = `hyp:${h.id}:status`

  return (
    <form className="grid gap-5" onSubmit={async (e) => {
      e.preventDefault()
      if (!blocked && await act(key, () => api.setHypothesisStatus(c.id, h.id, status, note))) onClose()
    }}>
      <DialogHeader>
        <DialogTitle>Ubah status hipotesis #{h.priority}</DialogTitle>
        <DialogDescription className="line-clamp-2">{h.statement}</DialogDescription>
      </DialogHeader>
      <RadioGroup value={status} onValueChange={(v) => setStatus(v as HypStatus)} className="gap-2">
        {options.map((o) => (
          <Label key={o.value} htmlFor={`st-${o.value}`}
            className="flex cursor-pointer items-start gap-3 rounded-md border p-3 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5">
            <RadioGroupItem id={`st-${o.value}`} value={o.value} className="mt-0.5" />
            <span><span className="font-medium">{o.label}</span><span className="block text-xs text-muted-foreground">{o.hint}</span></span>
          </Label>
        ))}
      </RadioGroup>
      {status === "proven" && !hasSupport && (
        <p className="flex items-start gap-2 rounded-md bg-warning-soft p-2.5 text-xs text-warning">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> Belum ada hasil uji "mendukung". Catat hasil uji dulu.
        </p>
      )}
      <div className="grid gap-2">
        <Label htmlFor="st-note">Catatan bukti {needNote && <span className="text-destructive">*</span>}</Label>
        <Textarea id="st-note" rows={4} value={note} onChange={(e) => setNote(e.target.value)}
          placeholder="Jelaskan bagaimana penyebab ini menjelaskan yang terkena (IS) dan yang tidak (IS NOT). Mis.: ACL hanya berubah di PC dengan AkunPro 5.2 (IS); PC 5.1 masih Modify (IS NOT)." />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>Batal</Button>
        <Button type="submit" disabled={blocked || !!busy}>{busy === key && <Loader2 className="animate-spin" />} Simpan status</Button>
      </DialogFooter>
    </form>
  )
}

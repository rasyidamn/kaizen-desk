import { useQuery } from "@tanstack/react-query"
import { Loader2 } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Textarea } from "@/components/ui/textarea"
import { api } from "@/lib/api"
import { RESOLUTION_LABEL, RESOLUTIONS_UNRESOLVED } from "@/lib/format"
import type { CaseDetail, CaseResolution } from "@/lib/types"

const HINT: Partial<Record<CaseResolution, { hint: string; placeholder: string }>> = {
  duplicate: { hint: "Masalah yang sama sudah ditangani di kasus lain.", placeholder: "mis. Duplikat dari KS-0012" },
  self_resolved: { hint: "Gejala hilang sebelum akar masalah ditemukan.",
    placeholder: "mis. Normal setelah PC di-restart user, dipantau 2 hari tidak muncul lagi" },
  invalid: { hint: "Bukan gangguan: salah paham, sesuai desain, atau di luar lingkup IT.",
    placeholder: "mis. Fitur memang dinonaktifkan oleh kebijakan; sudah dijelaskan ke user" },
  cancelled: { hint: "Pelapor tidak lagi membutuhkan penanganan.", placeholder: "mis. User pindah ke laptop baru" },
}

/** Tutup kasus tanpa solusi. Tidak membuat artikel KB; bisa dibuka kembali. */
export function CloseCaseDialog({ open, onOpenChange, c, onClose, busy }: {
  open: boolean; onOpenChange: (o: boolean) => void; c: CaseDetail
  onClose: (resolution: CaseResolution, reason: string) => Promise<boolean>; busy: boolean
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <CloseForm c={c} onClose={onClose} busy={busy} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

export function CloseForm({ c, onClose, busy, onDone }: {
  c: CaseDetail; onClose: (resolution: CaseResolution, reason: string) => Promise<boolean>; busy: boolean; onDone: () => void
}) {
  const opts = useQuery({ queryKey: ["options"], queryFn: api.options, staleTime: 5 * 60_000 })
  const choices = opts.data?.resolutions.map((o) => o.value) ?? RESOLUTIONS_UNRESOLVED
  const [resolution, setResolution] = useState<CaseResolution>("duplicate")
  const [reason, setReason] = useState("")
  const valid = reason.trim().length > 0

  return (
    <form className="grid gap-5" onSubmit={async (e) => {
      e.preventDefault()
      if (valid && await onClose(resolution, reason.trim())) onDone()
    }}>
      <DialogHeader>
        <DialogTitle>Tutup {c.code} tanpa solusi</DialogTitle>
        <DialogDescription>
          Kasus pindah ke Selesai tanpa artikel KB. Isian tetap tersimpan dan kasus bisa dibuka kembali.
        </DialogDescription>
      </DialogHeader>
      <RadioGroup value={resolution} onValueChange={(v) => setResolution(v as CaseResolution)} className="gap-2">
        {choices.map((r) => (
          <Label key={r} htmlFor={`cl-${r}`}
            className="flex cursor-pointer items-start gap-3 rounded-md border p-3 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5">
            <RadioGroupItem id={`cl-${r}`} value={r} className="mt-0.5" />
            <span>
              <span className="font-medium">{RESOLUTION_LABEL[r]}</span>
              <span className="block text-xs text-muted-foreground">{HINT[r]?.hint}</span>
            </span>
          </Label>
        ))}
      </RadioGroup>
      <div className="grid gap-2">
        <Label htmlFor="cl-reason">Keterangan <span className="text-destructive">*</span></Label>
        <Textarea id="cl-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)}
          placeholder={HINT[resolution]?.placeholder} />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>Batal</Button>
        <Button type="submit" disabled={!valid || busy}>{busy && <Loader2 className="animate-spin" />} Tutup kasus</Button>
      </DialogFooter>
    </form>
  )
}

/** Buka kembali kasus yang ditutup tanpa solusi; kembali ke tahap sebelum ditutup. */
export function ReopenDialog({ open, onOpenChange, c, onReopen, busy }: {
  open: boolean; onOpenChange: (o: boolean) => void; c: CaseDetail
  onReopen: (reason: string) => Promise<boolean>; busy: boolean
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <ReopenForm c={c} onReopen={onReopen} busy={busy} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function ReopenForm({ c, onReopen, busy, onDone }: {
  c: CaseDetail; onReopen: (reason: string) => Promise<boolean>; busy: boolean; onDone: () => void
}) {
  const [reason, setReason] = useState("")
  const valid = reason.trim().length > 0
  return (
    <form className="grid gap-5" onSubmit={async (e) => {
      e.preventDefault()
      if (valid && await onReopen(reason.trim())) onDone()
    }}>
      <DialogHeader>
        <DialogTitle>Buka kembali {c.code}</DialogTitle>
        <DialogDescription>
          Kasus kembali ke tahap terakhir sebelum ditutup{c.close_reason ? ` (ditutup: "${c.close_reason}")` : ""}.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        <Label htmlFor="ro-reason">Alasan <span className="text-destructive">*</span></Label>
        <Textarea id="ro-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)}
          placeholder="mis. Gejala muncul lagi hari ini di PC yang sama" />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>Batal</Button>
        <Button type="submit" disabled={!valid || busy}>{busy && <Loader2 className="animate-spin" />} Buka kembali</Button>
      </DialogFooter>
    </form>
  )
}

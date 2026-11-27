import { Loader2 } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Textarea } from "@/components/ui/textarea"
import { STAGE_LABEL } from "@/lib/format"
import type { CaseDetail } from "@/lib/types"

const HINT: Record<string, string> = {
  DATA: "Fakta awal ternyata salah atau kurang.",
  HIPOTESIS: "Semua hipotesis gugur; perlu kemungkinan penyebab baru.",
  UJI: "Solusi tidak berhasil; akar masalah perlu diuji ulang.",
  SOLUSI: "Akar masalah benar, tapi langkah perbaikan perlu diubah.",
}

export function RevertDialog({ open, onOpenChange, c, onRevert, busy }: {
  open: boolean; onOpenChange: (o: boolean) => void; c: CaseDetail
  onRevert: (to: string, reason: string) => Promise<boolean>; busy: boolean
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {/* DialogContent di-unmount saat tertutup → form mulai bersih tiap dibuka */}
        <RevertForm c={c} onRevert={onRevert} busy={busy} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function RevertForm({ c, onRevert, busy, onClose }: {
  c: CaseDetail; onRevert: (to: string, reason: string) => Promise<boolean>; busy: boolean; onClose: () => void
}) {
  const [to, setTo] = useState<string>(c.reverts[0] ?? "")
  const [reason, setReason] = useState("")
  const valid = to && reason.trim().length > 0

  return (
    <form className="grid gap-5" onSubmit={async (e) => {
      e.preventDefault()
      if (valid && await onRevert(to, reason.trim())) onClose()
    }}>
      <DialogHeader>
        <DialogTitle>Kembali ke tahap sebelumnya</DialogTitle>
        <DialogDescription>Isian yang sudah ada tetap tersimpan. Alasan dicatat di timeline kasus.</DialogDescription>
      </DialogHeader>
      <RadioGroup value={to} onValueChange={setTo} className="gap-2">
        {c.reverts.map((r) => (
          <Label key={r} htmlFor={`rv-${r}`}
            className="flex cursor-pointer items-start gap-3 rounded-md border p-3 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5">
            <RadioGroupItem id={`rv-${r}`} value={r} className="mt-0.5" />
            <span>
              <span className="font-medium">{STAGE_LABEL[r]}</span>
              <span className="block text-xs text-muted-foreground">{HINT[r]}</span>
            </span>
          </Label>
        ))}
      </RadioGroup>
      <div className="grid gap-2">
        <Label htmlFor="rv-reason">Alasan <span className="text-destructive">*</span></Label>
        <Textarea id="rv-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)}
          placeholder="mis. Setelah solusi diterapkan, KEU-PC05 masih gagal membuka AkunPro" />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>Batal</Button>
        <Button type="submit" disabled={!valid || busy}>{busy && <Loader2 className="animate-spin" />} Kembali</Button>
      </DialogFooter>
    </form>
  )
}

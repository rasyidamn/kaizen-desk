import { useState } from "react"

import { CaseInfoForm } from "@/components/app/case-info-form"
import { toCaseInfo } from "@/lib/case-info"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { api } from "@/lib/api"
import type { CaseDetail, CaseResponse } from "@/lib/types"

/** Edit detail kasus: judul, tiket, pelapor, PC, departemen, prioritas. */
export function CaseInfoDialog({ c, open, onOpenChange, act }: {
  c: CaseDetail
  open: boolean
  onOpenChange: (o: boolean) => void
  act: (key: string, fn: () => Promise<CaseResponse>) => Promise<CaseResponse | null>
}) {
  const [pending, setPending] = useState(false)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Detail kasus {c.code}</DialogTitle>
          <DialogDescription>Perubahan dicatat di timeline kasus.</DialogDescription>
        </DialogHeader>
        {open && (
          <CaseInfoForm defaultValues={toCaseInfo(c)} submitLabel="Simpan" pending={pending}
            onCancel={() => onOpenChange(false)}
            onSubmit={async (v) => {
              setPending(true)
              const res = await act("info", () => api.updateCase(c.id, v))
              setPending(false)
              if (res) onOpenChange(false)
            }} />
        )}
      </DialogContent>
    </Dialog>
  )
}

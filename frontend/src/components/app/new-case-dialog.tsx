import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Plus } from "lucide-react"
import { useState } from "react"
import { useNavigate } from "react-router"
import { toast } from "sonner"

import { CaseInfoForm } from "@/components/app/case-info-form"
import { EMPTY_CASE_INFO } from "@/lib/case-info"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import { api } from "@/lib/api"
import type { CaseInfo } from "@/lib/types"

export function NewCaseDialog() {
  const [open, setOpen] = useState(false)
  const qc = useQueryClient()
  const navigate = useNavigate()
  const create = useMutation({
    mutationFn: (v: CaseInfo) => api.createCase(v),
    onSuccess: (res) => {
      qc.setQueryData(["case", res.case.id], res.case)
      qc.invalidateQueries({ queryKey: ["cases"] })
      qc.invalidateQueries({ queryKey: ["nav"] })
      setOpen(false)
      toast.success(`Kasus ${res.case.code} dibuat`)
      navigate(`/cases/${res.case.id}`)
    },
  })

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) create.reset() }}>
      <DialogTrigger asChild>
        <Button><Plus /> Kasus baru</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Kasus baru</DialogTitle>
          <DialogDescription>
            Judul singkat yang menggambarkan gejala. Detail teknis dikumpulkan di tahap Data bersama asisten.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <CaseInfoForm defaultValues={EMPTY_CASE_INFO} collapseExtra submitLabel="Buat kasus"
            pending={create.isPending} serverError={create.error?.message}
            onSubmit={(v) => create.mutate(v)} onCancel={() => setOpen(false)} />
        )}
      </DialogContent>
    </Dialog>
  )
}

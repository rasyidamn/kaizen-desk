import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Loader2, Plus } from "lucide-react"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { useNavigate } from "react-router"
import { toast } from "sonner"
import { z } from "zod"

import { Button } from "@/components/ui/button"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api } from "@/lib/api"

const schema = z.object({
  title: z.string().trim().min(5, "Minimal 5 karakter").max(200, "Maksimal 200 karakter"),
  ticket_no: z.string().trim().max(50, "Maksimal 50 karakter"),
})
type Values = z.infer<typeof schema>

export function NewCaseDialog() {
  const [open, setOpen] = useState(false)
  const qc = useQueryClient()
  const navigate = useNavigate()
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { title: "", ticket_no: "" } })
  const create = useMutation({
    mutationFn: (v: Values) => api.createCase(v.title, v.ticket_no),
    onSuccess: (res) => {
      qc.setQueryData(["case", res.case.id], res.case)
      qc.invalidateQueries({ queryKey: ["cases"] })
      qc.invalidateQueries({ queryKey: ["nav"] })
      setOpen(false)
      form.reset()
      toast.success(`Kasus #${res.case.id} dibuat`)
      navigate(`/cases/${res.case.id}`)
    },
    onError: (e) => form.setError("title", { message: e.message }),
  })
  const { errors } = form.formState

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) form.reset() }}>
      <DialogTrigger asChild>
        <Button><Plus /> Kasus baru</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={form.handleSubmit((v) => create.mutate(v))} className="grid gap-5">
          <DialogHeader>
            <DialogTitle>Kasus baru</DialogTitle>
            <DialogDescription>
              Judul singkat yang menggambarkan gejala. Detail lainnya dikumpulkan di tahap Data bersama asisten.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="title">Judul masalah</Label>
            <Input id="title" autoFocus placeholder="mis. AkunPro hanya jalan sebagai admin"
              aria-invalid={!!errors.title} {...form.register("title")} />
            {errors.title && <p className="text-sm text-destructive">{errors.title.message}</p>}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="ticket">No. tiket <span className="font-normal text-muted-foreground">(opsional)</span></Label>
            <Input id="ticket" placeholder="mis. TKT-2026-0412" className="max-w-60" {...form.register("ticket_no")} />
            {errors.ticket_no && <p className="text-sm text-destructive">{errors.ticket_no.message}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Batal</Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending && <Loader2 className="animate-spin" />} Buat kasus
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

import { zodResolver } from "@hookform/resolvers/zod"
import { useQuery } from "@tanstack/react-query"
import { ChevronDown, Loader2 } from "lucide-react"
import { type ComponentProps, useState, type ReactNode } from "react"
import { Controller, useForm } from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { DialogFooter } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { api } from "@/lib/api"
import { PRIORITIES, PRIORITY_LABEL } from "@/lib/format"
import { caseInfoSchema } from "@/lib/case-info"
import type { CaseInfo } from "@/lib/types"
import { cn } from "@/lib/utils"

const NONE = "__none"  // Select Radix tidak menerima value kosong

/**
 * Form detail kasus (judul, tiket, pelapor, PC, departemen, prioritas).
 * `collapseExtra`: bagian selain judul & tiket dilipat (dipakai di form kasus baru).
 */
export function CaseInfoForm({ defaultValues, onSubmit, onCancel, submitLabel, pending, collapseExtra = false,
  serverError }: {
  defaultValues: CaseInfo
  onSubmit: (v: CaseInfo) => void
  onCancel: () => void
  submitLabel: string
  pending: boolean
  collapseExtra?: boolean
  serverError?: string | null
}) {
  const form = useForm<CaseInfo>({ resolver: zodResolver(caseInfoSchema), defaultValues })
  const { errors } = form.formState
  const [extraOpen, setExtraOpen] = useState(!collapseExtra)
  const opts = useQuery({ queryKey: ["options"], queryFn: api.options, staleTime: 5 * 60_000 })
  const departments = opts.data?.departments ?? []
  // Nilai lama yang sudah tidak ada di config tetap bisa dipertahankan.
  const deptChoices = defaultValues.department && !departments.includes(defaultValues.department)
    ? [defaultValues.department, ...departments] : departments

  const extra = (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField id="reporter_name" label="Pelapor" placeholder="Nama user yang melapor" error={errors.reporter_name?.message}
        {...form.register("reporter_name")} />
      <TextField id="reporter_contact" label="Kontak pelapor" placeholder="mis. ext 214 / 0812…"
        error={errors.reporter_contact?.message} {...form.register("reporter_contact")} />
      <TextField id="hostname" label="PC / hostname" placeholder="mis. KEU-PC07" error={errors.hostname?.message}
        {...form.register("hostname")} />
      <div className="grid gap-2">
        <Label htmlFor="department">Departemen</Label>
        <Controller control={form.control} name="department" render={({ field }) => (
          <Select value={field.value || NONE} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
            <SelectTrigger id="department" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}><span className="text-muted-foreground">Tidak diisi</span></SelectItem>
              {deptChoices.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
            </SelectContent>
          </Select>
        )} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="priority">Prioritas</Label>
        <Controller control={form.control} name="priority" render={({ field }) => (
          <Select value={field.value} onValueChange={field.onChange}>
            <SelectTrigger id="priority" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {PRIORITIES.map((p) => <SelectItem key={p} value={p}>{PRIORITY_LABEL[p]}</SelectItem>)}
            </SelectContent>
          </Select>
        )} />
      </div>
    </div>
  )

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4">
      <TextField id="title" label="Judul masalah" placeholder="mis. AkunPro hanya jalan sebagai admin" autoFocus
        error={errors.title?.message ?? serverError ?? undefined} {...form.register("title")} />
      <TextField id="ticket_no" label={<>No. tiket <span className="font-normal text-muted-foreground">(opsional)</span></>}
        placeholder="mis. TKT-2026-0412" className="max-w-60" error={errors.ticket_no?.message} {...form.register("ticket_no")} />
      {collapseExtra ? (
        <Collapsible open={extraOpen} onOpenChange={setExtraOpen} className="grid gap-4">
          <CollapsibleTrigger className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
            <ChevronDown className={cn("size-4 transition-transform", !extraOpen && "-rotate-90")} />
            Detail tambahan <span className="font-normal">(opsional: pelapor, PC, departemen, prioritas)</span>
          </CollapsibleTrigger>
          <CollapsibleContent>{extra}</CollapsibleContent>
        </Collapsible>
      ) : extra}
      <p className="text-xs text-muted-foreground">Pelapor, kontak, PC, dan departemen tidak dikirim ke AI dan tidak masuk artikel KB.</p>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>Batal</Button>
        <Button type="submit" disabled={pending}>{pending && <Loader2 className="animate-spin" />} {submitLabel}</Button>
      </DialogFooter>
    </form>
  )
}

function TextField({ id, label, error, className, ...props }:
  { id: string; label: ReactNode; error?: string } & ComponentProps<typeof Input>) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} aria-invalid={!!error} className={className} {...props} />
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  )
}

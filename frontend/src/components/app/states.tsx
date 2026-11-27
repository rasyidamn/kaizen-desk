import type { LucideIcon } from "lucide-react"
import { AlertTriangle, RotateCw } from "lucide-react"
import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"

export function EmptyState({ icon: Icon, title, children, action }:
  { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-6 py-14 text-center">
      <div className="mb-1 flex size-11 items-center justify-center rounded-full bg-muted">
        <Icon className="size-5 text-muted-foreground" />
      </div>
      <p className="font-medium">{title}</p>
      {children && <div className="max-w-md text-sm text-muted-foreground">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <EmptyState icon={AlertTriangle} title="Gagal memuat data"
      action={onRetry && <Button variant="outline" size="sm" onClick={onRetry}><RotateCw /> Coba lagi</Button>}>
      {error instanceof Error ? error.message : String(error)}
    </EmptyState>
  )
}

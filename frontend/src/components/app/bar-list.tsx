import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

export interface BarItem { key: string; label: string; value: number | null; display: string; hint?: string }

/** Bar horizontal satu seri (satu warna, tanpa legenda): label kiri, nilai teks kanan, tooltip per baris. */
export function BarList({ items, empty = "Belum ada data" }: { items: BarItem[]; empty?: string }) {
  const max = Math.max(0, ...items.map((i) => i.value ?? 0))
  if (max === 0) return <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>
  return (
    <ul className="grid gap-1.5" role="list">
      {items.map((i) => (
        <Tooltip key={i.key}>
          <TooltipTrigger asChild>
            <li tabIndex={0} className="group grid grid-cols-[7rem_minmax(0,1fr)_5rem] items-center gap-3 rounded-md px-1 py-1 outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring">
              <span className="truncate text-sm">{i.label}</span>
              <span className="h-3 rounded-r-[4px] bg-muted/50">
                {(i.value ?? 0) > 0 && (
                  <span className="block h-full rounded-r-[4px] bg-primary/80 transition-colors group-hover:bg-primary"
                    style={{ width: `${Math.max(2, ((i.value ?? 0) / max) * 100)}%` }} />
                )}
              </span>
              <span className="text-right text-sm tabular text-muted-foreground">{i.display}</span>
            </li>
          </TooltipTrigger>
          <TooltipContent side="top">{i.label}: {i.display}{i.hint ? ` · ${i.hint}` : ""}</TooltipContent>
        </Tooltip>
      ))}
    </ul>
  )
}

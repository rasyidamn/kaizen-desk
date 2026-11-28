import type { ReactNode } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { ArrowDown, ArrowUp, ArrowUpDown, Inbox, Search, X } from "lucide-react"
import { useNavigate, useSearchParams } from "react-router"

import { CaseStatusBadge, PriorityBadge, StageBadge, StageProgress } from "@/components/app/badges"
import { NewCaseDialog } from "@/components/app/new-case-dialog"
import { PageBody, PageHeader } from "@/components/app/page-header"
import { EmptyState, ErrorState } from "@/components/app/states"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useDebounced } from "@/hooks/use-debounced"
import { api } from "@/lib/api"
import { type CaseSort, isDefaultSort, nextSort, parseSort, type SortKey } from "@/lib/case-sort"
import { fmtDateTime, fmtRelative, STAGE_LABEL, STAGES } from "@/lib/format"

export function CasesPage() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const q = params.get("q") ?? ""
  const status = params.get("status") ?? ""
  const stage = params.get("stage") ?? ""
  const department = params.get("department") ?? ""
  const dq = useDebounced(q, 250)
  const sort = parseSort(params.get("sort"), params.get("dir"))

  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v)
    else next.delete(k)
    setParams(next, { replace: true })
  }

  const toggleSort = (key: SortKey) => {
    const s = nextSort(sort, key)
    const next = new URLSearchParams(params)
    next.delete("sort")
    next.delete("dir")
    if (!isDefaultSort(s)) {
      next.set("sort", s.key)
      next.set("dir", s.dir)
    }
    setParams(next, { replace: true })
  }
  const sortParams: Record<string, string> = isDefaultSort(sort) ? {} : { sort: sort.key, dir: sort.dir }

  const query = useQuery({
    queryKey: ["cases", { q: dq, status, stage, department, ...sortParams }],
    queryFn: () => api.cases({ q: dq, status, stage, department, ...sortParams }),
    placeholderData: keepPreviousData,
  })
  const counts = query.data?.counts
  const options = useQuery({ queryKey: ["options"], queryFn: api.options, staleTime: 5 * 60_000 })
  const filtered = Boolean(q || stage || department)

  return (
    <>
      <PageHeader crumbs={[{ label: "Kasus" }]} actions={<NewCaseDialog />} />
      <PageBody>
        <div className="mb-5">
          <h1 className="text-2xl font-semibold tracking-tight">Kasus</h1>
          <p className="text-sm text-muted-foreground">
            Satu masalah = satu kasus, dari pengumpulan data sampai dokumentasi.
          </p>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Tabs value={status || "all"} onValueChange={(v) => set("status", v === "all" ? "" : v)}>
            <TabsList>
              <TabsTrigger value="all">Semua <Count n={counts?.all} /></TabsTrigger>
              <TabsTrigger value="open">Berjalan <Count n={counts?.open} /></TabsTrigger>
              <TabsTrigger value="closed">Selesai <Count n={counts?.closed} /></TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => set("q", e.target.value)} placeholder="Cari judul, kode, tiket, pelapor, PC…"
                className="w-72 pl-8" aria-label="Cari kasus" />
            </div>
            <Select value={stage || "all"} onValueChange={(v) => set("stage", v === "all" ? "" : v)}>
              <SelectTrigger className="w-40" aria-label="Filter tahap"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua tahap</SelectItem>
                {STAGES.map((s) => <SelectItem key={s} value={s}>{STAGE_LABEL[s]}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={department || "all"} onValueChange={(v) => set("department", v === "all" ? "" : v)}>
              <SelectTrigger className="w-44" aria-label="Filter departemen"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua departemen</SelectItem>
                {(options.data?.departments ?? []).map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
              </SelectContent>
            </Select>
            {filtered && (
              <Button variant="ghost" size="sm" onClick={() => setParams({ ...(status ? { status } : {}), ...sortParams }, { replace: true })}>
                <X /> Reset
              </Button>
            )}
          </div>
        </div>

        {query.isError ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : query.isPending ? (
          <Card className="gap-0 p-0">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="m-3 h-10" />)}</Card>
        ) : query.data.items.length === 0 ? (
          filtered || status ? (
            <EmptyState icon={Search} title="Tidak ada kasus yang cocok">Ubah kata kunci atau filter.</EmptyState>
          ) : (
            <EmptyState icon={Inbox} title="Belum ada kasus" action={<NewCaseDialog />}>
              Buat kasus pertama, atau isi contoh data dummy dengan <code className="rounded bg-muted px-1">uv run tc seed</code>.
            </EmptyState>
          )
        ) : (
          <Card className="gap-0 overflow-hidden p-0">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead className="w-12 pl-4">No.</TableHead>
                  <SortHead col="id" sort={sort} onSort={toggleSort} className="w-28">Kode</SortHead>
                  <TableHead>Masalah</TableHead>
                  <SortHead col="priority" sort={sort} onSort={toggleSort} className="w-28">Prioritas</SortHead>
                  <SortHead col="stage" sort={sort} onSort={toggleSort} className="w-48">Tahap</SortHead>
                  <TableHead className="w-28">Status</TableHead>
                  <SortHead col="activity" sort={sort} onSort={toggleSort} className="w-40 pr-4" align="right">
                    Aktivitas terakhir
                  </SortHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {query.data.items.map((c, i) => (
                  <TableRow key={c.id} className="cursor-pointer" onClick={() => navigate(`/cases/${c.id}`)}
                    onKeyDown={(e) => e.key === "Enter" && navigate(`/cases/${c.id}`)} tabIndex={0}>
                    <TableCell className="pl-4 text-muted-foreground tabular">{i + 1}</TableCell>
                    <TableCell className="font-mono text-sm">{c.code}</TableCell>
                    <TableCell className="max-w-0 whitespace-normal">
                      <div className="truncate font-medium">{c.title}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {[c.ticket_no, c.department, c.hostname, c.reporter_name].filter(Boolean).map((x) => `${x} · `).join("")}
                        dibuat {fmtDateTime(c.created_at)}
                      </div>
                    </TableCell>
                    <TableCell><PriorityBadge priority={c.priority} /></TableCell>
                    <TableCell>
                      <div className="flex flex-col items-start gap-1.5">
                        <StageBadge stage={c.stage} />
                        <StageProgress index={c.stage_index} closed={c.status === "closed"}
                          unresolved={!!c.resolution && c.resolution !== "solved"} />
                      </div>
                    </TableCell>
                    <TableCell><CaseStatusBadge status={c.status} resolution={c.resolution} /></TableCell>
                    <TableCell className="pr-4 text-right text-sm text-muted-foreground">
                      <Tooltip>
                        <TooltipTrigger asChild><span>{fmtRelative(c.last_activity)}</span></TooltipTrigger>
                        <TooltipContent>{fmtDateTime(c.last_activity)}</TooltipContent>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}
      </PageBody>
    </>
  )
}

function Count({ n }: { n?: number }) {
  if (n === undefined) return null
  return <span className="ml-1 rounded-full bg-muted-foreground/10 px-1.5 text-xs tabular text-muted-foreground">{n}</span>
}

function SortHead({ col, sort, onSort, className, align, children }: {
  col: SortKey
  sort: CaseSort
  onSort: (k: SortKey) => void
  className?: string
  align?: "right"
  children: ReactNode
}) {
  const active = sort.key === col
  const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown
  return (
    <TableHead className={className} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => onSort(col)}
        className={`inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring ${align === "right" ? "ml-auto flex" : ""}`}>
        {children}
        <Icon className={`size-3.5 ${active ? "" : "opacity-40"}`} aria-hidden />
      </button>
    </TableHead>
  )
}

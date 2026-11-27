import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { Inbox, Search, X } from "lucide-react"
import { useNavigate, useSearchParams } from "react-router"

import { CaseStatusBadge, StageBadge, StageProgress } from "@/components/app/badges"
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
import { fmtDateTime, fmtRelative, STAGE_LABEL, STAGES } from "@/lib/format"

export function CasesPage() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const q = params.get("q") ?? ""
  const status = params.get("status") ?? ""
  const stage = params.get("stage") ?? ""
  const dq = useDebounced(q, 250)

  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v)
    else next.delete(k)
    setParams(next, { replace: true })
  }

  const query = useQuery({
    queryKey: ["cases", { q: dq, status, stage }],
    queryFn: () => api.cases({ q: dq, status, stage }),
    placeholderData: keepPreviousData,
  })
  const counts = query.data?.counts
  const filtered = Boolean(q || stage)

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
              <Input value={q} onChange={(e) => set("q", e.target.value)} placeholder="Cari judul atau no. tiket…"
                className="w-64 pl-8" aria-label="Cari kasus" />
            </div>
            <Select value={stage || "all"} onValueChange={(v) => set("stage", v === "all" ? "" : v)}>
              <SelectTrigger className="w-40" aria-label="Filter tahap"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua tahap</SelectItem>
                {STAGES.map((s) => <SelectItem key={s} value={s}>{STAGE_LABEL[s]}</SelectItem>)}
              </SelectContent>
            </Select>
            {filtered && (
              <Button variant="ghost" size="sm" onClick={() => setParams({ ...(status ? { status } : {}) }, { replace: true })}>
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
                  <TableHead className="w-14 pl-4">#</TableHead>
                  <TableHead>Masalah</TableHead>
                  <TableHead className="w-48">Tahap</TableHead>
                  <TableHead className="w-28">Status</TableHead>
                  <TableHead className="w-40 pr-4 text-right">Aktivitas terakhir</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {query.data.items.map((c) => (
                  <TableRow key={c.id} className="cursor-pointer" onClick={() => navigate(`/cases/${c.id}`)}
                    onKeyDown={(e) => e.key === "Enter" && navigate(`/cases/${c.id}`)} tabIndex={0}>
                    <TableCell className="pl-4 text-muted-foreground tabular">{c.id}</TableCell>
                    <TableCell className="max-w-0 whitespace-normal">
                      <div className="truncate font-medium">{c.title}</div>
                      <div className="text-xs text-muted-foreground">
                        {c.ticket_no ? `${c.ticket_no} · ` : ""}dibuat {fmtDateTime(c.created_at)}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col items-start gap-1.5">
                        <StageBadge stage={c.stage} />
                        <StageProgress index={c.stage_index} closed={c.status === "closed"} />
                      </div>
                    </TableCell>
                    <TableCell><CaseStatusBadge status={c.status} /></TableCell>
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

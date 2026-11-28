import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { BarChart3, Download } from "lucide-react"
import type { ReactNode } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"

import { CaseStatusBadge, StageBadge } from "@/components/app/badges"
import { BarList } from "@/components/app/bar-list"
import { PageBody, PageHeader } from "@/components/app/page-header"
import { EmptyState, ErrorState } from "@/components/app/states"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { api } from "@/lib/api"
import { caseCode, DOC_STATUS_LABEL, fmtDuration, RESOLUTION_SHORT, RESOLUTIONS_UNRESOLVED, STAGES, STAGE_LABEL } from "@/lib/format"
import type { MetricsSummary } from "@/lib/types"

const PERIODS = [["7", "7 hari"], ["30", "30 hari"], ["90", "90 hari"], ["", "Semua"]] as const

export function MetricsPage() {
  const [params, setParams] = useSearchParams()
  const raw = params.get("days") ?? "30"
  const days = raw === "all" ? "" : raw  // "" = semua periode
  const q = useQuery({ queryKey: ["metrics", days], queryFn: () => api.metrics(days), placeholderData: keepPreviousData })

  return (
    <>
      <PageHeader crumbs={[{ label: "Ringkasan" }]} />
      <PageBody wide>
        <div className="mb-5 flex flex-wrap items-end gap-3">
          <div className="mr-auto">
            <h1 className="text-2xl font-semibold tracking-tight">Ringkasan</h1>
            <p className="text-sm text-muted-foreground">Dihitung dari riwayat kasus. Kasus dihitung bila dibuat dalam periode.</p>
          </div>
          <Tabs value={days} onValueChange={(v) => setParams(v === "30" ? {} : { days: v || "all" }, { replace: true })}>
            <TabsList>{PERIODS.map(([v, l]) => <TabsTrigger key={l} value={v}>{l}</TabsTrigger>)}</TabsList>
          </Tabs>
        </div>
        {q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
          : !q.data ? <div className="grid gap-4 sm:grid-cols-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-28" />)}</div>
          : q.data.total === 0 ? <EmptyState icon={BarChart3} title="Belum ada kasus pada periode ini" />
          : <Body m={q.data} />}
      </PageBody>
    </>
  )
}

function Kpi({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <Card className="gap-1 py-4">
      <CardContent className="px-4">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p className="mt-1 text-2xl font-semibold tracking-tight tabular">{value}</p>
        {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
      </CardContent>
    </Card>
  )
}

const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "–")

function Body({ m }: { m: MetricsSummary }) {
  const navigate = useNavigate()
  const flow = STAGES.filter((s) => s !== "SELESAI")
  const docsTotal = Object.values(m.docs).reduce((a, b) => a + b, 0)
  const unresolved = RESOLUTIONS_UNRESOLVED.reduce((a, r) => a + (m.closed_by_resolution[r] ?? 0), 0)
  const solved = m.closed_by_resolution.solved ?? 0

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Kasus" value={m.total} sub={`${m.open} berjalan · ${solved} terselesaikan · ${unresolved} tanpa solusi`} />
        <Kpi label="Median waktu selesai" value={fmtDuration(m.median_resolution_s)}
          sub={`hanya kasus terselesaikan · sampai terbukti: ${fmtDuration(m.median_time_to_proven_s)}`} />
        <Kpi label="Hipotesis #1 terbukti" value={pct(m.first_hypothesis_proven, m.resolved_with_root_cause)}
          sub={`${m.first_hypothesis_proven} dari ${m.resolved_with_root_cause} kasus berakar masalah · rata-rata ${m.avg_hypotheses ?? "–"} hipotesis`} />
        <Kpi label="Dokumen disetujui" value={m.doc_approval_pct === null ? "–" : `${m.doc_approval_pct}%`}
          sub={`${m.docs.approved} disetujui · ${m.docs.rejected} ditolak · ${m.docs.in_review} direview`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Median waktu per tahap</CardTitle>
            <CardDescription>Lama kasus berada di tiap tahap (semua kunjungan dijumlah).</CardDescription>
          </CardHeader>
          <CardContent>
            <BarList items={flow.map((s) => ({ key: s, label: STAGE_LABEL[s], value: m.median_stage_s[s] ?? null, display: fmtDuration(m.median_stage_s[s]) }))} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Kasus berjalan per tahap</CardTitle>
            <CardDescription>Posisi {m.open} kasus yang belum selesai saat ini.</CardDescription>
          </CardHeader>
          <CardContent>
            <BarList empty="Tidak ada kasus berjalan" items={flow.map((s) => ({ key: s, label: STAGE_LABEL[s], value: m.open_by_stage[s] ?? 0, display: `${m.open_by_stage[s] ?? 0} kasus` }))} />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi label="Ditutup tanpa solusi" value={unresolved}
          sub={RESOLUTIONS_UNRESOLVED.filter((r) => m.closed_by_resolution[r]).map((r) => `${m.closed_by_resolution[r]} ${RESOLUTION_SHORT[r].toLowerCase()}`).join(" · ") || "tidak ada"} />
        <Kpi label="Kasus dengan mundur tahap" value={pct(m.cases_with_backtrack, m.total)} sub={`${m.backtracks} kali mundur`} />
        <Kpi label="Panggilan AI" value={m.ai_attempts} sub={`${m.ai_invalid_attempts} output tidak valid (di-retry)`} />
        <Kpi label="AI gagal final" value={m.ai_failures} sub="state kasus tidak berubah" />
        <Kpi label="Dokumen" value={docsTotal} sub={Object.entries(m.docs).filter(([, n]) => n).map(([k, n]) => `${n} ${DOC_STATUS_LABEL[k as keyof typeof m.docs].toLowerCase()}`).join(" · ") || "belum ada"} />
      </div>

      <Card className="gap-0 overflow-hidden p-0">
        <CardHeader className="border-b py-4">
          <CardTitle className="text-base">Per kasus</CardTitle>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead className="pl-4">Kasus</TableHead>
              <TableHead>Tahap</TableHead>
              <TableHead className="text-right">Durasi</TableHead>
              <TableHead className="text-right">Sampai terbukti</TableHead>
              <TableHead className="text-right">Hipotesis</TableHead>
              <TableHead className="text-right">Uji</TableHead>
              <TableHead className="text-right">Mundur</TableHead>
              <TableHead className="text-right">AI gagal</TableHead>
              <TableHead>Dokumen</TableHead>
              <TableHead className="w-10 pr-4"><span className="sr-only">Unduh</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {m.per_case.map((c) => (
              <TableRow key={c.case_id} className="cursor-pointer" onClick={() => navigate(`/cases/${c.case_id}`)}>
                <TableCell className="max-w-72 pl-4">
                  <Link to={`/cases/${c.case_id}`} className="block truncate font-medium hover:underline"><span className="font-mono text-xs font-normal text-muted-foreground">{caseCode(c.case_id)}</span> {c.title}</Link>
                </TableCell>
                <TableCell>
                  {c.resolution && c.resolution !== "solved"
                    ? <CaseStatusBadge status="closed" resolution={c.resolution} /> : <StageBadge stage={c.stage} />}
                </TableCell>
                <TableCell className="text-right tabular">{fmtDuration(c.duration_s)}</TableCell>
                <TableCell className="text-right tabular">{fmtDuration(c.time_to_proven_s)}</TableCell>
                <TableCell className="text-right tabular">{c.hypotheses}{c.hypotheses_rejected ? <span className="text-muted-foreground"> ({c.hypotheses_rejected} ditolak)</span> : null}</TableCell>
                <TableCell className="text-right tabular">{c.tests_done}/{c.tests}</TableCell>
                <TableCell className="text-right tabular">{c.backtracks || <span className="text-muted-foreground">0</span>}</TableCell>
                <TableCell className="text-right tabular">{c.ai_failures || <span className="text-muted-foreground">0</span>}</TableCell>
                <TableCell className="text-sm">{c.doc_status ? DOC_STATUS_LABEL[c.doc_status] : <span className="text-muted-foreground">–</span>}</TableCell>
                <TableCell className="pr-4">
                  <Button variant="ghost" size="icon" className="size-7" asChild onClick={(e) => e.stopPropagation()}>
                    <a href={api.exportUrl(c.case_id)} aria-label={`Unduh JSON kasus ${c.case_id}`}><Download /></a>
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  )
}

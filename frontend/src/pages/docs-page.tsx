import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { FileCheck2 } from "lucide-react"
import { Link, useNavigate, useSearchParams } from "react-router"

import { DocStatusBadge } from "@/components/app/badges"
import { PageBody, PageHeader } from "@/components/app/page-header"
import { EmptyState, ErrorState } from "@/components/app/states"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { api } from "@/lib/api"
import { caseCode, DOC_STATUS_LABEL, fmtDateTime, fmtRelative } from "@/lib/format"
import type { DocStatus } from "@/lib/types"

const ORDER: ("all" | DocStatus)[] = ["all", "in_review", "draft", "approved", "rejected"]

export function DocsPage() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const status = params.get("status") ?? "all"
  const q = useQuery({ queryKey: ["docs", status], queryFn: () => api.docs(status), placeholderData: keepPreviousData })

  return (
    <>
      <PageHeader crumbs={[{ label: "Review Dokumen" }]} />
      <PageBody>
        <div className="mb-5">
          <h1 className="text-2xl font-semibold tracking-tight">Review dokumen</h1>
          <p className="text-sm text-muted-foreground">
            Artikel knowledge base dari kasus yang selesai. Hanya yang disetujui yang diekspor ke <code className="rounded bg-muted px-1">kb/</code>.
          </p>
        </div>
        <Tabs value={status} onValueChange={(v) => setParams(v === "all" ? {} : { status: v }, { replace: true })} className="mb-3">
          <TabsList>
            {ORDER.map((s) => (
              <TabsTrigger key={s} value={s}>
                {s === "all" ? "Semua" : DOC_STATUS_LABEL[s]}
                {q.data && <span className="ml-1 rounded-full bg-muted-foreground/10 px-1.5 text-xs tabular text-muted-foreground">{q.data.counts[s]}</span>}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        {q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
          : q.isPending ? <Card className="p-3"><Skeleton className="h-10" /><Skeleton className="h-10" /></Card>
          : q.data.items.length === 0 ? (
            <EmptyState icon={FileCheck2} title={status === "all" ? "Belum ada dokumen" : `Tidak ada dokumen berstatus ${DOC_STATUS_LABEL[status as DocStatus].toLowerCase()}`}>
              Draf dibuat dari halaman kasus setelah tahap Verifikasi berhasil.
            </EmptyState>
          ) : (
            <Card className="gap-0 overflow-hidden p-0">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead className="pl-4">Judul artikel</TableHead>
                    <TableHead className="w-28">Status</TableHead>
                    <TableHead className="w-36">Reviewer</TableHead>
                    <TableHead className="w-36">Diperbarui</TableHead>
                    <TableHead className="w-64 pr-4">File</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {q.data.items.map((d) => (
                    <TableRow key={d.id} tabIndex={0} className="cursor-pointer" onClick={() => navigate(`/docs/${d.id}`)}
                      onKeyDown={(e) => e.key === "Enter" && navigate(`/docs/${d.id}`)}>
                      <TableCell className="max-w-0 pl-4">
                        <div className="truncate font-medium">{d.title}</div>
                        <Link to={`/cases/${d.case_id}`} onClick={(e) => e.stopPropagation()} className="text-xs text-muted-foreground hover:text-primary hover:underline">
                          {caseCode(d.case_id)}
                        </Link>
                      </TableCell>
                      <TableCell><DocStatusBadge status={d.status} /></TableCell>
                      <TableCell className="text-sm">{d.reviewer_name ?? <span className="text-muted-foreground">–</span>}</TableCell>
                      <TableCell className="text-sm text-muted-foreground" title={fmtDateTime(d.updated_at)}>{fmtRelative(d.updated_at)}</TableCell>
                      <TableCell className="pr-4">
                        {d.exported_path ? <code className="truncate rounded bg-muted px-1.5 py-0.5 text-xs">kb/{d.exported_path}</code> : <span className="text-muted-foreground">–</span>}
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

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { describe, expect, it, vi } from "vitest"

import { CaseStatusBadge } from "@/components/app/badges"
import { SimilarCases } from "@/components/case/board/similar-cases"
import { CloseCaseDialog } from "@/components/case/close-dialog"
import { api } from "@/lib/api"
import { similarKey } from "@/lib/similar"
import type { CaseDetail, SimilarCase } from "@/lib/types"

const c = {
  id: 7, code: "KS-0007", title: "Printer offline", status: "open", stage: "DATA", close_reason: null,
  field_groups: [{ stage: "DATA", label: "Data", required_total: 5, required_done: 1, fields: [
    { key: "symptom", status: "filled", value: "Printer offline tiap pagi" },
    { key: "scope_affected", status: "filled", value: "rahasia tidak dipakai" },
  ] }],
} as unknown as CaseDetail

function wrap(ui: React.ReactNode, setup?: (qc: QueryClient) => void) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  qc.setQueryData(["options"], { departments: [], resolutions: [
    { value: "duplicate", label: "Duplikat" }, { value: "self_resolved", label: "Hilang sendiri" }] })
  setup?.(qc)
  return render(<QueryClientProvider client={qc}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>)
}

describe("CloseCaseDialog", () => {
  it("keterangan wajib; mengirim resolusi pilihan", async () => {
    const onClose = vi.fn().mockResolvedValue(true)
    const onOpenChange = vi.fn()
    wrap(<CloseCaseDialog open onOpenChange={onOpenChange} c={c} onClose={onClose} busy={false} />)
    const submit = screen.getByRole("button", { name: /Tutup kasus/ })
    expect(submit).toBeDisabled()
    fireEvent.click(screen.getByLabelText(/Hilang sendiri/))
    fireEvent.change(screen.getByLabelText(/Keterangan/), { target: { value: "  Normal setelah restart " } })
    fireEvent.click(submit)
    await waitFor(() => expect(onClose).toHaveBeenCalledWith("self_resolved", "Normal setelah restart"))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })
})

describe("CaseStatusBadge", () => {
  it("kasus tertutup tanpa solusi menampilkan resolusi", () => {
    render(<><CaseStatusBadge status="closed" resolution="duplicate" /><CaseStatusBadge status="closed" resolution="solved" /></>)
    expect(screen.getByText("Duplikat")).toBeInTheDocument()
    expect(screen.getByText("Selesai")).toBeInTheDocument()
  })
})

describe("SimilarCases", () => {
  it("kunci query hanya memakai judul + field pencarian", () => {
    expect(similarKey(c)).toContain("Printer offline tiap pagi")
    expect(similarKey(c)).not.toContain("rahasia")
  })

  it("menampilkan kartu kasus serupa dengan akar masalah dan link KB", async () => {
    const hit: SimilarCase = { id: 2, code: "KS-0002", title: "Printer jaringan offline", resolution: "solved",
      closed_at: null, matched: ["printer", "offline"], root_cause: "IP printer berubah karena DHCP",
      solution: "Set IP statis", note: null, doc_id: 5 }
    vi.spyOn(api, "similar").mockResolvedValue([hit])
    wrap(<SimilarCases c={c} />)
    expect(await screen.findByText("IP printer berubah karena DHCP")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: /Artikel KB/ })).toHaveAttribute("href", "/docs/5")
    expect(screen.getByRole("link", { name: "KS-0002" })).toHaveAttribute("href", "/cases/2")
  })

  it("state kosong", async () => {
    vi.spyOn(api, "similar").mockResolvedValue([])
    wrap(<SimilarCases c={c} />)
    expect(await screen.findByText(/Belum ada kasus serupa/)).toBeInTheDocument()
  })
})

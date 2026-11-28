import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { CaseInfoForm } from "@/components/app/case-info-form"
import { EMPTY_CASE_INFO, toCaseInfo } from "@/lib/case-info"
import { PriorityBadge } from "@/components/app/badges"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import type { CaseSummary } from "@/lib/types"

function renderForm(onSubmit = vi.fn(), collapseExtra = false) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  qc.setQueryData(["options"], { departments: ["Keuangan", "HRD"] })
  render(
    <QueryClientProvider client={qc}>
      <Dialog open><DialogContent aria-describedby={undefined}><DialogTitle>t</DialogTitle>
        <CaseInfoForm defaultValues={EMPTY_CASE_INFO} onSubmit={onSubmit} onCancel={vi.fn()} submitLabel="Simpan"
          pending={false} collapseExtra={collapseExtra} />
      </DialogContent></Dialog>
    </QueryClientProvider>,
  )
  return onSubmit
}

describe("CaseInfoForm", () => {
  it("judul pendek ditolak, judul valid dikirim dengan default prioritas sedang", async () => {
    const onSubmit = renderForm()
    fireEvent.change(screen.getByLabelText("Judul masalah"), { target: { value: "abc" } })
    fireEvent.click(screen.getByRole("button", { name: /Simpan/ }))
    expect(await screen.findByText("Minimal 5 karakter")).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText("Judul masalah"), { target: { value: "Printer offline" } })
    fireEvent.change(screen.getByLabelText("PC / hostname"), { target: { value: "KEU-PC07" } })
    fireEvent.click(screen.getByRole("button", { name: /Simpan/ }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ title: "Printer offline", hostname: "KEU-PC07", priority: "medium", department: "" })
  })

  it("detail tambahan terlipat di form kasus baru", () => {
    renderForm(vi.fn(), true)
    expect(screen.queryByLabelText("PC / hostname")).not.toBeInTheDocument()
    fireEvent.click(screen.getByText(/Detail tambahan/))
    expect(screen.getByLabelText("PC / hostname")).toBeInTheDocument()
  })

  it("toCaseInfo mengubah null jadi string kosong; badge prioritas berlabel Indonesia", () => {
    const info = toCaseInfo({ title: "X", ticket_no: null, reporter_name: null, reporter_contact: null, hostname: "PC1",
      department: null, priority: "critical" } as CaseSummary)
    expect(info).toMatchObject({ ticket_no: "", hostname: "PC1", department: "", priority: "critical" })
    render(<PriorityBadge priority="critical" />)
    expect(screen.getByText("Kritis")).toBeInTheDocument()
  })
})

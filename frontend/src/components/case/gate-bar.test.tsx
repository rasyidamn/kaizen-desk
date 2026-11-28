import { fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { describe, expect, it, vi } from "vitest"

import { GateBar } from "@/components/case/gate-bar"
import { TooltipProvider } from "@/components/ui/tooltip"
import type { CaseDetail } from "@/lib/types"

const base = {
  stage: "DATA", stages: [
    { key: "DATA", label: "Data", state: "active", visits: 1 }, { key: "HIPOTESIS", label: "Hipotesis", state: "pending", visits: 0 },
  ],
  capabilities: { editable: true, can_edit_hyps: false, is_uji: false, ai_enabled: true, can_generate_doc: false, can_close: true, can_reopen: false },
  suggest_advance: false, doc: null,
} as unknown as CaseDetail

function renderGate(c: Partial<CaseDetail>) {
  render(<MemoryRouter><TooltipProvider><GateBar c={{ ...base, ...c }} onAdvance={vi.fn()} onGenerateDoc={vi.fn()} busy={null} /></TooltipProvider></MemoryRouter>)
  return screen.getByRole("button", { name: /Lanjut ke Hipotesis/ })
}

describe("GateBar", () => {
  it("Lanjut nonaktif dan syarat ditampilkan bila gerbang belum terpenuhi", () => {
    const btn = renderGate({ gate: { ok: false, unmet: ["Field 'Gejala' belum terpenuhi"] } })
    expect(btn).toBeDisabled()
    expect(screen.queryByText("Field 'Gejala' belum terpenuhi")).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: /1 syarat belum terpenuhi/ }))
    expect(screen.getByText("Field 'Gejala' belum terpenuhi")).toBeInTheDocument()
  })

  it("Lanjut aktif bila terpenuhi; saran AI hanya teks", () => {
    const btn = renderGate({ gate: { ok: true, unmet: [] }, suggest_advance: true })
    expect(btn).toBeEnabled()
    expect(screen.getByText(/keputusan tetap di Anda/)).toBeInTheDocument()
  })
})

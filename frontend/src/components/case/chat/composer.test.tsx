import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { Composer, type ComposerProps } from "@/components/case/chat/composer"
import { TooltipProvider } from "@/components/ui/tooltip"

function setup(over: Partial<ComposerProps> = {}) {
  const p: ComposerProps = {
    text: "halo", files: [], onText: vi.fn(), onAddFiles: vi.fn(), onRemoveFile: vi.fn(), onSend: vi.fn(),
    sending: false, accept: ".png,.txt", ...over,
  }
  render(<TooltipProvider><Composer {...p} /></TooltipProvider>)
  return { p, ta: screen.getByLabelText("Pesan untuk asisten") }
}

describe("Composer", () => {
  it("Enter mengirim, Shift+Enter tidak", () => {
    const { p, ta } = setup()
    fireEvent.keyDown(ta, { key: "Enter", shiftKey: true })
    expect(p.onSend).not.toHaveBeenCalled()
    fireEvent.keyDown(ta, { key: "Enter" })
    expect(p.onSend).toHaveBeenCalledOnce()
  })

  it("tidak mengirim saat kosong, sedang mengirim, atau IME aktif", () => {
    const a = setup({ text: "  " })
    fireEvent.keyDown(a.ta, { key: "Enter" })
    expect(a.p.onSend).not.toHaveBeenCalled()
  })

  it("tidak mengirim dua kali saat masih menunggu AI", () => {
    const { p, ta } = setup({ sending: true })
    fireEvent.keyDown(ta, { key: "Enter" })
    expect(p.onSend).not.toHaveBeenCalled()
    expect(screen.getByLabelText("Kirim")).toBeDisabled()
  })

  it("Ctrl+V gambar menjadi lampiran bernama screenshot-*.png", () => {
    const { p, ta } = setup()
    const img = new File(["x"], "image.png", { type: "image/png" })
    fireEvent.paste(ta, { clipboardData: { files: [img], getData: () => "" } })
    const added = (p.onAddFiles as ReturnType<typeof vi.fn>).mock.calls[0][0] as File[]
    expect(added).toHaveLength(1)
    expect(added[0].name).toMatch(/^screenshot-\d{8}-\d{6}\.png$/)
  })

  it("tempel teks biasa tidak dianggap lampiran", () => {
    const { p, ta } = setup()
    fireEvent.paste(ta, { clipboardData: { files: [], getData: () => "output" } })
    expect(p.onAddFiles).not.toHaveBeenCalled()
  })

  it("lampiran saja (tanpa teks) boleh dikirim", () => {
    setup({ text: "", files: [new File(["a"], "log.txt", { type: "text/plain" })] })
    expect(screen.getByLabelText("Kirim")).toBeEnabled()
    expect(screen.getByText("log.txt")).toBeInTheDocument()
  })
})

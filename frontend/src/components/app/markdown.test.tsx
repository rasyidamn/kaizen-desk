import { render } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { Markdown } from "@/components/app/markdown"

describe("Markdown aman", () => {
  it("HTML mentah tidak dirender", () => {
    const { container } = render(<Markdown>{'halo <script>alert(1)</script> <img src=x onerror="alert(1)"> <b>tebal</b>'}</Markdown>)
    expect(container.querySelector("script")).toBeNull()
    expect(container.querySelector("img")).toBeNull()
    expect(container.querySelector("b")).toBeNull()
  })

  it("link javascript: dibuang, link http dibuka di tab baru", () => {
    const { container } = render(<Markdown>{"[a](javascript:alert(1)) [b](https://learn.microsoft.com)"}</Markdown>)
    const links = Array.from(container.querySelectorAll("a"))
    expect(links.some((a) => (a.getAttribute("href") ?? "").startsWith("javascript"))).toBe(false)
    const ok = links.find((a) => a.textContent === "b")!
    expect(ok.getAttribute("target")).toBe("_blank")
    expect(ok.getAttribute("rel")).toContain("noopener")
  })

  it("blok kode punya tombol salin", () => {
    const { getByLabelText } = render(<Markdown>{"```\nicacls C:\\ProgramData\\AkunPro\n```"}</Markdown>)
    expect(getByLabelText("Salin")).toBeInTheDocument()
  })
})

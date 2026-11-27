import { afterEach, describe, expect, it, vi } from "vitest"

import { api, ApiError } from "@/lib/api"

function mockFetch(status: number, body: unknown) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })))
}

afterEach(() => vi.unstubAllGlobals())

describe("api", () => {
  it("meneruskan detail dan unmet dari gerbang tahap (409)", async () => {
    mockFetch(409, { detail: "Syarat tahap ini belum terpenuhi", unmet: ["Field wajib: Gejala"] })
    const err = await api.advance(1).catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(409)
    expect(err.message).toBe("Syarat tahap ini belum terpenuhi")
    expect(err.unmet).toEqual(["Field wajib: Gejala"])
  })

  it("merangkum error validasi FastAPI (422)", async () => {
    mockFetch(422, { detail: [{ msg: "Input should be 'up' or 'down'" }] })
    await expect(api.moveHypothesis(1, 2, "up")).rejects.toThrow("Input should be 'up' or 'down'")
  })

  it("memberi pesan jelas saat server tidak bisa dihubungi", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch") }))
    await expect(api.nav()).rejects.toThrow("Tidak bisa menghubungi server")
  })

  it("mengirim pesan sebagai multipart dengan semua file", async () => {
    const f = vi.fn(async (..._args: unknown[]) => new Response(JSON.stringify({ case: {}, notice: null, ai_error: null })))
    vi.stubGlobal("fetch", f)
    await api.sendMessage(3, "halo", [new File(["a"], "a.txt"), new File(["b"], "b.png")])
    const [url, init] = f.mock.calls[0] as [string, RequestInit]
    expect(url).toBe("/api/cases/3/messages")
    const fd = init.body as FormData
    expect(fd.get("text")).toBe("halo")
    expect((fd.getAll("files") as File[]).map((x) => x.name)).toEqual(["a.txt", "b.png"])
  })
})

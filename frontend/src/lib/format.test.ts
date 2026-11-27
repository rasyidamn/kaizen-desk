import { describe, expect, it } from "vitest"

import { fmtBytes, fmtDuration, parseTs } from "@/lib/format"

describe("format", () => {
  it("durasi", () => {
    expect(fmtDuration(null)).toBe("–")
    expect(fmtDuration(20)).toBe("< 1 m")
    expect(fmtDuration(125 * 60)).toBe("2 j 5 m")
    expect(fmtDuration(26 * 3600)).toBe("1 h 2 j")
  })
  it("timestamp tanpa zona dianggap UTC", () => {
    expect(parseTs("2026-11-27T01:00:00").toISOString()).toBe("2026-11-27T01:00:00.000Z")
    expect(parseTs("2026-11-27T08:00:00+07:00").toISOString()).toBe("2026-11-27T01:00:00.000Z")
  })
  it("ukuran file", () => {
    expect(fmtBytes(500)).toBe("500 B")
    expect(fmtBytes(2048)).toBe("2.0 KB")
  })
})

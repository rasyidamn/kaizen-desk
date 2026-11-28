import { describe, expect, it } from "vitest"

import { DEFAULT_SORT, isDefaultSort, nextSort, parseSort } from "@/lib/case-sort"

describe("case-sort", () => {
  it("parse dengan default dan nilai ngawur", () => {
    expect(parseSort(null, null)).toEqual(DEFAULT_SORT)
    expect(parseSort("id", null)).toEqual({ key: "id", dir: "asc" })
    expect(parseSort("id", "desc")).toEqual({ key: "id", dir: "desc" })
    expect(parseSort("ngawur", "x")).toEqual(DEFAULT_SORT)
    expect(parseSort("priority", null)).toEqual({ key: "priority", dir: "desc" })
  })
  it("klik header", () => {
    expect(nextSort(DEFAULT_SORT, "id")).toEqual({ key: "id", dir: "asc" })
    expect(nextSort({ key: "id", dir: "asc" }, "id")).toEqual({ key: "id", dir: "desc" })
    expect(nextSort({ key: "id", dir: "desc" }, "activity")).toEqual(DEFAULT_SORT)
    expect(isDefaultSort(nextSort(nextSort(DEFAULT_SORT, "activity"), "activity"))).toBe(true)
  })
})

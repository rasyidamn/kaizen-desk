import type {
  CaseDetail, CaseInfo, CaseList, CaseResponse, DocList, DocView, MetricsSummary, NavCounts, Options, SimilarCase,
} from "@/lib/types"

/** Error dari server: `detail` siap ditampilkan; `unmet` = syarat tahap yang belum terpenuhi (HTTP 409). */
export class ApiError extends Error {
  status: number
  unmet: string[]
  constructor(status: number, detail: string, unmet: string[] = []) {
    super(detail)
    this.status = status
    this.unmet = unmet
  }
}

function detailText(detail: unknown): string {
  if (typeof detail === "string") return detail
  if (Array.isArray(detail)) {
    // validasi FastAPI (422)
    return detail.map((d) => (d && typeof d === "object" && "msg" in d ? String(d.msg) : String(d))).join("; ")
  }
  return "Terjadi kesalahan"
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, headers: { Accept: "application/json" } }
  if (body instanceof FormData) init.body = body
  else if (body !== undefined) {
    init.body = JSON.stringify(body)
    init.headers = { ...init.headers, "Content-Type": "application/json" }
  }
  let res: Response
  try {
    res = await fetch(url, init)
  } catch {
    throw new ApiError(0, "Tidak bisa menghubungi server. Pastikan `tc serve` berjalan.")
  }
  const text = await res.text()
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }
  if (!res.ok) {
    const d = (data ?? {}) as { detail?: unknown; unmet?: string[] }
    throw new ApiError(res.status, d.detail !== undefined ? detailText(d.detail) : `HTTP ${res.status}`, d.unmet ?? [])
  }
  return data as T
}

const enc = encodeURIComponent

export const api = {
  nav: () => request<NavCounts>("GET", "/api/nav"),

  cases: (p: { q?: string; status?: string; stage?: string; department?: string; sort?: string; dir?: string }) => {
    const qs = new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][])
    return request<CaseList>("GET", `/api/cases?${qs}`)
  },
  createCase: (info: CaseInfo) => request<CaseResponse>("POST", "/api/cases", info),
  updateCase: (id: number, info: CaseInfo) => request<CaseResponse>("PATCH", `/api/cases/${id}`, info),
  options: () => request<Options>("GET", "/api/options"),
  case: (id: number) => request<CaseDetail>("GET", `/api/cases/${id}`),
  exportUrl: (id: number) => `/api/cases/${id}/export`,
  attachmentUrl: (id: number) => `/attachments/${id}`,

  sendMessage: (id: number, text: string, files: File[]) => {
    const fd = new FormData()
    fd.append("text", text)
    files.forEach((f) => fd.append("files", f, f.name))
    return request<CaseResponse>("POST", `/api/cases/${id}/messages`, fd)
  },
  retry: (id: number, mid: number) => request<CaseResponse>("POST", `/api/cases/${id}/messages/${mid}/retry`),

  setField: (id: number, key: string, value: string) => request<CaseResponse>("PUT", `/api/cases/${id}/fields/${enc(key)}`, { value }),
  markField: (id: number, key: string, status: "unknown" | "not_relevant", reason: string) =>
    request<CaseResponse>("POST", `/api/cases/${id}/fields/${enc(key)}/mark`, { status, reason }),
  clearField: (id: number, key: string) => request<CaseResponse>("DELETE", `/api/cases/${id}/fields/${enc(key)}`),

  addHypothesis: (id: number, statement: string, rationale: string) =>
    request<CaseResponse>("POST", `/api/cases/${id}/hypotheses`, { statement, rationale }),
  editHypothesis: (id: number, hid: number, statement: string, rationale: string) =>
    request<CaseResponse>("PATCH", `/api/cases/${id}/hypotheses/${hid}`, { statement, rationale }),
  deleteHypothesis: (id: number, hid: number) => request<CaseResponse>("DELETE", `/api/cases/${id}/hypotheses/${hid}`),
  moveHypothesis: (id: number, hid: number, direction: "up" | "down") =>
    request<CaseResponse>("POST", `/api/cases/${id}/hypotheses/${hid}/move`, { direction }),
  setHypothesisStatus: (id: number, hid: number, status: string, evidence_note: string) =>
    request<CaseResponse>("POST", `/api/cases/${id}/hypotheses/${hid}/status`, { status, evidence_note }),

  addTest: (id: number, hid: number, step: string, expected_result: string) =>
    request<CaseResponse>("POST", `/api/cases/${id}/hypotheses/${hid}/tests`, { step, expected_result }),
  recordResult: (id: number, tid: number, actual_output: string, outcome: string, file: File | null) => {
    const fd = new FormData()
    fd.append("actual_output", actual_output)
    fd.append("outcome", outcome)
    if (file) fd.append("file", file, file.name)
    return request<CaseResponse>("POST", `/api/cases/${id}/tests/${tid}/result`, fd)
  },

  advance: (id: number) => request<CaseResponse>("POST", `/api/cases/${id}/advance`),
  closeCase: (id: number, resolution: string, reason: string) =>
    request<CaseResponse>("POST", `/api/cases/${id}/close`, { resolution, reason }),
  reopenCase: (id: number, reason: string) => request<CaseResponse>("POST", `/api/cases/${id}/reopen`, { reason }),
  similar: (id: number) => request<SimilarCase[]>("GET", `/api/cases/${id}/similar`),
  revert: (id: number, to_stage: string, reason: string) =>
    request<CaseResponse>("POST", `/api/cases/${id}/revert`, { to_stage, reason }),

  generateDoc: (id: number) => request<CaseResponse>("POST", `/api/cases/${id}/doc`),
  docs: (status: string) => request<DocList>("GET", `/api/docs?status=${enc(status)}`),
  doc: (id: number) => request<DocView>("GET", `/api/docs/${id}`),
  saveDoc: (id: number, sections: Record<string, string>) => request<DocView>("PUT", `/api/docs/${id}`, { sections }),
  docAction: (id: number, action: "submit" | "approve" | "revision" | "reject",
              body: { reviewer_name?: string; reason?: string; sections?: Record<string, string> }) =>
    request<DocView>("POST", `/api/docs/${id}/${action}`, body),

  metrics: (days: string) => request<MetricsSummary>("GET", `/api/metrics${days ? `?days=${days}` : ""}`),
}

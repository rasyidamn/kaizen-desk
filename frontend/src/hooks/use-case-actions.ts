import { useQueryClient } from "@tanstack/react-query"
import { useCallback, useState } from "react"
import { toast } from "sonner"

import { ApiError } from "@/lib/api"
import type { CaseResponse } from "@/lib/types"

interface ActOpts { success?: string; quiet?: boolean; aiErrorToast?: boolean }

export function showError(e: unknown) {
  if (e instanceof ApiError && e.unmet.length) {
    toast.error(e.message, { description: e.unmet.map((u) => `• ${u}`).join("\n"), duration: 8000 })
  } else toast.error(e instanceof Error ? e.message : String(e), { duration: 6000 })
}

/**
 * Menjalankan aksi kasus. Respons server (papan terbaru) langsung menggantikan cache.
 * `busy` = kunci aksi yang sedang berjalan, untuk spinner/disable per tombol.
 */
export function useCaseActions(caseId: number) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState<string | null>(null)

  /** Terapkan respons server ke cache + notifikasi. */
  const apply = useCallback((res: CaseResponse, opts?: ActOpts) => {
    qc.setQueryData(["case", caseId], res.case)
    qc.invalidateQueries({ queryKey: ["cases"] })
    qc.invalidateQueries({ queryKey: ["nav"] })
    if (res.ai_error && opts?.aiErrorToast !== false) toast.warning("AI gagal memproses", { description: res.ai_error, duration: 8000 })
    const msg = opts?.success ?? res.notice
    if (msg && !opts?.quiet) toast.success(msg)
  }, [qc, caseId])

  const act = useCallback(async (key: string, fn: () => Promise<CaseResponse>, opts?: ActOpts) => {
    setBusy(key)
    try {
      const res = await fn()
      apply(res, opts)
      return res
    } catch (e) {
      showError(e)
      return null
    } finally {
      setBusy(null)
    }
  }, [apply])

  return { act, apply, busy }
}

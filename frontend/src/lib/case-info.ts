import { z } from "zod"

import type { CaseInfo, CaseSummary } from "@/lib/types"

// Batas panjang sama dengan app/domain/board.py:INFO_FIELDS.
export const caseInfoSchema = z.object({
  title: z.string().trim().min(5, "Minimal 5 karakter").max(200, "Maksimal 200 karakter"),
  ticket_no: z.string().trim().max(50, "Maksimal 50 karakter"),
  reporter_name: z.string().trim().max(100, "Maksimal 100 karakter"),
  reporter_contact: z.string().trim().max(100, "Maksimal 100 karakter"),
  hostname: z.string().trim().max(64, "Maksimal 64 karakter"),
  department: z.string(),
  priority: z.enum(["low", "medium", "high", "critical"]),
})

export const EMPTY_CASE_INFO: CaseInfo = {
  title: "", ticket_no: "", reporter_name: "", reporter_contact: "", hostname: "", department: "", priority: "medium",
}

export function toCaseInfo(c: CaseSummary): CaseInfo {
  return {
    title: c.title, ticket_no: c.ticket_no ?? "", reporter_name: c.reporter_name ?? "",
    reporter_contact: c.reporter_contact ?? "", hostname: c.hostname ?? "", department: c.department ?? "",
    priority: c.priority,
  }
}

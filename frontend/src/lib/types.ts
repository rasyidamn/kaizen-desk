// Cermin dari app/api/schemas.py. Ubah keduanya bersamaan.

export type StageKey = "DATA" | "HIPOTESIS" | "UJI" | "SOLUSI" | "VERIFIKASI" | "DOKUMENTASI" | "SELESAI"
export type CaseStatus = "open" | "closed"
export type CasePriority = "low" | "medium" | "high" | "critical"
export type CaseResolution = "solved" | "duplicate" | "self_resolved" | "invalid" | "cancelled"
export type FieldStatus = "empty" | "filled" | "unknown" | "not_relevant"
export type HypStatus = "open" | "testing" | "rejected" | "proven"
export type Outcome = "pending" | "supports" | "refutes" | "inconclusive"
export type DocStatus = "draft" | "in_review" | "approved" | "rejected"
export type Actor = "it" | "ai" | "system"

export interface StageView { key: StageKey; label: string; state: "done" | "active" | "pending" | "skipped"; visits: number }
export interface GateView { ok: boolean; unmet: string[] }

export interface FieldView {
  key: string; label: string; description: string; required: boolean; choices: string[] | null
  ai_writable: boolean; status: FieldStatus; value: string | null; reason: string | null
  source: Actor | null; satisfied: boolean
}
export interface FieldGroup { stage: StageKey; label: string; fields: FieldView[]; required_total: number; required_done: number }

export interface TestView {
  id: number; step: string; expected_result: string; actual_output: string | null
  attachment_id: number | null; outcome: Outcome; source: Actor; created_at: string
}
export interface HypothesisView {
  id: number; priority: number; statement: string; rationale: string; status: HypStatus
  evidence_note: string | null; source: Actor; tests: TestView[]
}
export interface AttachmentView {
  id: number; message_id: number | null; original_name: string; mime: string; size: number; is_image: boolean; created_at: string
}

export interface ProposedTest { hypothesis_priority: number; step: string; expected_result: string; changes_system: boolean }
export interface TestAssessment { hypothesis_priority: number; assessment: "mendukung" | "membantah" | "tidak_meyakinkan"; reason: string }
export interface SolutionStep { step: string; rollback: string }
export interface AiPayload {
  reply: string
  questions?: string[]
  suggest_advance?: boolean
  proposed_tests?: ProposedTest[]
  test_assessments?: TestAssessment[]
  proposed_steps?: SolutionStep[]
  checklist?: string[]
  [k: string]: unknown
}
export interface MessageView {
  id: number; role: Actor; stage: StageKey; content: string; ai_payload: AiPayload | null
  attachments: AttachmentView[]; created_at: string
}
export interface TimelineView { id: number; ts: string; kind: string; summary: string; actor: Actor }

export interface Capabilities {
  editable: boolean; can_edit_hyps: boolean; is_uji: boolean; ai_enabled: boolean; can_generate_doc: boolean
  can_close: boolean; can_reopen: boolean
}

export interface CaseSummary {
  id: number; code: string; title: string; ticket_no: string | null; stage: StageKey; stage_label: string; stage_index: number
  status: CaseStatus; created_at: string; closed_at: string | null; last_activity: string | null
  reporter_name: string | null; reporter_contact: string | null; hostname: string | null; department: string | null
  resolution: CaseResolution | null
  priority: CasePriority
}
/** Body POST /api/cases dan PATCH /api/cases/{id}. */
export interface CaseInfo {
  title: string; ticket_no: string; reporter_name: string; reporter_contact: string; hostname: string
  department: string; priority: CasePriority
}
export interface Options { departments: string[]; resolutions: { value: CaseResolution; label: string }[] }
export interface SimilarCase {
  id: number; code: string; title: string; resolution: CaseResolution; closed_at: string | null; matched: string[]
  root_cause: string | null; solution: string | null; note: string | null; doc_id: number | null
}
export interface CaseDetail extends CaseSummary {
  stages: StageView[]; gate: GateView; reverts: StageKey[]; close_reason: string | null; suggest_advance: boolean
  retry_message_id: number | null
  field_groups: FieldGroup[]; hypotheses: HypothesisView[]; messages: MessageView[]; attachments: AttachmentView[]
  timeline: TimelineView[]; doc: { id: number; status: DocStatus } | null; capabilities: Capabilities
  max_upload_mb: number; allowed_extensions: string[]
}
export interface CaseResponse { case: CaseDetail; notice: string | null; ai_error: string | null }
export interface CaseList { items: CaseSummary[]; counts: { all: number; open: number; closed: number } }

export interface SectionDef { key: string; label: string; owner: "board" | "ai"; rows: number; required: boolean }
export interface DocView {
  id: number; case_id: number; case_title: string; status: DocStatus; sections: Record<string, string>
  section_defs: SectionDef[]; editable: boolean; reviewer_name: string | null; review_note: string | null
  exported_path: string | null; markdown: string; updated_at: string
}
export interface DocSummary {
  id: number; case_id: number; title: string; status: DocStatus; reviewer_name: string | null
  exported_path: string | null; updated_at: string
}
export interface DocList { items: DocSummary[]; counts: Record<"all" | DocStatus, number> }

export interface CaseMetrics {
  case_id: number; title: string; stage: StageKey; status: CaseStatus; resolution: CaseResolution | null; created_at: string; closed_at: string | null
  duration_s: number | null; time_to_proven_s: number | null; stage_seconds: Partial<Record<StageKey, number>>
  hypotheses: number; hypotheses_rejected: number; proven_priority: number | null; tests: number; tests_done: number
  backtracks: number; messages_it: number; messages_ai: number; attachments: number
  ai_attempts: number; ai_invalid_attempts: number; ai_failures: number; doc_status: DocStatus | null
}
export interface MetricsSummary {
  days: number | null; per_case: CaseMetrics[]; total: number; open: number; closed: number
  open_by_stage: Partial<Record<StageKey, number>>; closed_by_resolution: Record<CaseResolution, number>
  median_resolution_s: number | null
  median_time_to_proven_s: number | null; median_stage_s: Partial<Record<StageKey, number | null>>
  avg_hypotheses: number | null; first_hypothesis_proven: number; resolved_with_root_cause: number
  cases_with_backtrack: number; backtracks: number; ai_attempts: number; ai_invalid_attempts: number
  ai_failures: number; docs: Record<DocStatus, number>; doc_approval_pct: number | null
  stage_labels: Record<StageKey, string>
}
export interface NavCounts { docs_in_review: number; open_cases: number }

import { z } from 'zod';

// ─── Money ────────────────────────────────────────────────────────────────────
/** Money crosses the wire as a decimal string, never a JS number.
 *  0.1 + 0.2 !== 0.3 and claim amounts are not a place to discover that. */
export const Money = z
  .string()
  .regex(/^-?\d{1,12}(\.\d{1,2})?$/, 'invalid amount — use decimal string e.g. "12500.00"');
export type Money = z.infer<typeof Money>;

// ─── Pagination ───────────────────────────────────────────────────────────────
export const PaginationQuery = z.object({
  cursor: z.string().cuid().optional(),
  limit:  z.coerce.number().int().min(1).max(200).default(50),
});
export type PaginationQuery = z.infer<typeof PaginationQuery>;

export const PageInfo = z.object({
  hasNextPage: z.boolean(),
  nextCursor:  z.string().cuid().nullable(),
  total:       z.number().int().optional(),
});
export type PageInfo = z.infer<typeof PageInfo>;

// ─── Common enums (used across multiple schemas) ──────────────────────────────
export const Channel = z.enum(['NHCX', 'PAYER_API', 'PARTNER', 'EMAIL', 'PORTAL_RPA', 'MANUAL']);
export type Channel = z.infer<typeof Channel>;

export const AuthDecision = z.enum(['APPROVED', 'PARTIALLY_APPROVED', 'QUERIED', 'REJECTED', 'WITHDRAWN']);
export type AuthDecision = z.infer<typeof AuthDecision>;

export const SubmissionState = z.enum(['DRAFT', 'VALIDATING', 'READY', 'SUBMITTED', 'ACKNOWLEDGED', 'RESPONDED', 'FAILED']);
export type SubmissionState = z.infer<typeof SubmissionState>;

export const DocumentType = z.enum([
  'DISCHARGE_SUMMARY', 'OPERATIVE_NOTE', 'INVESTIGATION_REPORT', 'IMAGING', 'PRESCRIPTION',
  'PHARMACY_BILL', 'FINAL_BILL', 'ESTIMATE', 'IMPLANT_INVOICE', 'IMPLANT_STICKER',
  'POLICY_DOCUMENT', 'INSURANCE_CARD', 'ID_PROOF', 'CONSENT_FORM', 'PAYER_CORRESPONDENCE',
  'PAYMENT_ADVICE', 'CLINICAL_NOTE', 'PREAUTH_FORM', 'AUTHORISATION_LETTER', 'QUERY_LETTER',
  'INTERIM_BILL', 'SETTLEMENT_LETTER', 'OTHER',
]);
export type DocumentType = z.infer<typeof DocumentType>;

export const TaskPriority = z.enum(['CRITICAL', 'HIGH', 'NORMAL', 'LOW']);
export type TaskPriority = z.infer<typeof TaskPriority>;

export const TaskState = z.enum(['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'BLOCKED', 'DONE', 'CANCELLED']);
export type TaskState = z.infer<typeof TaskState>;

export const SlaState = z.enum(['RUNNING', 'WARNING', 'ESCALATED', 'BREACHED', 'MET', 'CANCELLED']);
export type SlaState = z.infer<typeof SlaState>;

// ─── API error shape ──────────────────────────────────────────────────────────
export const ApiError = z.object({
  code:    z.string(),
  message: z.string(),
  details: z.record(z.unknown()).optional(),
  traceId: z.string().optional(),
});
export type ApiError = z.infer<typeof ApiError>;

import { z } from 'zod';
import { Money, SlaState, PaginationQuery } from './common';

// ─── CaseState ────────────────────────────────────────────────────────────────
/** Every Zod schema exports its inferred type under the same name.
 *  Without this the schema is a value only, and `to: CaseState` in a signature is TS2749. */
export const CaseState = z.enum([
  'INTAKE_RECEIVED', 'REGISTERED', 'ELIGIBILITY_VERIFIED', 'PREAUTH_SUBMITTED', 'PREAUTH_QUERIED',
  'PREAUTH_APPROVED', 'PREAUTH_REJECTED', 'TREATMENT_ONGOING', 'DISCHARGE_AUTH_PENDING',
  'DISCHARGED', 'CLAIM_SUBMITTED', 'CLAIM_QUERIED', 'CLAIM_APPROVED', 'CLAIM_DENIED',
  'APPEAL_PENDING', 'APPEAL_DECIDED', 'ACCEPTED_AS_DENIED', 'PAYMENT_PENDING',
  'PAID', 'RECOVERY_PENDING', 'RECONCILED', 'WRITTEN_OFF', 'CLOSED', 'CANCELLED',
]);
export type CaseState = z.infer<typeof CaseState>;

export const CaseMode = z.enum(['CASHLESS', 'REIMBURSEMENT']);
export type CaseMode = z.infer<typeof CaseMode>;

// ─── Inputs ───────────────────────────────────────────────────────────────────
export const CreateCaseInput = z.object({
  patientId:     z.string().cuid(),
  admissionId:   z.string().cuid().optional(),
  payerId:       z.string().cuid(),
  policyId:      z.string().cuid().optional(),
  memberId:      z.string().cuid().optional(),
  mode:          CaseMode.default('CASHLESS'),
  estimatedAmount: Money.optional(),
  consent: z.object({
    purpose:       z.enum(['CLAIM_PROCESSING']),
    noticeVersion: z.string().min(1),
    capturedVia:   z.enum(['COUNTER_SIGNED', 'SMS_OTP', 'APP', 'KIOSK']),
  }),
});
export type CreateCaseInput = z.infer<typeof CreateCaseInput>;

export const TransitionCaseInput = z.object({
  toState: CaseState,
  reason:  z.string().min(3).max(500),
});
export type TransitionCaseInput = z.infer<typeof TransitionCaseInput>;

// A query string carries one value as a bare string and several as an array.
const oneOrMany = <T extends z.ZodTypeAny>(item: T) =>
  z.preprocess((v) => (v === undefined || Array.isArray(v) ? v : [v]), item.array().optional());

export const ListCasesQuery = PaginationQuery.extend({
  state:    oneOrMany(CaseState),
  payerId:  oneOrMany(z.string().cuid()),
  patientId: z.string().cuid().optional(),
  from:     z.coerce.date().optional(),
  to:       z.coerce.date().optional(),
  search:   z.string().max(100).optional(),
});
export type ListCasesQuery = z.infer<typeof ListCasesQuery>;

// ─── Responses ────────────────────────────────────────────────────────────────
export const PatientRef = z.object({
  id:       z.string(),
  fullName: z.string(),
  uhid:     z.string(),
});
export type PatientRef = z.infer<typeof PatientRef>;

export const PayerRef = z.object({
  id:   z.string(),
  name: z.string(),
  type: z.string(),
});
export type PayerRef = z.infer<typeof PayerRef>;

export const FacilityRef = z.object({
  id:   z.string(),
  name: z.string(),
});
export type FacilityRef = z.infer<typeof FacilityRef>;

export const IntakeKind = z.enum(['PREAUTH', 'CLAIM']);
export type IntakeKind = z.infer<typeof IntakeKind>;

export const CaseSummary = z.object({
  id:             z.string(),
  caseNumber:     z.string(),
  state:          CaseState,
  mode:           CaseMode,
  intakeKind:     IntakeKind.nullable(),
  facility:       FacilityRef,
  patient:        PatientRef,
  payer:          PayerRef,
  estimatedAmount:  Money.nullable(),
  approvedAmount:   Money.nullable(),
  finalBillAmount:  Money.nullable(),
  claimedAmount:    Money.nullable(),
  settledAmount:    Money.nullable(),
  patientLiability: Money.nullable(),
  openedAt:         z.string().datetime(),
  closedAt:         z.string().datetime().nullable(),
  claimRequestedAt: z.string().datetime().nullable(),
  openQueryCount:   z.number().int(),
  slaState:         SlaState.nullable(),
  nextDeadlineAt:   z.string().datetime().nullable(),
});
export type CaseSummary = z.infer<typeof CaseSummary>;

export const CaseEvent = z.object({
  id:           z.string(),
  sequence:     z.number().int(),
  type:         z.string(),
  occurredAt:   z.string().datetime(),
  actorRole:    z.string().nullable(),
  fromState:    CaseState.nullable(),
  toState:      CaseState.nullable(),
  payload:      z.record(z.unknown()),
  reason:       z.string().nullable(),
});
export type CaseEvent = z.infer<typeof CaseEvent>;

export const CaseNote = z.object({
  id:         z.string(),
  authorId:   z.string(),
  body:       z.string(),
  isInternal: z.boolean(),
  createdAt:  z.string().datetime(),
});
export type CaseNote = z.infer<typeof CaseNote>;

// ─── Work queue ─────────────────────────────────────────────────────────────
/**
 * A ranked, filtered "what must I do" list (Foundation Document §6.1), not a
 * dashboard. `bucket`/`totalValue` are computed from case state + time-in-state
 * as a stand-in for real SLA clocks (`PHASE-0-1-BUILD.md` P0-18, deferred) —
 * see CasesService.workQueue.
 */
export const WorkQueueBucket = z.enum(['BREACHING_NOW', 'TODAY', 'FOLLOW_UP']);
export type WorkQueueBucket = z.infer<typeof WorkQueueBucket>;

export const WorkQueueItemGroup = z.object({
  label:      z.string(),
  count:      z.number().int(),
  totalValue: Money,
  caseIds:    z.string().array(),
});
export type WorkQueueItemGroup = z.infer<typeof WorkQueueItemGroup>;

export const WorkQueueGroup = z.object({
  bucket:     WorkQueueBucket,
  totalValue: Money,
  items:      WorkQueueItemGroup.array(),
});
export type WorkQueueGroup = z.infer<typeof WorkQueueGroup>;

export const WorkQueueResponse = z.object({
  groups:      WorkQueueGroup.array(),
  generatedAt: z.string().datetime(),
});
export type WorkQueueResponse = z.infer<typeof WorkQueueResponse>;

export const AddNoteInput = z.object({
  body:       z.string().min(1).max(5000),
  isInternal: z.boolean().default(true),
});
export type AddNoteInput = z.infer<typeof AddNoteInput>;

// ─── Portfolio summary ───────────────────────────────────────────────────────
/**
 * Counts and rupee totals over every case the caller can see — one hospital
 * for a coordinator, every assigned hospital for our own staff. All sums are
 * computed in the database; the client only displays them.
 */
export const CaseStage = z.enum(['RECEIVED', 'PREAUTH_IN_PROGRESS', 'PREAUTH_APPROVED', 'PREAUTH_REJECTED', 'CLAIM_IN_PROGRESS', 'SETTLED', 'CLOSED_UNPAID']);
export type CaseStage = z.infer<typeof CaseStage>;

export const CaseTotals = z.object({
  count:     z.number().int(),
  requested: Money,
  approved:  Money,
  billed:    Money,
  settled:   Money,
});
export type CaseTotals = z.infer<typeof CaseTotals>;

export const PortfolioSummary = z.object({
  totals:        CaseTotals,
  byStage:       z.object({ stage: CaseStage }).merge(CaseTotals).array(),
  byPayer:       z.object({ payerId: z.string(), payerName: z.string() }).merge(CaseTotals).array(),
  byMonth:       z.object({ month: z.string() }).merge(CaseTotals).array(),   // YYYY-MM, oldest first
  openQueries:   z.number().int(),
  actionNeeded:  CaseSummary.array(),
  /** Pre-auth approved, patient presumably admitted, discharge papers not sent yet. */
  awaitingDischarge: CaseSummary.array(),
  generatedAt:   z.string().datetime(),
});
export type PortfolioSummary = z.infer<typeof PortfolioSummary>;

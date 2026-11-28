import { z } from 'zod';
import { Money, AuthDecision, SubmissionState, Channel } from './common';
import { DateOnly } from './patients';

export const ClaimItemInput = z.object({
  billItemId:    z.string().cuid().optional(),
  code:          z.string().optional(),
  description:   z.string().min(1),
  quantity:      z.coerce.number().positive().default(1),
  unitRate:      Money.optional(),
  claimedAmount: Money,
});
export type ClaimItemInput = z.infer<typeof ClaimItemInput>;

export const SubmitClaimInput = z.object({
  caseId:         z.string().cuid(),
  claimedAmount:  Money,
  items:          ClaimItemInput.array().min(1),
  documentIds:    z.string().cuid().array(),
  channel:        Channel.optional(),
  idempotencyKey: z.string().uuid(),
});
export type SubmitClaimInput = z.infer<typeof SubmitClaimInput>;

export const ClaimSummary = z.object({
  id:             z.string(),
  claimNumber:    z.string(),
  payerClaimNo:   z.string().nullable(),
  state:          SubmissionState,
  claimedAmount:  Money,
  approvedAmount: Money.nullable(),
  submissionDeadline: z.string().datetime().nullable(),
  latestDecision: AuthDecision.nullable(),
});
export type ClaimSummary = z.infer<typeof ClaimSummary>;

/**
 * The hospital tells us the patient has been discharged and the discharge
 * papers are uploaded, so we can build the claim. Not a claim submission —
 * that is ours to make to the insurer.
 */
export const ClaimRequestInput = z.object({
  dischargedOn:    DateOnly,
  finalBillAmount: Money,
  note:            z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().max(2000).optional()),
});
export type ClaimRequestInput = z.infer<typeof ClaimRequestInput>;

/** Documents that must be on the case before a claim can be requested. */
export const CLAIM_REQUIRED_DOCUMENTS = ['DISCHARGE_SUMMARY', 'FINAL_BILL'] as const;

// ─── Discharge, claim and payment — the settlement half of a case ────────────

const blank = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const remarks = z.preprocess(blank, z.string().trim().max(2000).optional());
const Decision = z.enum(['APPROVED', 'PARTIALLY_APPROVED', 'REJECTED']);

const decisionRules = <T extends { decision: string; remarks?: string }>(amountKey: keyof T & string) =>
  (r: T, ctx: z.RefinementCtx) => {
    if (r.decision !== 'REJECTED' && !r[amountKey]) {
      ctx.addIssue({ code: 'custom', path: [amountKey], message: 'enter the amount' });
    }
    if (r.decision === 'REJECTED' && !r.remarks) {
      ctx.addIssue({ code: 'custom', path: ['remarks'], message: 'record the reason given' });
    }
  };

/** The insurer's final approval at discharge — what it will pay, and so what the patient must. */
export const RecordFinalAuthorisationInput = z
  .object({ decision: Decision, authorisedAmount: z.preprocess(blank, Money.optional()), remarks })
  .superRefine(decisionRules('authorisedAmount'));
export type RecordFinalAuthorisationInput = z.infer<typeof RecordFinalAuthorisationInput>;

export const FinalAuthorisationView = z.object({
  decision:         AuthDecision,
  authorisedAmount: Money.nullable(),
  patientPayable:   Money.nullable(),
  remarks:          z.string().nullable(),
  receivedAt:       z.string().datetime(),
});
export type FinalAuthorisationView = z.infer<typeof FinalAuthorisationView>;

export const DischargeView = z.object({
  requestedAt:        z.string().datetime().nullable(),
  dischargedOn:       DateOnly.nullable(),
  finalBillAmount:    Money.nullable(),
  /** False for a case with no approved pre-auth: there is nothing for the insurer to finally approve. */
  needsFinalApproval: z.boolean(),
  finalAuthorisation: FinalAuthorisationView.nullable(),
});
export type DischargeView = z.infer<typeof DischargeView>;

export const MarkClaimSubmittedInput = z.object({
  claimedAmount: Money,
  payerClaimNo:  z.preprocess(blank, z.string().trim().max(80).optional()),
});
export type MarkClaimSubmittedInput = z.infer<typeof MarkClaimSubmittedInput>;

export const RecordClaimDecisionInput = z
  .object({ decision: Decision, approvedAmount: z.preprocess(blank, Money.optional()), remarks })
  .superRefine(decisionRules('approvedAmount'));
export type RecordClaimDecisionInput = z.infer<typeof RecordClaimDecisionInput>;

export const ClaimView = z.object({
  id:             z.string(),
  claimNumber:    z.string(),
  payerClaimNo:   z.string().nullable(),
  state:          SubmissionState,
  claimedAmount:  Money,
  approvedAmount: Money.nullable(),
  submittedAt:    z.string().datetime().nullable(),
  decisions: z.object({
    decision:       AuthDecision,
    approvedAmount: Money.nullable(),
    deductedAmount: Money.nullable(),
    remarks:        z.string().nullable(),
    receivedAt:     z.string().datetime(),
  }).array(),
});
export type ClaimView = z.infer<typeof ClaimView>;

export const RecordPaymentInput = z.object({
  amount: Money.refine((m) => !/^0+(\.0+)?$/.test(m), 'enter the amount received'),
  utr:    z.string().trim().min(6).max(40),
  paidOn: DateOnly,
});
export type RecordPaymentInput = z.infer<typeof RecordPaymentInput>;

export const PaymentView = z.object({
  id:             z.string(),
  receivedAmount: Money,
  paidOn:         DateOnly.nullable(),
  utr:            z.string().nullable(),
  /** Positive when the insurer paid less than it approved. */
  shortBy:        Money.nullable(),
});
export type PaymentView = z.infer<typeof PaymentView>;

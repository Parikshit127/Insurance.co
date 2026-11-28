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

import { z } from 'zod';
import { Channel } from './common';

export const QueryCategory = z.enum([
  'DOCUMENT_REQUEST', 'CLINICAL_JUSTIFICATION', 'BILLING_CLARIFICATION',
  'POLICY_ELIGIBILITY', 'CODING_CHALLENGE', 'OTHER',
]);
export type QueryCategory = z.infer<typeof QueryCategory>;

export const QueryState = z.enum(['OPEN', 'IN_PROGRESS', 'AWAITING_REVIEW', 'RESPONDED', 'CLOSED', 'EXPIRED']);
export type QueryState = z.infer<typeof QueryState>;

export const PayerQuerySummary = z.object({
  id:           z.string(),
  queryNumber:  z.string(),
  caseId:       z.string(),
  stage:        z.enum(['PREAUTH', 'ENHANCEMENT', 'DISCHARGE', 'CLAIM']),
  category:     QueryCategory,
  state:        QueryState,
  askText:      z.string(),
  receivedAt:   z.string().datetime(),
  dueAt:        z.string().datetime().nullable(),
  channel:      Channel.nullable(),
});
export type PayerQuerySummary = z.infer<typeof PayerQuerySummary>;

export const RaiseQueryInput = z.object({
  category:   QueryCategory,
  askText:    z.string().trim().min(5).max(2000),
  /** True when the insurer or TPA asked; false when our own team needs something from the hospital. */
  fromPayer:  z.boolean().default(true),
  dueInHours: z.coerce.number().int().min(1).max(720).default(6),
});
export type RaiseQueryInput = z.infer<typeof RaiseQueryInput>;

export const RespondToQueryInput = z.object({
  bodyText:    z.string().trim().min(1).max(4000),
  documentIds: z.string().cuid().array().max(20).default([]),
});
export type RespondToQueryInput = z.infer<typeof RespondToQueryInput>;

export const QueryResponseView = z.object({
  id:          z.string(),
  bodyText:    z.string(),
  documentIds: z.string().array(),
  createdAt:   z.string().datetime(),
});
export type QueryResponseView = z.infer<typeof QueryResponseView>;

export const QueryDetail = PayerQuerySummary.extend({
  fromPayer: z.boolean(),
  closedAt:  z.string().datetime().nullable(),
  responses: QueryResponseView.array(),
});
export type QueryDetail = z.infer<typeof QueryDetail>;

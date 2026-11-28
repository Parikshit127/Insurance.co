import { z } from 'zod';
import { Money } from './common';

export const DenialCategory = z.enum([
  'DOCUMENTATION', 'COVERAGE', 'CODING', 'POLICY_EXCLUSION', 'TARIFF',
  'MEDICAL_NECESSITY', 'PROCEDURAL', 'TIMELINESS', 'OTHER',
]);
export type DenialCategory = z.infer<typeof DenialCategory>;

export const DenialSummary = z.object({
  id:               z.string(),
  deniedAmount:     Money,
  isPartial:        z.boolean(),
  payerReasonText:  z.string().nullable(),
  appealViability:  z.enum(['HIGH', 'MEDIUM', 'LOW', 'NONE']).nullable(),
  appealWindowEndsAt: z.string().datetime().nullable(),
  receivedAt:       z.string().datetime(),
  decision:         z.enum(['APPEAL', 'ACCEPT']).nullable(),
});
export type DenialSummary = z.infer<typeof DenialSummary>;

export const AppealState = z.enum(['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'UPHELD', 'PARTIALLY_UPHELD', 'REJECTED', 'WITHDRAWN']);
export type AppealState = z.infer<typeof AppealState>;

export const AppealSummary = z.object({
  id:            z.string(),
  appealNumber:  z.string(),
  state:         AppealState,
  appealedAmount: Money,
  groundsText:   z.string(),
  submittedAt:   z.string().datetime().nullable(),
  dueAt:         z.string().datetime().nullable(),
});
export type AppealSummary = z.infer<typeof AppealSummary>;

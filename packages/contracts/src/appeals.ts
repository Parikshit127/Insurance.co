import { z } from 'zod';
import { AppealState, AppealSummary } from './denials';

export { AppealState, AppealSummary };

export const SubmitAppealInput = z.object({
  denialId:       z.string().cuid(),
  appealedAmount: z.string().regex(/^-?\d{1,12}(\.\d{1,2})?$/),
  groundsText:    z.string().min(10).max(10000),
  clauseArgument: z.string().max(5000).optional(),
  evidenceDocIds: z.string().cuid().array(),
  idempotencyKey: z.string().uuid(),
});
export type SubmitAppealInput = z.infer<typeof SubmitAppealInput>;

import { z } from 'zod';
import { Money } from './common';

export const PaymentSummary = z.object({
  id:             z.string(),
  state:          z.enum(['EXPECTED', 'ADVICE_RECEIVED', 'CREDITED', 'MATCHED', 'SHORT_PAID', 'UNMATCHED', 'REVERSED']),
  expectedAmount: Money.nullable(),
  advisedAmount:  Money.nullable(),
  receivedAmount: Money.nullable(),
  receivedAt:     z.string().datetime().nullable(),
});
export type PaymentSummary = z.infer<typeof PaymentSummary>;

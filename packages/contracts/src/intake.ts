import { z } from 'zod';
import { CaseMode, IntakeKind } from './cases';

/**
 * What a hospital coordinator gives us to open a request: who the patient is,
 * who pays, and which kind of request it is. Everything else is read from the
 * documents they upload against the case this creates.
 */
export const CreateIntakeInput = z.object({
  kind:         IntakeKind,
  patientName:  z.string().trim().min(2).max(200),
  patientPhone: z.string().trim().regex(/^[0-9+ -]{7,15}$/, 'invalid phone number').optional(),
  payerId:      z.string().cuid(),
  mode:         CaseMode.default('CASHLESS'),
  note:         z.string().trim().max(2000).optional(),
});
export type CreateIntakeInput = z.infer<typeof CreateIntakeInput>;

export const PayerOption = z.object({
  id:   z.string(),
  code: z.string(),
  name: z.string(),
  type: z.string(),
});
export type PayerOption = z.infer<typeof PayerOption>;

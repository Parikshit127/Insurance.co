import { z } from 'zod';
import { Money, Channel } from './common';

export const EligibilitySummary = z.object({
  id:                   z.string(),
  channel:              Channel,
  requestedAt:          z.string().datetime(),
  respondedAt:          z.string().datetime().nullable(),
  isEligible:           z.boolean().nullable(),
  confidence:           z.enum(['HIGH', 'MEDIUM', 'LOW']).nullable(),
  expectedCoverageMin:  Money.nullable(),
  expectedCoverageMax:  Money.nullable(),
  warnings:             z.array(z.string()),
});
export type EligibilitySummary = z.infer<typeof EligibilitySummary>;

/**
 * Phase 1 has no live payer integration (`ManualAdapter` only) — this records
 * what the executive found out by checking the payer portal or calling them,
 * not the result of an automated check.
 */
export const RecordEligibilityCheckInput = z.object({
  isEligible:           z.boolean(),
  confidence:           z.enum(['HIGH', 'MEDIUM', 'LOW']).optional(),
  expectedCoverageMin:  Money.optional(),
  expectedCoverageMax:  Money.optional(),
  warnings:             z.array(z.string().min(1)).default([]),
  notes:                z.string().max(2000).optional(),
});
export type RecordEligibilityCheckInput = z.infer<typeof RecordEligibilityCheckInput>;

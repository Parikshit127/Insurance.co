// Pure domain — the "completeness checker that blocks submission on hard
// failures" from Foundation Document §6.1. No Prisma, no I/O.

import { Decimal } from 'decimal.js';

export interface PreAuthCompletenessInput {
  requestedAmount: string;
  items: { amount: string }[];
}

/** Returns the first hard failure, or null if the submission may proceed. */
export function checkPreAuthCompleteness(input: PreAuthCompletenessInput): string | null {
  if (input.items.length === 0) {
    return 'At least one billed item is required before submission';
  }

  const itemTotal = input.items.reduce((sum, item) => sum.plus(new Decimal(item.amount)), new Decimal(0));
  const requested = new Decimal(input.requestedAmount);

  if (!itemTotal.equals(requested)) {
    return `Item total (${itemTotal.toFixed(2)}) does not match requested amount (${requested.toFixed(2)})`;
  }

  return null;
}

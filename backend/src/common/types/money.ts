import Decimal from 'decimal.js';

// Re-export Decimal for use across the application
export { Decimal };

/** Parse a money string from the wire into a Decimal. Throws on invalid input. */
export function parseMoney(value: string): Decimal {
  return new Decimal(value);
}

/** Format a Decimal as a money string for the wire (2dp, no trailing zeros) */
export function formatMoney(value: Decimal | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return value.toFixed(2);
}

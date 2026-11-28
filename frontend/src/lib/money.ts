export function formatINR(amount: string | number | null | undefined): string {
  if (amount === null || amount === undefined || amount === '') return '—';
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (isNaN(num)) return '—';

  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(num);
}

// ─── Exact arithmetic on decimal-string rupee amounts ────────────────────────
// Money never goes through a JS float for arithmetic: 0.1 + 0.2 is not 0.3.
// These work in whole paise as BigInt. They are for showing a running total
// while a form is being filled — the server recomputes every figure it stores.

const MONEY = /^\d{1,12}(\.\d{1,2})?$/;

/** Paise for a valid amount; null for blank or malformed input. */
export function toPaise(amount: string | null | undefined): bigint | null {
  const s = (amount ?? '').trim();
  if (!MONEY.test(s)) return null;
  const [rupees, fraction = ''] = s.split('.');
  return BigInt(rupees) * 100n + BigInt(fraction.padEnd(2, '0'));
}

export function fromPaise(paise: bigint): string {
  const sign = paise < 0n ? '-' : '';
  const abs = paise < 0n ? -paise : paise;
  return `${sign}${abs / 100n}.${String(abs % 100n).padStart(2, '0')}`;
}

/** Sum of amounts, treating blank or malformed entries as zero. */
export function sumMoney(amounts: (string | null | undefined)[]): string {
  return fromPaise(amounts.reduce((total, a) => total + (toPaise(a) ?? 0n), 0n));
}

export function multiplyMoney(amount: string | null | undefined, times: number): string {
  const safe = Number.isInteger(times) && times > 0 ? BigInt(times) : 0n;
  return fromPaise((toPaise(amount) ?? 0n) * safe);
}

/** Whole-number percentage of `part` in `whole`, or null when there is nothing to divide by. */
export function percentOf(part: string | null | undefined, whole: string | null | undefined): number | null {
  const p = toPaise(part);
  const w = toPaise(whole);
  if (p === null || w === null || w === 0n) return null;
  return Number((p * 100n) / w);
}

// Pure domain — turns the estimate block of the request form into line items.
// The server computes every amount; a total sent by a browser is never stored.

import { Decimal } from 'decimal.js';

export interface CostInputs {
  roomRentPerDay: string;
  investigations: string;
  icuCharges: string;
  otCharges: string;
  professionalFees: string;
  medicinesConsumablesImplants: string;
  otherExpenses: string;
  packageCharges: string;
}

export interface CostLine {
  code: string;
  description: string;
  quantity: Decimal;
  unitRate: Decimal | null;
  amount: Decimal;
}

const HEADS: { key: keyof CostInputs; code: string; description: string }[] = [
  { key: 'investigations', code: 'INVESTIGATIONS', description: 'Investigations and diagnostics' },
  { key: 'icuCharges', code: 'ICU_CHARGES', description: 'ICU charges' },
  { key: 'otCharges', code: 'OT_CHARGES', description: 'OT charges' },
  { key: 'professionalFees', code: 'PROFESSIONAL_FEES', description: 'Professional fees (surgeon, anaesthetist, consultation)' },
  { key: 'medicinesConsumablesImplants', code: 'MEDICINES_CONSUMABLES_IMPLANTS', description: 'Medicines, consumables and implants' },
  { key: 'otherExpenses', code: 'OTHER_EXPENSES', description: 'Other hospital expenses' },
  { key: 'packageCharges', code: 'PACKAGE_CHARGES', description: 'All-inclusive package charges' },
];

/** Room rent is a per-day rate over the expected stay; every other head is a total. Zero heads are dropped. */
export function buildCostLines(costs: CostInputs, expectedStayDays: number): { lines: CostLine[]; total: Decimal } {
  const lines: CostLine[] = [];

  const roomRate = new Decimal(costs.roomRentPerDay);
  if (roomRate.gt(0)) {
    const days = new Decimal(expectedStayDays);
    lines.push({
      code: 'ROOM_RENT',
      description: 'Room rent, nursing and service charges',
      quantity: days,
      unitRate: roomRate,
      amount: roomRate.times(days),
    });
  }

  for (const head of HEADS) {
    const amount = new Decimal(costs[head.key]);
    if (amount.gt(0)) lines.push({ code: head.code, description: head.description, quantity: new Decimal(1), unitRate: null, amount });
  }

  const total = lines.reduce((sum, l) => sum.plus(l.amount), new Decimal(0));
  return { lines, total };
}

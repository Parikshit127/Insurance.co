import { buildCostLines } from '../domain/cost-estimate';

const none = {
  roomRentPerDay: '0', investigations: '0', icuCharges: '0', otCharges: '0',
  professionalFees: '0', medicinesConsumablesImplants: '0', otherExpenses: '0', packageCharges: '0',
};

describe('pre-auth cost estimate', () => {
  it('multiplies room rent by the stay and takes every other head as a total', () => {
    const { lines, total } = buildCostLines({ ...none, roomRentPerDay: '4500.00', otCharges: '35000', professionalFees: '60000.50' }, 4);
    expect(lines.map((l) => [l.code, l.amount.toFixed(2)])).toEqual([
      ['ROOM_RENT', '18000.00'],
      ['OT_CHARGES', '35000.00'],
      ['PROFESSIONAL_FEES', '60000.50'],
    ]);
    expect(total.toFixed(2)).toBe('113000.50');
  });

  it('adds paise exactly — the reason this is not done in floating point', () => {
    const { total } = buildCostLines({ ...none, investigations: '0.10', otherExpenses: '0.20' }, 1);
    expect(total.toFixed(2)).toBe('0.30');
  });

  it('drops zero heads and yields a zero total for an empty estimate', () => {
    const { lines, total } = buildCostLines(none, 3);
    expect(lines).toHaveLength(0);
    expect(total.isZero()).toBe(true);
  });
});

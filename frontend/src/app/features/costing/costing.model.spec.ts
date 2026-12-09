import { costText, formatAmount, formatPercent, formatPesos, formatUnitCost } from './costing.model';

describe('costing formats', () => {
  it('shows pesos with cents because a cost per portion is not a whole number', () => {
    expect(formatPesos(950)).toBe('$ 950,00');
    expect(formatPesos(1234567.5)).toBe('$ 1.234.567,50');
    expect(formatPesos(-4000)).toMatch(/-.*4\.000,00/);
  });

  it('keeps up to four decimals for a cost per base unit', () => {
    expect(formatUnitCost(3.4)).toBe('$ 3,40');
    expect(formatUnitCost(4.001)).toBe('$ 4,001');
    expect(formatUnitCost(2.4)).toBe('$ 2,40');
  });

  it('formats percent and amounts in Colombian style', () => {
    expect(formatPercent(88.13)).toBe('88,13 %');
    expect(formatAmount(200)).toBe('200');
    expect(formatAmount(1500)).toBe('1.500');
  });

  it('says what the cost cell holds: a cost, a minimum, or not available (never zero)', () => {
    expect(costText({ cost: 950, costIsMinimum: false, status: 'COMPLETE' })).toBe('$ 950,00');
    expect(costText({ cost: 680, costIsMinimum: true, status: 'INCOMPLETE' })).toBe('Mínimo $ 680,00');
    expect(costText({ cost: null, costIsMinimum: false, status: 'NOT_TRACKED' })).toBe('No disponible');
    expect(costText({ cost: 0, costIsMinimum: true, status: 'INCOMPLETE' })).toBe('Mínimo $ 0,00');
  });
});

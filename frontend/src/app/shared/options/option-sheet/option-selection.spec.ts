import { OptionChoice, OptionGroup } from '../option.model';
import { chosenOptions, missingMessage, toggleChoice, unitPriceWith } from './option-selection';

const choice = (id: number, name: string, extraPrice = 0, soldOut = false): OptionChoice => ({
  id, name, extraPrice, sortOrder: id, available: !soldOut, soldOut, inventoryItemId: null, unitsPerSale: 1, active: true,
});
const group = (over: Partial<OptionGroup>): OptionGroup => ({
  id: 1, name: 'Sabor', required: true, multiple: false, minSelect: 1, maxSelect: 1, sortOrder: 1, active: true,
  choices: [choice(1, 'Coca-Cola'), choice(2, 'Manzana', 500), choice(3, 'Uva', 0, true)], ...over,
});

describe('option selection', () => {
  it('names the missing required group and clears once picked', () => {
    expect(missingMessage(group({}), new Set())).toBe('Elige sabor');
    expect(missingMessage(group({}), new Set([1]))).toBeNull();
    expect(missingMessage(group({ required: false }), new Set())).toBeNull();
  });

  it('enforces minSelect for multiple groups', () => {
    const g = group({ multiple: true, minSelect: 2, maxSelect: 3 });
    expect(missingMessage(g, new Set([1]))).toBe('Elige al menos 2 en sabor');
    expect(missingMessage(g, new Set([1, 2]))).toBeNull();
    const optional = group({ required: false, multiple: true, minSelect: 2, maxSelect: 3 });
    expect(missingMessage(optional, new Set())).toBeNull();
    expect(missingMessage(optional, new Set([1]))).toBe('Elige al menos 2 en sabor');
  });

  it('single group behaves as radio; sold-out choices cannot be picked', () => {
    const g = group({});
    let sel = toggleChoice(g, new Set(), g.choices[0]);
    sel = toggleChoice(g, sel, g.choices[1]);
    expect([...sel]).toEqual([2]);
    expect([...toggleChoice(g, sel, g.choices[2])]).toEqual([2]);
  });

  it('multiple group stops at maxSelect and allows unchecking', () => {
    const g = group({ multiple: true, minSelect: 1, maxSelect: 2 });
    let sel = toggleChoice(g, new Set(), g.choices[0]);
    sel = toggleChoice(g, sel, g.choices[1]);
    const extra = group({ multiple: true, maxSelect: 2, choices: [...g.choices, choice(4, 'Naranja')] });
    expect([...toggleChoice(extra, sel, extra.choices[3])]).toEqual([1, 2]);
    expect([...toggleChoice(g, sel, g.choices[0])]).toEqual([2]);
  });

  it('computes the unit price with surcharges', () => {
    const chosen = chosenOptions([group({})], new Set([2]));
    expect(chosen).toEqual([{ id: 2, groupName: 'Sabor', name: 'Manzana', extraPrice: 500 }]);
    expect(unitPriceWith(3000, chosen)).toBe(3500);
  });
});

import {
  MAX_INVALID,
  MIN_ABOVE_MAX,
  REQUIRED_MIN,
  choiceBodyOf,
  choiceErrors,
  groupBodyOf,
  moveId,
  selectionErrors,
  toggleAssignment,
} from './option-rules';

describe('option rules', () => {
  const draft = { required: true, multiple: true, minSelect: '1', maxSelect: '3' };

  it('accepts a valid min/max and ignores them for a single-choice group', () => {
    expect(selectionErrors(draft)).toEqual({});
    expect(selectionErrors({ ...draft, multiple: false, minSelect: 'x', maxSelect: '' })).toEqual({});
  });

  it('rejects min above max, a max below 1 and a required group with min 0', () => {
    expect(selectionErrors({ ...draft, minSelect: '4' }).min).toBe(MIN_ABOVE_MAX);
    expect(selectionErrors({ ...draft, maxSelect: '0' }).max).toBe(MAX_INVALID);
    expect(selectionErrors({ ...draft, minSelect: '0' }).min).toBe(REQUIRED_MIN);
    expect(selectionErrors({ ...draft, required: false, minSelect: '0' })).toEqual({});
  });

  it('builds the group body: single choice is fixed to one, several uses the typed min and max', () => {
    expect(groupBodyOf({ name: ' Sabor ', required: true, multiple: false, minSelect: '9', maxSelect: '9' })).toEqual({
      name: 'Sabor', required: true, multiple: false, minSelect: 1, maxSelect: 1,
    });
    expect(groupBodyOf({ name: 'Extras', required: false, multiple: true, minSelect: '0', maxSelect: '3' })).toEqual({
      name: 'Extras', required: false, multiple: true, minSelect: 0, maxSelect: 3,
    });
  });

  it('validates the choice: name, price 0 allowed, units only when an article is linked', () => {
    const ok = { name: 'Manzana', extraPrice: '0', inventoryItemId: '', unitsPerSale: 'abc' };
    expect(choiceErrors(ok)).toEqual({});
    expect(choiceErrors({ ...ok, name: ' ', extraPrice: '-1' }).name).toBeDefined();
    expect(choiceErrors({ ...ok, extraPrice: '-1' }).extraPrice).toBeDefined();
    expect(choiceErrors({ ...ok, inventoryItemId: '4', unitsPerSale: '0' }).unitsPerSale).toBeDefined();
    expect(choiceErrors({ ...ok, inventoryItemId: '4', unitsPerSale: '1,5' })).toEqual({});
  });

  it('builds the choice body: comma decimals, no article means 1 unit and a null link', () => {
    expect(choiceBodyOf({ name: ' Poker ', extraPrice: '1500', inventoryItemId: '4', unitsPerSale: '0,5' })).toEqual({
      name: 'Poker', extraPrice: 1500, inventoryItemId: 4, unitsPerSale: 0.5,
    });
    expect(choiceBodyOf({ name: 'Uva', extraPrice: '0', inventoryItemId: '', unitsPerSale: '7' })).toEqual({
      name: 'Uva', extraPrice: 0, inventoryItemId: null, unitsPerSale: 1,
    });
  });

  it('moves ids one step and keeps the edges; toggles an assignment at the end', () => {
    expect(moveId([1, 2, 3], 2, 'UP')).toEqual([2, 1, 3]);
    expect(moveId([1, 2, 3], 2, 'DOWN')).toEqual([1, 3, 2]);
    const same = [1, 2, 3];
    expect(moveId(same, 1, 'UP')).toBe(same);
    expect(toggleAssignment([1], 2)).toEqual([1, 2]);
    expect(toggleAssignment([1, 2], 1)).toEqual([2]);
  });
});

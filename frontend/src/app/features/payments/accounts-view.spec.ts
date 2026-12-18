import { Account } from '../accounts/accounts.model';
import { elapsedLabel, filterAccounts, normalize, waitersOf } from './accounts-view';

const base = { tableId: 1, status: 'PAYMENT_REQUESTED', waiterId: 1, openedAt: '2026-12-02T18:00:00Z', version: 1, total: 1000 } as const;
const A: Account = { ...base, id: 1, ticketNumber: 12, tableNumber: 4, waiterName: 'Laura Gómez' };
const B: Account = { ...base, id: 2, ticketNumber: 40, tableNumber: 12, waiterName: 'Andrés Ruiz' };
const C: Account = { ...base, id: 3, ticketNumber: 7, tableNumber: 40, waiterName: 'Laura Gómez' };
const LIST = [A, B, C];

describe('accounts-view', () => {
  it('normalizes accents and case', () => {
    expect(normalize('  Gómez ')).toBe('gomez');
  });

  it('returns everything for an empty query', () => {
    expect(filterAccounts(LIST, '  ', null)).toEqual(LIST);
  });

  it('matches a number against the exact table or the start of the ticket number', () => {
    expect(filterAccounts(LIST, '4', null)).toEqual([A, B]); // table 4, ticket 40
  });

  it('matches table 12 and ticket 12 both', () => {
    expect(filterAccounts(LIST, '12', null)).toEqual([A, B]);
    expect(filterAccounts(LIST, '#12', null)).toEqual([A, B]);
  });

  it('matches the waiter without accents', () => {
    expect(filterAccounts(LIST, 'gomez', null)).toEqual([A, C]);
    expect(filterAccounts(LIST, 'andres', null)).toEqual([B]);
  });

  it('applies the waiter quick filter together with the query', () => {
    expect(filterAccounts(LIST, '', 'Laura Gómez')).toEqual([A, C]);
    expect(filterAccounts(LIST, '40', 'Laura Gómez')).toEqual([C]);
  });

  it('lists distinct waiters sorted', () => {
    expect(waitersOf(LIST)).toEqual(['Andrés Ruiz', 'Laura Gómez']);
  });

  it('formats the elapsed time', () => {
    const t = new Date('2026-12-02T18:00:00Z').getTime();
    expect(elapsedLabel(A.openedAt, t + 20_000)).toBe('Recién abierta');
    expect(elapsedLabel(A.openedAt, t + 45 * 60_000)).toBe('45 min');
    expect(elapsedLabel(A.openedAt, t + 65 * 60_000)).toBe('1 h 05 min');
    expect(elapsedLabel(A.openedAt, t - 5 * 60_000)).toBe('Recién abierta');
  });
});

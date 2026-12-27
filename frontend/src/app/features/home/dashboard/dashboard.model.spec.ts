import { Account } from '../../accounts/accounts.model';
import { KitchenBoard } from '../../kitchen/kitchen.model';
import { StockAlert } from '../../inventory/inventory.model';
import { DiningTable } from '../../tables/tables.model';
import { formatAge, summarizeAccounts, summarizeKitchen, summarizeStock, summarizeTables } from './dashboard.model';

const account = (id: number, status: Account['status'], total: number): Account => ({
  id, ticketNumber: id, tableId: id, tableNumber: id, status, waiterId: 1, waiterName: 'Laura', openedAt: '2026-12-06T14:00:00Z', version: 1, total,
});
const table = (id: number, status: DiningTable['status'], active = true): DiningTable => ({ id, number: id, capacity: 4, active, status });

describe('dashboard indicators', () => {
  it('counts OPEN accounts and sums only the total of PAYMENT_REQUESTED ones', () => {
    const summary = summarizeAccounts([
      account(1, 'OPEN', 50_000), account(2, 'OPEN', 20_000), account(3, 'PAYMENT_REQUESTED', 80_000), account(4, 'PAYMENT_REQUESTED', 40_000),
    ]);
    expect(summary).toEqual({ open: 2, paymentRequested: 2, toCollect: 120_000 });
  });

  it('no accounts gives zeros', () => {
    expect(summarizeAccounts([])).toEqual({ open: 0, paymentRequested: 0, toCollect: 0 });
  });

  it('occupied tables use the real statuses and leave inactive tables out of the salon', () => {
    const summary = summarizeTables([table(1, 'OCCUPIED'), table(2, 'FREE'), table(3, 'OCCUPIED'), table(4, 'INACTIVE', false)]);
    expect(summary).toEqual({ occupied: 2, active: 3 });
  });

  describe('kitchen', () => {
    const board = (tickets: KitchenBoard['tickets']): KitchenBoard => ({ serverTime: '2026-12-06T15:00:00Z', tickets });
    const item = (id: number, status: 'PENDING' | 'IN_PREPARATION' | 'READY') => ({ id, product: 'Plato', quantity: 1, note: null, status, readyAt: null });

    it('an empty board has no dishes and no age', () => {
      expect(summarizeKitchen(board([]))).toEqual({ pending: 0, inPreparation: 0, ready: 0, oldestPendingMs: null });
    });

    it('counts dishes by state and ages the oldest command that still has a pending dish with the server clock', () => {
      const summary = summarizeKitchen(board([
        { commandId: 1, sequence: 1, table: 4, sentAt: '2026-12-06T14:48:00Z', items: [item(1, 'PENDING'), item(2, 'READY')] },
        { commandId: 2, sequence: 1, table: 2, sentAt: '2026-12-06T14:56:00Z', items: [item(3, 'PENDING'), item(4, 'IN_PREPARATION')] },
        { commandId: 3, sequence: 1, table: 1, sentAt: '2026-12-06T14:30:00Z', items: [item(5, 'READY')] },
      ]));
      expect(summary).toEqual({ pending: 2, inPreparation: 1, ready: 2, oldestPendingMs: 12 * 60_000 });
    });

    it('without pending dishes there is no oldest pending command', () => {
      const summary = summarizeKitchen(board([{ commandId: 1, sequence: 1, table: 4, sentAt: '2026-12-06T14:00:00Z', items: [item(1, 'READY')] }]));
      expect(summary.oldestPendingMs).toBeNull();
    });
  });

  it('stock alerts tell sold-out items from items under their minimum', () => {
    const alert = (itemId: number, level: StockAlert['level']): StockAlert => ({ itemId, name: 'x', unitType: 'UNIT', unit: 'u', quantityOnHand: 0, minStock: 5, level });
    expect(summarizeStock([alert(1, 'OUT'), alert(2, 'LOW'), alert(3, 'LOW')])).toEqual({ out: 1, low: 2 });
    expect(summarizeStock([])).toEqual({ out: 0, low: 0 });
  });

  it('formats the age of a command', () => {
    expect(formatAge(20_000)).toBe('menos de 1 min');
    expect(formatAge(12 * 60_000)).toBe('12 min');
    expect(formatAge(65 * 60_000)).toBe('1 h 05 min');
  });
});

describe('summarizeAccounts with partial payments', () => {
  it('counts only what is left to pay', () => {
    const account = { id: 1, ticketNumber: 1, tableId: 1, tableNumber: 1, status: 'PAYMENT_REQUESTED' as const, waiterId: 1, waiterName: 'L', openedAt: '', version: 1, total: 640000 };
    expect(summarizeAccounts([{ ...account, paid: 300000, balance: 340000 }, { ...account, id: 2, total: 5000 }]).toCollect).toBe(345000);
  });
});

import { Account } from '../../accounts/accounts.model';
import { KitchenBoard } from '../../kitchen/kitchen.model';
import { StockAlert } from '../../inventory/inventory.model';
import { DiningTable } from '../../tables/tables.model';

/** Figures of the accounts card. `toCollect` is what is left to pay (total minus partial payments) of the accounts that asked for the bill. */
export interface AccountsSummary {
  readonly open: number;
  readonly paymentRequested: number;
  readonly toCollect: number;
}

export function summarizeAccounts(accounts: readonly Account[]): AccountsSummary {
  const requested = accounts.filter((a) => a.status === 'PAYMENT_REQUESTED');
  return {
    open: accounts.filter((a) => a.status === 'OPEN').length,
    paymentRequested: requested.length,
    toCollect: requested.reduce((sum, a) => sum + (a.balance ?? a.total), 0),
  };
}

/** Inactive tables are not part of the salon, so they count neither as occupied nor as available. */
export interface TablesSummary {
  readonly occupied: number;
  readonly active: number;
}

export function summarizeTables(tables: readonly DiningTable[]): TablesSummary {
  const active = tables.filter((t) => t.active && t.status !== 'INACTIVE');
  return { occupied: active.filter((t) => t.status === 'OCCUPIED').length, active: active.length };
}

/** Dishes by state and the age (ms, server clock) of the oldest command that still has a pending dish. */
export interface KitchenSummary {
  readonly pending: number;
  readonly inPreparation: number;
  readonly ready: number;
  readonly oldestPendingMs: number | null;
}

export function summarizeKitchen(board: KitchenBoard): KitchenSummary {
  const count = (status: string) =>
    board.tickets.reduce((n, t) => n + t.items.filter((i) => i.status === status).length, 0);
  const server = Date.parse(board.serverTime);
  const pendingSent = board.tickets
    .filter((t) => t.items.some((i) => i.status === 'PENDING'))
    .map((t) => Date.parse(t.sentAt))
    .filter((ms) => Number.isFinite(ms));
  return {
    pending: count('PENDING'),
    inPreparation: count('IN_PREPARATION'),
    ready: count('READY'),
    oldestPendingMs:
      pendingSent.length > 0 && Number.isFinite(server) ? Math.max(0, server - Math.min(...pendingSent)) : null,
  };
}

export interface StockSummary {
  readonly out: number;
  readonly low: number;
}

export function summarizeStock(alerts: readonly StockAlert[]): StockSummary {
  return { out: alerts.filter((a) => a.level === 'OUT').length, low: alerts.filter((a) => a.level === 'LOW').length };
}

/** "5 min" / "1 h 05 min" for the age of the oldest pending command. */
export function formatAge(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return 'menos de 1 min';
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;
}

/** Refresh interval of each source, in milliseconds. They are independent. */
export const REFRESH = {
  sales: 60_000,
  cash: 60_000,
  accounts: 30_000,
  tables: 30_000,
  kitchen: 30_000,
  stock: 300_000,
} as const;

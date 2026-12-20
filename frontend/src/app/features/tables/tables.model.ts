export interface DiningTable {
  readonly id: number;
  readonly number: number;
  readonly capacity: number;
  readonly active: boolean;
  readonly status: 'FREE' | 'OCCUPIED' | 'INACTIVE';
  /**
   * Present when the table is occupied. `waiter` is who has it; the rest (account id, version of what is billable,
   * ticket and whether it has orders) only comes for the administrator and the cashier, who can release the table.
   */
  readonly account?: TableAccount;
}

export interface TableAccount {
  readonly waiter?: { readonly id: number; readonly name: string };
  readonly id?: number;
  /** Sent back as `expectedVersion` when releasing: a stale one is answered with 409. */
  readonly version?: number;
  readonly ticketNumber?: number;
  /** At least one dish that is not cancelled. */
  readonly hasOrders?: boolean;
}

/** Body of `POST /tables/{id}/release`. `force` (administrator only) needs a `reason`. */
export interface ReleaseBody {
  readonly expectedVersion: number;
  readonly force: boolean;
  readonly reason?: string;
}

/** Answer of releasing a table: the account is now `CANCELLED`; delivered dishes stay recorded as not charged. */
export interface Released {
  readonly accountId: number;
  readonly ticketNumber: number;
  readonly tableId: number;
  readonly tableNumber: number;
  readonly status: 'CANCELLED';
  readonly forced: boolean;
  readonly cancelledItems: number;
  readonly deliveredUnpaidItems: number;
  readonly deliveredUnpaidTotal: number;
}

export const RELEASE_REASON_MAX = 200;

/** Access of a table, administrator only: the QR content and the current backup PIN. */
export interface TableAccess {
  readonly id: number;
  readonly number: number;
  readonly capacity: number;
  readonly active: boolean;
  readonly qr: string;
  readonly pin: string;
  readonly pinLocked: boolean;
  readonly pinLockedUntil: string | null;
}

export interface TablePass {
  readonly token: string;
  readonly expiresAt: string;
}

export interface Resolved {
  readonly table: DiningTable;
  readonly pass: TablePass;
}

export type ResolveBody = { readonly qr: string } | { readonly number: number; readonly pin: string };

export const MAX_TABLE_NUMBER = 9999;
export const MAX_TABLE_CAPACITY = 99;

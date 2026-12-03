export interface DiningTable {
  readonly id: number;
  readonly number: number;
  readonly capacity: number;
  readonly active: boolean;
  /** FREE or INACTIVE; "occupied" arrives with the accounts phase. */
  readonly status: 'FREE' | 'INACTIVE';
}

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

export type CashSessionStatus = 'OPEN' | 'CLOSED';
export type CashResult = 'EXACT' | 'SHORTAGE' | 'SURPLUS';
export type CashMovementType = 'IN' | 'OUT';

/** COP denominations of the cash count, largest first (same set the server accepts). */
export const DENOMINATIONS: readonly number[] = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50];

export const CASH_RESULT_LABELS: Readonly<Record<CashResult, string>> = {
  EXACT: 'Exacto',
  SHORTAGE: 'Faltante',
  SURPLUS: 'Sobrante',
};

export const OBSERVATIONS_MAX = 500;
export const REASON_MAX = 120;

export interface CashCountLine {
  readonly denomination: number;
  readonly quantity: number;
}

export interface CashMovement {
  readonly id: number;
  readonly type: CashMovementType;
  readonly amount: number;
  readonly reason: string;
  readonly userName: string;
  readonly createdAt: string;
}

/**
 * Reconciliation of one electronic payment method (Nequi, Daviplata...) in a session: sales registered by that method,
 * the amount the administrator verified, and `difference = verified - sales`. `reported`/`difference` are `null` when it
 * was not verified. This is NOT cash of the drawer: it never enters the expected cash, the counted cash or their difference.
 */
export interface MethodReconciliation {
  readonly code: string;
  readonly name: string;
  readonly sales: number;
  readonly reported: number | null;
  readonly difference: number | null;
}

/** An amount verified for one electronic method, sent with the count. */
export interface MethodReportLine {
  readonly methodCode: string;
  readonly reportedAmount: number;
}

/** Largest amount in whole pesos the server accepts (same cap as the payments). */
export const MAX_AMOUNT = 999_999_999_999;

/** Session view of `GET /cash-sessions/current` and the other endpoints (integer pesos). */
export interface CashSession {
  readonly id: number;
  readonly status: CashSessionStatus;
  readonly openingAmount: number;
  readonly openedAt: string;
  readonly openedBy: string;
  readonly closedAt: string | null;
  readonly closedBy: string | null;
  readonly cashSales: number;
  readonly cashIn: number;
  readonly cashOut: number;
  readonly expectedCash: number;
  readonly countedCash: number | null;
  readonly difference: number | null;
  readonly result: CashResult | null;
  readonly counts: readonly CashCountLine[];
  readonly movements: readonly CashMovement[];
  readonly observations: string | null;
  readonly countSavedAt: string | null;
  readonly countStale: boolean;
  /** Electronic methods reconciled apart from the cash; empty when there are none. */
  readonly electronic: readonly MethodReconciliation[];
  /** The shift is open and belongs to a previous business day: no payments until it is closed. Decided by the server. */
  readonly closeRequired: boolean;
}

export interface CashMovementRequest {
  readonly type: CashMovementType;
  readonly amount: number;
  readonly reason: string;
}

/** Result of a count against the expected cash: difference = counted - expected. */
export function resultOf(difference: number): CashResult {
  return difference === 0 ? 'EXACT' : difference < 0 ? 'SHORTAGE' : 'SURPLUS';
}

/** Spanish message per API error code of the cash register (the server `detail` is only the fallback). */
export const CASH_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  CASH_ALREADY_OPEN: 'Ya hay una caja abierta. Actualizamos la pantalla.',
  CASH_NOT_OPEN: 'No hay caja abierta. Actualizamos la pantalla.',
  OUT_ABOVE_EXPECTED: 'La salida supera el efectivo esperado en caja.',
  COUNT_REQUIRED: 'Realiza el arqueo antes de cerrar la caja.',
  COUNT_STALE: 'Hubo movimientos o cobros en efectivo después del conteo: vuelve a guardarlo para cerrar.',
};

/** Which shifts the history asks for; a voided one is never included. */
export type CashHistoryStatus = 'ALL' | CashSessionStatus;

/**
 * One shift of the history (`GET /cash-sessions`): the figures stored at closing plus the aggregates of the session. An
 * open shift has the expected cash of the moment and no closing figures.
 */
export interface CashHistoryRow {
  readonly id: number;
  readonly status: CashSessionStatus;
  readonly openedAt: string;
  readonly openedBy: string;
  readonly closedAt: string | null;
  readonly closedBy: string | null;
  readonly openingAmount: number;
  readonly cashSales: number;
  readonly cashIn: number;
  readonly cashOut: number;
  readonly expectedCash: number;
  readonly countedCash: number | null;
  readonly difference: number | null;
  readonly result: CashResult | null;
  readonly observations: string | null;
}

/** A closed shift: every closing figure exists. This is what the history answers when no status is asked for. */
export interface ClosedCashHistoryRow extends CashHistoryRow {
  readonly closedAt: string;
  readonly closedBy: string;
  readonly countedCash: number;
  readonly difference: number;
  readonly result: CashResult;
}

/** A cash movement of any shift (`GET /cash-sessions/movements`). */
export interface CashHistoryMovement extends CashMovement {
  readonly sessionId: number;
}

export interface CashMovementHistoryPage {
  readonly movements: readonly CashHistoryMovement[];
  readonly page: number;
  readonly size: number;
  readonly totalElements: number;
  readonly totalPages: number;
}

export interface CashMovementHistoryQuery {
  readonly from?: string;
  readonly to?: string;
  readonly type?: CashMovementType | '';
  readonly sessionId?: number | null;
  readonly page?: number;
  readonly size?: number;
}

export interface CashHistoryPage {
  readonly sessions: readonly CashHistoryRow[];
  readonly page: number;
  readonly size: number;
  readonly totalElements: number;
  readonly totalPages: number;
}

export interface CashHistoryQuery {
  readonly status?: CashHistoryStatus;
  readonly from?: string;
  readonly to?: string;
  readonly page?: number;
  readonly size?: number;
}

/** An account with partial payments whose balance is still to collect. */
export interface OpenBalance {
  readonly accountId: number;
  readonly ticketNumber: number;
  readonly tableNumber: number;
  readonly total: number;
  readonly paid: number;
  readonly balance: number;
}

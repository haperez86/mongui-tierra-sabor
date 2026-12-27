/** Maximum length of the reason the server accepts for any correction. */
export const CORRECTION_REASON_MAX = 200;
/** Minimum length (after trim) of the reason the administrator must give for any correction. */
export const CORRECTION_REASON_MIN = 10;

export interface OpenAccountItem {
  readonly itemId: number;
  readonly commandSequence: number;
  readonly productName: string;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly subtotal: number;
  readonly status: string;
  /** Whether "Devolver al inventario" starts checked (the dish was not ready yet). */
  readonly restockDefault: boolean;
  readonly stockDeducted: boolean;
}

export interface OpenAccount {
  readonly accountId: number;
  readonly ticketNumber: number;
  readonly tableId: number;
  readonly tableNumber: number;
  readonly waiterName: string;
  readonly status: 'OPEN' | 'PAYMENT_REQUESTED';
  /** Version to send back as `expectedVersion`. */
  readonly version: number;
  readonly total: number;
  readonly items: readonly OpenAccountItem[];
  /** Active partial payments (absent or 0 without them) and what is left, as the server computes it. */
  readonly paid?: number;
  readonly balance?: number;
}

export interface PaidAccount {
  readonly accountId: number;
  readonly ticketNumber: number;
  readonly tableNumber: number;
  readonly total: number;
  readonly paidAt: string;
  readonly methods: readonly string[];
  readonly cashSessionId: number;
  readonly cashSessionStatus: string;
  readonly version: number;
  readonly voidable: boolean;
  readonly blockedReason: string | null;
}

export interface CashSessionRow {
  readonly id: number;
  readonly status: string;
  readonly openedAt: string;
  readonly openingAmount: number;
  readonly activePayments: number;
  readonly cashIn: number;
  readonly cashOut: number;
  readonly version: number;
  readonly voidable: boolean;
  readonly blockedReason: string | null;
}

export type AuditKind = 'TABLE_RELEASE' | 'ITEM_REMOVED' | 'ACCOUNT_VOIDED' | 'CASH_SESSION_VOIDED' | 'PARTIAL_PAYMENT_VOIDED' | 'BALANCE_WRITTEN_OFF' | 'DATA_RESET';

export const AUDIT_KIND_LABELS: Record<AuditKind, string> = {
  TABLE_RELEASE: 'Mesa liberada',
  ITEM_REMOVED: 'Producto quitado',
  ACCOUNT_VOIDED: 'Cobro anulado',
  CASH_SESSION_VOIDED: 'Caja anulada',
  PARTIAL_PAYMENT_VOIDED: 'Abono anulado',
  BALANCE_WRITTEN_OFF: 'Saldo no cobrado',
  DATA_RESET: 'Datos reiniciados',
};

export interface AuditEntry {
  readonly id: number;
  readonly kind: AuditKind;
  readonly actorName: string;
  readonly at: string;
  readonly entityType: string;
  readonly entityId: number | null;
  readonly reason: string | null;
  readonly before: unknown;
  readonly after: unknown;
}

export interface AuditPage {
  readonly content: readonly AuditEntry[];
  readonly page: number;
  readonly size: number;
  readonly totalElements: number;
}

export interface RemoveItemBody {
  readonly expectedVersion: number;
  readonly restock: boolean;
  readonly reason: string;
}

export interface VoidAccountBody {
  readonly expectedVersion: number;
  readonly restock: boolean;
  readonly reason: string;
}

export interface VoidCashBody {
  readonly expectedVersion: number;
  readonly reason: string;
}

/** Body of the two partial-payment corrections. */
export interface AbonoCorrectionBody {
  readonly expectedVersion: number;
  readonly reason: string;
}

/** Short JSON answer of the item/account/cash actions (not relied upon by the screens beyond success). */
export type CorrectionResult = Record<string, unknown>;

/** Whether a reason is long enough (after trim) to confirm a correction. */
export function isReasonValid(reason: string): boolean {
  return reason.trim().length >= CORRECTION_REASON_MIN;
}

const METHOD_LABELS: Record<string, string> = { CASH: 'Efectivo', CARD: 'Tarjeta', TRANSFER: 'Transferencia' };

/** Human label of a payment method code (unknown codes are shown as the server sent them). */
export function methodLabel(code: string): string {
  return METHOD_LABELS[code] ?? code;
}

const CASH_STATUS_LABELS: Record<string, string> = { OPEN: 'Abierta', CLOSED: 'Cerrada', VOIDED: 'Anulada' };

/** Human label of a cash session status. */
export function cashStatusLabel(status: string): string {
  return CASH_STATUS_LABELS[status] ?? status;
}

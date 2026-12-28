import { ItemOption } from '../../shared/options/option.model';
/** Active payment method (`GET /payment-methods`). */
export interface PaymentMethod {
  readonly code: string;
  readonly name: string;
  readonly isCash: boolean;
}

/**
 * One line of the payment: whole pesos, at least 1, and the reference of THAT line's transaction (never shared with
 * another line). Cash has none; the server rejects a missing required one and a reference on cash.
 */
export interface PaymentLine {
  readonly method: string;
  readonly amount: number;
  readonly reference?: string;
  /**
   * Cash only. In a request: what the customer handed over (optional; without it the payment is exact). In an answer or a
   * receipt: what was saved. `amount` is always what was applied to the account; the change is `cashChange`, computed by the
   * server and never counted as a sale. Absent for digital methods and for payments made before this was stored.
   */
  readonly cashReceivedAmount?: number;
  readonly cashChange?: number;
}

/** Whether a method asks for the transaction reference (docs/14 §5): Nequi, Daviplata and transfer require it, card allows it. */
export type ReferenceRule = 'required' | 'optional' | 'none';

export const REFERENCE_MAX = 60;
const REFERENCE_REQUIRED = new Set(['NEQUI', 'DAVIPLATA', 'TRANSFER']);

export function referenceRule(method: PaymentMethod | undefined): ReferenceRule {
  if (!method || method.isCash) return 'none';
  return REFERENCE_REQUIRED.has(method.code) ? 'required' : 'optional';
}

/** Receipt of a registered payment (`GET /accounts/{id}/payment`, CASHIER): only what was saved. */
export interface PaymentReceipt {
  readonly paymentId: number;
  readonly ticketNumber: number;
  readonly tableNumber: number;
  readonly total: number;
  readonly paidAt: string;
  /** Product lines of the account (absent in receipts from an older server). */
  readonly items?: readonly {
    readonly product: string;
    readonly quantity: number;
    readonly unitPrice: number;
    readonly subtotal: number;
    readonly options?: readonly ItemOption[];
  }[];
  readonly lines: readonly ReceiptLine[];
  /** Only in the receipt of one partial payment: what was left to pay after it. */
  readonly balanceAfter?: number;
  /** With partial payments: the total of the account and what had been paid before this payment. */
  readonly accountTotal?: number;
  readonly paidBefore?: number;
  /** Only in the final receipt of an account paid in several parts. */
  readonly payments?: readonly {
    readonly paymentId: number;
    readonly paidAt: string;
    readonly total: number;
    readonly balanceAfter?: number;
    readonly lines: readonly ReceiptLine[];
  }[];
}

export interface ReceiptLine {
  readonly method: string;
  readonly methodName: string;
  readonly amount: number;
  readonly reference?: string;
  readonly cashReceivedAmount?: number;
  readonly cashChange?: number;
}

/** One partial payment as `GET /accounts/{id}/payments` lists it. */
export interface Abono {
  readonly id: number;
  readonly at: string;
  readonly cashier: string;
  readonly amount: number;
  readonly balanceAfter: number | null;
  readonly status: 'ACTIVE' | 'VOIDED';
  readonly lines: readonly ReceiptLine[];
}

export interface Statement {
  readonly accountId: number;
  readonly status: string;
  readonly total: number;
  readonly paid: number;
  readonly balance: number;
  readonly version: number;
  readonly partialEnabled: boolean;
  readonly payments: readonly Abono[];
}

/** Answer of `POST /accounts/{id}/payments`. */
export interface AbonoResult {
  readonly paymentId: number;
  readonly accountId: number;
  readonly accountStatus: 'PAYMENT_REQUESTED' | 'CLOSED';
  readonly amount: number;
  readonly balance: number;
  readonly version: number;
  readonly paidAt: string;
  readonly lines: readonly PaymentLine[];
}

/** The earlier partial payment that looks like the one being registered. */
export interface DuplicateSuspect {
  /** Absent when the two look-alike lines belong to the payment being registered. */
  readonly previousPaidAt?: string;
  readonly amount: number;
  readonly method: string;
  /** How many lines of this payment are alike; only without `previousPaidAt`. */
  readonly lines?: number;
  /** Every suspected duplicate; the fields above repeat the first one. */
  readonly duplicates?: readonly DuplicateSuspect[];
}

/** Body of `POST /accounts/{id}/payment`. For an account with total 0 the lines are empty. */
export interface PaymentRequest {
  readonly expectedVersion: number;
  readonly lines: readonly PaymentLine[];
}

/** Answer of `POST /accounts/{id}/payment`. */
export interface PaymentResult {
  readonly paymentId: number;
  readonly account: { readonly id: number; readonly status: 'CLOSED' };
  readonly table: { readonly id: number; readonly status: 'FREE' };
  readonly total: number;
  readonly lines: readonly PaymentLine[];
  readonly paidAt: string;
}

/** Spanish message per API error code of the payment (the server `detail` is only the fallback). */
export const PAYMENT_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  STALE_ACCOUNT: 'La cuenta cambió mientras la revisabas. Ya la actualizamos: revisa los platos y el total antes de cobrar.',
  PAYMENT_MISMATCH: 'Los pagos no suman el total de la cuenta. Revisa los montos.',
  UNDELIVERED_ITEMS: 'No se puede cobrar: hay platos que aún no se han entregado. La cuenta sigue abierta; espera la entrega e inténtalo de nuevo.',
  ACCOUNT_NOT_OPEN: 'Esta cuenta ya estaba cerrada. Actualizamos la lista.',
  CLOSE_NOT_REQUESTED: 'El mesero ya no tiene solicitado el cierre de esta cuenta. Actualizamos la lista.',
  CASH_CLOSED: 'No hay caja abierta: pide al administrador que la abra para poder cobrar.',
  CASH_CLOSE_REQUIRED: 'La caja anterior no se ha cerrado: pide al administrador que la cierre y abra un nuevo turno.',
  PAYMENT_METHOD_INVALID: 'Uno de los medios de pago no está disponible. Elige otro medio.',
  PAYMENT_REFERENCE_REQUIRED: 'Falta la referencia de la transacción de un medio digital. Escríbela para poder cobrar.',
  PAYMENT_REFERENCE_NOT_ALLOWED: 'El efectivo no lleva referencia. Quítala e inténtalo de nuevo.',
  PAYMENT_CASH_RECEIVED_INSUFFICIENT: 'El efectivo recibido no puede ser menor que el valor aplicado. Corrígelo e inténtalo de nuevo.',
  PAYMENT_CASH_RECEIVED_NOT_ALLOWED: 'Solo el efectivo admite efectivo recibido y cambio. Quítalo e inténtalo de nuevo.',
  PAYMENT_EXCEEDS_BALANCE: 'El abono supera el saldo de la cuenta. Revisa el valor.',
  PARTIAL_PAYMENTS_DISABLED: 'Los abonos están desactivados: cobra el saldo completo.',
  PAYMENT_REFERENCE_REPEATED: 'Esa referencia ya está usada en otra línea o en un abono de esta cuenta. Verifica el comprobante del cliente.',
  BALANCE_SETTLED: 'Los abonos ya cubren el total: usa «Cerrar cuenta».',
  BALANCE_PENDING: 'La cuenta aún tiene saldo por cobrar.',
};

export const PAYMENT_FORBIDDEN_MESSAGE = 'No tienes permiso para registrar este cobro.';
export const PAYMENT_FAILED_MESSAGE = 'No se pudo registrar el cobro. Revisa los datos y reintenta: no se cobrará dos veces.';

/** "Mi actividad": the signed-in cashier's own payments. Amounts are applied amounts; change is never income. */
export interface ActivityMethod {
  readonly method: string;
  readonly methodName: string;
  readonly payments: number;
  readonly amount: number;
}

export interface ActivitySummary {
  readonly from: string;
  readonly to: string;
  readonly payments: number;
  readonly total: number;
  readonly average: number;
  readonly methods: readonly ActivityMethod[];
}

export interface ActivityPayment {
  readonly paymentId: number;
  readonly paidAt: string;
  readonly accountId: number;
  readonly ticketNumber: number;
  readonly tableNumber: number;
  readonly total: number;
  readonly lines: PaymentReceipt['lines'];
}

export interface ActivityPage {
  readonly content: readonly ActivityPayment[];
  readonly page: number;
  readonly size: number;
  readonly totalElements: number;
  readonly totalPages: number;
}

/** Active payment method (`GET /payment-methods`). */
export interface PaymentMethod {
  readonly code: string;
  readonly name: string;
  readonly isCash: boolean;
}

/** One line of the payment: whole pesos, at least 1. */
export interface PaymentLine {
  readonly method: string;
  readonly amount: number;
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
  PAYMENT_METHOD_INVALID: 'Uno de los medios de pago no está disponible. Elige otro medio.',
};

export const PAYMENT_FORBIDDEN_MESSAGE = 'No tienes permiso para registrar este cobro.';
export const PAYMENT_FAILED_MESSAGE = 'No se pudo registrar el cobro. Revisa los datos y reintenta: no se cobrará dos veces.';

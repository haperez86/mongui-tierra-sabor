import { ItemOption } from '../../shared/options/option.model';
export type AccountStatus = 'OPEN' | 'PAYMENT_REQUESTED' | 'CLOSED' | 'CANCELLED';
export type ItemStatus = 'PENDING' | 'IN_PREPARATION' | 'READY' | 'DELIVERED' | 'CANCELLED';

export const ACCOUNT_STATUS_LABELS: Record<AccountStatus, string> = {
  OPEN: 'Abierta',
  PAYMENT_REQUESTED: 'Cierre solicitado',
  CLOSED: 'Cerrada',
  CANCELLED: 'Cancelada',
};

export const ITEM_STATUS_LABELS: Record<ItemStatus, string> = {
  PENDING: 'Pendiente',
  IN_PREPARATION: 'En preparación',
  READY: 'Listo',
  DELIVERED: 'Entregado',
  CANCELLED: 'Cancelado',
};

/** Account in the list and the answer of open / request-close / reopen (`docs/06` §3). */
export interface Account {
  readonly id: number;
  readonly ticketNumber: number;
  readonly tableId: number;
  readonly tableNumber: number;
  readonly status: AccountStatus;
  readonly waiterId: number;
  readonly waiterName: string;
  readonly openedAt: string;
  readonly version: number;
  readonly total: number;
  /** Active partial payments and what is left to pay (absent in answers without them). */
  readonly paid?: number;
  readonly balance?: number;
}

export interface AccountItem {
  readonly id: number;
  readonly product: string;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly note: string | null;
  readonly options?: readonly ItemOption[];
  readonly status: ItemStatus;
}

export interface AccountCommand {
  readonly id: number;
  readonly sequence: number;
  readonly sentAt: string;
  readonly items: readonly AccountItem[];
}

/** `GET /accounts/{id}`. `product` and `unitPrice` are the values frozen when the command was sent. */
export interface AccountDetail {
  readonly id: number;
  readonly ticketNumber: number;
  readonly table: { readonly id: number; readonly number: number };
  readonly status: AccountStatus;
  readonly waiterId: number;
  readonly waiterName: string;
  readonly openedAt: string;
  readonly version: number;
  readonly total: number;
  /** Active partial payments and what is left to pay (absent in answers without them). */
  readonly paid?: number;
  readonly balance?: number;
  /** The server accepts new partial payments. */
  readonly partialPaymentsEnabled?: boolean;
  readonly commands: readonly AccountCommand[];
}

/** One line of a command: the note is optional and at most 140 characters. */
export interface CommandLine {
  readonly productId: number;
  readonly quantity: number;
  readonly note?: string;
  /** Ids of the chosen options (omitted when the product has none). */
  readonly optionIds?: readonly number[];
}

export interface SentCommand {
  readonly id: number;
  readonly sequence: number;
  readonly accountVersion: number;
  readonly items: readonly { readonly id: number; readonly status: ItemStatus }[];
}

/** Answer of `POST /accounts/{id}/commands`: `replayed` when the same key had already created the command. */
export interface SendResult {
  readonly command: SentCommand;
  readonly replayed: boolean;
}

/** Answer of `POST /items/{id}/cancel`. */
export interface CancelledItem {
  readonly id: number;
  readonly status: ItemStatus;
  readonly accountVersion: number;
}

/** Dish the user is about to cancel: what the confirmation names. */
export interface CancelTarget {
  readonly id: number;
  readonly product: string;
  readonly quantity: number;
  readonly tableNumber: number;
}

/** Statuses from which the administrator may cancel a dish (with the account `OPEN`). */
export const ADMIN_CANCELLABLE: readonly ItemStatus[] = ['PENDING', 'IN_PREPARATION', 'READY'];

export const MAX_NOTE_LENGTH = 140;

/** Colombian pesos, no decimals. */
export function formatCop(value: number): string {
  return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(value);
}

/** ProblemDetail codes the server answers when a chosen option is no longer valid. */
export const OPTION_ERROR_MESSAGES: Record<string, string> = {
  OPTION_SOLD_OUT: 'Una de las opciones elegidas se agotó. Revisa el pedido y elige otra.',
  OPTION_REQUIRED: 'Falta elegir una opción obligatoria en algún plato. Edita la línea y complétala.',
  OPTION_INVALID: 'Una de las opciones elegidas ya no está disponible. Edita la línea y elige otra.',
};

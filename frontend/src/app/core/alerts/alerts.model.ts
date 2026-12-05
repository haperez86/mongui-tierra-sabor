export const STREAM_URL = '/api/v1/stream';
export const NOTIFICATIONS_URL = '/api/v1/notifications';
export const READY_ITEMS_URL = '/api/v1/waiter/ready-items';

export type NotificationStatus = 'CREATED' | 'RECEIVED' | 'ATTENDED';

/** Pending notification of the waiter (`GET /notifications`): what the "¡Pedido listo!" banner shows. */
export interface ReadyNotification {
  readonly id: number;
  readonly status: NotificationStatus;
  readonly eventSeq: number;
  readonly itemId: number;
  readonly commandId: number;
  readonly accountId: number;
  readonly table: number;
  readonly product: string;
  readonly quantity: number;
  readonly note: string | null;
  readonly readyAt: string;
}

/**
 * "Comanda N de Mesa M completa" summary (`COMMAND_COMPLETE` in `GET /notifications`, docs/06 §7.1). It is not a dish:
 * it never goes into the dish alert list or "Listos", only into the blue banner. `sequence` is the command number,
 * not an ordering key (the order is `eventSeq`).
 */
export interface CommandCompleteNotification {
  readonly id: number;
  readonly status: NotificationStatus;
  readonly eventSeq: number;
  readonly commandId: number;
  readonly accountId: number;
  readonly table: number;
  readonly sequence: number;
}

/** Row of `GET /notifications`: the client discriminates by `kind` (a row without it is a dish, as before T8b). */
export type ItemNotificationRow = ReadyNotification & { readonly kind?: 'ITEM_READY' };
export type CommandCompleteRow = CommandCompleteNotification & { readonly kind: 'COMMAND_COMPLETE' };
export type NotificationRow = ItemNotificationRow | CommandCompleteRow;

/** Data of the `command.complete` event (docs/06 §7.2). */
export interface CommandCompleteEvent {
  readonly notificationId: number;
  readonly commandId: number;
  readonly accountId: number;
  readonly table: number;
  readonly sequence: number;
}

/** Dish that is `READY` and not delivered (`GET /waiter/ready-items`): the "Listos" tab. Direct-sale dishes have no notification. */
export interface ReadyItem {
  readonly itemId: number;
  readonly commandId: number;
  readonly accountId: number;
  readonly table: number;
  readonly product: string;
  readonly quantity: number;
  readonly note: string | null;
  readonly readyAt: string;
  readonly notificationId: number | null;
  readonly notificationStatus: NotificationStatus | null;
}

/** Data of the `item.ready` event (docs/06 §7.1). */
export interface ItemReadyEvent {
  readonly notificationId: number;
  readonly itemId: number;
  readonly table: number;
  readonly product: string;
  readonly quantity: number;
  readonly note: string | null;
  readonly commandId: number;
  readonly accountId: number;
  readonly readyAt: string;
}

/** Live connection state, shown so the waiter knows when to refresh by hand. */
export type Connection = 'offline' | 'connecting' | 'online';

export const RECONNECT_MIN_MS = 3000;
export const RECONNECT_MAX_MS = 30_000;

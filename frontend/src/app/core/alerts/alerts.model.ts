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

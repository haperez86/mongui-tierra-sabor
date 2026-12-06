export const KITCHEN_BOARD_URL = '/api/v1/kitchen/board';
export const KITCHEN_ITEMS_URL = '/api/v1/items';

export type KitchenStatus = 'PENDING' | 'IN_PREPARATION' | 'READY';

/** State of the "¡Pedido listo!" alert of a READY dish and the waiter who gets it (E6-5). Absent when there is none. */
export interface KitchenAlert {
  readonly status: 'CREATED' | 'RECEIVED';
  readonly recipient: string;
}

export interface KitchenItem {
  readonly id: number;
  readonly product: string;
  readonly quantity: number;
  readonly note: string | null;
  readonly status: KitchenStatus;
  readonly readyAt: string | null;
  readonly alert?: KitchenAlert;
}

/** One command with its live kitchen dishes. The board never carries prices (CA-15). */
export interface KitchenTicket {
  readonly commandId: number;
  readonly sequence: number;
  readonly table: number;
  readonly sentAt: string;
  readonly items: readonly KitchenItem[];
}

/** `GET /kitchen/board`. `serverTime` anchors the timers so they do not depend on the device clock. */
export interface KitchenBoard {
  readonly serverTime: string;
  readonly tickets: readonly KitchenTicket[];
}

/** Data of `kds.command.created` (docs/06 §7.2). */
export interface CommandCreatedEvent {
  readonly commandId: number;
  readonly sequence: number;
  readonly sentAt: string;
  readonly table: number;
  readonly items: readonly { id: number; product: string; quantity: number; note: string | null }[];
}

/** Data of `kds.item.updated`: `alert` is present for a READY dish that has a notification. */
export interface ItemUpdatedEvent {
  readonly itemId: number;
  readonly status: string;
  readonly alert?: KitchenAlert;
}

/** Filter of the board: they are views of the same board, not screens (docs/05 §3). */
export type KitchenFilter = 'ALL' | KitchenStatus;

/** Age colors of a ticket (DP-20, UI only): normal under 10 minutes, warning 10 to 15, critical over 15. */
export type TicketAge = 'normal' | 'warn' | 'critical';

export const WARN_AFTER_MS = 10 * 60_000;
export const CRITICAL_AFTER_MS = 15 * 60_000;

export function ticketAge(elapsedMs: number): TicketAge {
  return elapsedMs > CRITICAL_AFTER_MS ? 'critical' : elapsedMs >= WARN_AFTER_MS ? 'warn' : 'normal';
}

/** `mm:ss` (or `h:mm:ss` past an hour) of an elapsed time; never negative. */
export function formatElapsed(elapsedMs: number): string {
  const total = Math.max(0, Math.floor(elapsedMs / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

import { ItemStatus } from '../accounts/accounts.model';

export interface OrderItem {
  readonly id: number;
  readonly product: string;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly note: string | null;
  readonly status: ItemStatus;
}

/** A command with where, who and when (`GET /api/v1/orders`). */
export interface Order {
  readonly commandId: number;
  readonly sequence: number;
  readonly sentAt: string;
  readonly accountId: number;
  readonly ticketNumber: number;
  readonly accountStatus: string;
  readonly tableNumber: number;
  readonly waiterName: string;
  readonly items: readonly OrderItem[];
}

export interface OrdersPage {
  readonly orders: readonly Order[];
  /** True when the result limit left some commands out: narrow the filters. */
  readonly truncated: boolean;
}

export interface OrderQuery {
  readonly from?: string;
  readonly to?: string;
  readonly table?: number;
  readonly status?: ItemStatus;
}

const WHEN = new Intl.DateTimeFormat('es-CO', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'America/Bogota',
});

export function formatWhen(iso: string): string {
  return WHEN.format(new Date(iso));
}

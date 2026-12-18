import { ItemOption } from '../../shared/options/option.model';
import { ItemStatus } from '../accounts/accounts.model';

export interface OrderItem {
  readonly id: number;
  readonly product: string;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly note: string | null;
  readonly options?: readonly ItemOption[];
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

/** One server-side page of commands (`page` is 0-based). */
export interface OrdersPage {
  readonly orders: readonly Order[];
  readonly page: number;
  readonly size: number;
  readonly totalElements: number;
  readonly totalPages: number;
}

export interface OrderQuery {
  readonly from?: string;
  readonly to?: string;
  readonly table?: number;
  readonly status?: ItemStatus;
  readonly page?: number;
  readonly size?: number;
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

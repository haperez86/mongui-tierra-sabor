import { ItemStatus } from '../../features/accounts/accounts.model';
import { ItemOption } from '../options/option.model';
import { Severity, formatElapsed, severityOf } from './status-meta';

/** One dish of a ticket, in the shape every board shows (kitchen and admin map their own models to it). */
export interface BoardItem {
  readonly id: number;
  readonly product: string;
  readonly quantity: number;
  readonly note: string | null;
  /** Chosen options (flavour, brand, type...), shown highlighted under the product name. */
  readonly options?: readonly ItemOption[];
  readonly status: ItemStatus;
  /** When the dish was marked ready; freezes its timer. */
  readonly readyAt?: string | null;
  /** "Mesero avisado…" text of a READY dish, already composed. */
  readonly alertText?: string;
  readonly alertReceived?: boolean;
  /** Pre-formatted line price, only where prices are allowed (never the kitchen). */
  readonly priceText?: string;
}

export interface BoardTicket {
  readonly id: number;
  readonly sequence: number;
  readonly table: number;
  readonly sentAt: string;
  readonly items: readonly BoardItem[];
  /** Extra lines under the header (ticket number, waiter, ...). */
  readonly details?: readonly string[];
  /** Pre-formatted total, when the board is allowed to show prices (never the kitchen). */
  readonly total?: string;
  /** Router link to the account, shown as "Ver cuenta". */
  readonly accountLink?: readonly (string | number)[];
}

export interface BoardColumn {
  readonly status: ItemStatus;
  /** Dishes in this state. */
  readonly count: number;
  readonly cards: readonly { readonly ticket: BoardTicket; readonly items: readonly BoardItem[] }[];
}

const FINISHED: readonly ItemStatus[] = ['READY', 'DELIVERED', 'CANCELLED'];

/** Groups tickets by dish state: a ticket appears in each column that holds at least one of its dishes. */
export function buildColumns(tickets: readonly BoardTicket[], statuses: readonly ItemStatus[]): BoardColumn[] {
  return statuses.map((status) => {
    const cards = tickets
      .map((ticket) => ({ ticket, items: ticket.items.filter((i) => i.status === status) }))
      .filter((c) => c.items.length > 0);
    return { status, count: cards.reduce((n, c) => n + c.items.length, 0), cards };
  });
}

/** A command is finished when none of its dishes is still being worked on: its clock stops. */
export function ticketFinished(ticket: BoardTicket): boolean {
  return ticket.items.length > 0 && ticket.items.every((i) => FINISHED.includes(i.status));
}

/** Elapsed ms of a ticket; a finished one is frozen at its last `readyAt`, or `null` when that moment is unknown. */
export function ticketElapsedMs(ticket: BoardTicket, nowMs: number): number | null {
  const sent = Date.parse(ticket.sentAt);
  if (ticketFinished(ticket)) {
    const last = Math.max(...ticket.items.map((i) => Date.parse(i.readyAt ?? '') || 0));
    if (last > 0) {
      return last - sent;
    }
    return null;
  }
  return nowMs - sent;
}

export function itemElapsedMs(ticket: BoardTicket, item: BoardItem, nowMs: number): number {
  const sent = Date.parse(ticket.sentAt);
  const end = item.status === 'READY' && item.readyAt ? Date.parse(item.readyAt) : nowMs;
  return end - sent;
}

/** `done` for a finished ticket, otherwise the severity of its elapsed time. */
export function ticketSeverity(ticket: BoardTicket, nowMs: number): Severity | 'done' {
  return ticketFinished(ticket) ? 'done' : severityOf(ticketElapsedMs(ticket, nowMs) ?? 0);
}

export { formatElapsed };

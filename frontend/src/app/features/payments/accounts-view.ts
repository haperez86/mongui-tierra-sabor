import { Account, AccountStatus } from '../accounts/accounts.model';

/** Cashier-facing status: icon + text (never color alone). */
export const CASHIER_STATUS: Readonly<Record<AccountStatus, { readonly label: string; readonly icon: string }>> = {
  OPEN: { label: 'Abierta', icon: '◔' },
  PAYMENT_REQUESTED: { label: 'Cuenta solicitada', icon: '🧾' },
  CLOSED: { label: 'Pagada', icon: '✓' },
  CANCELLED: { label: 'Cancelada', icon: '✕' },
};

/** Lower-case and strip accents so "gomez" finds "Gómez". */
export function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

/**
 * Filters the open accounts. The query matches the table number or the ticket (order) number when it is digits
 * (exact number, or the start of it), and the waiter name otherwise. `waiter` is the quick filter (exact name, null = all).
 */
export function filterAccounts(list: readonly Account[], query: string, waiter: string | null): readonly Account[] {
  const q = normalize(query).replace(/^[#]/, '');
  return list.filter((a) => {
    if (waiter !== null && a.waiterName !== waiter) return false;
    if (q === '') return true;
    if (/^\d+$/.test(q)) {
      return String(a.tableNumber) === q || String(a.ticketNumber).startsWith(q);
    }
    return normalize(a.waiterName).includes(q);
  });
}

/** Distinct waiter names, sorted, for the quick filter chips. */
export function waitersOf(list: readonly Account[]): readonly string[] {
  return [...new Set(list.map((a) => a.waiterName))].sort((x, y) => x.localeCompare(y, 'es'));
}

/** "45 min", "1 h 05 min", "Recién abierta". Never negative. */
export function elapsedLabel(openedAt: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - new Date(openedAt).getTime()) / 60_000));
  if (Number.isNaN(minutes) || minutes < 1) return 'Recién abierta';
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  return `${h} h ${String(minutes % 60).padStart(2, '0')} min`;
}

const CLOCK = new Intl.DateTimeFormat('es-CO', { hour: '2-digit', minute: '2-digit', hourCycle: 'h12', timeZone: 'America/Bogota' });
const DATE_TIME = new Intl.DateTimeFormat('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Bogota' });

export const clockOf = (iso: string): string => CLOCK.format(new Date(iso));
export const dateTimeOf = (iso: string): string => DATE_TIME.format(new Date(iso));

/** Accounts that asked for the bill go first; within each group the oldest is first (it has waited the longest). */
export function sortPending(list: readonly Account[]): readonly Account[] {
  const rank = (a: Account) => (a.status === 'PAYMENT_REQUESTED' ? 0 : 1);
  return [...list].sort((x, y) => rank(x) - rank(y) || new Date(x.openedAt).getTime() - new Date(y.openedAt).getTime());
}

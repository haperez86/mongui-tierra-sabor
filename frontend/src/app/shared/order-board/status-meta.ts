import { ITEM_STATUS_LABELS, ItemStatus } from '../../features/accounts/accounts.model';
import { IconName } from '../icons/icon';

/** Action that moves a dish to the next state. Only this one is ever offered as the main button. */
export interface NextAction {
  readonly to: ItemStatus;
  readonly label: string;
}

export interface StatusMeta {
  readonly label: string;
  readonly icon: IconName;
  /** CSS class of the color set (`--status-*` tokens in `_tokens.scss`). */
  readonly css: string;
  readonly next: NextAction | null;
  readonly previous: ItemStatus | null;
}

/** One color + icon + text per dish state, defined once and used by every board of the app. */
export const STATUS_META: Readonly<Record<ItemStatus, StatusMeta>> = {
  PENDING: {
    label: ITEM_STATUS_LABELS.PENDING,
    icon: 'clock',
    css: 'st-pending',
    next: { to: 'IN_PREPARATION', label: 'Iniciar preparación' },
    previous: null,
  },
  IN_PREPARATION: {
    label: ITEM_STATUS_LABELS.IN_PREPARATION,
    icon: 'flame',
    css: 'st-prep',
    next: { to: 'READY', label: 'Marcar listo' },
    previous: 'PENDING',
  },
  READY: {
    label: ITEM_STATUS_LABELS.READY,
    icon: 'check',
    css: 'st-ready',
    // READY → DELIVERED belongs to the waiter, not to the kitchen.
    next: null,
    previous: 'IN_PREPARATION',
  },
  DELIVERED: { label: ITEM_STATUS_LABELS.DELIVERED, icon: 'check-all', css: 'st-delivered', next: null, previous: null },
  CANCELLED: { label: ITEM_STATUS_LABELS.CANCELLED, icon: 'ban', css: 'st-cancelled', next: null, previous: null },
};

/** Columns that are always shown on the kitchen board, in workflow order. */
export const ACTIVE_STATUSES: readonly ItemStatus[] = ['PENDING', 'IN_PREPARATION', 'READY'];
/** Columns collapsed by default behind a toggle (admin board only). */
export const CLOSED_STATUSES: readonly ItemStatus[] = ['DELIVERED', 'CANCELLED'];

/**
 * The backend only allows PENDING → IN_PREPARATION → READY (kitchen) and READY → DELIVERED (waiter); it has no
 * transition back. The "Devolver al estado anterior" button is built but stays off until the API supports it.
 */
export const REVERT_SUPPORTED = false;

export function nextAction(status: ItemStatus): NextAction | null {
  return STATUS_META[status].next;
}

export function previousStatus(status: ItemStatus): ItemStatus | null {
  return STATUS_META[status].previous;
}

// ---- Elapsed-time severity (thresholds in one place) -------------------------------------------------------------

export const WARN_AFTER_MS = 10 * 60_000;
export const CRITICAL_AFTER_MS = 15 * 60_000;

export type Severity = 'normal' | 'warn' | 'critical';

export function severityOf(elapsedMs: number): Severity {
  return elapsedMs > CRITICAL_AFTER_MS ? 'critical' : elapsedMs >= WARN_AFTER_MS ? 'warn' : 'normal';
}

/** Text + icon that accompany the color of a late ticket (never color alone). Empty text when on time. */
export const SEVERITY_META: Readonly<Record<Severity, { readonly text: string; readonly icon: IconName }>> = {
  normal: { text: '', icon: 'clock' },
  warn: { text: 'Demorado', icon: 'alert' },
  critical: { text: 'Muy demorado', icon: 'alert' },
};

/** `mm:ss` (or `h:mm:ss` past an hour) of an elapsed time; never negative. */
export function formatElapsed(elapsedMs: number): string {
  const total = Math.max(0, Math.floor(elapsedMs / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

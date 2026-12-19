import { InjectionToken } from '@angular/core';
import { RECONNECT_MAX_MS, RECONNECT_MIN_MS } from '../alerts/alerts.model';

/** `fetch` used for the live channel (replaceable in tests). `EventSource` cannot send the `Authorization` header. */
export const SSE_FETCH = new InjectionToken<typeof fetch>('SSE_FETCH', {
  providedIn: 'root',
  factory: () => (input, init) => globalThis.fetch(input, init),
});

/** Exponential backoff 3 s → 30 s with ±20 % jitter (docs/06 §7.1). */
export function reconnectDelay(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(RECONNECT_MAX_MS, RECONNECT_MIN_MS * 2 ** attempt);
  return Math.round(base * (0.8 + random() * 0.4));
}

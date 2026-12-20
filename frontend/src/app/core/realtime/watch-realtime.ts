import { effect, inject, untracked } from '@angular/core';
import { RealtimeService, TableReleasedEvent } from './realtime.service';

/**
 * For a screen that lists live data: `reload` runs when a table is released and every time the live channel
 * reconnects (what was missed while offline). Only changes after the screen was created count, so opening the screen
 * never loads twice. `onReleased`, if given, gets the event first (a detail screen can leave an account that no longer
 * exists). Call it in an injection context (a constructor).
 */
export function watchRealtime(options: { reload: () => void; onReleased?: (event: TableReleasedEvent) => void }): void {
  const realtime = inject(RealtimeService);
  let lastRelease = realtime.released()?.n ?? 0;
  let lastReconnect = realtime.reconnected();
  effect(() => {
    const released = realtime.released();
    const reconnected = realtime.reconnected();
    const releasedNow = released !== null && released.n !== lastRelease;
    const reconnectedNow = reconnected !== lastReconnect;
    lastRelease = released?.n ?? 0;
    lastReconnect = reconnected;
    if (!releasedNow && !reconnectedNow) {
      return;
    }
    untracked(() => {
      if (releasedNow && released) {
        options.onReleased?.(released.event);
      }
      options.reload();
    });
  });
}

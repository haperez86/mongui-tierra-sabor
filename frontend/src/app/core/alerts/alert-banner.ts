import { Component, effect, inject, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AlertSound } from './alert-sound';
import { AlertsService } from './alerts.service';

/**
 * "¡Pedido listo!" banner (E6-3): stays on screen until the waiter taps "Entendido". It only reads the alerts
 * the service already holds; it never changes the state of a dish on the server.
 */
@Component({
  selector: 'app-alert-banner',
  imports: [RouterLink],
  templateUrl: './alert-banner.html',
  styleUrl: './alert-banner.scss',
})
export class AlertBanner {
  protected readonly alerts = inject(AlertsService);
  protected readonly sound = inject(AlertSound);

  constructor() {
    effect(() => {
      if (this.alerts.pulse() > 0) {
        untracked(() => this.sound.notify());
      }
    });
  }
}

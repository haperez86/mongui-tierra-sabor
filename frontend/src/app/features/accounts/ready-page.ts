import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { problemMessage } from '../../core/http/problem';
import { AlertsService } from '../../core/alerts/alerts.service';
import { AccountsService } from './accounts.service';

/** "Listos" tab (E6-4): dishes that are READY and not yet delivered, with their notification state. */
@Component({
  selector: 'app-ready-page',
  imports: [RouterLink],
  templateUrl: './ready-page.html',
  styleUrl: './ready-page.scss',
})
export class ReadyPage implements OnInit {
  protected readonly alerts = inject(AlertsService);
  readonly #accounts = inject(AccountsService);

  protected readonly busyId = signal<number | null>(null);
  protected readonly error = signal('');

  ngOnInit(): void {
    void this.alerts.refresh();
  }

  protected async deliver(itemId: number): Promise<void> {
    this.busyId.set(itemId);
    this.error.set('');
    try {
      await this.#accounts.deliver(itemId);
      await this.alerts.refresh();
    } catch (e) {
      this.error.set(problemMessage(e, 'No se pudo marcar como entregado.'));
    } finally {
      this.busyId.set(null);
    }
  }
}

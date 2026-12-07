import { Component, input, output } from '@angular/core';
import { SourceState } from './poller';

const TIME = new Intl.DateTimeFormat('es-CO', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'America/Bogota',
});

export function formatClock(date: Date | null): string {
  return date ? TIME.format(date) : '';
}

/**
 * Frame of a dashboard card: owns the loading, error (with Retry) and "updated at" states of ONE source, so a failing
 * endpoint only affects its own card. The projected content is shown once the source has a value.
 */
@Component({
  selector: 'app-dashboard-card',
  template: `
    <section class="card dash-card" [attr.aria-label]="title()" [attr.aria-busy]="source().status === 'loading'">
      <header class="dash-head">
        <h2 class="section-title">{{ title() }}</h2>
        @if (source().updatedAt; as at) {
          <span class="muted updated" data-testid="updated-at">Actualizado {{ clock(at) }}</span>
        }
      </header>
      @switch (source().status) {
        @case ('loading') {
          <p class="muted" role="status" data-testid="card-loading">Cargando…</p>
        }
        @case ('error') {
          <p class="form-error" role="alert" data-testid="card-error">No se pudo cargar.</p>
          <button type="button" class="btn" data-testid="card-retry" (click)="retry.emit()">Reintentar</button>
        }
        @default {
          <ng-content />
        }
      }
    </section>
  `,
  styles: `
    .dash-head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 4px 12px;
      margin-bottom: 12px;
    }
    .section-title {
      margin: 0;
    }
    .updated {
      font-size: 12px;
    }
  `,
})
export class DashboardCard {
  readonly title = input.required<string>();
  readonly source = input.required<SourceState<unknown>>();
  readonly retry = output<void>();
  protected readonly clock = formatClock;
}

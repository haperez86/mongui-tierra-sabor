import { Component, input, output } from '@angular/core';
import { formatClock } from './dashboard-card';
import { SourceState } from './poller';

/** One indicator of the dashboard with the loading, error (Retry) and "updated at" states of its own source. */
@Component({
  selector: 'app-kpi-tile',
  template: `
    <div class="tile" [attr.aria-busy]="source().status === 'loading'">
      <span class="label">{{ label() }}</span>
      @switch (source().status) {
        @case ('loading') {
          <b class="value muted" data-testid="tile-loading">…</b>
        }
        @case ('error') {
          <span class="form-error" role="alert" data-testid="tile-error">No disponible</span>
          <button type="button" class="btn small" data-testid="tile-retry" (click)="retry.emit()">Reintentar</button>
        }
        @default {
          <b class="value" data-testid="tile-value">{{ value() }}</b>
          @if (hint()) {
            <span class="muted hint">{{ hint() }}</span>
          }
          @if (source().updatedAt; as at) {
            <span class="muted hint" data-testid="updated-at">{{ clock(at) }}</span>
          }
        }
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .tile {
      display: flex;
      flex-direction: column;
      gap: 4px;
      height: 100%;
      padding: 12px;
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: var(--radius-card, 12px);
      box-shadow: var(--shadow);
      min-width: 0;
    }
    .label {
      color: var(--label);
      font-size: 13px;
      font-weight: 700;
    }
    .value {
      font-family: var(--font-title);
      font-size: 1.3rem;
      line-height: 1.15;
      font-variant-numeric: lining-nums tabular-nums;
      overflow-wrap: anywhere;
    }
    .hint {
      font-size: 12px;
    }
    .btn {
      align-self: flex-start;
    }
  `,
})
export class KpiTile {
  readonly label = input.required<string>();
  readonly value = input<string>('');
  readonly hint = input<string>('');
  readonly source = input.required<SourceState<unknown>>();
  readonly retry = output<void>();
  protected readonly clock = formatClock;
}

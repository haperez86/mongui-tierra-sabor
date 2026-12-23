import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatBusinessDate } from '../../shared/dates/business-date';
import { CashSession } from './cash.model';

/**
 * Warning for the administrator when the open shift belongs to a previous business day: nobody can charge until it is
 * closed and a new one is opened. The server decides (`closeRequired`); here only the opening date is formatted.
 */
@Component({
  selector: 'app-close-pending-notice',
  imports: [RouterLink],
  template: `
    @if (session().closeRequired) {
      <div class="notice" role="status" data-testid="close-pending">
        <p>
          <b>La caja del {{ openedOn() }} no se ha cerrado.</b>
          Haz el arqueo, ciérrala y abre un nuevo turno: mientras tanto el cajero no puede cobrar.
        </p>
        @if (showLink()) {
          <a class="btn primary" routerLink="/arqueo" data-testid="close-pending-go">Ir al arqueo</a>
        }
      </div>
    }
  `,
  styles: `
    .notice {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px 14px;
      margin: 0 0 14px;
      padding: 12px 14px;
      border-radius: var(--radius-btn);
      background: var(--busy-bg);
      color: var(--busy);
      font-size: 14px;
    }
    p {
      flex: 1 1 240px;
      margin: 0;
      overflow-wrap: anywhere;
    }
  `,
})
export class ClosePendingNotice {
  readonly session = input.required<CashSession>();
  /** Off where the way to the count is already on screen (Arqueo itself, the dashboard card). */
  readonly showLink = input(true);
  protected readonly openedOn = computed(() => formatBusinessDate(this.session().openedAt));
}

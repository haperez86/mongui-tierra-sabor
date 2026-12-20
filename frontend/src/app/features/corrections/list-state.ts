import { Component, input, output } from '@angular/core';

/**
 * Loading / error / empty wrapper of a list. Shows "Cargando…" (aria-busy) on the first load, an alert with "Reintentar"
 * when the load failed (so a failure never looks like an empty list), the empty text, or the projected list.
 */
@Component({
  selector: 'app-list-state',
  template: `
    @if (failed()) {
      <div class="form-error state-error" role="alert" [attr.data-testid]="testId() + '-error'">
        <span><span aria-hidden="true">⚠ </span>{{ errorText() }}</span>
        <button type="button" class="btn small" [attr.data-testid]="testId() + '-retry'" (click)="retry.emit()">Reintentar</button>
      </div>
    } @else if (loading()) {
      <p class="muted" role="status" aria-busy="true" [attr.data-testid]="testId() + '-loading'">Cargando…</p>
    } @else if (empty()) {
      <p class="muted" [attr.data-testid]="emptyTestId() || testId() + '-empty'">{{ emptyText() }}</p>
    } @else {
      <ng-content />
    }
  `,
  styles: `
    .state-error {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin: 0;
    }
  `,
})
export class ListState {
  readonly testId = input.required<string>();
  readonly loading = input(false);
  readonly failed = input(false);
  readonly empty = input(false);
  readonly emptyTestId = input('');
  readonly emptyText = input('No hay registros.');
  readonly errorText = input('No se pudo cargar la lista.');
  readonly retry = output<void>();
}

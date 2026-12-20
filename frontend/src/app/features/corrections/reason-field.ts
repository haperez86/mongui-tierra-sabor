import { Component, computed, input, model, signal } from '@angular/core';
import { CORRECTION_REASON_MAX, CORRECTION_REASON_MIN } from './corrections.model';

/**
 * Mandatory reason of a correction: labelled textarea with a live "n/200" counter, a "mínimo 10" hint and an inline error
 * once the field was touched and is still too short. The parent reads `value` (two-way) and gates its confirm button
 * with `isReasonValid`.
 */
@Component({
  selector: 'app-reason-field',
  template: `
    <div class="field">
      <label [for]="fieldId()">Motivo (obligatorio)</label>
      <textarea
        [id]="fieldId()"
        rows="3"
        required
        aria-required="true"
        [attr.data-testid]="testId()"
        [attr.maxlength]="max"
        [attr.aria-invalid]="showError() ? 'true' : null"
        [attr.aria-describedby]="fieldId() + '-hint' + (showError() ? ' ' + fieldId() + '-error' : '')"
        [disabled]="disabled()"
        [value]="value()"
        (input)="onInput($event)"
        (blur)="touched.set(true)"
      ></textarea>
      <div class="reason-meta">
        <span [id]="fieldId() + '-hint'" class="muted">Mínimo {{ min }} caracteres, para que la auditoría sea útil.</span>
        <span class="muted counter" aria-live="polite" [attr.data-testid]="testId() + '-counter'">{{ value().length }}/{{ max }}</span>
      </div>
      @if (showError()) {
        <p class="field-error" role="alert" [id]="fieldId() + '-error'" [attr.data-testid]="testId() + '-field-error'">
          <span aria-hidden="true">⚠ </span>Escribe al menos {{ min }} caracteres; te {{ missing() === 1 ? 'falta 1' : 'faltan ' + missing() }}.
        </p>
      }
    </div>
  `,
  styles: `
    .reason-meta {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      font-size: 13px;
    }
    .counter {
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class ReasonField {
  readonly value = model('');
  readonly fieldId = input.required<string>();
  readonly testId = input.required<string>();
  readonly disabled = input(false);

  protected readonly min = CORRECTION_REASON_MIN;
  protected readonly max = CORRECTION_REASON_MAX;
  protected readonly touched = signal(false);
  protected readonly missing = computed(() => Math.max(0, this.min - this.value().trim().length));
  protected readonly showError = computed(() => this.touched() && this.missing() > 0);

  protected onInput(event: Event): void {
    this.touched.set(true);
    this.value.set((event.target as HTMLTextAreaElement).value);
  }
}

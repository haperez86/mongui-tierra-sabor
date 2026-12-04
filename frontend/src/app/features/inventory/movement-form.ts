import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FieldTree, FormField, form, maxLength, submit, validate } from '@angular/forms/signals';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { Dialog } from '../../shared/dialog/dialog';
import { serverFieldErrors } from '../../shared/forms/server-errors';
import {
  Article,
  MAX_MOVEMENT,
  MAX_ON_HAND,
  MAX_REASON,
  MOVEMENT_LABELS,
  MovementType,
  unitLabel,
} from './inventory.model';
import { InventoryService } from './inventory.service';

export const QUANTITY_INVALID = `La cantidad debe ser un entero entre 1 y ${MAX_MOVEMENT}.`;
export const COUNT_INVALID = `El conteo debe ser un entero entre 0 y ${MAX_ON_HAND}.`;
export const REASON_REQUIRED = 'El motivo es obligatorio en un ajuste.';

const QUANTITY_PATTERN = /^\d{1,10}$/;

interface MovementModel {
  type: MovementType;
  quantity: string;
  reason: string;
}

/** True when the failed attempt may or may not have reached the server, so a retry must reuse its key. */
function outcomeUnknown(error: unknown): boolean {
  return error instanceof HttpErrorResponse && (error.status === 0 || error.status >= 500);
}

/**
 * "Registrar movimiento" dialog: entry, exit or adjustment (physical count). An inactive article only admits an
 * adjustment. Each submission carries an idempotency key, kept across retries whose outcome is unknown.
 */
@Component({
  selector: 'app-movement-form',
  imports: [FormField, Dialog],
  templateUrl: './movement-form.html',
  styleUrl: './movement-form.scss',
})
export class MovementForm implements OnInit {
  readonly #service = inject(InventoryService);
  readonly #toast = inject(ToastService);

  readonly article = input.required<Article>();
  readonly saved = output<void>();
  readonly closed = output<void>();

  #key = crypto.randomUUID();

  protected readonly submitting = signal(false);
  protected readonly model = signal<MovementModel>({ type: 'ENTRY', quantity: '', reason: '' });
  protected readonly types = computed<readonly MovementType[]>(() =>
    this.article().active ? ['ENTRY', 'EXIT', 'ADJUSTMENT'] : ['ADJUSTMENT'],
  );
  protected readonly unit = computed(() => unitLabel(this.article()));
  protected readonly labels = MOVEMENT_LABELS;
  protected readonly maxReason = MAX_REASON;
  protected readonly movementForm = form(this.model, (p) => {
    validate(p.quantity, ({ value, valueOf }) => {
      const text = value().trim();
      const adjustment = valueOf(p.type) === 'ADJUSTMENT';
      const max = adjustment ? MAX_ON_HAND : MAX_MOVEMENT;
      const valid = QUANTITY_PATTERN.test(text) && Number(text) <= max && (adjustment || Number(text) >= 1);
      return valid ? undefined : { kind: 'quantity', message: adjustment ? COUNT_INVALID : QUANTITY_INVALID };
    });
    validate(p.reason, ({ value, valueOf }) =>
      valueOf(p.type) === 'ADJUSTMENT' && !value().trim() ? { kind: 'reason', message: REASON_REQUIRED } : undefined,
    );
    maxLength(p.reason, MAX_REASON, { message: `Máximo ${MAX_REASON} caracteres.` });
  });

  /** What the movement will leave in stock, shown before saving (the server decides in the end). */
  protected readonly preview = computed(() => {
    const text = this.model().quantity.trim();
    if (!QUANTITY_PATTERN.test(text)) {
      return null;
    }
    const amount = Number(text);
    const onHand = this.article().quantityOnHand;
    switch (this.model().type) {
      case 'ENTRY':
        return { change: amount, after: onHand + amount };
      case 'EXIT':
        return { change: -amount, after: onHand - amount };
      default:
        return { change: amount - onHand, after: amount };
    }
  });

  ngOnInit(): void {
    // An inactive article only admits an adjustment: start there, so the selected type matches the model sent.
    if (!this.article().active) {
      this.model.update((m) => ({ ...m, type: 'ADJUSTMENT' }));
    }
  }

  protected setType(type: MovementType): void {
    this.model.update((m) => ({ ...m, type }));
  }

  protected errorOf(field: FieldTree<unknown>): string {
    const state = field();
    return state.touched() && state.errors().length ? (state.errors()[0].message ?? '') : '';
  }

  protected onClose(): void {
    this.closed.emit();
  }

  protected async onSubmit(): Promise<void> {
    await submit(this.movementForm, async () => {
      this.submitting.set(true);
      try {
        const m = this.model();
        await this.#service.register(
          this.article().id,
          { type: m.type, quantity: Number(m.quantity.trim()), reason: m.reason.trim() },
          this.#key,
        );
        this.saved.emit();
        return undefined;
      } catch (e) {
        if (!outcomeUnknown(e)) {
          // A definitive answer: the next attempt is a different request and needs its own key.
          this.#key = crypto.randomUUID();
        }
        const mapped = serverFieldErrors(
          e,
          { quantity: this.movementForm.quantity, reason: this.movementForm.reason },
          this.movementForm.quantity,
        );
        if (!mapped) {
          this.#toast.error(problemMessage(e, 'No se pudo registrar el movimiento.'));
        }
        return mapped;
      } finally {
        this.submitting.set(false);
      }
    });
  }
}

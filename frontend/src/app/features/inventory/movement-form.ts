import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FieldTree, FormField, ValidationError, form, maxLength, submit, validate } from '@angular/forms/signals';
import { problemMessage, problemOf } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { Dialog } from '../../shared/dialog/dialog';
import { problemCode } from '../../shared/forms/problem-code';
import { serverFieldErrors } from '../../shared/forms/server-errors';
import {
  Article,
  BASE_UNIT,
  COUNT_STALE,
  DEFAULT_UNITS,
  InputUnit,
  MAX_MOVEMENT,
  MAX_ON_HAND,
  MAX_REASON,
  MOVEMENT_LABELS,
  Movement,
  MovementBody,
  MovementType,
  Presentation,
  REASONS_BY_TYPE,
  REASON_LABELS,
  ReasonCode,
  UNIT_NAMES,
  UnitInfo,
  formatNumber,
  formatQuantity,
  parseDecimal,
  toBase,
} from './inventory.model';
import { InventoryService } from './inventory.service';

export const QUANTITY_INVALID = `La cantidad debe ser un número mayor que 0, con hasta 3 decimales (máximo ${MAX_MOVEMENT} en unidades base).`;
export const COUNT_INVALID = `El conteo debe ser un número entre 0 y ${MAX_ON_HAND} en unidades base, con hasta 3 decimales.`;
export const REASON_REQUIRED = 'El motivo es obligatorio en un ajuste.';
export const PRESENTATIONS_INVALID = 'El número de presentaciones debe ser un entero mayor que 0.';
export const QUANTITY_NOT_EXACT = 'Este artículo se cuenta en unidades enteras: no admite fracciones. Usa gramos o mililitros para cantidades parciales.';
export const COUNT_NO_DIFFERENCE = 'El conteo coincide con la existencia teórica: no hay nada que ajustar.';
export const COUNT_STALE_NOTICE = 'El inventario cambió mientras contabas. Se actualizó la existencia teórica: revisa la diferencia y confirma de nuevo.';

const PRESENTATION_COUNT = /^\d{1,7}$/;

interface MovementModel {
  type: MovementType;
  quantity: string;
  unit: InputUnit;
  /** Selected purchase presentation id as text; empty means none. */
  presentationId: string;
  reasonCode: ReasonCode;
  reason: string;
}

/** True when the failed attempt may or may not have reached the server, so a retry must reuse its key. */
function outcomeUnknown(error: unknown): boolean {
  return error instanceof HttpErrorResponse && (error.status === 0 || error.status >= 500);
}

function signed(change: number, article: Article): string {
  return `${change > 0 ? '+' : change < 0 ? '-' : ''}${formatQuantity(Math.abs(change), article)}`;
}

/**
 * "Registrar movimiento" dialog: entry, exit or adjustment (physical count). Quantities are typed with a unit
 * (or as a number of purchase presentations on entries); stock is always whole base units.
 *
 * A count sends `expectedBefore` (the theoretical stock shown) and `counted`. If the server answers `COUNT_STALE`
 * the dialog stays open, shows the new theoretical stock and waits for an explicit new confirmation with a new key.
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
  protected readonly catalog = signal<readonly UnitInfo[]>(DEFAULT_UNITS);
  protected readonly presentations = signal<readonly Presentation[]>([]);
  /** Theoretical stock the count is based on; replaced by `currentQuantity` after a `COUNT_STALE`. */
  protected readonly expected = signal(0);
  protected readonly stale = signal(false);
  protected readonly result = signal<Movement | null>(null);
  protected readonly model = signal<MovementModel>({
    type: 'ENTRY',
    quantity: '',
    unit: 'UNIT',
    presentationId: '',
    reasonCode: 'PURCHASE',
    reason: '',
  });
  protected readonly types = computed<readonly MovementType[]>(() =>
    this.article().active ? ['ENTRY', 'EXIT', 'ADJUSTMENT'] : ['ADJUSTMENT'],
  );
  protected readonly unitOptions = computed(() => this.catalog().filter((u) => u.unitType === this.article().unitType));
  protected readonly reasonOptions = computed(() => REASONS_BY_TYPE[this.model().type]);
  protected readonly activePresentations = computed(() => this.presentations().filter((p) => p.active));
  protected readonly selectedPresentation = computed(() =>
    this.model().type === 'ENTRY'
      ? this.activePresentations().find((p) => String(p.id) === this.model().presentationId)
      : undefined,
  );
  /** "1 lb = 500 g" reminder, shown when the article admits pounds. */
  protected readonly poundNote = computed(() => {
    const lb = this.unitOptions().find((u) => u.unit === 'LB');
    return lb ? `1 lb = ${formatNumber(lb.factor)} g` : '';
  });
  protected readonly labels = MOVEMENT_LABELS;
  protected readonly reasonLabels = REASON_LABELS;
  protected readonly unitNames = UNIT_NAMES;
  protected readonly maxReason = MAX_REASON;
  protected readonly staleNotice = COUNT_STALE_NOTICE;
  protected readonly format = (base: number) => formatQuantity(base, this.article());

  /** Quantity typed, in base units: `null` when empty, malformed or not an exact whole number of base units. */
  readonly #baseAmount = computed<number | null>(() => {
    const m = this.model();
    const text = m.quantity.trim();
    const presentation = this.selectedPresentation();
    if (presentation) {
      return PRESENTATION_COUNT.test(text) ? Number(text) * presentation.baseQuantity : null;
    }
    const value = parseDecimal(text);
    const factor = this.catalog().find((u) => u.unit === m.unit)?.factor ?? 1;
    return value === null ? null : toBase(value, factor, this.article().unitType !== 'UNIT');
  });

  protected readonly movementForm = form(this.model, (p) => {
    validate(p.quantity, ({ value, valueOf }) => {
      const text = value().trim();
      const type = valueOf(p.type);
      if (valueOf(p.presentationId) && type === 'ENTRY') {
        return PRESENTATION_COUNT.test(text) && Number(text) >= 1
          ? undefined
          : { kind: 'quantity', message: PRESENTATIONS_INVALID };
      }
      const adjustment = type === 'ADJUSTMENT';
      const typed = parseDecimal(text);
      if (typed === null || (!adjustment && typed <= 0)) {
        return { kind: 'quantity', message: adjustment ? COUNT_INVALID : QUANTITY_INVALID };
      }
      const base = this.#baseAmount();
      if (base === null) {
        return { kind: 'quantity', message: QUANTITY_NOT_EXACT };
      }
      if (base > (adjustment ? MAX_ON_HAND : MAX_MOVEMENT)) {
        return { kind: 'quantity', message: adjustment ? COUNT_INVALID : QUANTITY_INVALID };
      }
      return adjustment && base === this.expected() ? { kind: 'quantity', message: COUNT_NO_DIFFERENCE } : undefined;
    });
    validate(p.reason, ({ value, valueOf }) =>
      valueOf(p.type) === 'ADJUSTMENT' && !value().trim() ? { kind: 'reason', message: REASON_REQUIRED } : undefined,
    );
    maxLength(p.reason, MAX_REASON, { message: `Máximo ${MAX_REASON} caracteres.` });
  });

  /** What the movement will leave in stock, shown before saving (the server decides in the end). */
  protected readonly preview = computed(() => {
    const base = this.#baseAmount();
    if (base === null) {
      return null;
    }
    const article = this.article();
    const onHand = article.quantityOnHand;
    switch (this.model().type) {
      case 'ENTRY':
        return `${signed(base, article)} · quedará en ${formatQuantity(onHand + base, article)}`;
      case 'EXIT':
        return `${signed(-base, article)} · quedará en ${formatQuantity(onHand - base, article)}`;
      default: {
        const difference = base - this.expected();
        return `Diferencia: ${difference === 0 ? 'ninguna' : signed(difference, article)} · quedará en ${formatQuantity(base, article)}`;
      }
    }
  });

  ngOnInit(): void {
    const article = this.article();
    this.expected.set(article.quantityOnHand);
    // An inactive article only admits an adjustment: start there, so the selected type matches the model sent.
    this.model.update((m) => ({
      ...m,
      unit: BASE_UNIT[article.unitType],
      ...(article.active ? {} : { type: 'ADJUSTMENT' as const, reasonCode: 'OTHER' as const }),
    }));
    void this.#service.units().then((units) => this.catalog.set(units));
    this.#service
      .presentations(article.id)
      .then((list) => this.presentations.set(list))
      .catch(() => this.presentations.set([]));
  }

  protected setType(type: MovementType): void {
    this.model.update((m) => ({ ...m, type, reasonCode: REASONS_BY_TYPE[type][0], presentationId: '' }));
    this.stale.set(false);
  }

  protected errorOf(field: FieldTree<unknown>): string {
    const state = field();
    return state.touched() && state.errors().length ? (state.errors()[0].message ?? '') : '';
  }

  protected onClose(): void {
    // A registered count stays on screen so the administrator can read the result; closing refreshes the list.
    if (this.result()) {
      this.saved.emit();
    } else {
      this.closed.emit();
    }
  }

  #body(): MovementBody {
    const m = this.model();
    const reason = m.reason.trim();
    const common = { type: m.type, reasonCode: m.reasonCode, ...(reason ? { reason } : {}) };
    if (m.type === 'ADJUSTMENT') {
      // Both amounts go in base units, so the comparison with the server stock is exact whatever unit was typed.
      return {
        ...common,
        expectedBefore: this.expected(),
        counted: this.#baseAmount() ?? 0,
        unit: BASE_UNIT[this.article().unitType],
      };
    }
    const presentation = this.selectedPresentation();
    if (presentation) {
      return { ...common, quantity: Number(m.quantity.trim()), presentationId: presentation.id };
    }
    return { ...common, quantity: parseDecimal(m.quantity) ?? 0, unit: m.unit };
  }

  protected async onSubmit(): Promise<void> {
    await submit(this.movementForm, async () => {
      this.submitting.set(true);
      try {
        const saved = await this.#service.register(this.article().id, this.#body(), this.#key);
        this.stale.set(false);
        if (saved.type === 'ADJUSTMENT') {
          this.result.set(saved);
        } else {
          this.saved.emit();
        }
        return undefined;
      } catch (e) {
        if (!outcomeUnknown(e)) {
          // A definitive answer: the next attempt is a different request and needs its own key.
          this.#key = crypto.randomUUID();
        }
        if (problemCode(e) === COUNT_STALE) {
          const current = (problemOf(e) as { currentQuantity?: unknown } | null)?.currentQuantity;
          if (typeof current === 'number') {
            this.expected.set(current);
          }
          this.stale.set(true);
          return undefined;
        }
        return this.#mapError(e);
      } finally {
        this.submitting.set(false);
      }
    });
  }

  #mapError(e: unknown): ValidationError.WithOptionalFieldTree[] | undefined {
    const status = e instanceof HttpErrorResponse ? e.status : 0;
    const code = problemCode(e);
    if (status === 422 || (status === 409 && code !== 'ITEM_INACTIVE')) {
      return [{ kind: 'server', message: problemMessage(e), fieldTree: this.movementForm.quantity }];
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
  }
}

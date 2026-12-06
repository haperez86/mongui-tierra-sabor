import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { Dialog } from '../../shared/dialog/dialog';
import { problemCode } from '../../shared/forms/problem-code';
import { CopCurrencyPipe, formatCop } from '../../shared/pipes/cop-currency.pipe';
import { CashCount } from './cash-count';
import {
  CASH_ERROR_MESSAGES,
  CASH_RESULT_LABELS,
  CashMovementType,
  CashSession,
  REASON_MAX,
} from './cash.model';
import { CashService } from './cash.service';

export const AMOUNT_INVALID = 'Ingresa un valor entero mayor o igual que cero.';
export const MOVEMENT_AMOUNT_INVALID = 'Ingresa un valor entero mayor que cero.';
export const MOVEMENT_REASON_REQUIRED = 'Indica el concepto del movimiento.';
export const ZERO_BASE_WARNING = 'La base inicial es 0';

/** Whole pesos (digits only), or `null`. */
export function parsePesos(raw: string): number | null {
  const text = raw.trim();
  return /^\d{1,12}$/.test(text) ? Number(text) : null;
}

/** "Caja y Arqueo" (cashier): open the register, record cash movements, count by denomination and close. */
@Component({
  selector: 'app-cash-page',
  imports: [CopCurrencyPipe, CashCount, Dialog],
  templateUrl: './cash-page.html',
  styleUrl: './cash-page.scss',
})
export class CashPage implements OnInit {
  readonly #service = inject(CashService);
  readonly #toast = inject(ToastService);

  protected readonly loading = signal(true);
  protected readonly loadError = signal('');
  /** The open session; `null` means the register is closed. */
  protected readonly session = signal<CashSession | null>(null);
  /** Summary of the session that was just closed (until a new one is opened). */
  protected readonly closed = signal<CashSession | null>(null);
  protected readonly resultLabels = CASH_RESULT_LABELS;
  protected readonly reasonMax = REASON_MAX;
  protected readonly money = formatCop;

  // Opening
  protected readonly openingText = signal('');
  protected readonly opening = signal(false);
  protected readonly openError = signal('');
  protected readonly openingAmount = computed(() => parsePesos(this.openingText()));
  protected readonly zeroBase = computed(() => this.openingAmount() === 0);

  // Movement
  protected readonly movementType = signal<CashMovementType>('IN');
  protected readonly movementAmount = signal('');
  protected readonly movementReason = signal('');
  protected readonly movementBusy = signal(false);
  protected readonly movementError = signal('');
  protected readonly movementTouched = signal(false);
  protected readonly amountError = computed(() =>
    this.movementTouched() && !((parsePesos(this.movementAmount()) ?? 0) >= 1) ? MOVEMENT_AMOUNT_INVALID : '',
  );
  protected readonly reasonError = computed(() => {
    if (!this.movementTouched()) return '';
    const reason = this.movementReason().trim();
    if (!reason) return MOVEMENT_REASON_REQUIRED;
    return reason.length > REASON_MAX ? `Máximo ${REASON_MAX} caracteres.` : '';
  });

  // Closing
  protected readonly confirming = signal(false);
  protected readonly closing = signal(false);
  protected readonly closeError = signal('');
  protected readonly canClose = computed(() => {
    const s = this.session();
    return !!s && s.countedCash !== null && !s.countStale;
  });

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set('');
    try {
      this.session.set(await this.#service.current());
    } catch (e) {
      this.loadError.set(problemMessage(e, 'No se pudo cargar la caja.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected inputOf(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }

  protected setMovementType(event: Event): void {
    this.movementType.set(this.inputOf(event) === 'OUT' ? 'OUT' : 'IN');
    this.movementError.set('');
  }

  protected async open(): Promise<void> {
    const amount = this.openingAmount();
    if (this.opening()) return;
    if (amount === null) {
      this.openError.set(AMOUNT_INVALID);
      return;
    }
    this.opening.set(true);
    this.openError.set('');
    try {
      this.session.set(await this.#service.open(amount));
      this.closed.set(null);
      this.openingText.set('');
      this.#toast.success('Caja abierta.');
    } catch (e) {
      const code = problemCode(e);
      this.openError.set((code && CASH_ERROR_MESSAGES[code]) || problemMessage(e, 'No se pudo abrir la caja.'));
      if (code === 'CASH_ALREADY_OPEN') await this.load();
    } finally {
      this.opening.set(false);
    }
  }

  protected async addMovement(): Promise<void> {
    if (this.movementBusy()) return;
    this.movementTouched.set(true);
    const amount = parsePesos(this.movementAmount());
    if (amount === null || amount < 1 || this.reasonError() || this.amountError()) return;
    this.movementBusy.set(true);
    this.movementError.set('');
    try {
      await this.#service.addMovement({ type: this.movementType(), amount, reason: this.movementReason().trim() });
      this.movementAmount.set('');
      this.movementReason.set('');
      this.movementTouched.set(false);
      // The expected cash and the stale flag are computed by the server: take them from a fresh view.
      this.session.set(await this.#service.current());
      this.#toast.success('Movimiento registrado.');
    } catch (e) {
      const code = problemCode(e);
      this.movementError.set((code && CASH_ERROR_MESSAGES[code]) || problemMessage(e, 'No se pudo registrar el movimiento.'));
      if (code === 'CASH_NOT_OPEN') await this.load();
    } finally {
      this.movementBusy.set(false);
    }
  }

  protected onCountSaved(session: CashSession): void {
    this.session.set(session);
  }

  protected askClose(): void {
    if (!this.canClose()) return;
    this.closeError.set('');
    this.confirming.set(true);
  }

  protected async confirmClose(): Promise<void> {
    if (this.closing()) return;
    this.closing.set(true);
    try {
      const result = await this.#service.close();
      this.confirming.set(false);
      this.closed.set(result);
      this.session.set(null);
      this.#toast.success('Caja cerrada.');
    } catch (e) {
      const code = problemCode(e);
      this.confirming.set(false);
      this.closeError.set((code && CASH_ERROR_MESSAGES[code]) || problemMessage(e, 'No se pudo cerrar la caja.'));
      // The session changed under the cashier (or is gone): show its current state.
      await this.load();
    } finally {
      this.closing.set(false);
    }
  }
}

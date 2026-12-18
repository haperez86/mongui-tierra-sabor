import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { CameraProblem } from '../../shared/scanner/camera-errors';
import { parseTableQr } from '../../shared/scanner/qr-format';
import { QrScanner } from '../../shared/scanner/qr-scanner';
import { OrderFlowError, TableOrderFlow } from './table-order-flow';
import { DiningTable } from './tables.model';
import { TablesService } from './tables.service';

export const INVALID_QR_MESSAGE = 'Este código no es de una mesa de Monguí. Apunta al QR de la mesa e intenta de nuevo.';
export const UNKNOWN_TABLE_MESSAGE = 'No encontramos esa mesa o su QR ya no es válido. Intenta de nuevo o elige la mesa de la lista.';
export const EXISTING_ACCOUNT_MESSAGE = 'Esta mesa ya tiene un pedido abierto, puedes seguir agregando.';
const SUCCESS_DELAY_MS = 800;

type Phase = 'scanning' | 'resolving' | 'success' | 'error';

/**
 * Waiter: full-screen QR scan of a table. A good scan resolves the table, confirms it (vibration, animation and the
 * table number) and goes straight to the order screen; a bad QR or an unknown table says so kindly and lets the
 * waiter retry. Without camera it offers the list of tables.
 */
@Component({
  selector: 'app-scan-table',
  imports: [QrScanner, NgTemplateOutlet],
  templateUrl: './scan-table.html',
  styleUrl: './scan-table.scss',
})
export class ScanTable {
  /** Tables for the manual fallback. */
  readonly tables = input<readonly DiningTable[]>([]);
  readonly closed = output<void>();
  /** The waiter chose a table from the list: the parent continues with number + PIN. */
  readonly picked = output<DiningTable>();

  readonly #service = inject(TablesService);
  readonly #flow = inject(TableOrderFlow);
  readonly #toast = inject(ToastService);

  protected readonly phase = signal<Phase>('scanning');
  protected readonly error = signal('');
  protected readonly tableNumber = signal<number | null>(null);
  protected readonly cameraProblem = signal<CameraProblem | null>(null);
  protected readonly choosing = signal(false);
  protected readonly activeTables = computed(() =>
    this.tables().filter((t) => t.active).sort((a, b) => a.number - b.number),
  );
  protected readonly paused = computed(() => this.phase() !== 'scanning');

  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.#timer));
  }

  /** Handles the raw text read by the camera. */
  async onScanned(text: string): Promise<void> {
    if (this.phase() !== 'scanning') {
      return;
    }
    if (!parseTableQr(text)) {
      this.fail(INVALID_QR_MESSAGE);
      return;
    }
    this.phase.set('resolving');
    try {
      const { table } = await this.#service.resolve({ qr: text.trim() });
      this.tableNumber.set(table.number);
      this.phase.set('success');
      navigator.vibrate?.(120);
      await new Promise<void>((resolve) => (this.#timer = setTimeout(resolve, SUCCESS_DELAY_MS)));
      const { existing } = await this.#flow.enter(table.id);
      if (existing) {
        this.#toast.info(EXISTING_ACCOUNT_MESSAGE);
      }
      this.closed.emit();
    } catch (e) {
      this.fail(e instanceof OrderFlowError ? e.message : problemMessage(e, UNKNOWN_TABLE_MESSAGE));
    }
  }

  protected retry(): void {
    this.error.set('');
    this.tableNumber.set(null);
    this.phase.set('scanning');
  }

  protected onCameraProblem(problem: CameraProblem): void {
    this.cameraProblem.set(problem);
    this.choosing.set(true);
  }

  protected pick(table: DiningTable): void {
    this.picked.emit(table);
  }

  protected fail(message: string): void {
    this.error.set(message);
    this.phase.set('error');
    navigator.vibrate?.([60, 40, 60]);
  }
}

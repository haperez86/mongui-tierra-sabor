import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { CopCurrencyPipe } from '../../shared/pipes/cop-currency.pipe';
import { SalesReport } from './report.model';
import { ReportExportService, ExportTooLargeError } from './report-export.service';
import { ReportsService } from './reports.service';

export const RANGE_INCOMPLETE = 'Indica la fecha inicial y la final del rango.';
export const RANGE_ORDER = 'La fecha inicial no puede ser posterior a la final.';

/** Current month as 'YYYY-MM' in local time. */
export function currentMonth(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export type DownloadId = 'sales' | 'inventory' | 'inventory-movements' | 'cash-history' | 'cash-movements';

/** "Informes" (admin): sales, payment methods, top products and kitchen times for a month or a free range. */
@Component({
  selector: 'app-reports-page',
  imports: [CopCurrencyPipe],
  templateUrl: './reports-page.html',
  styleUrl: './reports-page.scss',
})
export class ReportsPage implements OnInit {
  readonly #service = inject(ReportsService);
  readonly #exports = inject(ReportExportService);

  protected readonly downloads: readonly { readonly id: DownloadId; readonly label: string; readonly hint: string }[] = [
    { id: 'sales', label: 'Reporte de ventas', hint: 'Resumen, medios de pago y productos' },
    { id: 'inventory', label: 'Reporte de inventario', hint: 'Existencias de hoy' },
    { id: 'inventory-movements', label: 'Movimientos de inventario', hint: 'Entradas, salidas y ajustes' },
    { id: 'cash-history', label: 'Historial de caja', hint: 'Turnos cerrados con sus totales' },
    { id: 'cash-movements', label: 'Movimientos de caja', hint: 'Ingresos y egresos de los turnos' },
  ];
  protected readonly downloading = signal<DownloadId | null>(null);
  protected readonly downloadError = signal('');

  protected readonly month = signal(currentMonth());
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly formError = signal('');
  protected readonly report = signal<SalesReport | null>(null);

  /** Methods that collected something in the period; the others are one muted line, not a list of zeros. */
  protected readonly usedMethods = computed(() => (this.report()?.paymentMethods ?? []).filter((m) => m.payments > 0));
  protected readonly unusedMethods = computed(() => (this.report()?.paymentMethods ?? []).filter((m) => m.payments === 0));
  protected readonly unusedNames = computed(() => this.unusedMethods().map((m) => m.name).join(', '));
  readonly #maxMethod = computed(() => Math.max(0, ...this.usedMethods().map((m) => m.total)));

  /** Width of the bar of a method, relative to the one that collected the most (a real proportion, not a percentage). */
  protected barWidth(total: number): number {
    return this.#maxMethod() > 0 ? Math.max(2, Math.round((total / this.#maxMethod()) * 100)) : 0;
  }

  protected async download(id: DownloadId): Promise<void> {
    const report = this.report();
    if (!report || this.downloading()) return;
    this.downloading.set(id);
    this.downloadError.set('');
    const range = { from: report.period.from, to: report.period.to };
    try {
      switch (id) {
        case 'sales':
          this.#exports.sales(report);
          break;
        case 'inventory':
          await this.#exports.inventory();
          break;
        case 'inventory-movements':
          await this.#exports.inventoryMovements(range);
          break;
        case 'cash-history':
          await this.#exports.cashHistory(range);
          break;
        case 'cash-movements':
          await this.#exports.cashMovements(range);
          break;
      }
    } catch (e) {
      this.downloadError.set(e instanceof ExportTooLargeError ? e.message : problemMessage(e, 'No se pudo generar el reporte. Inténtalo de nuevo.'));
    } finally {
      this.downloading.set(null);
    }
  }

  ngOnInit(): void {
    void this.load();
  }

  protected onInput(target: 'month' | 'from' | 'to', event: Event): void {
    this[target].set((event.target as HTMLInputElement).value);
  }

  protected clearRange(): void {
    this.from.set('');
    this.to.set('');
    void this.load();
  }

  protected async load(): Promise<void> {
    this.formError.set('');
    const from = this.from();
    const to = this.to();
    if (!!from !== !!to) {
      this.formError.set(RANGE_INCOMPLETE);
      return;
    }
    if (from && to && from > to) {
      this.formError.set(RANGE_ORDER);
      return;
    }
    this.loading.set(true);
    this.error.set('');
    try {
      this.report.set(await this.#service.sales({ month: this.month(), from, to }));
    } catch (e) {
      this.report.set(null);
      this.error.set(problemMessage(e, 'No se pudo cargar el informe.'));
    } finally {
      this.loading.set(false);
    }
  }
}

import { HttpClient, HttpParams } from '@angular/common/http';
import { Service, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CsvBlock, downloadCsv, toCsv } from '../../shared/export/csv';
import { businessToday, formatBusinessDateTime, formatIsoDate } from '../../shared/dates/business-date';
import { CashService } from '../cash/cash.service';
import { CASH_RESULT_LABELS, ClosedCashHistoryRow } from '../cash/cash.model';
import { ITEMS_URL, INVENTORY_URL } from '../inventory/inventory.service';
import { Article, ITEM_TYPE_LABELS, MOVEMENT_LABELS, Movement, MovementPage, REASON_LABELS } from '../inventory/inventory.model';
import { SalesReport } from './report.model';

/** Most rows a download collects. Beyond it the file is refused, never silently cut: the user narrows the dates. */
export const EXPORT_MAX_MOVEMENTS = 10_000;
export const EXPORT_MAX_SESSIONS = 200;
const PAGE = 50;

export class ExportTooLargeError extends Error {}

/** `{from, to}` as 'YYYY-MM-DD' (the range the sales report resolved on the server). */
export interface ExportRange {
  readonly from: string;
  readonly to: string;
}

function span(range: ExportRange): string {
  return `${range.from}_a_${range.to}`;
}

const RESULT_TEXT = CASH_RESULT_LABELS;

/**
 * The downloadable reports of the administrator. Each one reads the real data through the endpoints the screens already
 * use (nothing is simulated) and applies the filter of the screen. Quantities of inventory are in the article's base unit.
 */
@Service()
export class ReportExportService {
  readonly #http = inject(HttpClient);
  readonly #cash = inject(CashService);

  /** Sales: the report as shown (summary, payment methods, products and kitchen), with totals. */
  sales(report: SalesReport): void {
    const methods = report.paymentMethods;
    const blocks: CsvBlock[] = [
      {
        title: `Reporte de ventas del ${formatIsoDate(report.period.from)} al ${formatIsoDate(report.period.to)}`,
        headers: ['Cuentas cobradas', 'Total recaudado (COP)', 'Ticket promedio (COP)'],
        rows: [[report.accounts, report.collected, report.averageTicket]],
      },
      ...(report.writtenOffTotal
        ? [{ title: 'Saldo no cobrado', headers: ['Cuentas', 'Valor (COP)'], rows: [[report.writtenOffAccounts ?? 0, report.writtenOffTotal]] }]
        : []),
      {
        title: 'Medios de pago',
        headers: ['Medio', 'Pagos', 'Total (COP)'],
        rows: methods.map((m) => [m.name, m.payments, m.total]),
        totals: ['Total', methods.reduce((n, m) => n + m.payments, 0), methods.reduce((n, m) => n + m.total, 0)],
      },
      {
        title: 'Productos más vendidos',
        headers: ['Producto', 'Unidades', 'Valor (COP)'],
        rows: report.topProducts.map((p) => [p.name, p.units, p.value]),
        totals: report.topProducts.length
          ? ['Total', report.topProducts.reduce((n, p) => n + p.units, 0), report.topProducts.reduce((n, p) => n + p.value, 0)]
          : undefined,
      },
      {
        title: 'Tiempos de cocina',
        headers: ['Platos', 'Promedio (min)', 'Máximo (min)'],
        rows: report.kitchen.dishes ? [[report.kitchen.dishes, report.kitchen.averageMinutes, report.kitchen.maxMinutes]] : [],
      },
    ];
    downloadCsv(`ventas_${span(report.period)}.csv`, toCsv(blocks));
  }

  /** Inventory: every article with its stock today (not a period report). */
  async inventory(): Promise<void> {
    const items = await firstValueFrom(this.#http.get<Article[]>(ITEMS_URL));
    const status = (a: Article) => (a.lowLevel === 'OUT' ? 'Agotado' : a.lowLevel === 'LOW' ? 'Bajo mínimo' : 'Normal');
    const csv = toCsv([
      {
        title: `Inventario al ${formatIsoDate(businessToday())}`,
        headers: ['Artículo', 'Tipo', 'Unidad base', 'Existencias', 'Mínimo', 'Estado', 'Activo', 'Productos vinculados'],
        rows: items.map((a) => [
          a.name,
          ITEM_TYPE_LABELS[a.itemType],
          a.unitType === 'GRAM' ? 'g' : a.unitType === 'MILLILITER' ? 'ml' : a.unit,
          a.quantityOnHand,
          a.minStock ?? null,
          status(a),
          a.active ? 'Sí' : 'No',
          a.linkedProductCount,
        ]),
        totals: ['Total de artículos', items.length],
      },
    ]);
    downloadCsv(`inventario_${businessToday()}.csv`, csv);
  }

  /** Inventory movements of the range, newest first, paged on the server and joined here. */
  async inventoryMovements(range: ExportRange): Promise<void> {
    const rows: Movement[] = [];
    let page = 0;
    let total = 0;
    do {
      const params = new HttpParams().set('from', range.from).set('to', range.to).set('page', page).set('size', PAGE);
      const result = await firstValueFrom(this.#http.get<MovementPage>(`${INVENTORY_URL}/movements`, { params }));
      total = result.totalElements;
      if (total > EXPORT_MAX_MOVEMENTS) {
        throw new ExportTooLargeError(`Hay ${total} movimientos en ese rango; el máximo por archivo es ${EXPORT_MAX_MOVEMENTS}. Acorta las fechas.`);
      }
      rows.push(...result.content);
      page = result.page + 1;
      if (page >= result.totalPages) break;
    } while (true);
    const csv = toCsv([
      {
        title: `Movimientos de inventario del ${formatIsoDate(range.from)} al ${formatIsoDate(range.to)}`,
        headers: ['Fecha', 'Artículo', 'Tipo', 'Motivo', 'Cantidad (unidad base)', 'Existencias después', 'Detalle', 'Usuario'],
        rows: rows.map((m) => [
          formatBusinessDateTime(m.createdAt),
          m.itemName,
          MOVEMENT_LABELS[m.type],
          m.reasonCode ? REASON_LABELS[m.reasonCode] : '',
          m.quantityChange,
          m.quantityAfter,
          m.reason ?? m.inputLabel ?? '',
          m.userName,
        ]),
        totals: ['Total de movimientos', rows.length],
      },
    ]);
    downloadCsv(`movimientos-inventario_${span(range)}.csv`, csv);
  }

  /** Closed cash sessions of the range with their figures and totals. */
  async cashHistory(range: ExportRange): Promise<void> {
    const sessions = await this.#closedSessions(range);
    const sum = (pick: (s: ClosedCashHistoryRow) => number) => sessions.reduce((n, s) => n + pick(s), 0);
    const csv = toCsv([
      {
        title: `Historial de caja del ${formatIsoDate(range.from)} al ${formatIsoDate(range.to)}`,
        headers: ['Turno', 'Apertura', 'Abierta por', 'Cierre', 'Cerrada por', 'Base (COP)', 'Ventas en efectivo (COP)', 'Ingresos (COP)', 'Egresos (COP)', 'Esperado (COP)', 'Contado (COP)', 'Diferencia (COP)', 'Resultado', 'Observaciones'],
        rows: sessions.map((s) => [
          s.id, formatBusinessDateTime(s.openedAt), s.openedBy, formatBusinessDateTime(s.closedAt), s.closedBy,
          s.openingAmount, s.cashSales, s.cashIn, s.cashOut, s.expectedCash, s.countedCash, s.difference, RESULT_TEXT[s.result], s.observations ?? '',
        ]),
        totals: ['Total', '', '', '', '', sum((s) => s.openingAmount), sum((s) => s.cashSales), sum((s) => s.cashIn), sum((s) => s.cashOut), sum((s) => s.expectedCash), sum((s) => s.countedCash), sum((s) => s.difference), '', ''],
      },
    ]);
    downloadCsv(`historial-caja_${span(range)}.csv`, csv);
  }

  /** Cash movements (in/out) of every closed session of the range, one request per session, four at a time. */
  async cashMovements(range: ExportRange): Promise<void> {
    const sessions = await this.#closedSessions(range);
    const details = new Array<Awaited<ReturnType<CashService['session']>>>(sessions.length);
    let next = 0;
    const worker = async () => {
      while (next < sessions.length) {
        const i = next++;
        details[i] = await this.#cash.session(sessions[i].id);
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, sessions.length) }, worker));
    const rows = details.flatMap((d) =>
      d.movements.map((m) => [d.id, formatBusinessDateTime(m.createdAt), m.type === 'IN' ? 'Ingreso' : 'Egreso', m.reason, m.userName, m.type === 'IN' ? m.amount : -m.amount] as const),
    );
    const csv = toCsv([
      {
        title: `Movimientos de caja del ${formatIsoDate(range.from)} al ${formatIsoDate(range.to)}`,
        headers: ['Turno', 'Fecha', 'Tipo', 'Concepto', 'Usuario', 'Valor (COP, egreso en negativo)'],
        rows,
        totals: ['Total neto', '', '', '', '', rows.reduce((n, r) => n + r[5], 0)],
      },
    ]);
    downloadCsv(`movimientos-caja_${span(range)}.csv`, csv);
  }

  async #closedSessions(range: ExportRange): Promise<ClosedCashHistoryRow[]> {
    const sessions: ClosedCashHistoryRow[] = [];
    let page = 0;
    do {
      const result = await this.#cash.history({ from: range.from, to: range.to, page, size: PAGE });
      if (result.totalElements > EXPORT_MAX_SESSIONS) {
        throw new ExportTooLargeError(`Hay ${result.totalElements} turnos en ese rango; el máximo por archivo es ${EXPORT_MAX_SESSIONS}. Acorta las fechas.`);
      }
      sessions.push(...(result.sessions as readonly ClosedCashHistoryRow[]));
      page = result.page + 1;
      if (page >= result.totalPages) break;
    } while (true);
    return sessions;
  }
}

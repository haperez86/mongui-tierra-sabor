import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { BUSINESS_TIME_ZONE } from '../../../shared/dates/business-date';
import { CopCurrencyPipe } from '../../../shared/pipes/cop-currency.pipe';
import { ClosePendingNotice } from '../../cash/close-pending-notice';
import { DashboardCard, formatClock } from './dashboard-card';
import {
  formatAge,
  summarizeAccounts,
  summarizeKitchen,
  summarizeStock,
  summarizeTables,
} from './dashboard.model';
import { DashboardService } from './dashboard.service';
import { KpiTile } from './kpi-tile';

const DAY = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: BUSINESS_TIME_ZONE });

interface QuickLink {
  readonly id: string;
  readonly title: string;
  readonly hint: string;
  readonly path: string;
}

/**
 * Administrator's control center. Only the administrator's home creates it, so the six requests (sales, cash,
 * accounts, tables, kitchen board, stock alerts) are never made for any other role. Each card loads, fails and
 * retries on its own.
 */
@Component({
  selector: 'app-admin-dashboard',
  imports: [RouterLink, ClosePendingNotice, CopCurrencyPipe, DashboardCard, KpiTile],
  providers: [DashboardService],
  templateUrl: './admin-dashboard.html',
  styleUrl: './admin-dashboard.scss',
})
export class AdminDashboard {
  protected readonly data = inject(DashboardService);
  protected readonly user = inject(AuthService).user;
  protected readonly day = DAY.format(new Date());
  protected readonly clock = formatClock;
  protected readonly age = formatAge;
  protected readonly toDate = (iso: string) => new Date(iso);

  protected readonly links: readonly QuickLink[] = [
    { id: 'mesas', title: 'Mesas', hint: 'Salón y códigos QR', path: '/mesas' },
    { id: 'cocina', title: 'Cocina', hint: 'Tablero en vivo', path: '/cocina' },
    { id: 'pedidos', title: 'Pedidos', hint: 'Comandas del día', path: '/pedidos' },
    { id: 'inventario', title: 'Inventario', hint: 'Existencias y alertas', path: '/inventario' },
    { id: 'informes', title: 'Informes', hint: 'Ventas y medios de pago', path: '/informes' },
    { id: 'usuarios', title: 'Usuarios', hint: 'Equipo y perfiles', path: '/usuarios' },
  ];

  protected readonly sales = computed(() => this.data.sales.state().data);
  /** `undefined` while there is no answer; `null` is the closed register. */
  protected readonly session = computed(() => this.data.cash.state().data);
  protected readonly accounts = computed(() => {
    const list = this.data.accounts.state().data;
    return list ? summarizeAccounts(list) : null;
  });
  protected readonly tables = computed(() => {
    const list = this.data.tables.state().data;
    return list ? summarizeTables(list) : null;
  });
  protected readonly kitchen = computed(() => {
    const board = this.data.kitchen.state().data;
    return board ? summarizeKitchen(board) : null;
  });
  protected readonly stock = computed(() => {
    const alerts = this.data.stock.state().data;
    return alerts ? summarizeStock(alerts) : null;
  });

  constructor() {
    this.data.start();
  }
}

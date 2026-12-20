import { httpResource } from '@angular/common/http';
import { Component, computed, effect, inject, resource, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ToastService } from '../../core/notifications/toast.service';
import { RealtimeService } from '../../core/realtime/realtime.service';
import { watchRealtime } from '../../core/realtime/watch-realtime';
import { formatCop, ITEM_STATUS_LABELS, ItemStatus } from '../accounts/accounts.model';
import { ReleaseTableDialog } from '../tables/release-table-dialog';
import { DiningTable, Released } from '../tables/tables.model';
import { TABLES_URL } from '../tables/tables.service';
import { ListState } from './list-state';
import { cashStatusLabel, CashSessionRow, methodLabel, OpenAccount, OpenAccountItem, PaidAccount, ResetResult } from './corrections.model';
import { CorrectionsService } from './corrections.service';
import { RemoveItemDialog } from './remove-item-dialog';
import { ResetDataDialog } from './reset-data-dialog';
import { VoidAccountDialog } from './void-account-dialog';
import { VoidCashDialog } from './void-cash-dialog';

/**
 * Administrator corrections hub: free a table, remove a product, void a paid account, void a cash session and reset the
 * operational data. Every action asks for a reason and is recorded in the audit trail. The lists reload on the live
 * events (table released, account/cash voided, data reset) and on reconnection.
 */
@Component({
  selector: 'app-corrections-page',
  imports: [RouterLink, ListState, ReleaseTableDialog, RemoveItemDialog, VoidAccountDialog, VoidCashDialog, ResetDataDialog],
  styleUrl: './corrections-page.scss',
  template: `
    <div class="page-head">
      <div>
        <div class="eyebrow">Administración</div>
        <h1>Correcciones</h1>
        <p class="muted">Corrige errores sin tocar la base de datos. Cada acción pide un motivo y queda en la auditoría.</p>
      </div>
      <a class="btn" routerLink="/correcciones/auditoria" data-testid="open-audit">Ver auditoría</a>
    </div>

    <section class="card" aria-labelledby="c-release">
      <h2 id="c-release" class="section-title">Liberar mesa</h2>
      <p class="desc" data-testid="desc-release">Libera una mesa que quedó ocupada por error.</p>
      <p class="impact-line" data-testid="impact-release"><span aria-hidden="true">⚠</span> <span>La mesa queda libre; si tenía pedidos, solo el administrador puede forzarlo con un motivo.</span></p>
      <app-list-state testId="tables" [loading]="loading(tables)" [failed]="tables.status() === 'error'" [empty]="occupiedTables().length === 0" emptyTestId="no-occupied" emptyText="No hay mesas ocupadas." errorText="No se pudieron cargar las mesas." (retry)="tables.reload()">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th scope="col">Mesa</th><th scope="col">Mesero</th><th scope="col">Pedidos</th><th scope="col"><span class="sr-only">Acciones</span></th></tr>
            </thead>
            <tbody>
              @for (t of occupiedTables(); track t.id) {
                <tr data-testid="occupied-table">
                  <td class="cell-name"><b>Mesa {{ t.number }}</b></td>
                  <td data-label="Mesero">{{ t.account?.waiter?.name ?? '—' }}</td>
                  <td data-label="Pedidos">{{ t.account?.hasOrders ? 'Con pedidos' : 'Sin pedidos' }}</td>
                  <td class="cell-actions">
                    <button type="button" class="btn small danger" data-testid="release-table" [attr.aria-label]="'Liberar la mesa ' + t.number" (click)="releasingId.set(t.id)">Liberar</button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </app-list-state>
    </section>

    <section class="card" aria-labelledby="c-remove">
      <h2 id="c-remove" class="section-title">Quitar producto</h2>
      <p class="desc" data-testid="desc-remove">Quita un plato de una cuenta abierta (pedido equivocado o repetido).</p>
      <p class="impact-line" data-testid="impact-remove"><span aria-hidden="true">⚠</span> <span>El plato queda cancelado y el total de la cuenta baja.</span></p>
      <app-list-state testId="open" [loading]="loading(openAccounts)" [failed]="openAccounts.status() === 'error'" [empty]="openList().length === 0" emptyTestId="no-open" emptyText="No hay cuentas abiertas." errorText="No se pudieron cargar las cuentas abiertas." (retry)="openAccounts.reload()">
        @for (a of openList(); track a.accountId) {
          <div class="account" data-testid="open-account">
            <h3 class="account-head">Mesa {{ a.tableNumber }} · ticket #{{ a.ticketNumber }}</h3>
            <p class="muted account-sub">{{ a.waiterName }} · total {{ money(a.total) }}</p>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr><th scope="col">Producto</th><th scope="col">Cantidad</th><th scope="col">Valor</th><th scope="col">Estado</th><th scope="col"><span class="sr-only">Acciones</span></th></tr>
                </thead>
                <tbody>
                  @for (i of a.items; track i.itemId) {
                    <tr data-testid="open-item">
                      <td class="cell-name"><b>{{ i.productName }}</b></td>
                      <td data-label="Cantidad">{{ i.quantity }}</td>
                      <td data-label="Valor">{{ money(i.subtotal) }}</td>
                      <td data-label="Estado">{{ itemStatus(i.status) }}</td>
                      <td class="cell-actions">
                        <button type="button" class="btn small danger" data-testid="remove-item" [attr.aria-label]="'Quitar ' + i.productName + ' de la mesa ' + a.tableNumber" (click)="removing.set({ accountId: a.accountId, itemId: i.itemId })">Quitar</button>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        }
      </app-list-state>
    </section>

    <section class="card" aria-labelledby="c-void-account">
      <h2 id="c-void-account" class="section-title">Anular cuenta cobrada</h2>
      <p class="desc" data-testid="desc-void-account">Anula una cuenta que ya se cobró (cobro hecho por error).</p>
      <p class="impact-line" data-testid="impact-void-account"><span aria-hidden="true">⚠</span> <span>El pago dejará de contar en caja e informes.</span></p>
      <app-list-state testId="paid" [loading]="loading(paidAccounts)" [failed]="paidAccounts.status() === 'error'" [empty]="paidList().length === 0" emptyText="No hay cobros recientes." errorText="No se pudieron cargar los cobros." (retry)="paidAccounts.reload()">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th scope="col">Ticket</th><th scope="col">Mesa</th><th scope="col">Total</th><th scope="col">Medios de pago</th><th scope="col">Disponibilidad</th><th scope="col"><span class="sr-only">Acciones</span></th></tr>
            </thead>
            <tbody>
              @for (p of paidList(); track p.accountId) {
                <tr data-testid="paid-account">
                  <td class="cell-name"><b>Ticket #{{ p.ticketNumber }}</b></td>
                  <td data-label="Mesa">{{ p.tableNumber }}</td>
                  <td data-label="Total">{{ money(p.total) }}</td>
                  <td data-label="Medios de pago">{{ methods(p.methods) }}</td>
                  <td data-label="Disponibilidad">
                    @if (p.voidable) {
                      <span>Se puede anular</span>
                    } @else {
                      <span class="blocked" data-testid="blocked-reason"><span aria-hidden="true">⛔ </span>No se puede anular: {{ p.blockedReason }}</span>
                    }
                  </td>
                  <td class="cell-actions">
                    <button type="button" class="btn small danger" data-testid="void-account" [attr.aria-label]="'Anular la cuenta cobrada del ticket ' + p.ticketNumber" [disabled]="!p.voidable" (click)="voidingAccountId.set(p.accountId)">Anular cuenta</button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </app-list-state>
    </section>

    <section class="card" aria-labelledby="c-void-cash">
      <h2 id="c-void-cash" class="section-title">Anular caja</h2>
      <p class="desc" data-testid="desc-void-cash">Anula una caja sin pagos activos (abierta por error o con datos de prueba).</p>
      <p class="impact-line" data-testid="impact-void-cash"><span aria-hidden="true">⚠</span> <span>La caja y sus movimientos quedan anulados; podrás abrir una nueva.</span></p>
      <app-list-state testId="cash" [loading]="loading(cashSessions)" [failed]="cashSessions.status() === 'error'" [empty]="cashList().length === 0" emptyText="No hay cajas recientes." errorText="No se pudieron cargar las cajas." (retry)="cashSessions.reload()">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th scope="col">Caja</th><th scope="col">Estado</th><th scope="col">Pagos activos</th><th scope="col">Disponibilidad</th><th scope="col"><span class="sr-only">Acciones</span></th></tr>
            </thead>
            <tbody>
              @for (c of cashList(); track c.id) {
                <tr data-testid="cash-session">
                  <td class="cell-name"><b>Caja #{{ c.id }}</b></td>
                  <td data-label="Estado">{{ cashStatus(c.status) }}</td>
                  <td data-label="Pagos activos">{{ c.activePayments }}</td>
                  <td data-label="Disponibilidad">
                    @if (c.voidable) {
                      <span>Se puede anular</span>
                    } @else {
                      <span class="blocked" data-testid="blocked-reason"><span aria-hidden="true">⛔ </span>No se puede anular: {{ c.blockedReason }}</span>
                    }
                  </td>
                  <td class="cell-actions">
                    <button type="button" class="btn small danger" data-testid="void-cash" [attr.aria-label]="'Anular la caja ' + c.id" [disabled]="!c.voidable" (click)="voidingCashId.set(c.id)">Anular caja</button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </app-list-state>
    </section>

    <section class="card danger-zone" aria-labelledby="c-reset" data-testid="danger-zone">
      <h2 id="c-reset" class="section-title"><span aria-hidden="true">⚠ </span>Zona de peligro: reiniciar datos operativos</h2>
      <p class="desc" data-testid="desc-reset">Deja el sistema en cero para empezar a operar de nuevo. Antes se hace un respaldo automático.</p>
      <p class="impact-line" data-testid="impact-reset"><span aria-hidden="true">⚠</span> <span>Borra cuentas, comandas, pagos y cajas; conserva usuarios, menú, inventario y mesas. No se puede deshacer.</span></p>
      <button type="button" class="btn btn-danger-solid" data-testid="open-reset" (click)="resetting.set(true)">Reiniciar datos…</button>
    </section>

    @if (releasing(); as t) {
      <app-release-table-dialog [table]="t" [canForce]="true" (released)="onReleased($event)" (stale)="reloadAll()" (closed)="releasingId.set(null)" />
    }
    @if (removeTarget(); as target) {
      <app-remove-item-dialog [account]="target.account" [item]="target.item" (done)="onDone('Producto quitado de la cuenta. El total se actualizó.', removing)" (stale)="reloadAll()" (closed)="removing.set(null)" />
    }
    @if (voidingAccount(); as p) {
      <app-void-account-dialog [account]="p" (done)="onDone('Cuenta cobrada anulada. El pago ya no cuenta en caja ni informes.', voidingAccountId)" (stale)="reloadAll()" (closed)="voidingAccountId.set(null)" />
    }
    @if (voidingCash(); as c) {
      <app-void-cash-dialog [session]="c" (done)="onDone('Caja anulada. Ya puedes abrir una nueva.', voidingCashId)" (stale)="reloadAll()" (closed)="voidingCashId.set(null)" />
    }
    @if (resetting()) {
      <app-reset-data-dialog (done)="onReset($event)" (closed)="resetting.set(false)" />
    }
  `,
})
export class CorrectionsPage {
  readonly #service = inject(CorrectionsService);
  readonly #toast = inject(ToastService);
  readonly #realtime = inject(RealtimeService);

  protected readonly tables = httpResource<DiningTable[]>(() => TABLES_URL);
  protected readonly openAccounts = resource({ loader: () => this.#service.openAccounts() });
  protected readonly paidAccounts = resource({ loader: () => this.#service.paidAccounts() });
  protected readonly cashSessions = resource({ loader: () => this.#service.cashSessions() });
  protected readonly money = formatCop;
  protected readonly itemStatus = (status: string) => ITEM_STATUS_LABELS[status as ItemStatus] ?? status;
  protected readonly cashStatus = cashStatusLabel;
  protected readonly methods = (codes: readonly string[]) => codes.map(methodLabel).join(', ') || '—';

  /** First load only: later reloads keep showing the current rows. */
  protected loading(res: { hasValue(): boolean; status(): string }): boolean {
    return !res.hasValue() && res.status() !== 'error';
  }

  protected readonly openList = computed(() => (this.openAccounts.hasValue() ? this.openAccounts.value() : []));
  protected readonly paidList = computed(() => (this.paidAccounts.hasValue() ? this.paidAccounts.value() : []));
  protected readonly cashList = computed(() => (this.cashSessions.hasValue() ? this.cashSessions.value() : []));

  protected readonly occupiedTables = computed(() =>
    this.tables.hasValue() ? this.tables.value().filter((t) => t.status === 'OCCUPIED').sort((a, b) => a.number - b.number) : [],
  );

  protected readonly releasingId = signal<number | null>(null);
  protected readonly removing = signal<{ accountId: number; itemId: number } | null>(null);
  protected readonly voidingAccountId = signal<number | null>(null);
  protected readonly voidingCashId = signal<number | null>(null);
  protected readonly resetting = signal(false);

  /** Dialogs follow the lists: after a reload a row that disappeared closes its dialog instead of acting on stale data. */
  protected readonly releasing = computed(() => this.occupiedTables().find((t) => t.id === this.releasingId()) ?? null);
  protected readonly removeTarget = computed<{ account: OpenAccount; item: OpenAccountItem } | null>(() => {
    const target = this.removing();
    const account = this.openList().find((a) => a.accountId === target?.accountId);
    const item = account?.items.find((i) => i.itemId === target?.itemId);
    return account && item ? { account, item } : null;
  });
  protected readonly voidingAccount = computed<PaidAccount | null>(
    () => this.paidList().find((p) => p.accountId === this.voidingAccountId()) ?? null,
  );
  protected readonly voidingCash = computed<CashSessionRow | null>(
    () => this.cashList().find((c) => c.id === this.voidingCashId()) ?? null,
  );

  constructor() {
    // Table released, reconnection, and the correction events: every list is read again.
    watchRealtime({ reload: () => this.reloadAll() });
    let last = this.#realtime.correction()?.n ?? 0;
    effect(() => {
      const n = this.#realtime.correction()?.n ?? 0;
      if (n === last) return;
      last = n;
      untracked(() => this.reloadAll());
    });
  }

  protected reloadAll(): void {
    this.tables.reload();
    this.openAccounts.reload();
    this.paidAccounts.reload();
    this.cashSessions.reload();
  }

  protected onReleased(result: Released): void {
    this.releasingId.set(null);
    this.#toast.success(`Mesa ${result.tableNumber} liberada.`);
    this.reloadAll();
  }

  protected onDone(message: string, dialog: { set(value: null): void }): void {
    dialog.set(null);
    this.#toast.success(message);
    this.reloadAll();
  }

  protected onReset(_result: ResetResult): void {
    this.#toast.success('Datos operativos reiniciados. Se generó un respaldo.');
    this.reloadAll();
  }
}

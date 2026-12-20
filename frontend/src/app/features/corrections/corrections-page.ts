import { httpResource } from '@angular/common/http';
import { Component, computed, effect, inject, resource, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ToastService } from '../../core/notifications/toast.service';
import { RealtimeService } from '../../core/realtime/realtime.service';
import { watchRealtime } from '../../core/realtime/watch-realtime';
import { formatCop } from '../accounts/accounts.model';
import { ReleaseTableDialog } from '../tables/release-table-dialog';
import { DiningTable, Released } from '../tables/tables.model';
import { TABLES_URL } from '../tables/tables.service';
import { CashSessionRow, OpenAccount, OpenAccountItem, PaidAccount, ResetResult } from './corrections.model';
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
  imports: [RouterLink, ReleaseTableDialog, RemoveItemDialog, VoidAccountDialog, VoidCashDialog, ResetDataDialog],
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
      @for (t of occupiedTables(); track t.id) {
        <div class="row" data-testid="occupied-table">
          <span>Mesa {{ t.number }} · {{ t.account?.waiter?.name ?? '—' }} @if (t.account?.hasOrders) {<em>(con pedidos)</em>}</span>
          <button type="button" class="btn small danger" data-testid="release-table" (click)="releasingId.set(t.id)">Liberar</button>
        </div>
      } @empty {
        <p class="muted" data-testid="no-occupied">No hay mesas ocupadas.</p>
      }
    </section>

    <section class="card" aria-labelledby="c-remove">
      <h2 id="c-remove" class="section-title">Quitar producto</h2>
      @for (a of openAccounts.value() ?? []; track a.accountId) {
        <div class="account" data-testid="open-account">
          <strong>Mesa {{ a.tableNumber }} · ticket #{{ a.ticketNumber }}</strong>
          <span class="muted">{{ a.waiterName }} · {{ money(a.total) }}</span>
          @for (i of a.items; track i.itemId) {
            <div class="row" data-testid="open-item">
              <span>{{ i.quantity }} × {{ i.productName }} · {{ money(i.subtotal) }}</span>
              <button type="button" class="btn small danger" data-testid="remove-item" (click)="removing.set({ accountId: a.accountId, itemId: i.itemId })">Quitar</button>
            </div>
          }
        </div>
      } @empty {
        <p class="muted" data-testid="no-open">No hay cuentas abiertas.</p>
      }
    </section>

    <section class="card" aria-labelledby="c-void-account">
      <h2 id="c-void-account" class="section-title">Anular cobro</h2>
      @for (p of paidAccounts.value() ?? []; track p.accountId) {
        <div class="row" data-testid="paid-account">
          <span>
            Ticket #{{ p.ticketNumber }} · mesa {{ p.tableNumber }} · {{ money(p.total) }} · {{ p.methods.join(', ') }}
            @if (!p.voidable) {
              <em class="blocked" data-testid="blocked-reason">{{ p.blockedReason }}</em>
            }
          </span>
          <button type="button" class="btn small danger" data-testid="void-account" [disabled]="!p.voidable" (click)="voidingAccountId.set(p.accountId)">Anular cobro</button>
        </div>
      } @empty {
        <p class="muted">No hay cobros recientes.</p>
      }
    </section>

    <section class="card" aria-labelledby="c-void-cash">
      <h2 id="c-void-cash" class="section-title">Anular caja</h2>
      @for (c of cashSessions.value() ?? []; track c.id) {
        <div class="row" data-testid="cash-session">
          <span>
            Caja #{{ c.id }} · {{ c.status }} · {{ c.activePayments }} pagos activos
            @if (!c.voidable) {
              <em class="blocked" data-testid="blocked-reason">{{ c.blockedReason }}</em>
            }
          </span>
          <button type="button" class="btn small danger" data-testid="void-cash" [disabled]="!c.voidable" (click)="voidingCashId.set(c.id)">Anular caja</button>
        </div>
      } @empty {
        <p class="muted">No hay cajas recientes.</p>
      }
    </section>

    <section class="card danger-zone" aria-labelledby="c-reset">
      <h2 id="c-reset" class="section-title">Reiniciar datos operativos</h2>
      <p class="muted">Borra cuentas, pagos, cajas y reportes para empezar de cero. Se conservan menú, inventario, mesas y usuarios.</p>
      <button type="button" class="btn danger" data-testid="open-reset" (click)="resetting.set(true)">Reiniciar datos…</button>
    </section>

    @if (releasing(); as t) {
      <app-release-table-dialog [table]="t" [canForce]="true" (released)="onReleased($event)" (stale)="reloadAll()" (closed)="releasingId.set(null)" />
    }
    @if (removeTarget(); as target) {
      <app-remove-item-dialog [account]="target.account" [item]="target.item" (done)="onDone('Producto quitado.', removing)" (stale)="reloadAll()" (closed)="removing.set(null)" />
    }
    @if (voidingAccount(); as p) {
      <app-void-account-dialog [account]="p" (done)="onDone('Cobro anulado.', voidingAccountId)" (stale)="reloadAll()" (closed)="voidingAccountId.set(null)" />
    }
    @if (voidingCash(); as c) {
      <app-void-cash-dialog [session]="c" (done)="onDone('Caja anulada.', voidingCashId)" (stale)="reloadAll()" (closed)="voidingCashId.set(null)" />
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
    const account = (this.openAccounts.value() ?? []).find((a) => a.accountId === target?.accountId);
    const item = account?.items.find((i) => i.itemId === target?.itemId);
    return account && item ? { account, item } : null;
  });
  protected readonly voidingAccount = computed<PaidAccount | null>(
    () => (this.paidAccounts.value() ?? []).find((p) => p.accountId === this.voidingAccountId()) ?? null,
  );
  protected readonly voidingCash = computed<CashSessionRow | null>(
    () => (this.cashSessions.value() ?? []).find((c) => c.id === this.voidingCashId()) ?? null,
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
    this.#toast.success('Datos operativos reiniciados.');
    this.reloadAll();
  }
}

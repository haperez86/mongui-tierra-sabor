import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { formatIsoDate } from '../../shared/dates/business-date';
import { Page } from '../../shared/http/page';
import { Pager } from '../../shared/pager/pager';
import { CopCurrencyPipe } from '../../shared/pipes/cop-currency.pipe';
import { Supplier } from '../suppliers/supplier.model';
import { SupplierService } from '../suppliers/supplier.service';
import { PURCHASE_STATUS_LABELS, PurchaseStatus, PurchaseSummary } from './purchase.model';
import { PurchaseService } from './purchase.service';

/** Purchases (administrator): server-paged list with search, status, supplier and date filters. */
@Component({
  selector: 'app-purchases-page',
  imports: [RouterLink, Pager, CopCurrencyPipe],
  templateUrl: './purchases-page.html',
  styleUrl: './purchases-page.scss',
})
export class PurchasesPage implements OnInit {
  readonly #service = inject(PurchaseService);
  readonly #suppliers = inject(SupplierService);
  readonly #toast = inject(ToastService);
  #request = 0;

  protected readonly search = signal('');
  protected readonly status = signal<PurchaseStatus | ''>('');
  protected readonly supplierId = signal<number | null>(null);
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly page = signal(0);
  protected readonly size = signal(10);
  protected readonly data = signal<Page<PurchaseSummary> | null>(null);
  protected readonly suppliers = signal<readonly Supplier[]>([]);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly statusLabels = PURCHASE_STATUS_LABELS;
  protected readonly statuses = Object.keys(PURCHASE_STATUS_LABELS) as PurchaseStatus[];
  protected readonly formatDate = formatIsoDate;

  ngOnInit(): void {
    void this.load();
    // The supplier filter lists every supplier that has a purchase, active or not: the first 100 by name.
    this.#suppliers.list({ q: '', active: 'ALL', page: 0, size: 100 }).then((p) => this.suppliers.set(p.content), () => undefined);
  }

  protected async load(): Promise<void> {
    const mine = ++this.#request;
    this.loading.set(true);
    this.failed.set(false);
    try {
      const result = await this.#service.list({
        q: this.search(), status: this.status(), supplierId: this.supplierId(), from: this.from(), to: this.to(),
        page: this.page(), size: this.size(),
      });
      if (mine === this.#request) this.data.set(result);
    } catch (e) {
      if (mine === this.#request) {
        this.failed.set(true);
        this.#toast.error(problemMessage(e, 'No se pudo cargar el listado de compras.'));
      }
    } finally {
      if (mine === this.#request) this.loading.set(false);
    }
  }

  protected apply(event?: Event): void {
    event?.preventDefault();
    this.page.set(0);
    void this.load();
  }

  protected clear(): void {
    this.search.set('');
    this.status.set('');
    this.supplierId.set(null);
    this.from.set('');
    this.to.set('');
    this.apply();
  }

  protected get filtered(): boolean {
    return !!(this.search() || this.status() || this.supplierId() || this.from() || this.to());
  }

  protected goTo(page: number): void {
    this.page.set(page);
    void this.load();
  }

  protected setSize(size: number): void {
    this.size.set(size);
    this.apply();
  }

  protected setSupplier(value: string): void {
    this.supplierId.set(value ? Number(value) : null);
    this.apply();
  }

  protected setStatus(value: string): void {
    this.status.set(value as PurchaseStatus | '');
    this.apply();
  }
}

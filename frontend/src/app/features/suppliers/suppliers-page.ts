import { Component, OnInit, inject, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { Page } from '../../shared/http/page';
import { Pager } from '../../shared/pager/pager';
import { ACTIVE_FILTER_LABELS, ActiveFilter, Supplier } from './supplier.model';
import { SupplierForm } from './supplier-form';
import { SupplierService } from './supplier.service';

/** Suppliers (administrator): search, status filter, server paging, new, edit and activate or deactivate. Never deleted. */
@Component({
  selector: 'app-suppliers-page',
  imports: [Pager, SupplierForm],
  templateUrl: './suppliers-page.html',
  styleUrl: './suppliers-page.scss',
})
export class SuppliersPage implements OnInit {
  readonly #service = inject(SupplierService);
  readonly #toast = inject(ToastService);
  #request = 0;

  protected readonly search = signal('');
  protected readonly status = signal<ActiveFilter>('ALL');
  protected readonly page = signal(0);
  protected readonly size = signal(10);
  protected readonly data = signal<Page<Supplier> | null>(null);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly editing = signal<Supplier | 'new' | null>(null);
  protected readonly busyId = signal<number | null>(null);
  protected readonly statusLabels = ACTIVE_FILTER_LABELS;
  protected readonly statuses = Object.keys(ACTIVE_FILTER_LABELS) as ActiveFilter[];

  ngOnInit(): void {
    void this.load();
  }

  /** Loads the current page. A slower, older answer never replaces a newer one. */
  protected async load(): Promise<void> {
    const mine = ++this.#request;
    this.loading.set(true);
    this.failed.set(false);
    try {
      const result = await this.#service.list({ q: this.search(), active: this.status(), page: this.page(), size: this.size() });
      if (mine === this.#request) this.data.set(result);
    } catch (e) {
      if (mine === this.#request) {
        this.failed.set(true);
        this.#toast.error(problemMessage(e, 'No se pudo cargar el listado de proveedores.'));
      }
    } finally {
      if (mine === this.#request) this.loading.set(false);
    }
  }

  protected onSearch(event: Event): void {
    event.preventDefault();
    this.page.set(0);
    void this.load();
  }

  protected clearSearch(): void {
    this.search.set('');
    this.page.set(0);
    void this.load();
  }

  protected onStatus(value: string): void {
    this.status.set(value as ActiveFilter);
    this.page.set(0);
    void this.load();
  }

  protected goTo(page: number): void {
    this.page.set(page);
    void this.load();
  }

  protected setSize(size: number): void {
    this.size.set(size);
    this.page.set(0);
    void this.load();
  }

  protected onSaved(supplier: Supplier): void {
    const created = this.editing() === 'new';
    this.editing.set(null);
    this.#toast.success(`Proveedor ${supplier.name} ${created ? 'creado' : 'actualizado'}.`);
    void this.load();
  }

  protected async toggleActive(supplier: Supplier): Promise<void> {
    this.busyId.set(supplier.id);
    try {
      const updated = await this.#service.setActive(supplier.id, !supplier.active);
      this.#toast.success(`Proveedor ${updated.name} ${updated.active ? 'activado' : 'desactivado'}.`);
      await this.load();
    } catch (e) {
      this.#toast.error(problemMessage(e, 'No se pudo cambiar el estado del proveedor.'));
    } finally {
      this.busyId.set(null);
    }
  }
}

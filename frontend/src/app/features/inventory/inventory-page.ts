import { httpResource } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { normalize } from '../menu/products-panel';
import { ArticleForm } from './article-form';
import { HistoryDialog } from './history-dialog';
import { PresentationsDialog } from './presentations-dialog';
import {
  Article,
  ITEM_TYPE_LABELS,
  ItemType,
  STATUS_LABELS,
  StockAlert,
  StockStatus,
  formatQuantity,
  stockStatus,
} from './inventory.model';
import { ALERTS_URL, ITEMS_URL, InventoryService } from './inventory.service';
import { Pager } from '../../shared/pager/pager';
import { createPaging } from '../../shared/pager/paging';
import { MovementForm } from './movement-form';

export type StateFilter = 'all' | 'active' | 'inactive' | 'out';

const STATUS_CSS: Record<StockStatus, string> = {
  inactive: 'pill busy',
  out: 'pill danger',
  available: 'pill',
};

/**
 * Inventory (Administrator): master catalog of articles with stock, movements (entry, exit, adjustment) and history.
 * It is independent from the menu; a menu product may link to an article. Table on desktop, cards on small screens.
 */
@Component({
  selector: 'app-inventory-page',
  imports: [MovementForm, ArticleForm, HistoryDialog, PresentationsDialog, Pager],
  templateUrl: './inventory-page.html',
  styleUrl: './inventory-page.scss',
})
export class InventoryPage {
  readonly #service = inject(InventoryService);
  readonly #toast = inject(ToastService);

  protected readonly items = httpResource<Article[]>(() => ITEMS_URL);
  protected readonly all = computed(() => (this.items.hasValue() ? this.items.value() : []));
  protected readonly alertsResource = httpResource<StockAlert[]>(() => ALERTS_URL);
  protected readonly alerts = computed(() => (this.alertsResource.hasValue() ? this.alertsResource.value() : []));

  protected readonly itemTypes = Object.entries(ITEM_TYPE_LABELS) as [ItemType, string][];
  protected readonly typeLabels = ITEM_TYPE_LABELS;
  protected readonly search = signal('');
  protected readonly typeFilter = signal('');
  protected readonly stateFilter = signal<StateFilter>('all');
  protected readonly creating = signal(false);
  protected readonly editing = signal<Article | null>(null);
  protected readonly moving = signal<Article | null>(null);
  protected readonly viewing = signal<Article | null>(null);
  protected readonly packaging = signal<Article | null>(null);
  protected readonly busyId = signal<number | null>(null);

  protected readonly stats = computed(() => {
    const articles = this.all();
    return {
      active: articles.filter((a) => a.active).length,
      inactive: articles.filter((a) => !a.active).length,
      out: articles.filter((a) => stockStatus(a) === 'out').length,
    };
  });

  protected readonly rows = computed(() => {
    const term = normalize(this.search());
    const type = this.typeFilter();
    const state = this.stateFilter();
    return this.all().filter((a) => {
      if (type && a.itemType !== type) return false;
      if (state === 'active' && !a.active) return false;
      if (state === 'inactive' && a.active) return false;
      if (state === 'out' && stockStatus(a) !== 'out') return false;
      return !term || normalize(a.name).includes(term);
    });
  });
  protected readonly paging = createPaging(() => this.rows(), () => [this.search(), this.typeFilter(), this.stateFilter()]);

  protected statusOf(article: Article): { label: string; css: string } {
    const status = stockStatus(article);
    return { label: STATUS_LABELS[status], css: STATUS_CSS[status] };
  }

  protected format(article: Pick<Article, 'unitType' | 'unit'>, base: number): string {
    return formatQuantity(base, article);
  }

  protected levelLabel(level: StockAlert['level']): string {
    return level === 'OUT' ? 'Agotado' : 'Stock bajo';
  }

  protected reloadAll(): void {
    this.items.reload();
    this.alertsResource.reload();
  }

  protected usageOf(article: Article): string {
    const n = article.linkedProductCount;
    return `Usado en ${n} ${n === 1 ? 'producto' : 'productos'} del menú`;
  }

  protected onCreated(article: Article): void {
    this.creating.set(false);
    this.#toast.success(`Artículo ${article.name} creado.`);
    this.reloadAll();
  }

  protected onEdited(article: Article): void {
    this.editing.set(null);
    this.#toast.success(`Artículo ${article.name} actualizado.`);
    this.reloadAll();
  }

  protected onMoved(article: Article): void {
    this.moving.set(null);
    this.#toast.success(`Movimiento de ${article.name} registrado.`);
    this.reloadAll();
  }

  protected async toggleActive(article: Article): Promise<void> {
    this.busyId.set(article.id);
    try {
      const updated = await this.#service.setItemActive(article.id, !article.active);
      this.#toast.success(
        `${updated.name} ${updated.active ? 'está activo de nuevo' : 'quedó inactivo: solo admite ajustes'}.`,
      );
      this.reloadAll();
    } catch (e) {
      this.#toast.error(problemMessage(e, 'No se pudo cambiar el estado del artículo.'));
    } finally {
      this.busyId.set(null);
    }
  }
}

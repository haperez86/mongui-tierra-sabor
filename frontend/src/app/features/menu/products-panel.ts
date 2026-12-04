import { Component, computed, inject, input, output, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { CopCurrencyPipe } from '../../shared/pipes/cop-currency.pipe';
import { Article, ProductLink } from '../inventory/inventory.model';
import { Category, KIND_LABELS, Product } from './menu.model';
import { MenuService } from './menu.service';
import { ProductForm } from './product-form';

export type StatusFilter = 'all' | 'listed' | 'retired';

/** Lowercase without accents, so "cafe" finds "Café". */
export function normalize(value: string): string {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

/**
 * Products of the menu. Everyone reads them; only the administrator creates, edits and retires. The kitchen never
 * receives a price, so its table has no price column. Table on desktop, cards on small screens.
 */
@Component({
  selector: 'app-products-panel',
  imports: [ProductForm, CopCurrencyPipe],
  templateUrl: './products-panel.html',
  styleUrl: './menu-panels.scss',
})
export class ProductsPanel {
  readonly #service = inject(MenuService);
  readonly #toast = inject(ToastService);

  readonly products = input.required<readonly Product[]>();
  readonly categories = input.required<readonly Category[]>();
  /** Inventory articles and links; only the administrator receives them. */
  readonly articles = input<readonly Article[]>([]);
  readonly links = input<readonly ProductLink[]>([]);
  readonly canEdit = input(false);
  readonly showPrice = input(true);
  readonly loading = input(false);
  readonly failed = input(false);
  /** A product was created, edited or retired: the page reloads its lists. */
  readonly changed = output<void>();

  protected readonly kindLabels = KIND_LABELS;
  protected readonly search = signal('');
  protected readonly categoryFilter = signal('');
  protected readonly statusFilter = signal<StatusFilter>('all');
  protected readonly creating = signal(false);
  protected readonly editing = signal<Product | null>(null);
  protected readonly busyId = signal<number | null>(null);

  readonly #linkOf = computed(() => new Map(this.links().map((l) => [l.productId, l])));

  readonly #inactiveCategories = computed(
    () => new Set(this.categories().filter((c) => !c.active).map((c) => c.id)),
  );

  protected readonly rows = computed(() => {
    const term = normalize(this.search());
    const category = this.categoryFilter();
    const status = this.statusFilter();
    return this.products().filter((p) => {
      if (category && String(p.categoryId) !== category) {
        return false;
      }
      if (status === 'listed' && !this.isListed(p)) {
        return false;
      }
      if (status === 'retired' && p.active) {
        return false;
      }
      return !term || normalize(`${p.name} ${p.description ?? ''} ${p.categoryName}`).includes(term);
    });
  });

  /** On the menu: the product is active and so is its category. */
  protected isListed(p: Product): boolean {
    return p.active && !this.#inactiveCategories().has(p.categoryId);
  }

  protected statusOf(p: Product): { label: string; css: string } {
    if (!p.active) {
      return { label: 'Retirado', css: 'pill danger' };
    }
    return this.isListed(p) ? { label: 'En la carta', css: 'pill' } : { label: 'Categoría inactiva', css: 'pill busy' };
  }

  protected linkOf(p: Product): ProductLink | null {
    return this.#linkOf().get(p.id) ?? null;
  }

  /** "Controlado: Agua (×1)" for a linked product, "No controlado" otherwise. */
  protected controlOf(p: Product): { label: string; css: string } {
    const link = this.linkOf(p);
    return link
      ? { label: `Controlado: ${link.inventoryItemName} (×${link.unitsPerSale})`, css: 'pill info' }
      : { label: 'No controlado', css: 'pill busy' };
  }

  protected onSaved(product: Product): void {
    const edited = this.editing() !== null;
    this.creating.set(false);
    this.editing.set(null);
    this.#toast.success(`Producto ${product.name} ${edited ? 'actualizado' : 'creado'}.`);
    this.changed.emit();
  }

  protected async toggleActive(product: Product): Promise<void> {
    this.busyId.set(product.id);
    try {
      const updated = await this.#service.setProductActive(product.id, !product.active);
      this.#toast.success(`${updated.name} ${updated.active ? 'vuelve a la carta' : 'se retiró de la carta'}.`);
      this.changed.emit();
    } catch (e) {
      this.#toast.error(problemMessage(e, 'No se pudo cambiar el estado del producto.'));
    } finally {
      this.busyId.set(null);
    }
  }
}

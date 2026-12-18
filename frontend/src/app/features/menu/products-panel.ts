import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { CopCurrencyPipe } from '../../shared/pipes/cop-currency.pipe';
import { Pager } from '../../shared/pager/pager';
import { createPaging } from '../../shared/pager/paging';
import { Article, ProductLink } from '../inventory/inventory.model';
import { AVAILABILITY_URL, PRODUCT_MODES_URL } from '../inventory/inventory.service';
import { RecipeDialog } from '../inventory/recipe-dialog';
import {
  Category,
  KIND_LABELS,
  Product,
  ProductAvailability,
  ProductMode,
  STOCK_MODE_LABELS,
  StockMode,
  UNAVAILABLE_LABELS,
} from './menu.model';
import { MENU_AVAILABILITY_URL, MenuService } from './menu.service';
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
  imports: [ProductForm, CopCurrencyPipe, RecipeDialog, Pager],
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

  /** Availability of every product: with portions for the administrator, only yes/no and why for the staff. */
  protected readonly availability = httpResource<ProductAvailability[]>(() =>
    this.canEdit() ? AVAILABILITY_URL : MENU_AVAILABILITY_URL,
  );
  /** Real mode of every product, retired ones included: only the administrator reads it (`undefined` stays idle). */
  protected readonly modeList = httpResource<ProductMode[]>(() => (this.canEdit() ? PRODUCT_MODES_URL : undefined));
  protected readonly kindLabels = KIND_LABELS;
  protected readonly modeLabels = STOCK_MODE_LABELS;
  protected readonly search = signal('');
  protected readonly categoryFilter = signal('');
  protected readonly statusFilter = signal<StatusFilter>('all');
  protected readonly creating = signal(false);
  protected readonly editing = signal<Product | null>(null);
  protected readonly busyId = signal<number | null>(null);
  protected readonly recipeOf = signal<Product | null>(null);

  readonly #availabilityOf = computed(
    () => new Map((this.availability.hasValue() ? this.availability.value() : []).map((a) => [a.productId, a])),
  );

  readonly #modeOf = computed(
    () => new Map((this.modeList.hasValue() ? this.modeList.value() : []).map((m) => [m.productId, m.stockMode])),
  );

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
  protected readonly paging = createPaging(() => this.rows(), () => [this.search(), this.categoryFilter(), this.statusFilter()]);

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

  /** Names of the option groups assigned to the product, in order: "Sabor, Marca". */
  protected optionGroupNames(p: Product): string {
    return (p.optionGroups ?? []).map((g) => g.name).join(', ');
  }

  protected linkOf(p: Product): ProductLink | null {
    return this.#linkOf().get(p.id) ?? null;
  }

  protected availabilityOf(p: Product): ProductAvailability | null {
    return this.#availabilityOf().get(p.id) ?? null;
  }

  /**
   * Real mode of the product, from the administrator's mode list (it covers retired products and inactive categories
   * too). `null` when it is not known: it is never guessed from the link list.
   */
  protected modeOf(p: Product): StockMode | null {
    return this.#modeOf().get(p.id) ?? null;
  }

  /** "Agotado" or "Artículo inactivo" when the product cannot be prepared; `null` when it can. */
  protected unavailableOf(p: Product): string | null {
    const reason = this.availabilityOf(p)?.reason;
    return reason ? UNAVAILABLE_LABELS[reason] : null;
  }

  /** Portions line for the administrator: "12 porciones", or why there are none. */
  protected portionsOf(p: Product): string | null {
    const a = this.availabilityOf(p);
    if (!this.canEdit() || !a || a.portions == null) {
      return null;
    }
    const base = `${a.portions} ${a.portions === 1 ? 'porción' : 'porciones'}`;
    const limiting = a.limitingItem ? ` · limita: ${a.limitingItem.name}` : '';
    return `${base}${a.reason === 'ITEM_INACTIVE' ? ' · artículo inactivo' : ''}${limiting}`;
  }

  /** "Controlado: Agua (×1)" for a linked product, "Receta" for a recipe, "No controlado", or "Modo desconocido". */
  protected controlOf(p: Product): { label: string; css: string } {
    const link = this.linkOf(p);
    const mode = this.modeOf(p);
    if (mode === 'RECIPE') {
      return { label: 'Receta', css: 'pill info' };
    }
    if (link) {
      return { label: `Controlado: ${link.inventoryItemName} (×${link.unitsPerSale})`, css: 'pill info' };
    }
    return mode === 'NONE' ? { label: 'No controlado', css: 'pill busy' } : { label: 'Modo desconocido', css: 'pill danger' };
  }

  protected onSaved(product: Product): void {
    const edited = this.editing() !== null;
    this.creating.set(false);
    this.editing.set(null);
    this.#toast.success(`Producto ${product.name} ${edited ? 'actualizado' : 'creado'}.`);
    this.#changed();
  }

  protected onRecipeSaved(): void {
    const product = this.recipeOf();
    this.recipeOf.set(null);
    if (product) {
      this.#toast.success(`Receta de ${product.name} guardada.`);
    }
    this.#changed();
  }

  #changed(): void {
    this.availability.reload();
    this.modeList.reload();
    this.changed.emit();
  }

  protected async toggleActive(product: Product): Promise<void> {
    this.busyId.set(product.id);
    try {
      const updated = await this.#service.setProductActive(product.id, !product.active);
      this.#toast.success(`${updated.name} ${updated.active ? 'vuelve a la carta' : 'se retiró de la carta'}.`);
      this.#changed();
    } catch (e) {
      this.#toast.error(problemMessage(e, 'No se pudo cambiar el estado del producto.'));
    } finally {
      this.busyId.set(null);
    }
  }
}

import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FieldTree, FormField, disabled, form, maxLength, submit, validate } from '@angular/forms/signals';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { OptionGroup } from '../../shared/options/option.model';
import { Direction, moveId, toggleAssignment } from '../options/option-rules';
import { OptionAdminService } from '../options/option-admin.service';
import { Icon } from '../../shared/icons/icon';
import { Dialog } from '../../shared/dialog/dialog';
import { serverFieldErrors } from '../../shared/forms/server-errors';
import { Article, MAX_MOVEMENT, ProductLink, unitLabel } from '../inventory/inventory.model';
import { InventoryService } from '../inventory/inventory.service';
import {
  Category,
  KIND_LABELS,
  MAX_DESCRIPTION,
  MAX_PRICE,
  MAX_PRODUCT_NAME,
  Product,
  ProductKind,
  STOCK_MODE_LABELS,
  StockMode,
} from './menu.model';
import { MenuService } from './menu.service';

export const PRODUCT_NAME_REQUIRED = 'El nombre del producto es obligatorio.';
export const CATEGORY_REQUIRED = 'Selecciona la categoría.';
export const UNITS_PER_SALE_INVALID = `Las unidades por venta deben ser un entero entre 1 y ${MAX_MOVEMENT}.`;
export const ARTICLE_REQUIRED = 'Selecciona el artículo que controla este producto.';
export const RECIPE_FIRST =
  'Este producto tiene receta: quítala primero (elige "Sin control" y guarda) para vincular un artículo.';
export const LINK_FIRST =
  'Este producto está vinculado a un artículo: quita primero el vínculo (elige "Sin control" y guarda) para usar una receta.';
export const PRICE_INVALID = 'El precio debe ser un número entero mayor que 0, en pesos y sin puntos.';

const PRICE_PATTERN = /^[1-9]\d{0,8}$/;
const UNITS_PATTERN = /^[1-9]\d{0,6}$/;

interface ProductModel {
  name: string;
  description: string;
  categoryId: string;
  price: string;
  kind: ProductKind;
  /** How the inventory controls the product. */
  mode: StockMode;
  /** Linked article id as text; empty means "Sin vincular". */
  inventoryItemId: string;
  unitsPerSale: string;
}

/**
 * "Nuevo producto" / "Editar producto" dialog: unique name (max 60), description (max 120), an active category,
 * an integer price in COP (> 0) and the kind (DISH goes through the kitchen, DIRECT does not). It also holds the
 * optional inventory link: after the product is saved, the link is created, changed or removed.
 */
@Component({
  selector: 'app-product-form',
  imports: [FormField, Dialog, Icon],
  templateUrl: './product-form.html',
  styleUrl: './product-form.scss',
})
export class ProductForm implements OnInit {
  readonly #service = inject(MenuService);
  readonly #inventory = inject(InventoryService);
  readonly #toast = inject(ToastService);
  readonly #options = inject(OptionAdminService);

  /** The product to edit; `null` creates a new one. */
  readonly product = input<Product | null>(null);
  readonly categories = input.required<readonly Category[]>();
  /** Articles of the inventory, to pick the optional link from. */
  readonly articles = input<readonly Article[]>([]);
  /** Current link of the product being edited, if any. */
  readonly link = input<ProductLink | null>(null);
  /** Real stock mode of the product being edited (`null` = not known yet or not readable). */
  readonly stockMode = input<StockMode | null>(null);
  readonly saved = output<Product>();
  /** The administrator chose "Receta" for a product that had none: the panel opens the recipe editor next. */
  readonly recipeRequested = output<Product>();
  readonly closed = output<void>();

  protected readonly modes = Object.entries(STOCK_MODE_LABELS) as [StockMode, string][];
  protected readonly kinds = Object.entries(KIND_LABELS) as [ProductKind, string][];
  /** Active categories; when editing, the product's own category stays selectable even if it is inactive. */
  protected readonly options = computed(() => {
    const own = this.product()?.categoryId;
    return this.categories().filter((c) => c.active || c.id === own);
  });
  /** Active articles; the currently linked one stays selectable even if it was deactivated since. */
  protected readonly articleOptions = computed(() => {
    const own = this.link()?.inventoryItemId;
    return this.articles().filter((a) => a.active || a.id === own);
  });
  protected readonly submitting = signal(false);
  /** Ids of the option groups assigned to the product, in order. */
  protected readonly assigned = signal<readonly number[]>([]);
  /** Active groups to choose from; `null` while loading. */
  readonly #groups = signal<readonly OptionGroup[] | null>(null);
  protected readonly groupsFailed = signal(false);
  protected readonly groupsLoading = computed(() => this.#groups() === null && !this.groupsFailed());
  /** Active groups plus the ones already assigned to the product (so an assignment is never silently dropped). */
  protected readonly groupChoices = computed<readonly OptionGroup[]>(() => {
    const all = [...(this.#groups() ?? [])];
    for (const g of this.product()?.optionGroups ?? []) {
      if (!all.some((x) => x.id === g.id)) {
        all.push(g);
      }
    }
    return all;
  });
  protected readonly assignedGroups = computed(() =>
    this.assigned().flatMap((id) => this.groupChoices().find((g) => g.id === id) ?? []),
  );
  protected readonly model = signal<ProductModel>({
    name: '',
    description: '',
    categoryId: '',
    price: '',
    kind: 'DISH',
    mode: 'NONE',
    inventoryItemId: '',
    unitsPerSale: '1',
  });
  /** Mode the product has now: a switch between ITEM and RECIPE must go through "Sin control" first (409 MODE_CONFLICT). */
  readonly #initialMode = computed<StockMode>(() => this.stockMode() ?? 'NONE');
  /** Editing a product whose real mode is unknown: the selector is disabled and the mode is never touched. */
  protected readonly modeUnknown = computed(() => this.product() !== null && this.stockMode() === null);
  protected readonly selectedArticle = computed(() =>
    this.articles().find((a) => String(a.id) === this.model().inventoryItemId),
  );
  protected readonly selectedUnit = computed(() => {
    const article = this.selectedArticle();
    return article ? unitLabel(article) : '';
  });
  protected readonly productForm = form(this.model, (p) => {
    validate(p.name, ({ value }) => (value().trim() ? undefined : { kind: 'name', message: PRODUCT_NAME_REQUIRED }));
    maxLength(p.name, MAX_PRODUCT_NAME, { message: `Máximo ${MAX_PRODUCT_NAME} caracteres.` });
    maxLength(p.description, MAX_DESCRIPTION, { message: `Máximo ${MAX_DESCRIPTION} caracteres.` });
    validate(p.categoryId, ({ value }) => (value() ? undefined : { kind: 'category', message: CATEGORY_REQUIRED }));
    validate(p.price, ({ value }) =>
      PRICE_PATTERN.test(value().trim()) && Number(value().trim()) <= MAX_PRICE
        ? undefined
        : { kind: 'price', message: PRICE_INVALID },
    );
    disabled(p.mode, () => this.modeUnknown());
    validate(p.mode, ({ value }) => {
      const initial = this.#initialMode();
      if (initial === 'RECIPE' && value() === 'ITEM') {
        return { kind: 'mode', message: RECIPE_FIRST };
      }
      return initial === 'ITEM' && value() === 'RECIPE' ? { kind: 'mode', message: LINK_FIRST } : undefined;
    });
    validate(p.inventoryItemId, ({ value, valueOf }) =>
      valueOf(p.mode) === 'ITEM' && !value() ? { kind: 'article', message: ARTICLE_REQUIRED } : undefined,
    );
    validate(p.unitsPerSale, ({ value, valueOf }) =>
      valueOf(p.mode) !== 'ITEM' || (UNITS_PATTERN.test(value().trim()) && Number(value().trim()) <= MAX_MOVEMENT)
        ? undefined
        : { kind: 'unitsPerSale', message: UNITS_PER_SALE_INVALID },
    );
  });

  ngOnInit(): void {
    void this.#loadGroups();
    const product = this.product();
    if (product) {
      this.assigned.set((product.optionGroups ?? []).map((g) => g.id));
      const link = this.link();
      this.model.set({
        name: product.name,
        description: product.description ?? '',
        categoryId: String(product.categoryId),
        price: product.price === undefined ? '' : String(product.price),
        kind: product.kind,
        mode: this.#initialMode(),
        inventoryItemId: link ? String(link.inventoryItemId) : '',
        unitsPerSale: link ? String(link.unitsPerSale) : '1',
      });
    }
  }

  async #loadGroups(): Promise<void> {
    try {
      this.#groups.set(await this.#options.list(false));
    } catch {
      this.groupsFailed.set(true);
    }
  }

  protected toggleGroup(id: number): void {
    this.assigned.update((ids) => toggleAssignment(ids, id));
  }

  protected moveGroup(id: number, direction: Direction): void {
    this.assigned.update((ids) => moveId(ids, id, direction));
  }

  protected errorOf(field: FieldTree<unknown>): string {
    const state = field();
    return state.touched() && state.errors().length ? (state.errors()[0].message ?? '') : '';
  }

  protected onClose(): void {
    this.closed.emit();
  }

  protected async onSubmit(): Promise<void> {
    await submit(this.productForm, async () => {
      this.submitting.set(true);
      try {
        const m = this.model();
        const body = {
          name: m.name.trim(),
          description: m.description.trim(),
          categoryId: Number(m.categoryId),
          price: Number(m.price.trim()),
          kind: m.kind,
          optionGroupIds: this.assigned(),
        };
        const current = this.product();
        const product = current
          ? await this.#service.updateProduct(current.id, body)
          : await this.#service.createProduct(body);
        await this.#syncMode(product.id);
        this.saved.emit(product);
        if (m.mode === 'RECIPE' && this.#initialMode() !== 'RECIPE') {
          this.recipeRequested.emit(product);
        }
        return undefined;
      } catch (e) {
        const mapped = serverFieldErrors(
          e,
          {
            name: this.productForm.name,
            description: this.productForm.description,
            categoryId: this.productForm.categoryId,
            price: this.productForm.price,
            kind: this.productForm.kind,
            unitsPerSale: this.productForm.unitsPerSale,
          },
          this.productForm.name,
        );
        if (!mapped) {
          this.#toast.error(problemMessage(e, 'No se pudo guardar el producto.'));
        }
        return mapped;
      } finally {
        this.submitting.set(false);
      }
    });
  }

  /**
   * Applies the chosen stock mode once the product exists: links, changes or removes the article link, or removes
   * the recipe ("Receta" itself is defined in the recipe editor). A failure here does not undo the saved product:
   * it is reported and the administrator can edit it again.
   */
  async #syncMode(productId: number): Promise<void> {
    if (this.modeUnknown()) {
      return;
    }
    const m = this.model();
    const current = this.link();
    try {
      if (m.mode === 'RECIPE') {
        return;
      }
      if (m.mode === 'NONE') {
        if (this.#initialMode() === 'RECIPE') {
          await this.#inventory.deleteRecipe(productId);
        } else if (current) {
          await this.#inventory.unlink(productId);
        }
        return;
      }
      const inventoryItemId = Number(m.inventoryItemId);
      const unitsPerSale = Number(m.unitsPerSale.trim());
      if (current?.inventoryItemId !== inventoryItemId || current.unitsPerSale !== unitsPerSale) {
        await this.#inventory.link(productId, inventoryItemId, unitsPerSale);
      }
    } catch (e) {
      this.#toast.error(`El producto se guardó, pero no su vinculación con el inventario. ${problemMessage(e, '')}`.trim());
    }
  }
}

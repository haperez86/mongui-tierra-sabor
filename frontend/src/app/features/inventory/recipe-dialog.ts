import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { Dialog } from '../../shared/dialog/dialog';
import {
  Article,
  BASE_UNIT,
  DEFAULT_UNITS,
  InputUnit,
  MAX_MOVEMENT,
  UNIT_NAMES,
  UnitInfo,
  parseDecimal,
  toBase,
} from './inventory.model';
import { InventoryService } from './inventory.service';

export const MAX_RECIPE_LINES = 30;
export const RECIPE_EMPTY = 'La receta necesita al menos un ingrediente.';
export const RECIPE_ITEM_REQUIRED = 'Elige el artículo de cada ingrediente.';
export const RECIPE_ITEM_DUPLICATED = 'Un artículo solo puede aparecer una vez en la receta.';
export const RECIPE_QUANTITY_INVALID = `La cantidad por porción debe ser un número mayor que 0 con hasta 3 decimales (máximo ${MAX_MOVEMENT} en unidades base; sin fracciones si el artículo se cuenta en unidades).`;

interface Line {
  /** Stable identity for `@for` tracking. */
  readonly key: number;
  itemId: string;
  quantity: string;
  unit: InputUnit;
}

let nextKey = 0;

/**
 * Recipe editor of one product: ingredients from the master inventory with the quantity used per portion. Saving
 * replaces the whole recipe (1 to 30 distinct active articles). Existing movements are never touched by an edit.
 */
@Component({
  selector: 'app-recipe-dialog',
  imports: [Dialog],
  templateUrl: './recipe-dialog.html',
  styleUrl: './history-dialog.scss',
})
export class RecipeDialog implements OnInit {
  readonly #service = inject(InventoryService);
  readonly #toast = inject(ToastService);

  readonly productId = input.required<number>();
  readonly productName = input.required<string>();
  /** Articles of the inventory; only active ones can be picked. */
  readonly articles = input.required<readonly Article[]>();
  readonly saved = output<void>();
  readonly closed = output<void>();

  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly exists = signal(false);
  protected readonly lines = signal<readonly Line[]>([]);
  protected readonly catalog = signal<readonly UnitInfo[]>(DEFAULT_UNITS);
  protected readonly error = signal('');
  protected readonly unitNames = UNIT_NAMES;
  protected readonly maxLines = MAX_RECIPE_LINES;
  /** Active articles, plus the ones already in the recipe (so an ingredient deactivated since stays visible). */
  protected readonly options = computed(() => {
    const used = new Set(this.lines().map((l) => l.itemId));
    return this.articles().filter((a) => a.active || used.has(String(a.id)));
  });

  ngOnInit(): void {
    void this.#service.units().then((units) => this.catalog.set(units));
    void this.#load();
  }

  async #load(): Promise<void> {
    try {
      const recipe = await this.#service.recipe(this.productId());
      this.exists.set(recipe !== null);
      this.lines.set(
        (recipe?.lines ?? []).map((l) => ({
          key: nextKey++,
          itemId: String(l.inventoryItemId),
          // Stored in base units: show it in the base unit, which is always exact.
          quantity: String(l.quantity),
          unit: BASE_UNIT[l.unitType],
        })),
      );
      if (!recipe) {
        this.addLine();
      }
    } catch (e) {
      this.error.set(problemMessage(e, 'No se pudo cargar la receta.'));
    } finally {
      this.loading.set(false);
    }
  }

  #articleOf(line: Line): Article | undefined {
    return this.articles().find((a) => String(a.id) === line.itemId);
  }

  protected unitsOf(line: Line): readonly UnitInfo[] {
    const article = this.#articleOf(line);
    return article ? this.catalog().filter((u) => u.unitType === article.unitType) : [];
  }

  protected addLine(): void {
    this.lines.update((l) => [...l, { key: nextKey++, itemId: '', quantity: '', unit: 'G' }]);
  }

  protected removeLine(key: number): void {
    this.lines.update((l) => l.filter((x) => x.key !== key));
  }

  protected setItem(key: number, itemId: string): void {
    const article = this.articles().find((a) => String(a.id) === itemId);
    this.lines.update((l) =>
      l.map((x) => (x.key === key ? { ...x, itemId, unit: article ? BASE_UNIT[article.unitType] : x.unit } : x)),
    );
  }

  protected setQuantity(key: number, quantity: string): void {
    this.lines.update((l) => l.map((x) => (x.key === key ? { ...x, quantity } : x)));
  }

  protected setUnit(key: number, unit: InputUnit): void {
    this.lines.update((l) => l.map((x) => (x.key === key ? { ...x, unit } : x)));
  }

  #validate(): string {
    const lines = this.lines();
    if (lines.length === 0) {
      return RECIPE_EMPTY;
    }
    if (lines.some((l) => !l.itemId)) {
      return RECIPE_ITEM_REQUIRED;
    }
    if (new Set(lines.map((l) => l.itemId)).size !== lines.length) {
      return RECIPE_ITEM_DUPLICATED;
    }
    for (const l of lines) {
      const typed = parseDecimal(l.quantity);
      const factor = this.unitsOf(l).find((u) => u.unit === l.unit)?.factor ?? 1;
      const base = typed === null ? null : toBase(typed, factor, this.#articleOf(l)?.unitType !== 'UNIT');
      if (base === null || base < 1 || base > MAX_MOVEMENT) {
        return RECIPE_QUANTITY_INVALID;
      }
    }
    return '';
  }

  protected async save(): Promise<void> {
    const invalid = this.#validate();
    this.error.set(invalid);
    if (invalid) {
      return;
    }
    this.busy.set(true);
    try {
      await this.#service.saveRecipe(
        this.productId(),
        this.lines().map((l) => ({ inventoryItemId: Number(l.itemId), quantity: parseDecimal(l.quantity) ?? 0, unit: l.unit })),
      );
      this.saved.emit();
    } catch (e) {
      // MODE_CONFLICT (the product is linked to an article) and ITEM_INACTIVE carry their own explanation.
      this.error.set(problemMessage(e, 'No se pudo guardar la receta.'));
    } finally {
      this.busy.set(false);
    }
  }

  protected async remove(): Promise<void> {
    this.busy.set(true);
    try {
      await this.#service.deleteRecipe(this.productId());
      this.#toast.success(`Receta de ${this.productName()} quitada.`);
      this.saved.emit();
    } catch (e) {
      this.error.set(problemMessage(e, 'No se pudo quitar la receta.'));
    } finally {
      this.busy.set(false);
    }
  }
}

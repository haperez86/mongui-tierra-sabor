import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FieldTree, FormField, ValidationError, form, maxLength, submit, validate } from '@angular/forms/signals';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { Dialog } from '../../shared/dialog/dialog';
import { problemCode } from '../../shared/forms/problem-code';
import { serverFieldErrors } from '../../shared/forms/server-errors';
import {
  Article,
  BASE_UNIT,
  DEFAULT_UNITS,
  FIXED_UNIT_LABELS,
  InputUnit,
  UNIT_NAMES,
  UnitInfo,
  parseDecimal,
  toBase,
  ITEM_TYPE_LABELS,
  ItemType,
  MAX_NAME,
  MAX_UNIT,
  UNIT_TYPE_LABELS,
  UnitType,
  MAX_ON_HAND,
} from './inventory.model';
import { InventoryService } from './inventory.service';

export const ARTICLE_NAME_REQUIRED = 'El nombre del artículo es obligatorio.';
export const MIN_STOCK_INVALID = 'El mínimo debe ser un número igual o mayor que 0, con hasta 3 decimales.';
export const MIN_STOCK_NOT_EXACT = 'Este artículo se cuenta en unidades enteras: el mínimo no admite fracciones.';
export const UNIT_REQUIRED = 'La unidad es obligatoria (por ejemplo: botella, bolsa, porción).';

const DEFAULT_UNIT = 'unidad';

interface ArticleModel {
  name: string;
  itemType: ItemType;
  unitType: UnitType;
  unit: string;
  /** Optional minimum stock, typed in `minStockUnit`; empty means no minimum. */
  minStock: string;
  minStockUnit: InputUnit;
}

/**
 * "Nuevo artículo" / "Editar artículo" dialog: unique name (max 60), type, base unit type and, for unit-counted
 * articles only, a free unit label (max 20). Grams and milliliters have a fixed label.
 */
@Component({
  selector: 'app-article-form',
  imports: [FormField, Dialog],
  templateUrl: './article-form.html',
  styleUrl: './article-form.scss',
})
export class ArticleForm implements OnInit {
  readonly #service = inject(InventoryService);
  readonly #toast = inject(ToastService);

  /** The article to edit; `null` creates a new one. */
  readonly article = input<Article | null>(null);
  readonly saved = output<Article>();
  readonly closed = output<void>();

  protected readonly itemTypes = Object.entries(ITEM_TYPE_LABELS) as [ItemType, string][];
  protected readonly unitTypes = Object.entries(UNIT_TYPE_LABELS) as [UnitType, string][];
  protected readonly submitting = signal(false);
  protected readonly model = signal<ArticleModel>({
    name: '',
    itemType: 'BEVERAGE',
    unitType: 'UNIT',
    unit: DEFAULT_UNIT,
    minStock: '',
    minStockUnit: 'UNIT',
  });
  protected readonly catalog = signal<readonly UnitInfo[]>(DEFAULT_UNITS);
  protected readonly minUnitOptions = computed(() => this.catalog().filter((u) => u.unitType === this.model().unitType));
  /** Selected minimum unit, falling back to the base unit when the unit type changed under it. */
  protected readonly minUnit = computed(() => {
    const { unitType, minStockUnit } = this.model();
    return this.minUnitOptions().some((u) => u.unit === minStockUnit) ? minStockUnit : BASE_UNIT[unitType];
  });
  protected readonly unitNames = UNIT_NAMES;
  /** Label of a measured unit type; empty for a unit-counted article (free label). */
  protected readonly fixedLabel = computed(() => {
    const type = this.model().unitType;
    return type === 'UNIT' ? '' : FIXED_UNIT_LABELS[type];
  });
  protected readonly articleForm = form(this.model, (p) => {
    validate(p.name, ({ value }) => (value().trim() ? undefined : { kind: 'name', message: ARTICLE_NAME_REQUIRED }));
    maxLength(p.name, MAX_NAME, { message: `Máximo ${MAX_NAME} caracteres.` });
    validate(p.unit, ({ value, valueOf }) => {
      if (valueOf(p.unitType) !== 'UNIT') {
        return undefined;
      }
      const label = value().trim();
      if (!label) {
        return { kind: 'unit', message: UNIT_REQUIRED };
      }
      return label.length > MAX_UNIT ? { kind: 'unit', message: `Máximo ${MAX_UNIT} caracteres.` } : undefined;
    });
    validate(p.minStock, ({ value }) => {
      const text = value().trim();
      if (!text) {
        return undefined;
      }
      const typed = parseDecimal(text);
      if (typed === null) {
        return { kind: 'minStock', message: MIN_STOCK_INVALID };
      }
      const base = this.#minBase(typed);
      if (base === null) {
        return { kind: 'minStock', message: MIN_STOCK_NOT_EXACT };
      }
      return base > MAX_ON_HAND ? { kind: 'minStock', message: MIN_STOCK_INVALID } : undefined;
    });
  });

  #minBase(typed: number): number | null {
    const factor = this.catalog().find((u) => u.unit === this.minUnit())?.factor ?? 1;
    return toBase(typed, factor, this.model().unitType !== 'UNIT');
  }

  ngOnInit(): void {
    const article = this.article();
    if (article) {
      this.model.set({
        name: article.name,
        itemType: article.itemType,
        unitType: article.unitType,
        unit: article.unitType === 'UNIT' ? article.unit : DEFAULT_UNIT,
        // The stored minimum is in base units: show it in the base unit, exact by construction.
        minStock: article.minStock == null ? '' : String(article.minStock),
        minStockUnit: BASE_UNIT[article.unitType],
      });
    } else {
      this.model.update((m) => ({ ...m, minStockUnit: BASE_UNIT[m.unitType] }));
    }
    void this.#service.units().then((units) => this.catalog.set(units));
  }

  protected setMinUnit(unit: InputUnit): void {
    this.model.update((m) => ({ ...m, minStockUnit: unit }));
  }


  protected errorOf(field: FieldTree<unknown>): string {
    const state = field();
    return state.touched() && state.errors().length ? (state.errors()[0].message ?? '') : '';
  }

  protected onClose(): void {
    this.closed.emit();
  }

  protected async onSubmit(): Promise<void> {
    await submit(this.articleForm, async () => {
      this.submitting.set(true);
      try {
        const m = this.model();
        const body = {
          name: m.name.trim(),
          itemType: m.itemType,
          unitType: m.unitType,
          unit: m.unitType === 'UNIT' ? m.unit.trim() : FIXED_UNIT_LABELS[m.unitType],
          // PATCH replaces the whole body: leaving the minimum out clears it.
          ...(m.minStock.trim()
            ? { minStock: parseDecimal(m.minStock) ?? 0, minStockUnit: this.minUnit() }
            : {}),
        };
        const current = this.article();
        this.saved.emit(
          current ? await this.#service.updateItem(current.id, body) : await this.#service.createItem(body),
        );
        return undefined;
      } catch (e) {
        const mapped = this.#mapError(e);
        if (!mapped) {
          this.#toast.error(problemMessage(e, 'No se pudo guardar el artículo.'));
        }
        return mapped;
      } finally {
        this.submitting.set(false);
      }
    });
  }

  /** `DUPLICATE` belongs to the name, `UNIT_TYPE_LOCKED` to the unit type; a 400 maps field by field. */
  #mapError(e: unknown): ValidationError.WithOptionalFieldTree[] | undefined {
    const code = problemCode(e);
    if (code === 'DUPLICATE') {
      return [{ kind: 'server', message: problemMessage(e), fieldTree: this.articleForm.name }];
    }
    if (code === 'UNIT_TYPE_LOCKED') {
      return [{ kind: 'server', message: problemMessage(e), fieldTree: this.articleForm.unitType }];
    }
    return serverFieldErrors(
      e,
      {
        name: this.articleForm.name,
        itemType: this.articleForm.itemType,
        unitType: this.articleForm.unitType,
        unit: this.articleForm.unit,
        minStock: this.articleForm.minStock,
      },
      null,
    );
  }
}

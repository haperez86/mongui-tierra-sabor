import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FieldTree, FormField, ValidationError, form, maxLength, submit, validate } from '@angular/forms/signals';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { Dialog } from '../../shared/dialog/dialog';
import { problemCode } from '../../shared/forms/problem-code';
import { serverFieldErrors } from '../../shared/forms/server-errors';
import {
  Article,
  FIXED_UNIT_LABELS,
  ITEM_TYPE_LABELS,
  ItemType,
  MAX_NAME,
  MAX_UNIT,
  UNIT_TYPE_LABELS,
  UnitType,
} from './inventory.model';
import { InventoryService } from './inventory.service';

export const ARTICLE_NAME_REQUIRED = 'El nombre del artículo es obligatorio.';
export const UNIT_REQUIRED = 'La unidad es obligatoria (por ejemplo: botella, bolsa, porción).';

const DEFAULT_UNIT = 'unidad';

interface ArticleModel {
  name: string;
  itemType: ItemType;
  unitType: UnitType;
  unit: string;
}

/**
 * "Nuevo artículo" / "Editar artículo" dialog: unique name (max 60), type, base unit type and, for unit-counted
 * articles only, a free unit label (max 20). Grams and milliliters have a fixed label.
 */
@Component({
  selector: 'app-article-form',
  imports: [FormField, Dialog],
  templateUrl: './article-form.html',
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
  });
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
  });

  ngOnInit(): void {
    const article = this.article();
    if (article) {
      this.model.set({
        name: article.name,
        itemType: article.itemType,
        unitType: article.unitType,
        unit: article.unitType === 'UNIT' ? article.unit : DEFAULT_UNIT,
      });
    }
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
      },
      null,
    );
  }
}

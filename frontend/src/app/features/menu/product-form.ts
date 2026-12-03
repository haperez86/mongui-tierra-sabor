import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FieldTree, FormField, form, maxLength, submit, validate } from '@angular/forms/signals';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { Dialog } from '../../shared/dialog/dialog';
import { serverFieldErrors } from '../../shared/forms/server-errors';
import {
  Category,
  KIND_LABELS,
  MAX_DESCRIPTION,
  MAX_PRICE,
  MAX_PRODUCT_NAME,
  Product,
  ProductKind,
} from './menu.model';
import { MenuService } from './menu.service';

export const PRODUCT_NAME_REQUIRED = 'El nombre del producto es obligatorio.';
export const CATEGORY_REQUIRED = 'Selecciona la categoría.';
export const PRICE_INVALID = 'El precio debe ser un número entero mayor que 0, en pesos y sin puntos.';

const PRICE_PATTERN = /^[1-9]\d{0,8}$/;

interface ProductModel {
  name: string;
  description: string;
  categoryId: string;
  price: string;
  kind: ProductKind;
}

/**
 * "Nuevo producto" / "Editar producto" dialog: unique name (max 60), description (max 120), an active category,
 * an integer price in COP (> 0) and the kind (DISH goes through the kitchen, DIRECT does not).
 */
@Component({
  selector: 'app-product-form',
  imports: [FormField, Dialog],
  templateUrl: './product-form.html',
})
export class ProductForm implements OnInit {
  readonly #service = inject(MenuService);
  readonly #toast = inject(ToastService);

  /** The product to edit; `null` creates a new one. */
  readonly product = input<Product | null>(null);
  readonly categories = input.required<readonly Category[]>();
  readonly saved = output<Product>();
  readonly closed = output<void>();

  protected readonly kinds = Object.entries(KIND_LABELS) as [ProductKind, string][];
  /** Active categories; when editing, the product's own category stays selectable even if it is inactive. */
  protected readonly options = computed(() => {
    const own = this.product()?.categoryId;
    return this.categories().filter((c) => c.active || c.id === own);
  });
  protected readonly submitting = signal(false);
  protected readonly model = signal<ProductModel>({
    name: '',
    description: '',
    categoryId: '',
    price: '',
    kind: 'DISH',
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
  });

  ngOnInit(): void {
    const product = this.product();
    if (product) {
      this.model.set({
        name: product.name,
        description: product.description ?? '',
        categoryId: String(product.categoryId),
        price: product.price === undefined ? '' : String(product.price),
        kind: product.kind,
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
        };
        const current = this.product();
        this.saved.emit(
          current ? await this.#service.updateProduct(current.id, body) : await this.#service.createProduct(body),
        );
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
}

import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FieldTree, FormField, form, maxLength, submit, validate } from '@angular/forms/signals';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { Dialog } from '../../shared/dialog/dialog';
import { serverFieldErrors } from '../../shared/forms/server-errors';
import { Category, MAX_CATEGORY_NAME, MAX_DESCRIPTION } from './menu.model';
import { MenuService } from './menu.service';

export const CATEGORY_NAME_REQUIRED = 'El nombre de la categoría es obligatorio.';

interface CategoryModel {
  name: string;
  description: string;
}

/** "Nueva categoría" / "Editar categoría" dialog: unique name (max 40) and an optional description (max 120). */
@Component({
  selector: 'app-category-form',
  imports: [FormField, Dialog],
  templateUrl: './category-form.html',
})
export class CategoryForm implements OnInit {
  readonly #service = inject(MenuService);
  readonly #toast = inject(ToastService);

  /** The category to edit; `null` creates a new one. */
  readonly category = input<Category | null>(null);
  readonly saved = output<Category>();
  readonly closed = output<void>();

  protected readonly submitting = signal(false);
  protected readonly model = signal<CategoryModel>({ name: '', description: '' });
  protected readonly categoryForm = form(this.model, (p) => {
    validate(p.name, ({ value }) => (value().trim() ? undefined : { kind: 'name', message: CATEGORY_NAME_REQUIRED }));
    maxLength(p.name, MAX_CATEGORY_NAME, { message: `Máximo ${MAX_CATEGORY_NAME} caracteres.` });
    maxLength(p.description, MAX_DESCRIPTION, { message: `Máximo ${MAX_DESCRIPTION} caracteres.` });
  });

  ngOnInit(): void {
    const category = this.category();
    if (category) {
      this.model.set({ name: category.name, description: category.description ?? '' });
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
    await submit(this.categoryForm, async () => {
      this.submitting.set(true);
      try {
        const m = this.model();
        const body = { name: m.name.trim(), description: m.description.trim() };
        const current = this.category();
        this.saved.emit(
          current ? await this.#service.updateCategory(current.id, body) : await this.#service.createCategory(body),
        );
        return undefined;
      } catch (e) {
        const mapped = serverFieldErrors(
          e,
          { name: this.categoryForm.name, description: this.categoryForm.description },
          this.categoryForm.name,
        );
        if (!mapped) {
          this.#toast.error(problemMessage(e, 'No se pudo guardar la categoría.'));
        }
        return mapped;
      } finally {
        this.submitting.set(false);
      }
    });
  }
}

import { Component, computed, inject, input, output, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { Dialog } from '../../shared/dialog/dialog';
import { CategoryForm } from './category-form';
import { Category, Product } from './menu.model';
import { MenuService } from './menu.service';

/**
 * Categories of the menu (Administrator only): create, edit, order (move up or down), activate or deactivate, and
 * delete when empty. Table on desktop, cards on small screens.
 */
@Component({
  selector: 'app-categories-panel',
  imports: [CategoryForm, Dialog],
  templateUrl: './categories-panel.html',
  styleUrl: './menu-panels.scss',
})
export class CategoriesPanel {
  readonly #service = inject(MenuService);
  readonly #toast = inject(ToastService);

  /** In menu order. */
  readonly categories = input.required<readonly Category[]>();
  readonly products = input.required<readonly Product[]>();
  readonly loading = input(false);
  readonly failed = input(false);
  /** A category was created, edited, moved, toggled or deleted: the page reloads its lists. */
  readonly changed = output<void>();

  protected readonly creating = signal(false);
  protected readonly editing = signal<Category | null>(null);
  protected readonly deleting = signal<Category | null>(null);
  protected readonly busyId = signal<number | null>(null);
  protected readonly removing = signal(false);

  protected readonly counts = computed(() => {
    const counts = new Map<number, number>();
    for (const p of this.products()) {
      counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
    }
    return counts;
  });

  protected onSaved(category: Category): void {
    const edited = this.editing() !== null;
    this.creating.set(false);
    this.editing.set(null);
    this.#toast.success(`Categoría ${category.name} ${edited ? 'actualizada' : 'creada'}.`);
    this.changed.emit();
  }

  protected async move(category: Category, direction: 'UP' | 'DOWN'): Promise<void> {
    this.busyId.set(category.id);
    try {
      await this.#service.moveCategory(category.id, direction);
      this.changed.emit();
    } catch (e) {
      this.#toast.error(problemMessage(e, 'No se pudo cambiar el orden.'));
    } finally {
      this.busyId.set(null);
    }
  }

  protected async toggleActive(category: Category): Promise<void> {
    this.busyId.set(category.id);
    try {
      const updated = await this.#service.setCategoryActive(category.id, !category.active);
      this.#toast.success(`Categoría ${updated.name} ${updated.active ? 'activada' : 'desactivada'}.`);
      this.changed.emit();
    } catch (e) {
      this.#toast.error(problemMessage(e, 'No se pudo cambiar el estado de la categoría.'));
    } finally {
      this.busyId.set(null);
    }
  }

  protected async confirmDelete(): Promise<void> {
    const category = this.deleting();
    if (!category) {
      return;
    }
    this.removing.set(true);
    try {
      await this.#service.deleteCategory(category.id);
      this.deleting.set(null);
      this.#toast.success(`Categoría ${category.name} eliminada.`);
      this.changed.emit();
    } catch (e) {
      this.deleting.set(null);
      this.#toast.error(problemMessage(e, 'No se pudo eliminar la categoría.'));
      this.changed.emit();
    } finally {
      this.removing.set(false);
    }
  }
}

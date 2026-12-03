import { httpResource } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { CategoriesPanel } from './categories-panel';
import { Category, Product } from './menu.model';
import { CATEGORIES_URL, PRODUCTS_URL } from './menu.service';
import { ProductsPanel } from './products-panel';

export type MenuTab = 'products' | 'categories';

/**
 * Menu. Every profile reads the menu (non-administrators only receive active items; the kitchen receives no prices);
 * the administrator also manages products and categories from two tabs.
 */
@Component({
  selector: 'app-menu-page',
  imports: [ProductsPanel, CategoriesPanel],
  templateUrl: './menu-page.html',
  styleUrl: './menu-page.scss',
})
export class MenuPage {
  readonly #auth = inject(AuthService);

  protected readonly categories = httpResource<Category[]>(() => CATEGORIES_URL);
  protected readonly products = httpResource<Product[]>(() => PRODUCTS_URL);
  protected readonly categoryRows = computed(() => (this.categories.hasValue() ? this.categories.value() : []));
  protected readonly productRows = computed(() => (this.products.hasValue() ? this.products.value() : []));

  protected readonly isAdmin = computed(() => this.#auth.role() === 'ADMIN');
  /** The kitchen profile never receives prices. */
  protected readonly showPrice = computed(() => this.#auth.role() !== 'KITCHEN');
  protected readonly tab = signal<MenuTab>('products');

  protected reload(): void {
    this.categories.reload();
    this.products.reload();
  }
}

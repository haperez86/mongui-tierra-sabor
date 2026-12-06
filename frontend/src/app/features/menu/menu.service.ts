import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Category, CategoryBody, Product, ProductBody } from './menu.model';

export const CATEGORIES_URL = '/api/v1/categories';
export const PRODUCTS_URL = '/api/v1/products';
/** Availability without quantities, for every profile that reads the menu. */
export const MENU_AVAILABILITY_URL = '/api/v1/menu/availability';

/** Menu management (Administrator): categories and products. Reads are done with `httpResource` in the page. */
@Injectable({ providedIn: 'root' })
export class MenuService {
  readonly #http = inject(HttpClient);

  createCategory(body: CategoryBody): Promise<Category> {
    return firstValueFrom(this.#http.post<Category>(CATEGORIES_URL, body));
  }

  updateCategory(id: number, body: CategoryBody): Promise<Category> {
    return firstValueFrom(this.#http.patch<Category>(`${CATEGORIES_URL}/${id}`, body));
  }

  setCategoryActive(id: number, active: boolean): Promise<Category> {
    return firstValueFrom(this.#http.patch<Category>(`${CATEGORIES_URL}/${id}/active`, { active }));
  }

  moveCategory(id: number, direction: 'UP' | 'DOWN'): Promise<Category[]> {
    return firstValueFrom(this.#http.post<Category[]>(`${CATEGORIES_URL}/${id}/move`, { direction }));
  }

  deleteCategory(id: number): Promise<void> {
    return firstValueFrom(this.#http.delete<void>(`${CATEGORIES_URL}/${id}`));
  }

  createProduct(body: ProductBody): Promise<Product> {
    return firstValueFrom(this.#http.post<Product>(PRODUCTS_URL, body));
  }

  updateProduct(id: number, body: ProductBody): Promise<Product> {
    return firstValueFrom(this.#http.patch<Product>(`${PRODUCTS_URL}/${id}`, body));
  }

  setProductActive(id: number, active: boolean): Promise<Product> {
    return firstValueFrom(this.#http.patch<Product>(`${PRODUCTS_URL}/${id}/active`, { active }));
  }
}

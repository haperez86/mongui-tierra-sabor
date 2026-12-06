import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  Article,
  ArticleBody,
  DEFAULT_UNITS,
  Movement,
  MovementBody,
  MovementPage,
  Presentation,
  PresentationBody,
  ProductLink,
  Recipe,
  RecipeLineBody,
  UnitInfo,
} from './inventory.model';

export const INVENTORY_URL = '/api/v1/inventory';
export const ITEMS_URL = `${INVENTORY_URL}/items`;
export const LINKS_URL = `${INVENTORY_URL}/product-links`;
export const ALERTS_URL = `${INVENTORY_URL}/alerts`;
export const UNITS_URL = `${INVENTORY_URL}/units`;
export const RECIPES_URL = `${INVENTORY_URL}/recipes`;
export const AVAILABILITY_URL = `${INVENTORY_URL}/availability`;
/** Real stock mode of every product, published or not (Administrator). */
export const PRODUCT_MODES_URL = `${INVENTORY_URL}/product-modes`;

/** Inventory (Administrator): master catalog of articles, manual movements and menu links. Lists use `httpResource`. */
@Injectable({ providedIn: 'root' })
export class InventoryService {
  readonly #http = inject(HttpClient);
  #units: Promise<readonly UnitInfo[]> | null = null;

  /** Unit catalog (factors included), read once; falls back to the documented defaults if it cannot be read. */
  units(): Promise<readonly UnitInfo[]> {
    this.#units ??= firstValueFrom(this.#http.get<UnitInfo[]>(UNITS_URL)).catch(() => DEFAULT_UNITS);
    return this.#units;
  }

  createItem(body: ArticleBody): Promise<Article> {
    return firstValueFrom(this.#http.post<Article>(ITEMS_URL, body));
  }

  updateItem(id: number, body: ArticleBody): Promise<Article> {
    return firstValueFrom(this.#http.patch<Article>(`${ITEMS_URL}/${id}`, body));
  }

  setItemActive(id: number, active: boolean): Promise<Article> {
    return firstValueFrom(this.#http.patch<Article>(`${ITEMS_URL}/${id}/active`, { active }));
  }

  /**
   * Registers a movement. The same `idempotencyKey` on a retry of the same submission (double click, dropped
   * connection) makes the server answer with the stored result instead of registering it twice.
   */
  register(itemId: number, body: MovementBody, idempotencyKey: string): Promise<Movement> {
    return firstValueFrom(
      this.#http.post<Movement>(`${ITEMS_URL}/${itemId}/movements`, body, {
        headers: new HttpHeaders({ 'Idempotency-Key': idempotencyKey }),
      }),
    );
  }

  history(itemId: number, page: number, size = 10): Promise<MovementPage> {
    const params = new HttpParams().set('itemId', itemId).set('page', page).set('size', size);
    return firstValueFrom(this.#http.get<MovementPage>(`${INVENTORY_URL}/movements`, { params }));
  }

  link(productId: number, inventoryItemId: number, unitsPerSale: number): Promise<ProductLink> {
    return firstValueFrom(this.#http.put<ProductLink>(`${LINKS_URL}/${productId}`, { inventoryItemId, unitsPerSale }));
  }

  unlink(productId: number): Promise<void> {
    return firstValueFrom(this.#http.delete<void>(`${LINKS_URL}/${productId}`));
  }

  presentations(itemId: number): Promise<Presentation[]> {
    return firstValueFrom(this.#http.get<Presentation[]>(`${ITEMS_URL}/${itemId}/presentations`));
  }

  createPresentation(itemId: number, body: PresentationBody): Promise<Presentation> {
    return firstValueFrom(this.#http.post<Presentation>(`${ITEMS_URL}/${itemId}/presentations`, body));
  }

  updatePresentation(itemId: number, id: number, body: PresentationBody): Promise<Presentation> {
    return firstValueFrom(this.#http.put<Presentation>(`${ITEMS_URL}/${itemId}/presentations/${id}`, body));
  }

  setPresentationActive(itemId: number, id: number, active: boolean): Promise<Presentation> {
    return firstValueFrom(this.#http.patch<Presentation>(`${ITEMS_URL}/${itemId}/presentations/${id}/active`, { active }));
  }

  /** The recipe of a product, or `null` when it has none (404). */
  async recipe(productId: number): Promise<Recipe | null> {
    try {
      return await firstValueFrom(this.#http.get<Recipe>(`${RECIPES_URL}/${productId}`));
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 404) {
        return null;
      }
      throw e;
    }
  }

  saveRecipe(productId: number, lines: readonly RecipeLineBody[]): Promise<Recipe> {
    return firstValueFrom(this.#http.put<Recipe>(`${RECIPES_URL}/${productId}`, { lines }));
  }

  deleteRecipe(productId: number): Promise<void> {
    return firstValueFrom(this.#http.delete<void>(`${RECIPES_URL}/${productId}`));
  }
}

import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Article, ArticleBody, Movement, MovementPage, MovementType, ProductLink } from './inventory.model';

export const INVENTORY_URL = '/api/v1/inventory';
export const ITEMS_URL = `${INVENTORY_URL}/items`;
export const LINKS_URL = `${INVENTORY_URL}/product-links`;

/** Inventory (Administrator): master catalog of articles, manual movements and menu links. Lists use `httpResource`. */
@Injectable({ providedIn: 'root' })
export class InventoryService {
  readonly #http = inject(HttpClient);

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
  register(
    itemId: number,
    body: { type: MovementType; quantity: number; reason: string },
    idempotencyKey: string,
  ): Promise<Movement> {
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
}

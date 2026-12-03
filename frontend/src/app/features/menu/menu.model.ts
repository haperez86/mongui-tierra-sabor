/** DISH goes through the kitchen; DIRECT is sold directly (does not). */
export type ProductKind = 'DISH' | 'DIRECT';

export const KIND_LABELS: Record<ProductKind, string> = {
  DISH: 'Plato · pasa por cocina',
  DIRECT: 'Venta directa',
};

/** Category in the list (`GET /api/v1/categories`). The list arrives in menu order. */
export interface Category {
  readonly id: number;
  readonly name: string;
  readonly description: string | null;
  readonly position: number;
  readonly active: boolean;
}

/**
 * Product in the list (`GET /api/v1/products`). `price` is absent for the kitchen profile: the backend does not
 * send it, so the screen never has a price to hide.
 */
export interface Product {
  readonly id: number;
  readonly name: string;
  readonly description: string | null;
  readonly categoryId: number;
  readonly categoryName: string;
  readonly price?: number;
  readonly kind: ProductKind;
  readonly active: boolean;
}

/** Body of `POST /categories` and `PATCH /categories/{id}`. */
export interface CategoryBody {
  readonly name: string;
  readonly description: string;
}

/** Body of `POST /products` and `PATCH /products/{id}`. The price is an integer in COP. */
export interface ProductBody {
  readonly name: string;
  readonly description: string;
  readonly categoryId: number;
  readonly price: number;
  readonly kind: ProductKind;
}

/** Rules shared with the backend. */
export const MAX_CATEGORY_NAME = 40;
export const MAX_PRODUCT_NAME = 60;
export const MAX_DESCRIPTION = 120;
export const MAX_PRICE = 100_000_000;

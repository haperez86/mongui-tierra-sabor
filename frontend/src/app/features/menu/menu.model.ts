import { OptionGroup } from '../../shared/options/option.model';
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
  readonly optionGroups?: readonly OptionGroup[];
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
  /** Option groups assigned to the product, in the order the waiter sees them. */
  readonly optionGroupIds: readonly number[];
}

/** Rules shared with the backend. */
export const MAX_CATEGORY_NAME = 40;
export const MAX_PRODUCT_NAME = 60;
export const MAX_DESCRIPTION = 120;
export const MAX_PRICE = 100_000_000;

/** How the inventory controls a product: not at all, through one article, or through a recipe. */
export type StockMode = 'NONE' | 'ITEM' | 'RECIPE';

export const STOCK_MODE_LABELS: Record<StockMode, string> = {
  NONE: 'Sin control',
  ITEM: 'Un artículo',
  RECIPE: 'Receta',
};

export type UnavailableReason = 'ITEM_INACTIVE' | 'OUT_OF_STOCK';

export const UNAVAILABLE_LABELS: Record<UnavailableReason, string> = {
  OUT_OF_STOCK: 'Agotado',
  ITEM_INACTIVE: 'Artículo inactivo',
};

/**
 * Availability of a product. The administrator endpoint adds the mode, the possible portions and the limiting
 * article; the staff endpoint (`GET /menu/availability`) carries no quantities.
 */
/** Real stock mode of a product, published or not (`GET /inventory/product-modes`, Administrator only). */
export interface ProductMode {
  readonly productId: number;
  readonly stockMode: StockMode;
}

export interface ProductAvailability {
  readonly productId: number;
  readonly productName?: string;
  readonly stockMode?: StockMode;
  readonly portions?: number | null;
  readonly available: boolean;
  readonly reason: UnavailableReason | null;
  readonly limitingItem?: { readonly itemId: number; readonly name: string } | null;
}

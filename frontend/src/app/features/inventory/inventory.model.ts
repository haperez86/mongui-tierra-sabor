/** Manual movement types. Sales discounts (SALE) arrive with the orders phase and do not exist yet. */
export type MovementType = 'ENTRY' | 'EXIT' | 'ADJUSTMENT';

export const MOVEMENT_LABELS: Record<MovementType, string> = {
  ENTRY: 'Entrada',
  EXIT: 'Salida',
  ADJUSTMENT: 'Ajuste',
};

export type ItemType = 'BEVERAGE' | 'INGREDIENT' | 'SUPPLY' | 'OTHER';

export const ITEM_TYPE_LABELS: Record<ItemType, string> = {
  BEVERAGE: 'Bebida',
  INGREDIENT: 'Ingrediente',
  SUPPLY: 'Insumo',
  OTHER: 'Otro',
};

/** Base unit of an article. Quantities are integers in this unit. */
export type UnitType = 'UNIT' | 'GRAM' | 'MILLILITER';

export const UNIT_TYPE_LABELS: Record<UnitType, string> = {
  UNIT: 'Unidades',
  GRAM: 'Gramos (g)',
  MILLILITER: 'Mililitros (ml)',
};

/** Fixed unit label of the measured unit types; `UNIT` takes a free label. */
export const FIXED_UNIT_LABELS: Record<Exclude<UnitType, 'UNIT'>, string> = {
  GRAM: 'g',
  MILLILITER: 'ml',
};

/** Article of the master catalog (`GET /api/v1/inventory/items`). */
export interface Article {
  readonly id: number;
  readonly name: string;
  readonly itemType: ItemType;
  readonly unitType: UnitType;
  readonly unit: string;
  readonly active: boolean;
  readonly quantityOnHand: number;
  readonly linkedProductCount: number;
}

/** Body of `POST /items` and `PATCH /items/{id}`. */
export interface ArticleBody {
  readonly name: string;
  readonly itemType: ItemType;
  readonly unitType: UnitType;
  readonly unit: string;
}

export interface Movement {
  readonly id: number;
  readonly itemId: number;
  readonly itemName: string;
  readonly type: MovementType;
  /** Signed: entry +, exit -, adjustment = count - previous stock. */
  readonly quantityChange: number;
  readonly quantityAfter: number;
  readonly reason: string | null;
  readonly userId: number;
  readonly userName: string;
  readonly createdAt: string;
}

export interface MovementPage {
  readonly content: readonly Movement[];
  readonly page: number;
  readonly size: number;
  readonly totalElements: number;
  readonly totalPages: number;
}

/** Link of a menu product to an article (`GET /api/v1/inventory/product-links`). */
export interface ProductLink {
  readonly productId: number;
  readonly productName: string;
  readonly inventoryItemId: number;
  readonly inventoryItemName: string;
  readonly unitsPerSale: number;
}

export const MAX_NAME = 60;
export const MAX_UNIT = 20;
export const MAX_REASON = 120;
export const MAX_MOVEMENT = 1_000_000;
export const MAX_ON_HAND = 1_000_000_000;

/** Label to print next to a quantity: `g`, `ml` or the free label of a unit-counted article. */
export function unitLabel(article: Pick<Article, 'unitType' | 'unit'>): string {
  return article.unitType === 'UNIT' ? article.unit : FIXED_UNIT_LABELS[article.unitType];
}

export type StockStatus = 'inactive' | 'out' | 'available';

export function stockStatus(article: Pick<Article, 'active' | 'quantityOnHand'>): StockStatus {
  if (!article.active) {
    return 'inactive';
  }
  return article.quantityOnHand === 0 ? 'out' : 'available';
}

export const STATUS_LABELS: Record<StockStatus, string> = {
  inactive: 'Inactivo',
  out: 'Agotado',
  available: 'Disponible',
};

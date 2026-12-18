import { formatDecimal, formatMeasure, parseDecimalInput, scaleDecimal } from '../../shared/numbers/decimal';

/** Manual movement types (the ones the form can send). */
export type MovementType = 'ENTRY' | 'EXIT' | 'ADJUSTMENT';

/** Types that appear in the history: the manual ones plus the automatic sale discount and its reversal (4B). */
export type HistoryMovementType = MovementType | 'SALE' | 'SALE_REVERSAL';

export const MOVEMENT_LABELS: Record<HistoryMovementType, string> = {
  ENTRY: 'Entrada',
  EXIT: 'Salida',
  ADJUSTMENT: 'Ajuste',
  SALE: 'Venta',
  SALE_REVERSAL: 'Reposición por cancelación',
};

export type ItemType = 'BEVERAGE' | 'INGREDIENT' | 'SUPPLY' | 'OTHER';

export const ITEM_TYPE_LABELS: Record<ItemType, string> = {
  BEVERAGE: 'Bebida',
  INGREDIENT: 'Ingrediente',
  SUPPLY: 'Insumo',
  OTHER: 'Otro',
};

/** Base unit of an article. Quantities are decimals (up to 3) in this unit, except `UNIT`, which counts whole items. */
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
  /** Minimum stock in base units, `null`/absent when not configured. */
  readonly minStock?: number | null;
  readonly lowLevel?: LowLevel | null;
}

export type LowLevel = 'LOW' | 'OUT';

/** Body of `POST /items` and `PATCH /items/{id}`. PATCH replaces the whole body: no `minStock` clears the minimum. */
export interface ArticleBody {
  readonly name: string;
  readonly itemType: ItemType;
  readonly unitType: UnitType;
  readonly unit: string;
  readonly minStock?: number | null;
  readonly minStockUnit?: InputUnit;
}

/** Unit the user types a quantity in (`GET /inventory/units`). */
export type InputUnit = 'G' | 'KG' | 'LB' | 'ML' | 'L' | 'UNIT';

export interface UnitInfo {
  readonly unit: InputUnit;
  readonly unitType: UnitType;
  /** Base units per one of this unit (1 lb = 500 g by default). */
  readonly factor: number;
}

export const UNIT_NAMES: Record<InputUnit, string> = {
  G: 'g',
  KG: 'kg',
  LB: 'lb',
  ML: 'ml',
  L: 'l',
  UNIT: 'unidad',
};

/** Used until (or if) the server catalog cannot be read. */
export const DEFAULT_UNITS: readonly UnitInfo[] = [
  { unit: 'G', unitType: 'GRAM', factor: 1 },
  { unit: 'KG', unitType: 'GRAM', factor: 1000 },
  { unit: 'LB', unitType: 'GRAM', factor: 500 },
  { unit: 'ML', unitType: 'MILLILITER', factor: 1 },
  { unit: 'L', unitType: 'MILLILITER', factor: 1000 },
  { unit: 'UNIT', unitType: 'UNIT', factor: 1 },
];

/** Code of the base unit of an article type. */
export const BASE_UNIT: Record<UnitType, InputUnit> = { GRAM: 'G', MILLILITER: 'ML', UNIT: 'UNIT' };

export type ReasonCode = 'PURCHASE' | 'WASTE' | 'OTHER';

export const REASON_LABELS: Record<ReasonCode, string> = {
  PURCHASE: 'Compra',
  WASTE: 'Desperdicio',
  OTHER: 'Otro',
};

/** Reason catalog allowed for each movement type (the server enforces the same table). */
export const REASONS_BY_TYPE: Record<MovementType, readonly ReasonCode[]> = {
  ENTRY: ['PURCHASE', 'OTHER'],
  EXIT: ['WASTE', 'OTHER'],
  ADJUSTMENT: ['OTHER'],
};

/** Purchase presentation of an article (`GET /items/{id}/presentations`). */
export interface Presentation {
  readonly id: number;
  readonly itemId: number;
  readonly name: string;
  readonly baseQuantity: number;
  readonly baseLabel: string;
  readonly active: boolean;
}

export interface PresentationBody {
  readonly name: string;
  readonly quantity: number;
  readonly unit?: InputUnit;
}

/** Body of `POST /items/{id}/movements`. Counts send `expectedBefore` and `counted`, never `quantity`. */
export interface MovementBody {
  readonly type: MovementType;
  readonly reasonCode: ReasonCode;
  readonly reason?: string;
  readonly quantity?: number;
  readonly unit?: InputUnit;
  readonly presentationId?: number;
  readonly expectedBefore?: number;
  readonly counted?: number;
}

export interface StockAlert {
  readonly itemId: number;
  readonly name: string;
  readonly unitType: UnitType;
  readonly unit: string;
  readonly quantityOnHand: number;
  readonly minStock: number;
  readonly level: LowLevel;
}

export interface RecipeLine {
  readonly inventoryItemId: number;
  readonly itemName: string;
  readonly unitType: UnitType;
  readonly unit: string;
  /** Quantity per portion in base units. */
  readonly quantity: number;
  readonly itemActive: boolean;
}

export interface Recipe {
  readonly productId: number;
  readonly productName: string;
  readonly lines: readonly RecipeLine[];
}

export interface RecipeLineBody {
  readonly inventoryItemId: number;
  readonly quantity: number;
  readonly unit?: InputUnit;
}

export interface Movement {
  readonly id: number;
  readonly itemId: number;
  readonly itemName: string;
  readonly type: HistoryMovementType;
  /** Signed: entry +, exit -, adjustment = count - previous stock, sale -, sale reversal +. */
  readonly quantityChange: number;
  readonly quantityAfter: number;
  readonly reason: string | null;
  readonly reasonCode?: ReasonCode | null;
  /** What the user typed, for example "2 kg" or "3 bulto de papa". */
  readonly inputLabel?: string | null;
  /** Counts only, in base units. */
  readonly expectedBefore?: number | null;
  readonly counted?: number | null;
  readonly difference?: number | null;
  readonly userId: number;
  readonly userName: string;
  readonly createdAt: string;
  /** Only an entry registered by receiving a purchase carries these four; every other movement (and every one before V16) has none. */
  readonly purchaseId?: number | null;
  readonly supplierId?: number | null;
  /** Acquisition cost in pesos per purchased unit (not a sale price). */
  readonly unitCost?: number | null;
  readonly lineCost?: number | null;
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

/** `1500` -> `1.500`, `1.5` -> `1,5`, `6.85` -> `6,85` (es-CO, up to 3 decimals). */
export function formatNumber(value: number): string {
  return formatDecimal(value);
}

/**
 * Readable stock without losing exactness: 1500 g is "1,5 kg", 6.85 g stays "6,85 g", 250 ml stays "250 ml",
 * unit-counted articles keep their label. Only whole base units switch to kg or l, so no digit is ever dropped.
 */
export function formatQuantity(base: number, article: Pick<Article, 'unitType' | 'unit'>): string {
  if (article.unitType === 'UNIT') {
    return formatMeasure(base, article.unit);
  }
  const big = article.unitType === 'GRAM' ? 'kg' : 'l';
  const small = FIXED_UNIT_LABELS[article.unitType];
  return Math.abs(base) >= 1000 && Number.isInteger(base) ? formatMeasure(base / 1000, big) : formatMeasure(base, small);
}

/** Parses what the user typed (comma or point, up to 3 decimals); `null` when it is not a plain positive-format number. */
export function parseDecimal(text: string): number | null {
  return parseDecimalInput(text);
}

/**
 * Exact conversion to base units (up to 3 decimals, never rounded), or `null` when the result is not representable:
 * a fraction for an article counted in whole units (`allowFraction` false), or more than 3 decimals.
 */
export function toBase(quantity: number, factor: number, allowFraction = true): number | null {
  const base = scaleDecimal(quantity, factor);
  if (base === null || (!allowFraction && !Number.isInteger(base))) {
    return null;
  }
  return base;
}

export const COUNT_STALE = 'COUNT_STALE';

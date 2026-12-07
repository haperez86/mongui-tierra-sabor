/** State of the cost calculation of a product. */
export type CostStatus = 'COMPLETE' | 'INCOMPLETE' | 'NO_RECIPE' | 'NOT_TRACKED';

export const COST_STATUS_LABELS: Record<CostStatus, string> = {
  COMPLETE: 'Completo',
  INCOMPLETE: 'Incompleto',
  NO_RECIPE: 'Sin receta',
  NOT_TRACKED: 'Sin control de inventario',
};

/** What each state means, shown under the detail so nobody reads an empty margin as zero. */
export const COST_STATUS_HINTS: Record<CostStatus, string> = {
  COMPLETE: 'Todos los insumos tienen costo: el costo y el margen son una estimación con el último costo de compra.',
  INCOMPLETE: 'Faltan insumos sin compras recibidas. El costo mostrado es un mínimo y el margen no está disponible.',
  NO_RECIPE: 'El producto está en modo receta pero no tiene ingredientes: no hay nada que calcular.',
  NOT_TRACKED: 'El producto no descuenta inventario ni tiene receta: no hay con qué calcular su costo.',
};

export type CostSort = 'name' | 'price' | 'cost' | 'margin' | 'marginPercent';

export const COST_SORT_LABELS: Record<CostSort, string> = {
  name: 'Nombre',
  price: 'Precio de venta',
  cost: 'Costo teórico',
  margin: 'Margen bruto',
  marginPercent: 'Margen %',
};

export type CostStatusFilter = 'ALL' | CostStatus;

export const COST_FILTER_LABELS: Record<CostStatusFilter, string> = { ALL: 'Todos', ...COST_STATUS_LABELS };

export interface IngredientCost {
  readonly itemId: number;
  readonly itemName: string;
  /** In the base unit of the article (g, ml or unit). */
  readonly quantity: number;
  readonly unit: string;
  /** Pesos per base unit of the last received purchase; null when the article was never received in a purchase. */
  readonly unitCost: number | null;
  readonly lineCost: number | null;
  readonly costStatus: 'COSTED' | 'NO_COST';
  readonly purchaseId?: number | null;
  readonly receivedAt?: string | null;
}

export interface ProductCost {
  readonly productId: number;
  readonly name: string;
  readonly category: string;
  readonly active: boolean;
  readonly stockMode: 'NONE' | 'ITEM' | 'RECIPE';
  readonly price: number;
  readonly status: CostStatus;
  /** Always true in this phase: it is an estimate from the last purchase cost. */
  readonly estimated: boolean;
  /** True when {@link cost} is only the part that could be calculated. */
  readonly costIsMinimum: boolean;
  readonly cost: number | null;
  readonly margin: number | null;
  readonly marginPercent: number | null;
  readonly ingredientCount: number;
  readonly missingCount: number;
  /** Only in the detail. */
  readonly ingredients?: readonly IngredientCost[] | null;
}

export interface CostQuery {
  readonly q: string;
  readonly status: CostStatusFilter;
  readonly sort: CostSort;
  readonly direction: 'asc' | 'desc';
  readonly page: number;
  readonly size: number;
}

const PESOS = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const PESOS_UNIT = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 2, maximumFractionDigits: 4 });
const PERCENT = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const QUANTITY = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 3 });

const nbsp = (s: string) => s.replace(/ /g, ' ');

/** Pesos with cents, because a cost per portion is not a whole number: 950 → "$ 950,00". */
export function formatPesos(value: number): string {
  return nbsp(PESOS.format(value));
}

/** Pesos per base unit keep up to 4 decimals: 3.4 → "$ 3,40", 4.001 → "$ 4,001". */
export function formatUnitCost(value: number): string {
  return nbsp(PESOS_UNIT.format(value));
}

export function formatPercent(value: number): string {
  return `${PERCENT.format(value)} %`;
}

export function formatAmount(value: number): string {
  return QUANTITY.format(value);
}

/** What the cost cell says: the cost, a minimum, or nothing available. */
export function costText(p: Pick<ProductCost, 'cost' | 'costIsMinimum' | 'status'>): string {
  if (p.cost === null) return 'No disponible';
  return p.costIsMinimum ? `Mínimo ${formatPesos(p.cost)}` : formatPesos(p.cost);
}

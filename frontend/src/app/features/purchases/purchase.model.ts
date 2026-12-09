import { InputUnit } from '../inventory/inventory.model';

export type PurchaseStatus = 'DRAFT' | 'RECEIVED' | 'CANCELLED';

export const PURCHASE_STATUS_LABELS: Record<PurchaseStatus, string> = {
  DRAFT: 'Borrador',
  RECEIVED: 'Recibida',
  CANCELLED: 'Cancelada',
};

/** Row of the purchases list (`GET /purchases`). */
export interface PurchaseSummary {
  readonly id: number;
  readonly supplierId: number;
  readonly supplierName: string;
  readonly date: string;
  readonly documentNumber?: string | null;
  readonly status: PurchaseStatus;
  readonly total: number;
  readonly lineCount: number;
}

export interface PurchaseLine {
  readonly id: number;
  readonly lineNumber: number;
  readonly inventoryItemId: number;
  readonly itemName: string;
  readonly presentationId?: number | null;
  readonly quantity: number;
  readonly unit?: InputUnit | null;
  /** What was bought, as saved: "kg", "3 x Bulto (50 kg)"... */
  readonly unitLabel: string;
  /** What entered the inventory, in the article's base unit; only after the reception. */
  readonly baseQuantity?: number | null;
  readonly unitCost: number;
  readonly subtotal: number;
}

export interface Purchase {
  readonly id: number;
  readonly supplierId: number;
  readonly supplierName: string;
  readonly date: string;
  readonly documentNumber?: string | null;
  readonly notes?: string | null;
  readonly status: PurchaseStatus;
  readonly total: number;
  readonly lines: readonly PurchaseLine[];
  readonly createdAt: string;
  readonly createdBy: string;
  readonly receivedAt?: string | null;
  readonly receivedBy?: string | null;
  readonly cancelledAt?: string | null;
  readonly cancelledBy?: string | null;
}

export interface PurchaseLineBody {
  readonly inventoryItemId: number;
  readonly quantity: number;
  readonly unit?: InputUnit;
  readonly presentationId?: number;
  readonly unitCost: number;
}

export interface PurchaseBody {
  readonly supplierId: number;
  readonly date: string;
  readonly documentNumber?: string;
  readonly notes?: string;
  readonly lines: readonly PurchaseLineBody[];
}

export const MAX_LINES = 100;
export const MAX_UNIT_COST = 100_000_000;
export const DOCUMENT_MAX = 40;
export const NOTES_MAX = 300;

const QUANTITY = /^\d{1,11}([.,]\d{1,3})?$/;

/** Parses a typed quantity (comma or point, up to 3 decimals) as its exact decimal text; `null` if it is not valid or is 0. */
export function parseQuantity(text: string): string | null {
  const clean = text.trim();
  if (!QUANTITY.test(clean)) return null;
  const normalized = clean.replace(',', '.');
  return Number(normalized) > 0 ? normalized : null;
}

/** Integer pesos typed as digits only; `null` when empty, not an integer or outside 1..MAX_UNIT_COST. */
export function parseCost(text: string): number | null {
  const clean = text.trim().replace(/[.\s]/g, '');
  if (!/^\d{1,9}$/.test(clean)) return null;
  const n = Number(clean);
  return n >= 1 && n <= MAX_UNIT_COST ? n : null;
}

/**
 * Subtotal of a line: quantity x unit cost rounded half up to the peso, with exact (BigInt) arithmetic. It is the same
 * rule the server applies, so the screen and the saved purchase agree. `null` when it does not fit a safe integer.
 */
export function lineSubtotal(quantity: string, unitCost: number): number | null {
  const [whole, fraction = ''] = quantity.split('.');
  const milli = BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, '0'));
  const rounded = (milli * BigInt(unitCost) + 500n) / 1000n;
  return rounded <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(rounded) : null;
}

/** One editable line of the purchase form. */
export interface LineDraft {
  readonly key: number;
  itemId: number | null;
  /** `U:KG` (a unit) or `P:12` (a presentation of the article). */
  choice: string;
  quantity: string;
  unitCost: string;
}

export type LineErrors = Partial<Record<'item' | 'quantity' | 'unitCost', string>>;

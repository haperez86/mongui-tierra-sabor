import { Page, TestInfo, expect, test as base } from '@playwright/test';

export type Role = 'ADMIN' | 'CASHIER' | 'WAITER' | 'KITCHEN';

export const DESKTOP_MIN_WIDTH = 1024;
export const MIN_TARGET = 44;

const SESSION_KEY = 'mongui.session';

export interface ApiUser {
  id: number;
  username: string;
  fullName: string;
  role: Role;
  active: boolean;
}

/** Fake data only; includes long values to prove that text wraps instead of overflowing at 360 px. */
export const USERS: ApiUser[] = [
  { id: 1, username: 'admin', fullName: 'Administrador demo', role: 'ADMIN', active: true },
  { id: 2, username: 'maria.fernanda.rodriguez.2024', fullName: 'María Fernanda Rodríguez de la Hoz Villamizar', role: 'WAITER', active: true },
  { id: 3, username: 'carlos_c', fullName: 'Carlos Cajero', role: 'CASHIER', active: true },
  { id: 4, username: 'cocina.uno', fullName: 'Equipo de Cocina Principal', role: 'KITCHEN', active: false },
];

export interface ApiCategory {
  id: number;
  name: string;
  description: string | null;
  position: number;
  active: boolean;
}

export interface ApiProduct {
  id: number;
  name: string;
  description: string | null;
  categoryId: number;
  categoryName: string;
  price: number;
  kind: 'DISH' | 'DIRECT';
  active: boolean;
}

/** Fake menu; the long names and descriptions prove that text wraps instead of overflowing at 360 px. */
export const MENU_CATEGORIES: ApiCategory[] = [
  { id: 1, name: 'Platos fuertes de la casa y especiales', description: 'Para el almuerzo y la cena', position: 0, active: true },
  { id: 2, name: 'Bebidas', description: null, position: 1, active: true },
  { id: 3, name: 'Temporada anterior', description: null, position: 2, active: false },
];

export const MENU_PRODUCTS: ApiProduct[] = [
  {
    id: 10,
    name: 'Sandwichdepollodesmechadoconaguacatetocinetacrocante y queso',
    description: 'Pan artesanal, pollo desmechado, aguacate, tocineta crocante, queso doble crema y salsa de la casa.',
    categoryId: 1,
    categoryName: 'Platos fuertes de la casa y especiales',
    price: 38500,
    kind: 'DISH',
    active: true,
  },
  { id: 11, name: 'Café de origen', description: null, categoryId: 2, categoryName: 'Bebidas', price: 6500, kind: 'DIRECT', active: true },
  { id: 12, name: 'Sancocho de gallina', description: 'Sopa del día', categoryId: 1, categoryName: 'Platos fuertes de la casa y especiales', price: 27000, kind: 'DISH', active: false },
  { id: 13, name: 'Postre viejo', description: null, categoryId: 3, categoryName: 'Temporada anterior', price: 9000, kind: 'DIRECT', active: true },
];

export interface ApiTable {
  id: number;
  number: number;
  capacity: number;
  active: boolean;
  status: 'FREE' | 'OCCUPIED' | 'INACTIVE';
}

export const TABLES: ApiTable[] = [
  { id: 1, number: 1, capacity: 2, active: true, status: 'FREE' },
  { id: 2, number: 2, capacity: 4, active: true, status: 'FREE' },
  { id: 3, number: 3, capacity: 6, active: true, status: 'FREE' },
  { id: 4, number: 4, capacity: 4, active: true, status: 'FREE' },
  { id: 5, number: 5, capacity: 8, active: true, status: 'FREE' },
  { id: 6, number: 6, capacity: 10, active: true, status: 'FREE' },
  { id: 7, number: 7, capacity: 4, active: true, status: 'FREE' },
  { id: 8, number: 12, capacity: 4, active: false, status: 'INACTIVE' },
];

export type ApiItemType = 'BEVERAGE' | 'INGREDIENT' | 'SUPPLY' | 'OTHER';
export type ApiUnitType = 'UNIT' | 'GRAM' | 'MILLILITER';

export interface ApiArticle {
  id: number;
  name: string;
  itemType: ApiItemType;
  unitType: ApiUnitType;
  unit: string;
  active: boolean;
  quantityOnHand: number;
  linkedProductCount: number;
}

export interface ApiMovement {
  id: number;
  itemId: number;
  itemName: string;
  type: 'ENTRY' | 'EXIT' | 'ADJUSTMENT';
  quantityChange: number;
  quantityAfter: number;
  reason: string | null;
  userId: number;
  userName: string;
  createdAt: string;
  /** Only the entries of a received purchase carry the trace. */
  purchaseId?: number;
  supplierId?: number;
  unitCost?: number;
  lineCost?: number;
}

export interface ApiProductLink {
  productId: number;
  productName: string;
  inventoryItemId: number;
  inventoryItemName: string;
  unitsPerSale: number;
}

/** Fake catalog: one article per status (available, out of stock, inactive), a GRAM and a MILLILITER ingredient, a long name. */
export const INVENTORY: ApiArticle[] = [
  { id: 1, name: 'Café de origen', itemType: 'INGREDIENT', unitType: 'UNIT', unit: 'bolsa de 500 g', active: true, quantityOnHand: 14, linkedProductCount: 1 },
  { id: 2, name: 'Harina de trigo para panadería', itemType: 'INGREDIENT', unitType: 'GRAM', unit: 'g', active: true, quantityOnHand: 2500, linkedProductCount: 0 },
  { id: 3, name: 'Agua con gas', itemType: 'BEVERAGE', unitType: 'UNIT', unit: 'botella', active: true, quantityOnHand: 0, linkedProductCount: 0 },
  { id: 4, name: 'Vasos desechables de papel biodegradable con tapa', itemType: 'SUPPLY', unitType: 'UNIT', unit: 'paquete', active: false, quantityOnHand: 3, linkedProductCount: 0 },
  { id: 5, name: 'Leche entera', itemType: 'INGREDIENT', unitType: 'MILLILITER', unit: 'ml', active: true, quantityOnHand: 8000, linkedProductCount: 0 },
];

export const INVENTORY_MOVES: ApiMovement[] = [
  { id: 1, itemId: 1, itemName: 'Café de origen', type: 'ENTRY', quantityChange: 20, quantityAfter: 20, reason: 'Compra inicial al proveedor de la finca', userId: 1, userName: 'Administrador demo', createdAt: '2026-12-01T14:00:00Z' },
  { id: 2, itemId: 1, itemName: 'Café de origen', type: 'EXIT', quantityChange: -4, quantityAfter: 16, reason: null, userId: 1, userName: 'Administrador demo', createdAt: '2026-12-02T15:30:00Z' },
  { id: 3, itemId: 1, itemName: 'Café de origen', type: 'ADJUSTMENT', quantityChange: -2, quantityAfter: 14, reason: 'Conteo físico: dos bolsas dañadas', userId: 1, userName: 'Administrador demo', createdAt: '2026-12-03T13:10:00Z' },
];

/** Only the "Café de origen" product (id 11) starts linked, to article 1. */
export const PRODUCT_LINKS: ApiProductLink[] = [
  { productId: 11, productName: 'Café de origen', inventoryItemId: 1, inventoryItemName: 'Café de origen', unitsPerSale: 1 },
];

/** Fake access data only (the token and PIN are made up, not derived from any secret). */
const accessOf = (t: ApiTable, version: number, pinVersion: number) => ({
  ...t,
  qr: `MONGUI:MESA:${t.number}:${'abcdefghijklmnopqrstuv'.slice(version)}${'ABCDEFGHIJKLMNOPQRSTUV'.slice(0, version)}`,
  pin: String(1000 + ((t.number * 137 + pinVersion * 911) % 9000)),
  pinLocked: false,
  pinLockedUntil: null,
});

export interface ApiAccountItem {
  id: number;
  product: string;
  quantity: number;
  unitPrice: number;
  note: string | null;
  status: 'PENDING' | 'IN_PREPARATION' | 'READY' | 'DELIVERED' | 'CANCELLED';
}

/** One open account (table 4) with a READY dish whose "¡Pedido listo!" alert is pending; long values prove wrapping at 360 px. */
function accountsSeed() {
  const account = {
    id: 5,
    ticketNumber: 12,
    tableId: 4,
    tableNumber: 4,
    status: 'OPEN' as 'OPEN' | 'PAYMENT_REQUESTED',
    waiterId: 1,
    waiterName: 'Usuario de prueba',
    openedAt: '2026-12-02T18:00:00Z',
    version: 2,
    total: 36500,
  };
  const items: ApiAccountItem[] = [
    { id: 22, product: 'Sandwichdepollodesmechadoconaguacatetocinetacrocante y queso', quantity: 1, unitPrice: 29500, note: 'sin sal y con la salsa aparte, por favor', status: 'READY' },
    { id: 23, product: 'Café de origen', quantity: 1, unitPrice: 7000, note: null, status: 'IN_PREPARATION' },
  ];
  const detail = {
    ...account,
    table: { id: 4, number: 4 },
    commands: [{ id: 9, sequence: 1, sentAt: '2026-12-02T18:05:00Z', items }],
  };
  const notifications = [
    { id: 77, status: 'CREATED' as 'CREATED' | 'RECEIVED' | 'ATTENDED', eventSeq: 214, itemId: 22, commandId: 9, accountId: 5, table: 4, product: items[0].product, quantity: 1, note: items[0].note, readyAt: '2026-12-02T18:09:40Z' },
  ];
  return {
    accounts: [account] as (typeof account)[],
    details: new Map<number, typeof detail>([[5, detail]]),
    notifications,
    nextId: 100,
    nextItemId: 1000,
    readyItems() {
      const out: unknown[] = [];
      for (const d of this.details.values()) {
        for (const c of d.commands) {
          for (const i of c.items) {
            if (i.status !== 'READY') continue;
            const n = this.notifications.find((x) => x.itemId === i.id);
            out.push({ itemId: i.id, commandId: c.id, accountId: d.id, table: d.table.number, product: i.product, quantity: i.quantity, note: i.note, readyAt: '2026-12-02T18:09:40Z', notificationId: n?.id ?? null, notificationStatus: n?.status ?? null });
          }
        }
      }
      return out;
    },
  };
}

/** Answer of `GET /api/v1/orders`: one server-side page (0-based) with its totals. */
export function ordersPage<T>(all: readonly T[], url: URL) {
  const page = Number(url.searchParams.get('page') ?? 0);
  const size = Number(url.searchParams.get('size') ?? 20);
  return { orders: all.slice(page * size, (page + 1) * size), page, size, totalElements: all.length, totalPages: Math.ceil(all.length / size) };
}

/** On the open ticket: "Cobrar", then the first payment method. */
export async function startPayment(page: Page, method = 'CASH'): Promise<void> {
  await page.getByTestId('charge').click();
  await page.getByTestId(`method-${method}`).click();
}

/** "Cobrar $…" and its confirmation; nothing is sent before the second step. */
export async function confirmPayment(page: Page): Promise<void> {
  await page.getByTestId('submit-payment').click();
  await page.getByTestId('confirm-payment').click();
}

/** Brings the dishes of a state into view: a tab on narrow screens; on wide ones every column is already there. */
export async function showStatus(page: Page, status: string): Promise<void> {
  await expect(page.getByTestId(`column-${status}`)).toBeAttached(); // the board has loaded
  const tab = page.getByTestId(`tab-${status}`);
  if (await tab.isVisible()) await tab.click();
  await expect(page.getByTestId(`column-${status}`)).toBeVisible();
}

export const PAYMENT_METHODS = [
  { code: 'CASH', name: 'Efectivo', isCash: true },
  { code: 'NEQUI', name: 'Nequi', isCash: false },
  { code: 'DAVIPLATA', name: 'Daviplata', isCash: false },
  { code: 'TRANSFER', name: 'Transferencia', isCash: false },
  { code: 'CARD', name: 'Tarjeta', isCash: false },
];

export interface ApiPayableAccount {
  id: number;
  ticketNumber: number;
  tableId: number;
  tableNumber: number;
  status: 'PAYMENT_REQUESTED' | 'CLOSED';
  waiterId: number;
  waiterName: string;
  openedAt: string;
  version: number;
  total: number;
  table: { id: number; number: number };
  commands: { id: number; sequence: number; sentAt: string; items: ApiAccountItem[] }[];
  /** The next payment answers STALE_ACCOUNT once (and the account then has a new version and total). */
  staleOnce?: boolean;
}

/**
 * Accounts waiting for the cashier: 201 (table 9) is clean and totals 45000 (one cancelled dish excluded);
 * 202 has a dish still READY (UNDELIVERED_ITEMS); 203 changes once before the payment (STALE_ACCOUNT).
 */
function paymentsSeed() {
  const make = (id: number, tableNumber: number, waiterName: string, items: ApiAccountItem[], total: number, staleOnce = false): ApiPayableAccount => ({
    id,
    ticketNumber: id - 150,
    tableId: tableNumber,
    tableNumber,
    status: 'PAYMENT_REQUESTED',
    waiterId: 2,
    waiterName,
    openedAt: '2026-12-02T18:00:00Z',
    version: 3,
    total,
    table: { id: tableNumber, number: tableNumber },
    commands: [{ id: id * 10, sequence: 1, sentAt: '2026-12-02T18:05:00Z', items }],
    staleOnce,
  });
  const details = new Map<number, ApiPayableAccount>([
    [201, make(201, 9, 'María Fernanda Rodríguez de la Hoz Villamizar', [
      { id: 301, product: 'Sandwichdepollodesmechadoconaguacatetocinetacrocante y queso', quantity: 1, unitPrice: 36000, note: null, status: 'DELIVERED' },
      { id: 302, product: 'Café de origen', quantity: 1, unitPrice: 9000, note: null, status: 'DELIVERED' },
      { id: 303, product: 'Postre viejo', quantity: 1, unitPrice: 5000, note: null, status: 'CANCELLED' },
    ], 45000)],
    [202, make(202, 10, 'Laura Gómez', [
      { id: 311, product: 'Sancocho de gallina', quantity: 1, unitPrice: 27000, note: null, status: 'READY' },
    ], 27000)],
    [203, make(203, 11, 'Laura Gómez', [
      { id: 321, product: 'Trucha', quantity: 2, unitPrice: 20000, note: null, status: 'DELIVERED' },
    ], 40000, true)],
  ]);
  return {
    details,
    /** Every payment the mock received (key and body), for assertions. */
    requests: [] as { key: string; body: unknown }[],
    /** What the server "saved" per account: the receipt GET answers from here, never from the form. */
    receipts: new Map<number, unknown>(),
    pending() {
      return Array.from(details.values())
        .filter((d) => d.status === 'PAYMENT_REQUESTED')
        .map(({ table: _table, commands: _commands, staleOnce: _staleOnce, ...account }) => account);
    },
  };
}

/** A payment as the backend stores it, with who collected it (the "Mi actividad" source). */
export interface MockLedgerEntry {
  cashierId: number;
  paymentId: number;
  accountId: number;
  ticketNumber: number;
  tableNumber: number;
  total: number;
  paidAt: string;
  lines: { method: string; methodName: string; amount: number; reference?: string; cashReceivedAmount?: number; cashChange?: number }[];
}

export interface MockLedger {
  entries: MockLedgerEntry[];
  nextPaymentId: number;
}

/** Cashier 1 ("me" in the tests) has three payments today, one combined; cashier 2 has two others; plus an old one of cashier 1. */
export function ledgerSeed(now: Date = new Date()): MockLedger {
  const at = (minutesAgo: number, days = 0) => new Date(now.getTime() - minutesAgo * 60_000 - days * 86_400_000).toISOString();
  const line = (method: string, methodName: string, amount: number, extra: Partial<MockLedgerEntry['lines'][number]> = {}) => ({ method, methodName, amount, ...extra });
  return {
    nextPaymentId: 900,
    entries: [
      { cashierId: 1, paymentId: 801, accountId: 401, ticketNumber: 301, tableNumber: 4, total: 39500, paidAt: at(30), lines: [line('CASH', 'Efectivo', 39500, { cashReceivedAmount: 100000, cashChange: 60500 })] },
      { cashierId: 1, paymentId: 802, accountId: 402, ticketNumber: 302, tableNumber: 7, total: 50000, paidAt: at(20), lines: [line('NEQUI', 'Nequi', 30000, { reference: 'NQ-4471' }), line('CASH', 'Efectivo', 20000, { cashReceivedAmount: 20000, cashChange: 0 })] },
      { cashierId: 1, paymentId: 803, accountId: 403, ticketNumber: 303, tableNumber: 2, total: 10500, paidAt: at(10), lines: [line('CASH', 'Efectivo', 10500)] }, // historical: received cash was never stored
      { cashierId: 2, paymentId: 804, accountId: 404, ticketNumber: 304, tableNumber: 5, total: 88000, paidAt: at(25), lines: [line('DAVIPLATA', 'Daviplata', 88000, { reference: 'DV-OTRO-1' })] },
      { cashierId: 2, paymentId: 805, accountId: 405, ticketNumber: 305, tableNumber: 6, total: 15000, paidAt: at(5), lines: [line('CASH', 'Efectivo', 15000, { cashReceivedAmount: 20000, cashChange: 5000 })] },
      { cashierId: 1, paymentId: 790, accountId: 406, ticketNumber: 290, tableNumber: 3, total: 22000, paidAt: at(0, 5), lines: [line('CARD', 'Tarjeta', 22000)] },
    ],
  };
}

export interface MockSupplier {
  id: number;
  name: string;
  taxId?: string;
  contactName?: string;
  phone?: string;
  email?: string;
  address?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MockPurchaseLine {
  id: number;
  lineNumber: number;
  inventoryItemId: number;
  itemName: string;
  presentationId?: number;
  quantity: number;
  unit?: string;
  unitLabel: string;
  baseQuantity?: number;
  unitCost: number;
  subtotal: number;
}

export interface MockPurchase {
  id: number;
  supplierId: number;
  supplierName: string;
  date: string;
  documentNumber?: string;
  notes?: string;
  status: 'DRAFT' | 'RECEIVED' | 'CANCELLED';
  total: number;
  lines: MockPurchaseLine[];
  createdAt: string;
  createdBy: string;
  receivedAt?: string;
  receivedBy?: string;
  cancelledAt?: string;
  cancelledBy?: string;
}

/** Suppliers and purchases of the mock server, shared between sessions like the restaurant profile. */
export interface MockProcurement {
  suppliers: MockSupplier[];
  purchases: MockPurchase[];
  nextSupplierId: number;
  nextPurchaseId: number;
  /** Ids of the purchases the mock received, in order (a double reception never adds one). */
  receptions: number[];
  /** Every write the mock accepted, for assertions. */
  writes: string[];
}

export function procurementSeed(): MockProcurement {
  const at = '2026-12-01T14:00:00Z';
  return {
    suppliers: [
      { id: 1, name: 'Plaza Mayorista', taxId: '900123456-1', contactName: 'Ana Ruiz', phone: '300 123 4567', email: 'ventas@plaza.co', address: 'Calle 1 # 2-3', active: true, createdAt: at, updatedAt: at },
      { id: 2, name: 'Lácteos del Valle', phone: '310 987 6543', active: false, createdAt: at, updatedAt: at },
    ],
    purchases: [
      {
        id: 1, supplierId: 1, supplierName: 'Plaza Mayorista', date: '2026-12-02', documentNumber: 'FAC-001', status: 'RECEIVED', total: 36000, createdAt: at,
        createdBy: 'Administrador demo', receivedAt: at, receivedBy: 'Administrador demo',
        lines: [{ id: 1, lineNumber: 1, inventoryItemId: 2, itemName: 'Harina de trigo para panadería', quantity: 12, unit: 'KG', unitLabel: 'kg', baseQuantity: 12000, unitCost: 3000, subtotal: 36000 }],
      },
      {
        id: 2, supplierId: 1, supplierName: 'Plaza Mayorista', date: '2026-12-05', documentNumber: 'FAC-002', notes: 'Pedido semanal', status: 'DRAFT', total: 24000, createdAt: at,
        createdBy: 'Administrador demo',
        lines: [{ id: 2, lineNumber: 1, inventoryItemId: 5, itemName: 'Leche entera', quantity: 6, unit: 'L', unitLabel: 'l', unitCost: 4000, subtotal: 24000 }],
      },
    ],
    nextSupplierId: 3,
    nextPurchaseId: 3,
    receptions: [],
    writes: [],
  };
}

export interface MockIngredientCost {
  itemId: number;
  itemName: string;
  quantity: number;
  unit: string;
  unitCost: number | null;
  lineCost: number | null;
  costStatus: 'COSTED' | 'NO_COST';
  purchaseId?: number;
  receivedAt?: string;
}

export interface MockProductCost {
  productId: number;
  name: string;
  category: string;
  active: boolean;
  stockMode: 'NONE' | 'ITEM' | 'RECIPE';
  price: number;
  status: 'COMPLETE' | 'INCOMPLETE' | 'NO_RECIPE' | 'NOT_TRACKED';
  estimated: boolean;
  costIsMinimum: boolean;
  cost: number | null;
  margin: number | null;
  marginPercent: number | null;
  ingredientCount: number;
  missingCount: number;
  ingredients: MockIngredientCost[];
}

/** Costs as the server would answer them: 2 decimals, margin only when the cost is complete. `extra` adds simple complete products for paging. */
export function costingSeed(extra = 0): MockProductCost[] {
  const at = '2026-12-05T15:00:00Z';
  const costed = (itemId: number, itemName: string, quantity: number, unit: string, unitCost: number, purchaseId: number): MockIngredientCost => ({
    itemId, itemName, quantity, unit, unitCost, lineCost: Math.round(quantity * unitCost * 100) / 100, costStatus: 'COSTED', purchaseId, receivedAt: at,
  });
  const complete = (productId: number, name: string, price: number, ingredients: MockIngredientCost[], stockMode: 'ITEM' | 'RECIPE' = 'RECIPE'): MockProductCost => {
    const cost = Math.round(ingredients.reduce((n, i) => n + (i.lineCost ?? 0), 0) * 100) / 100;
    return {
      productId, name, category: 'Platos', active: true, stockMode, price, status: 'COMPLETE', estimated: true, costIsMinimum: false, cost,
      margin: Math.round((price - cost) * 100) / 100, marginPercent: Math.round(((price - cost) / price) * 10000) / 100,
      ingredientCount: ingredients.length, missingCount: 0, ingredients,
    };
  };
  const list: MockProductCost[] = [
    complete(1, 'Arepa rellena', 8000, [costed(2, 'Harina de trigo para panadería', 200, 'g', 3.4, 1), costed(5, 'Leche entera', 30, 'ml', 9, 2)]),
    complete(2, 'Buñuelo', 3000, [costed(2, 'Harina de trigo para panadería', 300, 'g', 3.4, 1)]),
    {
      productId: 3, name: 'Empanada', category: 'Platos', active: true, stockMode: 'RECIPE', price: 4000, status: 'INCOMPLETE', estimated: true, costIsMinimum: true,
      cost: 680, margin: null, marginPercent: null, ingredientCount: 2, missingCount: 1,
      ingredients: [
        costed(2, 'Harina de trigo para panadería', 200, 'g', 3.4, 1),
        { itemId: 3, itemName: 'Agua con gas', quantity: 1, unit: 'botella', unitCost: null, lineCost: null, costStatus: 'NO_COST' },
      ],
    },
    { productId: 4, name: 'Tinto', category: 'Bebidas', active: true, stockMode: 'NONE', price: 2000, status: 'NOT_TRACKED', estimated: true, costIsMinimum: false, cost: null, margin: null, marginPercent: null, ingredientCount: 0, missingCount: 0, ingredients: [] },
    { productId: 5, name: 'Sopa del día', category: 'Platos', active: false, stockMode: 'RECIPE', price: 9000, status: 'NO_RECIPE', estimated: true, costIsMinimum: false, cost: null, margin: null, marginPercent: null, ingredientCount: 0, missingCount: 0, ingredients: [] },
  ];
  for (let i = 0; i < extra; i++) {
    list.push(complete(100 + i, `Plato de prueba ${String(i + 1).padStart(2, '0')}`, 10000, [costed(2, 'Harina de trigo para panadería', 100 + i, 'g', 3.4, 1)]));
  }
  return list;
}

const UNIT_FACTORS: Record<string, number> = { G: 1, KG: 1000, LB: 500, ML: 1, L: 1000, UNIT: 1 };
const UNIT_LABELS: Record<string, string> = { G: 'g', KG: 'kg', LB: 'lb', ML: 'ml', L: 'l', UNIT: 'unidad' };
const UNIT_TYPES: Record<string, string> = { G: 'GRAM', KG: 'GRAM', LB: 'GRAM', ML: 'MILLILITER', L: 'MILLILITER', UNIT: 'UNIT' };

/** The restaurant profile of the installation, shared between sessions (admin configures, cashier prints). */
export interface MockRestaurant {
  name: string;
  address?: string;
  phone?: string;
  email?: string;
  receiptFooter?: string;
  logo: { type: string; bytes: Buffer } | null;
  logoVersion: number | null;
  updatedAt: string;
  updatedBy?: string;
  /** Every write the mock received, for assertions. */
  writes: string[];
}

export function restaurantSeed(): MockRestaurant {
  return { name: 'Monguí Tierra y Sabor', logo: null, logoVersion: null, updatedAt: new Date().toISOString(), writes: [] };
}

/** A real 1x1 PNG, so the file passes the magic-byte check of the mock like it would on the server. */
export const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const COUNT_DENOMINATIONS = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50];

interface MockCashMovement {
  id: number;
  type: 'IN' | 'OUT';
  amount: number;
  reason: string;
  userName: string;
  createdAt: string;
}

/**
 * Stateful mock of the register (the administrator's) (`/cash-sessions`): open -> movement -> count -> close, with the same
 * rules as the backend (expected cash, OUT above expected, COUNT_REQUIRED, COUNT_STALE). `payCash` is the hook
 * the payment mock uses: a payment needs an open session (CASH_CLOSED otherwise) and cash lines raise the sales.
 */
function cashSeed(open: boolean) {
  const state = {
    open,
    /** The open shift belongs to a previous business day (the server decides): payments answer CASH_CLOSE_REQUIRED. */
    closeRequired: false,
    opening: 100000,
    sales: 0,
    movements: [] as MockCashMovement[],
    counts: [] as { denomination: number; quantity: number }[],
    observations: null as string | null,
    counted: null as number | null,
    expectedAtCount: null as number | null,
    nextMovementId: 1,
    /** Idempotency of the movements, like the backend: key -> body and the movement it registered. */
    movementKeys: new Map<string, { body: string; created: MockCashMovement }>(),
    /** The next movement is registered but its response is lost (a timeout): the client must retry with the same key. */
    dropNextMovementResponse: false,
    /** Every request body the mock received, for assertions. */
    requests: [] as { path: string; method: string; body: unknown }[],
  };
  const cashIn = () => state.movements.filter((m) => m.type === 'IN').reduce((s, m) => s + m.amount, 0);
  const cashOut = () => state.movements.filter((m) => m.type === 'OUT').reduce((s, m) => s + m.amount, 0);
  const expected = () => state.opening + state.sales + cashIn() - cashOut();
  const view = (status: 'OPEN' | 'CLOSED' = 'OPEN') => {
    const difference = state.counted === null ? null : state.counted - expected();
    return {
      id: 1,
      status,
      openingAmount: state.opening,
      openedAt: '2026-12-06T13:00:00Z',
      openedBy: 'Usuario de prueba',
      closedAt: status === 'CLOSED' ? '2026-12-06T22:00:00Z' : null,
      closedBy: status === 'CLOSED' ? 'Usuario de prueba' : null,
      cashSales: state.sales,
      cashIn: cashIn(),
      cashOut: cashOut(),
      expectedCash: expected(),
      countedCash: state.counted,
      difference,
      result: difference === null ? null : difference === 0 ? 'EXACT' : difference < 0 ? 'SHORTAGE' : 'SURPLUS',
      counts: state.counts,
      movements: state.movements,
      observations: state.observations,
      countSavedAt: state.counted === null ? null : '2026-12-06T20:00:00Z',
      countStale: state.counted !== null && state.expectedAtCount !== expected(),
      electronic: [],
      closeRequired: status === 'OPEN' && state.closeRequired,
    };
  };
  const reset = () => {
    state.open = false;
    state.closeRequired = false;
    state.opening = 0;
    state.sales = 0;
    state.movements = [];
    state.counts = [];
    state.observations = null;
    state.counted = null;
    state.expectedAtCount = null;
    state.movementKeys.clear();
  };
  return { state, view, expected, reset };
}

export type MockCash = ReturnType<typeof cashSeed>;

export const ROLE_LABEL:Record<Role, string> = {
  ADMIN: 'Administrador',
  CASHIER: 'Cajero',
  WAITER: 'Mesero',
  KITCHEN: 'Cocina',
};

/** A session that looks like the backend's login response. The token is a placeholder, never a real secret. */
export function fakeSession(role: Role) {
  return {
    token: 'fake-jwt-for-e2e',
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    user: { id: 1, fullName: role === 'ADMIN' ? 'Administrador demo' : 'Usuario de prueba', role },
  };
}

/** Starts the page signed in as `role` (session stored before the app boots). */
export async function signInAs(page: Page, role: Role): Promise<void> {
  const session = fakeSession(role);
  await page.addInitScript(
    ([key, value]) => localStorage.setItem(key, value),
    [SESSION_KEY, JSON.stringify(session)] as const,
  );
}

/** Mocks every /api/v1 call. No backend is needed. */
export async function mockApi(page: Page, role: Role = 'ADMIN', options: { cashOpen?: boolean; cash?: MockCash; ledger?: MockLedger; cashierId?: number; restaurant?: MockRestaurant; procurement?: MockProcurement; costing?: MockProductCost[] } = {}): Promise<MockCash> {
  const tables = { list: structuredClone(TABLES), nextId: 100, qrVersion: new Map<number, number>(), pinVersion: new Map<number, number>() };
  const access = (t: ApiTable) => accessOf(t, tables.qrVersion.get(t.id) ?? 0, tables.pinVersion.get(t.id) ?? 0);
  const menu = { categories: structuredClone(MENU_CATEGORIES), products: structuredClone(MENU_PRODUCTS), nextId: 100 };
  const inventory = { items: structuredClone(INVENTORY), moves: structuredClone(INVENTORY_MOVES), links: structuredClone(PRODUCT_LINKS), nextMoveId: 1000, nextItemId: 100 };
  const acc = accountsSeed();
  const pay = paymentsSeed();
  // Shared between sessions (two cashiers) through `options.ledger`; `cashierId` is who THIS session is, as the server would read it from the token.
  const ledger = options.ledger ?? ledgerSeed();
  const me = options.cashierId ?? 1;
  const restaurant = options.restaurant ?? restaurantSeed();
  const procurement = options.procurement ?? procurementSeed();
  const costing = options.costing ?? costingSeed();
  // `options.cash` shares one register between several sessions of the same test (the admin opens it, the cashier pays).
  const cash = options.cash ?? cashSeed(options.cashOpen ?? true);
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    const json = (status: number, body: unknown) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

    if (path.endsWith('/auth/login') && method === 'POST') {
      return json(200, fakeSession(role));
    }
    if (path.endsWith('/users') && method === 'GET') {
      return json(200, USERS);
    }
    if (path.endsWith('/users') && method === 'POST') {
      const body = request.postDataJSON();
      return json(201, { id: 99, username: String(body.username).toLowerCase(), fullName: body.name, role: body.role, active: true });
    }
    // ---- menu (stateful per page: creating or retiring is reflected by the next GET)
    if (path.endsWith('/categories') && method === 'GET') {
      return json(200, role === 'ADMIN' ? menu.categories : menu.categories.filter((c) => c.active));
    }
    // ---- costing (ADMIN only, read-only): same filters, sort (missing figures last) and paging as the server
    if (/\/costing\/products(\/|$)/.test(path)) {
      if (role !== 'ADMIN') return json(403, { status: 403, detail: 'No tienes permiso para esta acción.' });
      if (method !== 'GET') return json(405, { status: 405, detail: 'Método no permitido.' });
      const summary = ({ ingredients: _ignored, ...rest }: MockProductCost) => rest;
      const one = path.match(/\/costing\/products\/(\d+)$/);
      if (one) {
        const found = costing.find((p) => p.productId === Number(one[1]));
        return found ? json(200, found) : json(404, { status: 404, detail: 'El producto no existe.' });
      }
      const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
      const status = url.searchParams.get('status');
      const sort = (url.searchParams.get('sort') ?? 'name') as 'name' | 'price' | 'cost' | 'margin' | 'marginPercent';
      const dir = url.searchParams.get('direction') === 'desc' ? -1 : 1;
      const rows = costing.filter((p) => (!status || p.status === status) && (!q || p.name.toLowerCase().includes(q)));
      rows.sort((a, b) => {
        const byName = a.name.localeCompare(b.name, 'es') || a.productId - b.productId;
        if (sort === 'name') return dir * byName;
        const x = a[sort];
        const y = b[sort];
        if (x === null && y === null) return byName;
        if (x === null) return 1;
        if (y === null) return -1;
        return x === y ? byName : dir * (x - y);
      });
      const page = Number(url.searchParams.get('page') ?? 0);
      const size = Math.min(Number(url.searchParams.get('size') ?? 20), 100);
      return json(200, { content: rows.slice(page * size, (page + 1) * size).map(summary), page, size, totalElements: rows.length, totalPages: Math.max(1, Math.ceil(rows.length / size)) });
    }

    if (path.endsWith('/products') && method === 'GET') {
      const visible = menu.products.filter((p) => p.active && menu.categories.find((c) => c.id === p.categoryId)?.active);
      const list = role === 'ADMIN' ? menu.products : visible;
      // The backend never sends a price to the kitchen.
      return json(200, role === 'KITCHEN' ? list.map(({ price: _price, ...rest }) => rest) : list);
    }
    if (path.endsWith('/categories') && method === 'POST') {
      const body = request.postDataJSON();
      const created = { id: menu.nextId++, name: String(body.name), description: body.description || null, position: menu.categories.length, active: true };
      menu.categories.push(created);
      return json(201, created);
    }
    if (path.endsWith('/products') && method === 'POST') {
      const body = request.postDataJSON();
      const category = menu.categories.find((c) => c.id === body.categoryId);
      const created: ApiProduct = { id: menu.nextId++, name: String(body.name), description: body.description || null, categoryId: body.categoryId, categoryName: category?.name ?? '', price: body.price, kind: body.kind, active: true };
      menu.products.push(created);
      return json(201, created);
    }
    const productEdit = path.match(/\/products\/(\d+)$/);
    if (productEdit && method === 'PATCH') {
      const product = menu.products.find((p) => p.id === Number(productEdit[1]));
      if (!product) return json(404, { status: 404, detail: 'No existe.' });
      const body = request.postDataJSON();
      Object.assign(product, {
        name: String(body.name),
        description: body.description || null,
        categoryId: body.categoryId,
        categoryName: menu.categories.find((c) => c.id === body.categoryId)?.name ?? product.categoryName,
        price: body.price,
        kind: body.kind,
      });
      return json(200, product);
    }
    const toggle = path.match(/\/(categories|products)\/(\d+)\/active$/);
    if (toggle && method === 'PATCH') {
      const item = (toggle[1] === 'categories' ? menu.categories : menu.products).find((i) => i.id === Number(toggle[2]));
      if (!item) return json(404, { status: 404, detail: 'No existe.' });
      item.active = request.postDataJSON().active;
      return json(200, item);
    }
    const removal = path.match(/\/categories\/(\d+)$/);
    if (removal && method === 'DELETE') {
      const id = Number(removal[1]);
      if (menu.products.some((p) => p.categoryId === id)) {
        return json(409, { status: 409, detail: 'No se puede borrar: la categoría tiene productos. Desactívala en su lugar.' });
      }
      menu.categories = menu.categories.filter((c) => c.id !== id);
      return route.fulfill({ status: 204 });
    }
    const move = path.match(/\/categories\/(\d+)\/move$/);
    if (move && method === 'POST') {
      return json(200, menu.categories);
    }
    // ---- tables (the order matters: /tables/qr-sheet and /tables/resolve before /tables/{id})
    if (path.endsWith('/tables') && method === 'GET') {
      return json(200, role === 'ADMIN' ? tables.list : tables.list.filter((t) => t.active));
    }
    if (path.endsWith('/tables') && method === 'POST') {
      const body = request.postDataJSON();
      if (tables.list.some((t) => t.active && t.number === body.number)) {
        return json(409, { status: 409, detail: 'Ya existe una mesa activa con ese número.' });
      }
      const created: ApiTable = { id: tables.nextId++, number: body.number, capacity: body.capacity, active: true, status: 'FREE' };
      tables.list.push(created);
      return json(201, created);
    }
    if (path.endsWith('/tables/qr-sheet') && method === 'GET') {
      return json(200, tables.list.filter((t) => t.active).map(access));
    }
    if (path.endsWith('/tables/resolve') && method === 'POST') {
      const body = request.postDataJSON();
      const found = body.qr
        ? tables.list.find((t) => t.active && access(t).qr === body.qr)
        : tables.list.find((t) => t.active && t.number === body.number && access(t).pin === body.pin);
      if (!found) {
        return json(422, { status: 422, detail: 'Número de mesa o PIN incorrectos.' });
      }
      return json(200, { table: found, pass: { token: 'MP1.fake.pass', expiresAt: new Date(Date.now() + 4 * 3_600_000).toISOString() } });
    }
    const tableAction = path.match(/\/tables\/(\d+)(\/qr\/regenerate|\/pin\/regenerate|\/qr|\/active)?$/);
    if (tableAction) {
      const table = tables.list.find((t) => t.id === Number(tableAction[1]));
      if (!table) return json(404, { status: 404, detail: 'No existe la mesa.' });
      const action = tableAction[2];
      if (!action && method === 'PATCH') {
        table.capacity = request.postDataJSON().capacity;
        return json(200, table);
      }
      if (action === '/active' && method === 'PATCH') {
        table.active = request.postDataJSON().active;
        table.status = table.active ? 'FREE' : 'INACTIVE';
        return json(200, table);
      }
      if (action === '/qr/regenerate' && method === 'POST') {
        tables.qrVersion.set(table.id, (tables.qrVersion.get(table.id) ?? 0) + 1);
        return json(200, access(table));
      }
      if (action === '/pin/regenerate' && method === 'POST') {
        tables.pinVersion.set(table.id, (tables.pinVersion.get(table.id) ?? 0) + 1);
        return json(200, access(table));
      }
      if (action === '/qr' && method === 'GET') {
        return json(200, access(table));
      }
    }
    // ---- kitchen board (KITCHEN and ADMIN) and stock alerts (ADMIN, inside the inventory block): read by the dashboard.
    if (path.endsWith('/kitchen/board') && method === 'GET') {
      if (role !== 'ADMIN' && role !== 'KITCHEN') return json(403, { status: 403, detail: 'No tienes permiso para esta acción.' });
      const serverTime = '2026-12-06T15:00:00Z';
      return json(200, {
        serverTime,
        tickets: [
          { commandId: 1, sequence: 1, table: 4, sentAt: '2026-12-06T14:48:00Z', items: [
            { id: 11, product: 'Bandeja paisa', quantity: 2, note: null, status: 'PENDING', readyAt: null },
            { id: 12, product: 'Sopa del día', quantity: 1, note: null, status: 'READY', readyAt: '2026-12-06T14:55:00Z' },
          ] },
          { commandId: 2, sequence: 1, table: 2, sentAt: '2026-12-06T14:56:00Z', items: [
            { id: 21, product: 'Trucha', quantity: 1, note: 'sin sal', status: 'IN_PREPARATION', readyAt: null },
          ] },
        ],
      });
    }
    // ---- inventory (ADMIN only, like the backend; the order matters: more specific routes first)
    if (/\/inventory(\/|$)/.test(path)) {
      if (role !== 'ADMIN') return json(403, { status: 403, detail: 'No tienes permiso para esta acción.' });
      const itemOf = (id: number) => inventory.items.find((a) => a.id === id);
      const withCount = (a: ApiArticle): ApiArticle => ({ ...a, linkedProductCount: inventory.links.filter((l) => l.inventoryItemId === a.id).length });
      const duplicated = (name: string, exceptId = 0) => inventory.items.some((a) => a.id !== exceptId && a.name.toLowerCase() === String(name).trim().toLowerCase());
      const duplicate = () => json(409, { status: 409, code: 'DUPLICATE', detail: 'Ya existe un artículo con ese nombre.' });

      if (path.endsWith('/inventory/units') && method === 'GET') {
        return json(200, Object.keys(UNIT_FACTORS).map((u) => ({ unit: u, unitType: UNIT_TYPES[u], factor: UNIT_FACTORS[u] })));
      }
      // Only the flour has a purchase presentation (a 50 kg sack).
      const presentationsOf = path.match(/\/inventory\/items\/(\d+)\/presentations$/);
      if (presentationsOf && method === 'GET') {
        return json(200, Number(presentationsOf[1]) === 2 ? [{ id: 20, itemId: 2, name: 'Bulto', baseQuantity: 50000, baseLabel: '50 kg', active: true }] : []);
      }
      if (path.endsWith('/inventory/alerts') && method === 'GET') {
        return json(200, [
          { itemId: 3, name: 'Agua con gas', unitType: 'UNIT', unit: 'botella', quantityOnHand: 0, minStock: 6, level: 'OUT' },
          { itemId: 1, name: 'Café de origen', unitType: 'UNIT', unit: 'bolsa de 500 g', quantityOnHand: 2, minStock: 5, level: 'LOW' },
        ]);
      }
      // Real stock mode of every product, published or not (the product form reads it).
      if (path.endsWith('/inventory/product-modes') && method === 'GET') {
        return json(200, menu.products.map((p) => ({ productId: p.id, stockMode: inventory.links.some((l) => l.productId === p.id) ? 'ITEM' : 'NONE' })));
      }
      if (path.endsWith('/inventory/items') && method === 'GET') {
        return json(200, inventory.items.map(withCount));
      }
      if (path.endsWith('/inventory/items') && method === 'POST') {
        const body = request.postDataJSON();
        if (duplicated(body.name)) return duplicate();
        const created: ApiArticle = { id: inventory.nextItemId++, name: String(body.name), itemType: body.itemType, unitType: body.unitType, unit: String(body.unit), active: true, quantityOnHand: 0, linkedProductCount: 0 };
        inventory.items.push(created);
        return json(201, created);
      }
      if (path.endsWith('/inventory/movements') && method === 'GET') {
        const itemId = Number(url.searchParams.get('itemId'));
        const page = Number(url.searchParams.get('page') ?? 0);
        const size = Number(url.searchParams.get('size') ?? 10);
        const all = inventory.moves.filter((m) => !itemId || m.itemId === itemId).sort((a, b) => b.id - a.id);
        return json(200, { content: all.slice(page * size, (page + 1) * size), page, size, totalElements: all.length, totalPages: Math.ceil(all.length / size) });
      }
      const itemActive = path.match(/\/inventory\/items\/(\d+)\/active$/);
      if (itemActive && method === 'PATCH') {
        const item = itemOf(Number(itemActive[1]));
        if (!item) return json(404, { status: 404, detail: 'No existe el artículo.' });
        item.active = request.postDataJSON().active;
        return json(200, withCount(item));
      }
      const itemMovement = path.match(/\/inventory\/items\/(\d+)\/movements$/);
      if (itemMovement && method === 'POST') {
        const item = itemOf(Number(itemMovement[1]));
        if (!item) return json(404, { status: 404, detail: 'No existe el artículo.' });
        const body = request.postDataJSON();
        if (!item.active && body.type !== 'ADJUSTMENT') {
          return json(409, { status: 409, code: 'ITEM_INACTIVE', detail: 'El artículo está inactivo: solo admite ajustes.' });
        }
        const current = item.quantityOnHand;
        const after = body.type === 'ENTRY' ? current + body.quantity : body.type === 'EXIT' ? current - body.quantity : body.quantity;
        if (after < 0) {
          return json(409, { status: 409, code: 'INSUFFICIENT_STOCK', detail: `Existencia insuficiente. Hay ${current} y se piden ${body.quantity}.` });
        }
        item.quantityOnHand = after;
        const created: ApiMovement = {
          id: inventory.nextMoveId++,
          itemId: item.id,
          itemName: item.name,
          type: body.type,
          quantityChange: after - current,
          quantityAfter: after,
          reason: body.reason || null,
          userId: 1,
          userName: 'Administrador demo',
          createdAt: new Date().toISOString(),
        };
        inventory.moves.push(created);
        return json(201, created);
      }
      const itemEdit = path.match(/\/inventory\/items\/(\d+)$/);
      if (itemEdit && method === 'PATCH') {
        const item = itemOf(Number(itemEdit[1]));
        if (!item) return json(404, { status: 404, detail: 'No existe el artículo.' });
        const body = request.postDataJSON();
        if (duplicated(body.name, item.id)) return duplicate();
        if (body.unitType !== item.unitType && inventory.moves.some((m) => m.itemId === item.id)) {
          return json(409, { status: 409, code: 'UNIT_TYPE_LOCKED', detail: 'El artículo ya tiene movimientos: no se puede cambiar su unidad base.' });
        }
        Object.assign(item, { name: String(body.name), itemType: body.itemType, unitType: body.unitType, unit: String(body.unit) });
        return json(200, withCount(item));
      }
      if (path.endsWith('/inventory/product-links') && method === 'GET') {
        return json(200, inventory.links);
      }
      const linkRoute = path.match(/\/inventory\/product-links\/(\d+)$/);
      if (linkRoute && method === 'PUT') {
        const productId = Number(linkRoute[1]);
        const body = request.postDataJSON();
        const item = itemOf(body.inventoryItemId);
        const product = menu.products.find((p) => p.id === productId);
        if (!item || !product) return json(404, { status: 404, detail: 'No existe el producto o el artículo.' });
        if (!item.active) return json(409, { status: 409, code: 'ITEM_INACTIVE', detail: 'El artículo está inactivo.' });
        inventory.links = inventory.links.filter((l) => l.productId !== productId);
        const link: ApiProductLink = { productId, productName: product.name, inventoryItemId: item.id, inventoryItemName: item.name, unitsPerSale: body.unitsPerSale };
        inventory.links.push(link);
        return json(200, link);
      }
      if (linkRoute && method === 'DELETE') {
        inventory.links = inventory.links.filter((l) => l.productId !== Number(linkRoute[1]));
        return route.fulfill({ status: 204 });
      }
    }
    // ---- waiter: accounts, commands, items, live channel (stateful per page)
    if (path.endsWith('/stream') && method === 'GET') {
      return route.fulfill({ status: 200, contentType: 'text/event-stream', body: 'retry: 3000\n\n:ok\n\n' });
    }
    if (path.endsWith('/notifications') && method === 'GET') {
      return json(200, acc.notifications.filter((n) => n.status !== 'ATTENDED'));
    }
    const received = path.match(/\/notifications\/(\d+)\/received$/);
    if (received && method === 'POST') {
      const n = acc.notifications.find((x) => x.id === Number(received[1]));
      if (n) n.status = 'RECEIVED';
      return json(200, n ?? {});
    }
    if (path.endsWith('/waiter/ready-items') && method === 'GET') {
      return json(200, acc.readyItems());
    }
    if (path.endsWith('/accounts') && method === 'GET' && !(role === 'CASHIER' && url.searchParams.has('status'))) {
      return json(200, acc.accounts);
    }
    if (path.endsWith('/accounts') && method === 'POST') {
      const body = request.postDataJSON();
      const created = { ...acc.accounts[0], id: acc.nextId++, tableId: body.tableId, tableNumber: body.tableId, total: 0, ticketNumber: acc.nextId };
      acc.accounts.push(created);
      acc.details.set(created.id, { ...created, table: { id: created.tableId, number: created.tableNumber }, commands: [] });
      return json(201, created);
    }
    // ---- cash movements of every shift (ADMIN only)
    if (path.endsWith('/cash-sessions/movements') && method === 'GET') {
      if (role !== 'ADMIN') return json(403, { status: 403, code: 'FORBIDDEN', detail: 'No tienes permiso para esta acción.' });
      const movements = [
        { id: 2, sessionId: 25, type: 'OUT', amount: 5000, reason: 'Hielo', userName: 'Administrador demo', createdAt: '2026-12-01T16:00:00Z' },
        { id: 1, sessionId: 25, type: 'IN', amount: 20000, reason: 'Aporte del dueño', userName: 'Administrador demo', createdAt: '2026-12-01T15:00:00Z' },
      ];
      return json(200, { movements, page: 0, size: 20, totalElements: movements.length, totalPages: 1 });
    }
    // ---- cash history (ADMIN only): 25 closed sessions, newest first; paginated like the backend (size <= 50)
    const historyRoute = path.match(/\/cash-sessions(?:\/(\d+))?$/);
    if (historyRoute && method === 'GET' && (historyRoute[1] || !path.endsWith('/current'))) {
      if (role !== 'ADMIN') return json(403, { status: 403, code: 'FORBIDDEN', detail: 'No tienes permiso para esta acción.' });
      const all = Array.from({ length: 25 }, (_, i) => {
        const id = 25 - i;
        const counted = id === 25 ? 155000 : id === 24 ? 103000 : 100000;
        return {
          id, openedAt: '2026-12-0' + (1 + (i % 6)) + 'T13:00:00Z', openedBy: 'Administrador demo', closedAt: '2026-12-0' + (1 + (i % 6)) + 'T23:00:00Z',
          closedBy: id === 25 ? 'Otra Admin' : 'Administrador demo', openingAmount: 100000, cashSales: id === 25 ? 45000 : 0, cashIn: id === 25 ? 20000 : 0,
          cashOut: id === 25 ? 5000 : 0, expectedCash: id === 25 ? 160000 : 100000, countedCash: counted,
          difference: counted - (id === 25 ? 160000 : 100000), result: counted === (id === 25 ? 160000 : 100000) ? 'EXACT' : counted < (id === 25 ? 160000 : 100000) ? 'SHORTAGE' : 'SURPLUS',
          observations: id === 25 ? 'Faltó dar un vuelto' : null,
        };
      });
      if (historyRoute[1]) {
        const row = all.find((r) => r.id === Number(historyRoute[1]));
        if (!row) return json(404, { status: 404, code: 'NOT_FOUND', detail: 'No existe el turno de caja.' });
        return json(200, { ...row, status: 'CLOSED', counts: [{ denomination: 50000, quantity: 3 }, { denomination: 5000, quantity: 1 }], countSavedAt: row.closedAt, countStale: false,
          movements: row.id === 25 ? [{ id: 1, type: 'IN', amount: 20000, reason: 'Aporte del dueño', userName: 'Administrador demo', createdAt: '2026-12-01T15:00:00Z' },
            { id: 2, type: 'OUT', amount: 5000, reason: 'Hielo', userName: 'Administrador demo', createdAt: '2026-12-01T16:00:00Z' }] : [] });
      }
      const size = Number(url.searchParams.get('size') ?? 20);
      const pageNo = Number(url.searchParams.get('page') ?? 0);
      return json(200, { sessions: all.slice(pageNo * size, pageNo * size + size), page: pageNo, size, totalElements: all.length, totalPages: Math.ceil(all.length / size) });
    }
    // ---- cash register and count (ADMIN only, like the backend: the cashier only collects)
    const cashRoute = path.match(/\/cash-sessions(\/current(?:\/(movements|count|close))?)?$/);
    if (cashRoute) {
      const problem = (status: number, code: string, text: string) => json(status, { status, code, detail: text });
      if (role !== 'ADMIN') return problem(403, 'FORBIDDEN', 'No tienes permiso para esta acción.');
      const sub = cashRoute[2];
      const body = method === 'GET' ? null : request.postDataJSON();
      if (method !== 'GET') cash.state.requests.push({ path, method, body });
      if (!cashRoute[1] && method === 'POST') {
        if (cash.state.open) return problem(409, 'CASH_ALREADY_OPEN', 'Ya hay una caja abierta.');
        const amount = (body as { openingAmount: number }).openingAmount;
        if (!Number.isInteger(amount) || amount < 0) return problem(400, 'VALIDATION_ERROR', 'Base inválida.');
        cash.reset();
        cash.state.open = true;
        cash.state.opening = amount;
        return json(201, cash.view());
      }
      if (cashRoute[1] && !cash.state.open) return problem(method === 'GET' ? 404 : 409, 'CASH_NOT_OPEN', 'No hay caja abierta.');
      if (cashRoute[1] && !sub && method === 'GET') return json(200, cash.view());
      if (sub === 'movements' && method === 'POST') {
        const m = body as { type: 'IN' | 'OUT'; amount: number; reason: string };
        const key = request.headers()['idempotency-key'];
        if (!key) return problem(400, 'VALIDATION_ERROR', 'Falta la clave de idempotencia.');
        const seen = cash.state.movementKeys.get(key);
        if (seen) {
          if (seen.body !== JSON.stringify(m)) return problem(422, 'IDEMPOTENCY_KEY_REUSED', 'La clave de idempotencia ya se usó con otra solicitud.');
          return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Idempotency-Replayed': 'true' }, body: JSON.stringify(seen.created) });
        }
        if (!Number.isInteger(m.amount) || m.amount < 1 || !m.reason?.trim() || m.reason.length > 120) return problem(400, 'VALIDATION_ERROR', 'Movimiento inválido.');
        if (m.type === 'OUT' && m.amount > cash.expected()) return problem(422, 'OUT_ABOVE_EXPECTED', 'La salida supera el efectivo esperado en caja.');
        const created = { id: cash.state.nextMovementId++, type: m.type, amount: m.amount, reason: m.reason, userName: 'Usuario de prueba', createdAt: '2026-12-06T14:00:00Z' };
        cash.state.movements.push(created);
        cash.state.movementKeys.set(key, { body: JSON.stringify(m), created });
        if (cash.state.dropNextMovementResponse) {
          cash.state.dropNextMovementResponse = false;
          return route.abort('failed');
        }
        return json(201, created);
      }
      if (sub === 'count' && method === 'PUT') {
        const c = body as { counts: { denomination: number; quantity: number }[]; observations?: string };
        if (c.counts.some((l) => !COUNT_DENOMINATIONS.includes(l.denomination) || !Number.isInteger(l.quantity) || l.quantity < 0)) return problem(400, 'VALIDATION_ERROR', 'Conteo inválido.');
        cash.state.counts = c.counts;
        cash.state.observations = c.observations ?? null;
        cash.state.counted = c.counts.reduce((s, l) => s + l.denomination * l.quantity, 0);
        cash.state.expectedAtCount = cash.expected();
        return json(200, cash.view());
      }
      if (sub === 'close' && method === 'POST') {
        if (cash.state.counted === null) return problem(409, 'COUNT_REQUIRED', 'Realiza el arqueo antes de cerrar la caja.');
        if (cash.state.expectedAtCount !== cash.expected()) return problem(409, 'COUNT_STALE', 'El conteo quedó desactualizado.');
        const closed = cash.view('CLOSED');
        cash.state.open = false;
        return json(200, closed);
      }
    }
    // ---- admin: order supervision (ADMIN only, read-only).
    if (path.endsWith('/orders') && method === 'GET') {
      if (role !== 'ADMIN') {
        return json(403, { status: 403, detail: 'No tienes permiso para esta acción.' });
      }
      const table = url.searchParams.get('table');
      const status = url.searchParams.get('status');
      const orders = [...acc.details.values()].flatMap((d) =>
        d.commands.map((c) => ({
          commandId: c.id,
          sequence: c.sequence,
          sentAt: c.sentAt,
          accountId: d.id,
          ticketNumber: d.ticketNumber,
          accountStatus: d.status,
          tableNumber: d.table.number,
          waiterName: d.waiterName,
          items: c.items,
        })),
      );
      const found = orders.filter((o) => (!table || o.tableNumber === Number(table)) && (!status || o.items.some((i) => i.status === status)));
      return json(200, ordersPage(found, url));
    }
    // ---- admin: sales report (ADMIN only).
    if (path.endsWith('/reports/sales') && method === 'GET') {
      if (role !== 'ADMIN') {
        return json(403, { status: 403, detail: 'No tienes permiso para esta acción.' });
      }
      const from = url.searchParams.get('from');
      const to = url.searchParams.get('to');
      const month = url.searchParams.get('month');
      return json(200, {
        period: { month: from ? null : (month ?? '2026-12'), from: from ?? '2026-12-01', to: to ?? '2026-12-31' },
        accounts: 3,
        collected: 100000,
        averageTicket: 33333,
        paymentMethods: [
          { code: 'CASH', name: 'Efectivo', payments: 2, total: 60000 },
          { code: 'NEQUI', name: 'Nequi', payments: 1, total: 40000 },
          { code: 'CARD', name: 'Tarjeta', payments: 0, total: 0 },
        ],
        topProducts: [{ productId: 9, name: 'Bandeja paisa', units: 5, value: 75000 }],
        kitchen: { dishes: 4, averageMinutes: 12.3, maxMinutes: 30 },
      });
    }
    // ---- cashier: accounts to collect and the payment (CASHIER only, like the backend)
    if (path.endsWith('/payment-methods') && method === 'GET') {
      return role === 'CASHIER' || role === 'ADMIN' ? json(200, PAYMENT_METHODS) : json(403, { status: 403, detail: 'No tienes permiso para esta acción.' });
    }
    if (role === 'CASHIER' && path.endsWith('/accounts') && method === 'GET' && url.searchParams.get('status') === 'PAYMENT_REQUESTED') {
      return json(200, pay.pending());
    }
    // ---- suppliers and purchases (ADMIN only, like the backend). Same validations and messages as the server.
    if (/\/(suppliers|purchases)(\/|$)/.test(path)) {
      if (role !== 'ADMIN') return json(403, { status: 403, detail: 'No tienes permiso para esta acción.' });
      const stamp = () => new Date().toISOString();
      const pageOf = <T,>(all: T[]) => {
        const page = Number(url.searchParams.get('page') ?? 0);
        const size = Math.min(Number(url.searchParams.get('size') ?? 20), 100);
        return { content: all.slice(page * size, (page + 1) * size), page, size, totalElements: all.length, totalPages: Math.max(1, Math.ceil(all.length / size)) };
      };
      const clean = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
      const supplierOf = (id: number) => procurement.suppliers.find((x) => x.id === id);
      const purchaseOf = (id: number) => procurement.purchases.find((x) => x.id === id);

      // -- suppliers
      const supplierId = path.match(/\/suppliers\/(\d+)(\/active)?$/);
      if (path.endsWith('/suppliers') && method === 'GET') {
        const q = (url.searchParams.get('q') ?? '').toLowerCase();
        const active = url.searchParams.get('active');
        const rows = procurement.suppliers
          .filter((x) => (active === null ? true : x.active === (active === 'true')))
          .filter((x) => !q || [x.name, x.taxId, x.contactName, x.phone, x.email].some((f) => f?.toLowerCase().includes(q)))
          .sort((a, b) => a.name.localeCompare(b.name, 'es'));
        return json(200, pageOf(rows));
      }
      if ((path.endsWith('/suppliers') && method === 'POST') || (supplierId && !supplierId[2] && method === 'PUT')) {
        const body = request.postDataJSON() as Record<string, string>;
        const editing = supplierId ? supplierOf(Number(supplierId[1])) : undefined;
        if (supplierId && !editing) return json(404, { status: 404, detail: 'El proveedor no existe.' });
        const name = clean(body.name);
        if (!name) return json(400, { status: 400, detail: 'Revisa los datos enviados.', errors: [{ field: 'name', message: 'El nombre del proveedor es obligatorio.' }] });
        if (procurement.suppliers.some((x) => x.id !== editing?.id && x.name.toLowerCase() === name.toLowerCase())) {
          return json(409, { status: 409, code: 'DUPLICATE', detail: 'Ya existe un proveedor con ese nombre.' });
        }
        const taxId = clean(body.taxId);
        if (taxId && procurement.suppliers.some((x) => x.id !== editing?.id && x.taxId?.toLowerCase() === taxId.toLowerCase())) {
          return json(409, { status: 409, code: 'DUPLICATE_TAX_ID', detail: 'Ya existe un proveedor con esa identificación tributaria.' });
        }
        const data = { name, taxId, contactName: clean(body.contactName), phone: clean(body.phone), email: clean(body.email), address: clean(body.address), updatedAt: stamp() };
        if (editing) {
          Object.assign(editing, data);
          procurement.writes.push(`PUT supplier ${editing.id}`);
          return json(200, editing);
        }
        const created: MockSupplier = { id: procurement.nextSupplierId++, active: true, createdAt: stamp(), ...data };
        procurement.suppliers.push(created);
        procurement.writes.push(`POST supplier ${created.id}`);
        return json(201, created);
      }
      if (supplierId && supplierId[2] && method === 'PATCH') {
        const found = supplierOf(Number(supplierId[1]));
        if (!found) return json(404, { status: 404, detail: 'El proveedor no existe.' });
        found.active = request.postDataJSON().active;
        found.updatedAt = stamp();
        procurement.writes.push(`PATCH supplier ${found.id} active=${found.active}`);
        return json(200, found);
      }
      if (supplierId && method === 'GET') {
        const found = supplierOf(Number(supplierId[1]));
        return found ? json(200, found) : json(404, { status: 404, detail: 'El proveedor no existe.' });
      }

      // -- purchases
      const purchaseId = path.match(/\/purchases\/(\d+)(?:\/(receive|cancel))?$/);
      if (path.endsWith('/purchases') && method === 'GET') {
        const q = (url.searchParams.get('q') ?? '').toLowerCase();
        const status = url.searchParams.get('status');
        const supplier = url.searchParams.get('supplierId');
        const from = url.searchParams.get('from');
        const to = url.searchParams.get('to');
        const rows = procurement.purchases
          .filter((x) => (!status || x.status === status) && (!supplier || x.supplierId === Number(supplier)))
          .filter((x) => (!from || x.date >= from) && (!to || x.date <= to))
          .filter((x) => !q || x.documentNumber?.toLowerCase().includes(q) || x.supplierName.toLowerCase().includes(q))
          .sort((a, b) => (a.date === b.date ? b.id - a.id : a.date < b.date ? 1 : -1))
          .map((x) => ({ id: x.id, supplierId: x.supplierId, supplierName: x.supplierName, date: x.date, documentNumber: x.documentNumber, status: x.status, total: x.total, lineCount: x.lines.length }));
        return json(200, pageOf(rows));
      }
      const build = (body: any, existing?: MockPurchase): { error: ReturnType<typeof json> } | { value: Omit<MockPurchase, 'id' | 'status' | 'createdAt' | 'createdBy'> } => {
        const bad = (detail: string, status = 400) => ({ error: json(status, { status, detail }) });
        const supplier = supplierOf(Number(body.supplierId));
        if (!supplier) return bad('El proveedor no existe.', 404);
        if (!supplier.active) return { error: json(409, { status: 409, code: 'SUPPLIER_INACTIVE', detail: 'El proveedor está inactivo: actívalo para registrar o recibir compras.' }) };
        if (!body.date || body.date > new Date().toISOString().slice(0, 10)) return bad('La fecha de la compra no puede ser futura.');
        const document = clean(body.documentNumber);
        if (document && procurement.purchases.some((x) => x.id !== existing?.id && x.supplierId === supplier.id && x.status !== 'CANCELLED' && x.documentNumber?.toLowerCase() === document.toLowerCase())) {
          return { error: json(409, { status: 409, code: 'DUPLICATE_DOCUMENT', detail: 'Ya hay una compra de este proveedor con ese documento.' }) };
        }
        const lines: MockPurchaseLine[] = [];
        const seen = new Set<number>();
        for (const l of body.lines ?? []) {
          const item = inventory.items.find((a) => a.id === l.inventoryItemId);
          if (!item) return bad('El artículo no existe.', 404);
          if (seen.has(item.id)) return bad('Cada artículo puede aparecer una sola vez en la compra.', 422);
          seen.add(item.id);
          if (!item.active) return { error: json(409, { status: 409, code: 'ITEM_INACTIVE', detail: `El artículo "${item.name}" está inactivo: no se puede comprar.` }) };
          if (!(l.quantity > 0)) return bad(`La cantidad de "${item.name}" debe ser mayor que 0.`);
          if (!(l.unitCost >= 1) || l.unitCost > 100_000_000) return bad(`El costo unitario de "${item.name}" debe estar entre 1 y 100000000 pesos.`);
          if (l.unit && UNIT_TYPES[l.unit] !== item.unitType) return bad(`La unidad ${UNIT_LABELS[l.unit]} no es compatible con este artículo.`, 422);
          lines.push({
            id: lines.length + 1, lineNumber: lines.length + 1, inventoryItemId: item.id, itemName: item.name, presentationId: l.presentationId ?? undefined, quantity: l.quantity,
            unit: l.presentationId ? undefined : l.unit, unitLabel: l.presentationId ? 'Bulto (50 kg)' : l.unit === 'UNIT' ? item.unit : UNIT_LABELS[l.unit],
            unitCost: l.unitCost, subtotal: Math.round(l.quantity * l.unitCost),
          });
        }
        if (lines.length === 0) return bad('La compra necesita entre 1 y 100 líneas.');
        return { value: { supplierId: supplier.id, supplierName: supplier.name, date: body.date, documentNumber: document, notes: clean(body.notes), total: lines.reduce((n, l) => n + l.subtotal, 0), lines } };
      };
      if (path.endsWith('/purchases') && method === 'POST') {
        const built = build(request.postDataJSON());
        if ('error' in built) return built.error;
        const created: MockPurchase = { id: procurement.nextPurchaseId++, status: 'DRAFT', createdAt: stamp(), createdBy: 'Administrador demo', ...built.value };
        created.lines.forEach((l, i) => (l.id = created.id * 100 + i));
        procurement.purchases.push(created);
        procurement.writes.push(`POST purchase ${created.id}`);
        return json(201, created);
      }
      if (purchaseId) {
        const found = purchaseOf(Number(purchaseId[1]));
        if (!found) return json(404, { status: 404, detail: 'La compra no existe.' });
        const action = purchaseId[2];
        if (!action && method === 'GET') return json(200, found);
        if (!action && method === 'PUT') {
          if (found.status !== 'DRAFT') return json(409, { status: 409, code: 'PURCHASE_NOT_DRAFT', detail: found.status === 'RECEIVED' ? 'La compra ya fue recibida: no se puede modificar.' : 'La compra está cancelada: no se puede modificar.' });
          const built = build(request.postDataJSON(), found);
          if ('error' in built) return built.error;
          Object.assign(found, built.value);
          found.lines.forEach((l, i) => (l.id = found.id * 100 + i));
          procurement.writes.push(`PUT purchase ${found.id}`);
          return json(200, found);
        }
        if (action === 'receive' && method === 'POST') {
          if (found.status === 'RECEIVED') return json(409, { status: 409, code: 'ALREADY_RECEIVED', detail: 'La compra ya fue recibida: no se registró ningún movimiento nuevo.' });
          if (found.status === 'CANCELLED') return json(409, { status: 409, code: 'PURCHASE_CANCELLED', detail: 'La compra está cancelada: no se puede recibir.' });
          // All or nothing: check every line first, then enter them all.
          for (const l of found.lines) {
            const item = inventory.items.find((a) => a.id === l.inventoryItemId)!;
            if (!item.active) return json(409, { status: 409, code: 'ITEM_INACTIVE', detail: `El artículo "${item.name}" está inactivo: no se puede recibir una compra con él.` });
          }
          for (const l of found.lines) {
            const item = inventory.items.find((a) => a.id === l.inventoryItemId)!;
            l.baseQuantity = l.presentationId ? l.quantity * 50000 : l.quantity * UNIT_FACTORS[l.unit ?? 'UNIT'];
            item.quantityOnHand += l.baseQuantity;
            inventory.moves.push({
              id: inventory.nextMoveId++, itemId: item.id, itemName: item.name, type: 'ENTRY', quantityChange: l.baseQuantity, quantityAfter: item.quantityOnHand,
              reason: `Compra #${found.id}`, userId: 1, userName: 'Administrador demo', createdAt: stamp(),
              purchaseId: found.id, supplierId: found.supplierId, unitCost: l.unitCost, lineCost: l.subtotal,
            });
          }
          found.status = 'RECEIVED';
          found.receivedAt = stamp();
          found.receivedBy = 'Administrador demo';
          procurement.receptions.push(found.id);
          procurement.writes.push(`RECEIVE purchase ${found.id}`);
          return json(200, found);
        }
        if (action === 'cancel' && method === 'POST') {
          if (found.status === 'CANCELLED') return json(409, { status: 409, code: 'ALREADY_CANCELLED', detail: 'La compra ya está cancelada.' });
          if (found.status === 'RECEIVED') return json(409, { status: 409, code: 'PURCHASE_RECEIVED', detail: 'Una compra recibida no se cancela: corrige el inventario con un ajuste.' });
          found.status = 'CANCELLED';
          found.cancelledAt = stamp();
          found.cancelledBy = 'Administrador demo';
          procurement.writes.push(`CANCEL purchase ${found.id}`);
          return json(200, found);
        }
      }
      return json(405, { status: 405, detail: 'Método no permitido.' });
    }
    // ---- restaurant profile. Admin reads/changes everything; every role reads its identity and the logo (cashier: receipt
    // data; others: only the name). Same validation messages as the server.
    if (path.includes('/restaurant-profile')) {
      const forbidden = () => json(403, { status: 403, detail: 'No tienes permiso para esta acción.' });
      const view = () => ({
        name: restaurant.name,
        ...(restaurant.address ? { address: restaurant.address } : {}),
        ...(restaurant.phone ? { phone: restaurant.phone } : {}),
        ...(restaurant.email ? { email: restaurant.email } : {}),
        ...(restaurant.receiptFooter ? { receiptFooter: restaurant.receiptFooter } : {}),
        hasLogo: restaurant.logo !== null,
        ...(restaurant.logoVersion ? { logoVersion: restaurant.logoVersion } : {}),
        updatedAt: restaurant.updatedAt,
        updatedBy: 'Administrador demo',
      });
      const touch = () => {
        restaurant.updatedAt = new Date().toISOString();
      };
      if (path.endsWith('/restaurant-profile/identity') && method === 'GET') {
        const full = role === 'ADMIN' || role === 'CASHIER';
        return json(200, {
          name: restaurant.name,
          ...(full && restaurant.address ? { address: restaurant.address } : {}),
          ...(full && restaurant.phone ? { phone: restaurant.phone } : {}),
          ...(full && restaurant.receiptFooter ? { receiptFooter: restaurant.receiptFooter } : {}),
          hasLogo: restaurant.logo !== null,
          ...(restaurant.logoVersion ? { logoVersion: restaurant.logoVersion } : {}),
        });
      }
      if (path.endsWith('/restaurant-profile/logo') && method === 'GET') {
        if (!restaurant.logo) return json(404, { status: 404, detail: 'El restaurante no tiene logo.' });
        return route.fulfill({ status: 200, contentType: restaurant.logo.type, body: restaurant.logo.bytes, headers: { 'x-content-type-options': 'nosniff' } });
      }
      if (role !== 'ADMIN') return forbidden();
      if (path.endsWith('/restaurant-profile') && method === 'GET') return json(200, view());
      if (path.endsWith('/restaurant-profile') && method === 'PUT') {
        const body = request.postDataJSON() as { name?: string; address?: string; phone?: string; email?: string; receiptFooter?: string };
        const errors: { field: string; message: string }[] = [];
        if (!body.name?.trim()) errors.push({ field: 'name', message: 'El nombre comercial es obligatorio.' });
        else if (body.name.trim().length > 80) errors.push({ field: 'name', message: 'El nombre comercial admite máximo 80 caracteres.' });
        if (errors.length) return json(400, { status: 400, detail: 'Revisa los datos enviados.', errors });
        const opt = (v?: string) => (v?.trim() ? v.trim() : undefined);
        restaurant.name = body.name!.trim();
        restaurant.address = opt(body.address);
        restaurant.phone = opt(body.phone);
        restaurant.email = opt(body.email);
        restaurant.receiptFooter = opt(body.receiptFooter);
        restaurant.writes.push('PUT profile');
        touch();
        return json(200, view());
      }
      if (path.endsWith('/restaurant-profile/logo') && method === 'PUT') {
        const bytes = request.postDataBuffer() ?? Buffer.alloc(0);
        if (bytes.length > 1024 * 1024 + 2048) return json(413, { status: 413, detail: 'El logo no puede superar 1 MB.' });
        // The server checks the CONTENT: the PNG signature must be inside the file part.
        const at = bytes.indexOf(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
        if (at < 0) return json(422, { status: 422, code: 'LOGO_INVALID', detail: 'El logo debe ser una imagen PNG o JPEG válida.' });
        restaurant.logo = { type: 'image/png', bytes: TINY_PNG };
        restaurant.logoVersion = Date.now();
        restaurant.writes.push('PUT logo');
        touch();
        return json(200, view());
      }
      if (path.endsWith('/restaurant-profile/logo') && method === 'DELETE') {
        restaurant.logo = null;
        restaurant.logoVersion = null;
        restaurant.writes.push('DELETE logo');
        touch();
        return json(200, view());
      }
    }
    // ---- cashier: "Mi actividad". The identity is `me`; any cashierId sent in the URL is ignored, like the real server.
    if (path.includes('/cashier/me/') && method === 'GET') {
      if (role !== 'CASHIER') return json(403, { status: 403, detail: 'No tienes permiso para esta acción.' });
      const day = (iso: string) => {
        const d = new Date(iso);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      };
      // Like the server: with no dates the period is today.
      const from = url.searchParams.get('from') ?? (url.searchParams.get('to') ? null : day(new Date().toISOString()));
      const to = url.searchParams.get('to') ?? (url.searchParams.get('from') ? null : day(new Date().toISOString()));
      const mine = ledger.entries
        .filter((e) => e.cashierId === me && (!from || day(e.paidAt) >= from) && (!to || day(e.paidAt) <= to))
        .sort((a, b) => b.paidAt.localeCompare(a.paidAt));
      if (path.endsWith('/summary')) {
        const total = mine.reduce((sum, e) => sum + e.total, 0);
        const byMethod = new Map<string, { method: string; methodName: string; payments: number; amount: number }>();
        for (const e of mine) {
          for (const l of e.lines) {
            const m = byMethod.get(l.method) ?? { method: l.method, methodName: l.methodName, payments: 0, amount: 0 };
            m.payments += 1;
            m.amount += l.amount; // applied, never the cash handed over
            byMethod.set(l.method, m);
          }
        }
        return json(200, { from, to, payments: mine.length, total, average: mine.length ? Math.round(total / mine.length) : 0, methods: [...byMethod.values()] });
      }
      if (path.endsWith('/payments')) {
        const size = Number(url.searchParams.get('size') ?? 20);
        const page = Number(url.searchParams.get('page') ?? 0);
        const content = mine.slice(page * size, page * size + size).map(({ cashierId: _c, ...rest }) => rest);
        return json(200, { content, page, size, totalElements: mine.length, totalPages: Math.ceil(mine.length / size) });
      }
    }
    // Receipts of the seeded payments (the real endpoint is CASHIER-only and keyed by account).
    const ledgerReceipt = path.match(/\/accounts\/(\d+)\/payment(?:s\/\d+)?$/);
    if (ledgerReceipt && method === 'GET' && !pay.details.has(Number(ledgerReceipt[1]))) {
      const entry = ledger.entries.find((e) => e.accountId === Number(ledgerReceipt[1]));
      if (role !== 'CASHIER') return json(403, { status: 403, detail: 'No tienes permiso para esta acción.' });
      // Ownership, like the server: a payment of another cashier answers exactly like an account with no payment.
      if (!entry || entry.cashierId !== me) return json(404, { status: 404, detail: 'La cuenta no tiene un pago registrado.' });
      return json(200, { paymentId: entry.paymentId, ticketNumber: entry.ticketNumber, tableNumber: entry.tableNumber, total: entry.total, paidAt: entry.paidAt, lines: entry.lines });
    }
    const payRoute = path.match(/\/accounts\/(\d+)(\/payment)?$/);
    if (payRoute && pay.details.has(Number(payRoute[1]))) {
      const detail = pay.details.get(Number(payRoute[1])) as ApiPayableAccount;
      if (!payRoute[2] && method === 'GET') return json(200, detail);
      if (payRoute[2] && method === 'GET') {
        if (role !== 'CASHIER') return json(403, { status: 403, detail: 'No tienes permiso para esta acción.' });
        const saved = pay.receipts.get(detail.id);
        return saved ? json(200, saved) : json(404, { status: 404, detail: 'La cuenta no tiene un pago registrado.' });
      }
      if (payRoute[2] && method === 'POST') {
        if (role !== 'CASHIER') return json(403, { status: 403, detail: 'No tienes permiso para esta acción.' });
        if (!request.headers()['idempotency-key']) return json(400, { status: 400, detail: 'Falta la clave de idempotencia.' });
        const body = request.postDataJSON() as { expectedVersion: number; lines: { method: string; amount: number; reference?: string; cashReceivedAmount?: number }[] };
        pay.requests.push({ key: request.headers()['idempotency-key'], body });
        const problem = (status: number, code: string, text: string) => json(status, { status, code, detail: text });
        if (!cash.state.open) return problem(403, 'CASH_CLOSED', 'No hay caja abierta.');
        if (cash.state.closeRequired) return problem(409, 'CASH_CLOSE_REQUIRED', 'La caja del 06/12/2026 no se ha cerrado.');
        if (detail.status === 'CLOSED') return problem(409, 'ACCOUNT_NOT_OPEN', 'La cuenta ya está cerrada.');
        if (detail.staleOnce) {
          // Someone changed the account after the cashier loaded it: the next GET returns the new version and total.
          detail.staleOnce = false;
          detail.version += 1;
          detail.total += 5000;
          return problem(409, 'STALE_ACCOUNT', 'La cuenta cambió.');
        }
        if (body.expectedVersion !== detail.version) return problem(409, 'STALE_ACCOUNT', 'La cuenta cambió.');
        if (detail.commands.some((c) => c.items.some((i) => i.status !== 'DELIVERED' && i.status !== 'CANCELLED'))) {
          return problem(409, 'UNDELIVERED_ITEMS', 'Hay platos sin entregar.');
        }
        if (body.lines.reduce((sum, l) => sum + l.amount, 0) !== detail.total) return problem(409, 'PAYMENT_MISMATCH', 'Los pagos no suman el total.');
        // Same reference rules as the server: Nequi/Daviplata/transfer require it, cash takes none, card is optional.
        for (const l of body.lines) {
          const ref = (l.reference ?? '').trim();
          if (l.method === 'CASH' && ref) return problem(422, 'PAYMENT_REFERENCE_NOT_ALLOWED', 'El efectivo no lleva referencia.');
          if (['NEQUI', 'DAVIPLATA', 'TRANSFER'].includes(l.method) && !ref) return problem(422, 'PAYMENT_REFERENCE_REQUIRED', 'Falta la referencia.');
          // Cash received: only cash takes it, never below the applied amount.
          if (l.method !== 'CASH' && l.cashReceivedAmount !== undefined) return problem(422, 'PAYMENT_CASH_RECEIVED_NOT_ALLOWED', 'Solo el efectivo admite efectivo recibido.');
          if (l.method === 'CASH' && l.cashReceivedAmount !== undefined && l.cashReceivedAmount < l.amount) return problem(422, 'PAYMENT_CASH_RECEIVED_INSUFFICIENT', 'El efectivo recibido es menor.');
        }
        // What the server saves: cash without an explicit value is an exact payment; the change is derived, never stored.
        const saved = body.lines.map((l) => {
          const ref = l.reference?.trim();
          const received = l.method === 'CASH' ? (l.cashReceivedAmount ?? l.amount) : undefined;
          return { method: l.method, amount: l.amount, ...(ref ? { reference: ref } : {}), ...(received !== undefined ? { cashReceivedAmount: received, cashChange: received - l.amount } : {}) };
        });
        detail.status = 'CLOSED';
        pay.receipts.set(detail.id, {
          paymentId: 55,
          ticketNumber: detail.ticketNumber,
          tableNumber: detail.table.number,
          total: detail.total,
          paidAt: '2026-12-06T15:00:00Z',
          lines: saved.map((l) => ({ ...l, methodName: PAYMENT_METHODS.find((m) => m.code === l.method)?.name ?? l.method })),
        });
        const paymentId = ledger.nextPaymentId++;
        ledger.entries.push({
          cashierId: me,
          paymentId,
          accountId: detail.id,
          ticketNumber: detail.ticketNumber,
          tableNumber: detail.table.number,
          total: detail.total,
          paidAt: new Date().toISOString(),
          lines: saved.map((l) => ({ ...l, methodName: PAYMENT_METHODS.find((m) => m.code === l.method)?.name ?? l.method })),
        });
        // Cash lines enter the open session as cash sales.
        cash.state.sales += body.lines.filter((l) => l.method === 'CASH').reduce((sum, l) => sum + l.amount, 0);
        return json(201, {
          paymentId: 55,
          account: { id: detail.id, status: 'CLOSED' },
          table: { id: detail.table.id, status: 'FREE' },
          total: detail.total,
          lines: saved,
          paidAt: '2026-12-06T15:00:00Z',
        });
      }
    }
    const accountRoute = path.match(/\/accounts\/(\d+)(?:\/(request-close|reopen|commands))?$/);
    if (accountRoute) {
      const detail = acc.details.get(Number(accountRoute[1]));
      if (!detail) return json(404, { status: 404, detail: 'No existe la cuenta.' });
      if (!accountRoute[2] && method === 'GET') return json(200, detail);
      if (accountRoute[2] === 'request-close' && method === 'POST') {
        detail.status = 'PAYMENT_REQUESTED';
        return json(200, detail);
      }
      if (accountRoute[2] === 'reopen' && method === 'POST') {
        detail.status = 'OPEN';
        return json(200, detail);
      }
      if (accountRoute[2] === 'commands' && method === 'POST') {
        const body = request.postDataJSON();
        const sequence = detail.commands.length + 1;
        const items = body.items.map((l: { productId: number; quantity: number; note?: string }) => {
          const product = menu.products.find((x) => x.id === l.productId);
          return { id: acc.nextItemId++, product: product?.name ?? '?', quantity: l.quantity, unitPrice: product?.price ?? 0, note: l.note ?? null, status: 'PENDING' as ApiAccountItem['status'] };
        });
        detail.commands.push({ id: acc.nextId++, sequence, sentAt: new Date().toISOString(), items });
        detail.total += items.reduce((sum: number, i: { unitPrice: number; quantity: number }) => sum + i.unitPrice * i.quantity, 0);
        return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id: 1, sequence, accountVersion: 1, items: items.map((i: { id: number }) => ({ id: i.id, status: 'PENDING' })) }) });
      }
    }
    const itemStatus = path.match(/\/items\/(\d+)\/status$/);
    if (itemStatus && method === 'PATCH') {
      const id = Number(itemStatus[1]);
      for (const d of acc.details.values()) {
        for (const c of d.commands) {
          const item = c.items.find((i) => i.id === id);
          if (item) item.status = 'DELIVERED';
        }
      }
      const n = acc.notifications.find((x) => x.itemId === id);
      if (n) n.status = 'ATTENDED';
      return json(200, { id, status: 'DELIVERED' });
    }
    return json(404, { status: 404, detail: 'No mock for ' + path });
  });
  return cash;
}

/** True when the shell shows the persistent sidebar (>= 1024 px) instead of the drawer. */
export function isDesktop(page: Page): boolean {
  return (page.viewportSize()?.width ?? 0) >= DESKTOP_MIN_WIDTH;
}

/** (a) No horizontal overflow: the spec's scrollWidth check plus a probe that does not trust `overflow-x: clip`. */
export async function expectNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const result = await page.evaluate(() => {
    const doc = document.documentElement;
    const width = window.innerWidth;
    const offenders: string[] = [];
    const clips = (el: Element) => {
      const style = getComputedStyle(el);
      return style.overflowX !== 'visible';
    };
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      if (!el.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true })) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.right <= width + 1 && rect.left >= -1) continue;
      let clipped = false;
      for (let parent = el.parentElement; parent && parent !== document.body && parent !== doc; parent = parent.parentElement) {
        const parentRect = parent.getBoundingClientRect();
        if (clips(parent) && parentRect.right <= width + 1 && parentRect.left >= -1) {
          clipped = true;
          break;
        }
      }
      if (!clipped) {
        offenders.push(`${el.tagName.toLowerCase()}.${(el.getAttribute('class') ?? '').split(' ')[0]} [${Math.round(rect.left)}..${Math.round(rect.right)}] "${(el.textContent ?? '').trim().slice(0, 30)}"`);
      }
    }
    return { scrollWidth: doc.scrollWidth, clientWidth: doc.clientWidth, offenders: offenders.slice(0, 10) };
  });
  expect(result.scrollWidth, `${label}: documentElement.scrollWidth`).toBeLessThanOrEqual(result.clientWidth);
  expect(result.offenders, `${label}: elements poking out of the viewport`).toEqual([]);
}

/** (d) Every visible button, link, input, select and textarea is at least 44 px in its smaller dimension. */
export async function expectTouchTargets(page: Page, label: string): Promise<void> {
  const offenders = await page.evaluate((min) => {
    const selector = 'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"]';
    const found: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
      if (!el.checkVisibility({ visibilityProperty: true })) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const smaller = Math.min(rect.width, rect.height);
      if (smaller < min - 0.5) {
        const name = el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 30) ?? el.id;
        found.push(`${el.tagName.toLowerCase()} "${name}" ${rect.width.toFixed(1)}x${rect.height.toFixed(1)}`);
      }
    }
    return found;
  }, MIN_TARGET);
  expect(offenders, `${label}: targets smaller than ${MIN_TARGET}px`).toEqual([]);
}

/** (f) Full-page screenshot (viewport-only for fixed overlays such as dialogs and the drawer) into test-results/screens/<project>-<name>.png. */
export async function snap(page: Page, testInfo: TestInfo, name: string, fullPage = true): Promise<void> {
  await page.screenshot({ path: `test-results/screens/${testInfo.project.name}-${name}.png`, fullPage });
}

export const test = base;
export { expect };

/** Where each role lands after signing in (only the administrator has a dashboard). */
export const HOME_BY_ROLE = { ADMIN: '/dashboard', CASHIER: '/cobros', WAITER: '/mesas', KITCHEN: '/cocina' } as const;

/**
 * Every destination the role can reach from the shell at the current size, in menu order: the sidebar from 1024 px; below
 * it the bottom bar plus, when the role has a "Más" panel, the entries inside it (the panel is closed again).
 */
export async function reachableDestinations(page: Page): Promise<string[]> {
  if (isDesktop(page)) {
    const links = page.getByTestId('nav-link');
    await expect(links.first()).toBeVisible();
    return (await links.evaluateAll((els) => els.map((el) => el.getAttribute('href')))) as string[];
  }
  const bar = page.getByTestId('bottom-nav-link');
  await expect(bar.first()).toBeVisible();
  const more = page.getByTestId('bottom-more');
  if (!(await more.count())) {
    return (await bar.evaluateAll((els) => els.map((el) => el.getAttribute('href')))) as string[];
  }
  // "Más" opens the drawer, which lists every module (the ones in the bar included).
  await more.click();
  const links = page.getByTestId('nav-link');
  await expect(links.first()).toBeVisible();
  const hrefs = (await links.evaluateAll((els) => els.map((el) => el.getAttribute('href')))) as string[];
  await page.getByTestId('drawer-close').click();
  await expect(page.getByTestId('sidebar')).toBeHidden();
  return hrefs;
}

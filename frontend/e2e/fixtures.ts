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
  status: 'FREE' | 'INACTIVE';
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

export const ROLE_LABEL: Record<Role, string> = {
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
export async function mockApi(page: Page, role: Role = 'ADMIN'): Promise<void> {
  const tables = { list: structuredClone(TABLES), nextId: 100, qrVersion: new Map<number, number>(), pinVersion: new Map<number, number>() };
  const access = (t: ApiTable) => accessOf(t, tables.qrVersion.get(t.id) ?? 0, tables.pinVersion.get(t.id) ?? 0);
  const menu = { categories: structuredClone(MENU_CATEGORIES), products: structuredClone(MENU_PRODUCTS), nextId: 100 };
  const inventory = { items: structuredClone(INVENTORY), moves: structuredClone(INVENTORY_MOVES), links: structuredClone(PRODUCT_LINKS), nextMoveId: 1000, nextItemId: 100 };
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
    // ---- inventory (ADMIN only, like the backend; the order matters: more specific routes first)
    if (/\/inventory(\/|$)/.test(path)) {
      if (role !== 'ADMIN') return json(403, { status: 403, detail: 'No tienes permiso para esta acción.' });
      const itemOf = (id: number) => inventory.items.find((a) => a.id === id);
      const withCount = (a: ApiArticle): ApiArticle => ({ ...a, linkedProductCount: inventory.links.filter((l) => l.inventoryItemId === a.id).length });
      const duplicated = (name: string, exceptId = 0) => inventory.items.some((a) => a.id !== exceptId && a.name.toLowerCase() === String(name).trim().toLowerCase());
      const duplicate = () => json(409, { status: 409, code: 'DUPLICATE', detail: 'Ya existe un artículo con ese nombre.' });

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
    return json(404, { status: 404, detail: 'No mock for ' + path });
  });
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

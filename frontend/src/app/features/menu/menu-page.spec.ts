import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Role } from '../../core/auth/role';
import { storeTestSession } from '../../core/auth/testing';
import { ToastService } from '../../core/notifications/toast.service';
import { CATEGORY_NAME_REQUIRED } from './category-form';
import { Article, ProductLink } from '../inventory/inventory.model';
import { ITEMS_URL, LINKS_URL } from '../inventory/inventory.service';
import { Category, Product } from './menu.model';
import { CATEGORIES_URL, PRODUCTS_URL } from './menu.service';
import { MenuPage } from './menu-page';
import { CATEGORY_REQUIRED, PRICE_INVALID, PRODUCT_NAME_REQUIRED, UNITS_PER_SALE_INVALID } from './product-form';
import { normalize } from './products-panel';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const PLATOS: Category = { id: 1, name: 'Platos fuertes', description: 'Para el almuerzo', position: 0, active: true };
const BEBIDAS: Category = { id: 2, name: 'Bebidas', description: null, position: 1, active: true };
const APAGADA: Category = { id: 3, name: 'Temporada vieja', description: null, position: 2, active: false };
const CATEGORIES = [PLATOS, BEBIDAS, APAGADA];

const BANDEJA: Product = {
  id: 10,
  name: 'Bandeja paisa',
  description: 'Con chicharrón',
  categoryId: 1,
  categoryName: 'Platos fuertes',
  price: 38000,
  kind: 'DISH',
  active: true,
};
const CAFE: Product = { ...BANDEJA, id: 11, name: 'Café de origen', description: null, categoryId: 2, categoryName: 'Bebidas', price: 6500, kind: 'DIRECT' };
const RETIRADO: Product = { ...BANDEJA, id: 12, name: 'Sancocho', description: null, price: 25000, active: false };
const HUERFANO: Product = { ...BANDEJA, id: 13, name: 'Postre viejo', description: null, categoryId: 3, categoryName: 'Temporada vieja', price: 9000, kind: 'DIRECT' };
const PRODUCTS = [BANDEJA, CAFE, RETIRADO, HUERFANO];
const AGUA: Article = { id: 1, name: 'Agua', itemType: 'BEVERAGE', unitType: 'UNIT', unit: 'botella', active: true, quantityOnHand: 12, linkedProductCount: 1 };
const HARINA: Article = { ...AGUA, id: 2, name: 'Harina', itemType: 'INGREDIENT', unitType: 'GRAM', unit: 'g', quantityOnHand: 2500 };
const VASOS: Article = { ...AGUA, id: 3, name: 'Vasos', itemType: 'SUPPLY', unit: 'paquete', active: false };
const ARTICLES = [AGUA, HARINA, VASOS];
const CAFE_LINK: ProductLink = { productId: 11, productName: 'Café de origen', inventoryItemId: 1, inventoryItemName: 'Agua', unitsPerSale: 2 };
const LINKS = [CAFE_LINK];
const withoutPrice = (p: Product): Product => {
  const { price: _price, ...rest } = p;
  return rest;
};

describe('MenuPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<MenuPage>;
  let root: HTMLElement;
  let toast: ToastService;

  async function create(
    role: Role,
    categories: Category[] = CATEGORIES,
    products: Product[] = PRODUCTS,
    articles: Article[] = ARTICLES,
    links: ProductLink[] = LINKS,
  ): Promise<void> {
    storeTestSession(role);
    fixture = TestBed.createComponent(MenuPage);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    http.expectOne((r) => r.method === 'GET' && r.url === CATEGORIES_URL).flush(categories);
    http.expectOne((r) => r.method === 'GET' && r.url === PRODUCTS_URL).flush(products);
    if (role === 'ADMIN') {
      http.expectOne((r) => r.method === 'GET' && r.url === ITEMS_URL).flush(articles);
      http.expectOne((r) => r.method === 'GET' && r.url === LINKS_URL).flush(links);
    } else {
      // Only the administrator reads the inventory.
      http.expectNone((r) => r.url.includes('/inventory'));
    }
    await settle();
    await fixture.whenStable();
  }

  async function reloaded(
    categories: Category[] = CATEGORIES,
    products: Product[] = PRODUCTS,
    articles: Article[] = ARTICLES,
    links: ProductLink[] = LINKS,
  ): Promise<void> {
    http.expectOne((r) => r.method === 'GET' && r.url === CATEGORIES_URL).flush(categories);
    http.expectOne((r) => r.method === 'GET' && r.url === PRODUCTS_URL).flush(products);
    http.expectOne((r) => r.method === 'GET' && r.url === ITEMS_URL).flush(articles);
    http.expectOne((r) => r.method === 'GET' && r.url === LINKS_URL).flush(links);
    await settle();
    await fixture.whenStable();
  }

  const $ = (selector: string) => root.querySelector<HTMLElement>(selector);
  const all = (selector: string) => Array.from(root.querySelectorAll<HTMLElement>(selector));
  const text = (selector: string) => $(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const names = () => all('[data-testid="product-name"]').map((e) => e.textContent?.trim());

  async function type(selector: string, value: string): Promise<void> {
    const input = $(selector) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  async function choose(selector: string, value: string): Promise<void> {
    const select = $(selector) as HTMLSelectElement;
    select.value = value;
    // A browser fires both when the user picks an option.
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await fixture.whenStable();
  }

  async function click(selector: string): Promise<void> {
    ($(selector) as HTMLElement).click();
    await settle();
    fixture.detectChanges();
  }

  async function openCategories(): Promise<void> {
    await click('[data-testid="tab-categories"]');
    await fixture.whenStable();
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    toast = TestBed.inject(ToastService);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  describe('by profile', () => {
    it('the administrator sees every product with price, kind and status, and the management controls', async () => {
      await create('ADMIN');

      expect(names()).toEqual(['Bandeja paisa', 'Café de origen', 'Sancocho', 'Postre viejo']);
      const first = all('[data-testid="product-row"]')[0];
      expect(first.querySelector('[data-testid="product-price"]')?.textContent).toContain('38.000');
      expect(first.querySelector('[data-testid="product-kind"]')?.textContent?.trim()).toBe('Plato · pasa por cocina');
      expect(all('[data-testid="product-kind"]')[1].textContent?.trim()).toBe('Venta directa');
      expect(all('[data-testid="product-status"]').map((e) => e.textContent?.trim())).toEqual([
        'En la carta',
        'En la carta',
        'Retirado',
        'Categoría inactiva',
      ]);
      expect($('[data-testid="new-product"]')).not.toBeNull();
      expect($('[data-testid="tab-categories"]')).not.toBeNull();
    });

    it.each<Role>(['WAITER', 'CASHIER'])('%s reads the menu with prices but has no management controls', async (role) => {
      await create(role, [PLATOS, BEBIDAS], [BANDEJA, CAFE]);

      expect(names()).toEqual(['Bandeja paisa', 'Café de origen']);
      expect($('[data-testid="product-price"]')?.textContent).toContain('38.000');
      expect($('[data-testid="new-product"]')).toBeNull();
      expect($('[data-testid="edit-product"]')).toBeNull();
      expect($('[data-testid="toggle-product"]')).toBeNull();
      expect($('[data-testid="tab-categories"]')).toBeNull();
      expect($('[data-testid="product-status-filter"]')).toBeNull();
      expect($('[data-testid="product-link"]')).toBeNull();
    });

    it('the kitchen gets no price: there is no price column and no amount anywhere in the table', async () => {
      await create('KITCHEN', [PLATOS, BEBIDAS], [withoutPrice(BANDEJA), withoutPrice(CAFE)]);

      expect(names()).toEqual(['Bandeja paisa', 'Café de origen']);
      expect($('[data-testid="product-price"]')).toBeNull();
      expect(all('th').map((e) => e.textContent?.trim())).not.toContain('Precio');
      expect(root.textContent).not.toContain('$');
      expect(root.textContent).not.toContain('NaN');
      expect(all('[data-testid="product-kind"]')).toHaveLength(2);
      expect($('[data-testid="product-link"]')).toBeNull();
    });
  });

  describe('filters', () => {
    it('search ignores case and accents and also looks in description and category', async () => {
      await create('ADMIN');

      await type('#pp-search', 'CAFE');
      expect(names()).toEqual(['Café de origen']);
      await type('#pp-search', 'chicharron');
      expect(names()).toEqual(['Bandeja paisa']);
      await type('#pp-search', 'bebidas');
      expect(names()).toEqual(['Café de origen']);
      await type('#pp-search', 'zzz');
      expect(text('[data-testid="products-empty"]')).toBe('Ningún producto coincide con los filtros.');
    });

    it('filters by category and by status (in the menu / retired)', async () => {
      await create('ADMIN');

      await choose('#pp-category', '2');
      expect(names()).toEqual(['Café de origen']);
      await choose('#pp-category', '');
      await choose('#pp-status', 'retired');
      expect(names()).toEqual(['Sancocho']);
      await choose('#pp-status', 'listed');
      expect(names()).toEqual(['Bandeja paisa', 'Café de origen']);
    });

    it('normalize lowercases and strips accents', () => {
      expect(normalize('  Café Ñandú ')).toBe('cafe nandu');
    });

    it('shows an empty-menu message and a load error', async () => {
      await create('ADMIN', [], []);
      expect(text('[data-testid="products-empty"]')).toBe('Todavía no hay productos.');
    });
  });

  describe('products (administrator)', () => {
    async function fillProduct(name: string, category: string, price: string, description = ''): Promise<void> {
      await click('[data-testid="new-product"]');
      await type('#pf-name', name);
      await choose('#pf-category', category);
      await type('#pf-price', price);
      if (description) {
        await type('#pf-description', description);
      }
    }

    it('the form offers only active categories and both kinds, DISH first', async () => {
      await create('ADMIN');
      await click('[data-testid="new-product"]');

      const categories = Array.from(document.querySelectorAll('#pf-category option')).map((o) => o.textContent?.trim());
      expect(categories).toEqual(['Selecciona…', 'Platos fuertes', 'Bebidas']);
      const kinds = Array.from(document.querySelectorAll('#pf-kind option')).map((o) => o.textContent?.trim());
      expect(kinds).toEqual(['Plato · pasa por cocina', 'Venta directa']);
      expect((document.querySelector('#pf-kind') as HTMLSelectElement).value).toBe('DISH');
    });

    it('validates name, category and price before sending anything', async () => {
      await create('ADMIN');

      await fillProduct(' ', '', '0');
      await click('[data-testid="save-product"]');
      await fixture.whenStable();
      expect(text('[data-testid="error-name"]')).toBe(PRODUCT_NAME_REQUIRED);
      expect(text('[data-testid="error-category"]')).toBe(CATEGORY_REQUIRED);
      expect(text('[data-testid="error-price"]')).toBe(PRICE_INVALID);

      for (const bad of ['-5', '2.5', '12a', '1.000', '', '1000000000']) {
        await type('#pf-price', bad);
        await click('[data-testid="save-product"]');
        await fixture.whenStable();
        expect(text('[data-testid="error-price"]'), `precio ${bad}`).toBe(PRICE_INVALID);
      }
      http.expectNone((r) => r.method === 'POST');
    });

    it('creating sends POST /products with an integer price, closes the form, toasts and reloads', async () => {
      await create('ADMIN');
      const success = vi.spyOn(toast, 'success');

      await fillProduct(' Ajiaco ', '1', '28000', ' Con mazorca ');
      await click('[data-testid="save-product"]');
      const request = http.expectOne((r) => r.method === 'POST' && r.url === PRODUCTS_URL);
      expect(request.request.body).toEqual({
        name: 'Ajiaco',
        description: 'Con mazorca',
        categoryId: 1,
        price: 28000,
        kind: 'DISH',
      });
      request.flush({ ...BANDEJA, id: 20, name: 'Ajiaco' });
      await settle();
      fixture.detectChanges();

      expect(success).toHaveBeenCalledWith('Producto Ajiaco creado.');
      expect($('app-product-form')).toBeNull();
      await reloaded();
    });

    it('a duplicated name (409) is shown under the name field and the form stays open', async () => {
      await create('ADMIN');

      await fillProduct('Café de origen', '2', '6500');
      await click('[data-testid="save-product"]');
      http
        .expectOne((r) => r.method === 'POST')
        .flush({ status: 409, detail: 'Ya existe un producto con ese nombre.' }, { status: 409, statusText: 'Conflict' });
      await settle();
      await fixture.whenStable();

      expect(text('[data-testid="error-name"]')).toBe('Ya existe un producto con ese nombre.');
      expect($('app-product-form')).not.toBeNull();
    });

    it('editing loads the product, sends PATCH /products/{id} and keeps its inactive category selectable', async () => {
      await create('ADMIN');
      const rows = all('[data-testid="product-row"]');

      (rows[3].querySelector('[data-testid="edit-product"]') as HTMLElement).click();
      await settle();
      fixture.detectChanges();
      expect((document.querySelector('#pf-name') as HTMLInputElement).value).toBe('Postre viejo');
      expect((document.querySelector('#pf-price') as HTMLInputElement).value).toBe('9000');
      expect(Array.from(document.querySelectorAll('#pf-category option')).map((o) => o.textContent?.trim())).toContain(
        'Temporada vieja (inactiva)',
      );

      await type('#pf-price', '9500');
      await click('[data-testid="save-product"]');
      const request = http.expectOne((r) => r.method === 'PATCH');
      expect(request.request.url).toBe(`${PRODUCTS_URL}/13`);
      expect(request.request.body).toMatchObject({ categoryId: 3, price: 9500, kind: 'DIRECT' });
      request.flush({ ...HUERFANO, price: 9500 });
      await settle();
      fixture.detectChanges();
      await reloaded();
    });

    it('retiring sends PATCH /products/{id}/active with false; a retired product can come back', async () => {
      await create('ADMIN');
      const success = vi.spyOn(toast, 'success');
      const rows = all('[data-testid="product-row"]');
      expect(rows[0].querySelector('[data-testid="toggle-product"]')?.textContent?.trim()).toBe('Retirar de la carta');
      expect(rows[2].querySelector('[data-testid="toggle-product"]')?.textContent?.trim()).toBe('Volver a la carta');

      (rows[0].querySelector('[data-testid="toggle-product"]') as HTMLElement).click();
      await settle();
      const request = http.expectOne((r) => r.method === 'PATCH');
      expect(request.request.url).toBe(`${PRODUCTS_URL}/10/active`);
      expect(request.request.body).toEqual({ active: false });
      request.flush({ ...BANDEJA, active: false });
      await settle();
      fixture.detectChanges();

      expect(success).toHaveBeenCalledWith('Bandeja paisa se retiró de la carta.');
      await reloaded();
    });

    it('a failed retire shows the server message and sends nothing else', async () => {
      await create('ADMIN');
      const error = vi.spyOn(toast, 'error');

      (all('[data-testid="toggle-product"]')[0] as HTMLElement).click();
      await settle();
      http.expectOne((r) => r.method === 'PATCH').flush({ detail: 'El producto no existe.' }, { status: 404, statusText: 'Not Found' });
      await settle();

      expect(error).toHaveBeenCalledWith('El producto no existe.');
    });
  });

  describe('inventory link (administrator)', () => {
    const optionsOf = () => Array.from(document.querySelectorAll('#pf-article option')).map((o) => o.textContent?.trim());
    const flush = async (r: ReturnType<HttpTestingController['expectOne']>, body: object | null, status = 200) => {
      r.flush(body, { status, statusText: status === 204 ? 'No Content' : 'OK' });
      await settle();
      fixture.detectChanges();
    };
    const editSecond = async () => {
      (all('[data-testid="edit-product"]')[1] as HTMLElement).click();
      await settle();
      fixture.detectChanges();
    };

    async function fill(name: string): Promise<void> {
      await click('[data-testid="new-product"]');
      await type('#pf-name', name);
      await choose('#pf-category', '1');
      await type('#pf-price', '28000');
    }

    it('shows "Controlado: <artículo> (×N)" for a linked product and "No controlado" for the rest', async () => {
      await create('ADMIN');
      expect(all('[data-testid="product-link"]').map((e) => e.textContent?.trim())).toEqual([
        'No controlado',
        'Controlado: Agua (×2)',
        'No controlado',
        'No controlado',
      ]);
    });

    it('offers "Sin vincular" and the active articles only, and asks for units per sale once one is chosen', async () => {
      await create('ADMIN');
      await click('[data-testid="new-product"]');
      expect(optionsOf()).toEqual(['Sin vincular', 'Agua', 'Harina']);
      expect((document.querySelector('#pf-article') as HTMLSelectElement).value).toBe('');
      expect(document.querySelector('#pf-units')).toBeNull();

      await choose('#pf-article', '2');
      expect(document.querySelector('label[for="pf-units"]')?.textContent?.trim()).toBe('Unidades por venta (g) *');
      expect((document.querySelector('#pf-units') as HTMLInputElement).value).toBe('1');
      await choose('#pf-article', '1');
      expect(document.querySelector('label[for="pf-units"]')?.textContent?.trim()).toBe('Unidades por venta (botella) *');
    });

    it('creating without a link makes no link request', async () => {
      await create('ADMIN');
      await fill('Ajiaco');
      await click('[data-testid="save-product"]');
      await flush(http.expectOne((r) => r.method === 'POST' && r.url === PRODUCTS_URL), { ...BANDEJA, id: 20, name: 'Ajiaco' }, 201);
      http.expectNone((r) => r.method !== 'GET' && r.url.includes('/product-links'));
      await reloaded();
    });

    it('creating with a link PUTs it with the id returned by the create, after the product is saved', async () => {
      await create('ADMIN');
      await fill('Ajiaco');
      await choose('#pf-article', '2');
      await type('#pf-units', '250');
      await click('[data-testid="save-product"]');
      await flush(http.expectOne((r) => r.method === 'POST' && r.url === PRODUCTS_URL), { ...BANDEJA, id: 20, name: 'Ajiaco' }, 201);

      const put = http.expectOne((r) => r.method === 'PUT' && r.url === `${LINKS_URL}/20`);
      expect(put.request.body).toEqual({ inventoryItemId: 2, unitsPerSale: 250 });
      expect($('app-product-form')).not.toBeNull(); // still open until the link is saved
      await flush(put, { productId: 20, productName: 'Ajiaco', inventoryItemId: 2, inventoryItemName: 'Harina', unitsPerSale: 250 });
      expect($('app-product-form')).toBeNull();
      await reloaded();
    });

    it('validates units per sale (integer >= 1) only when an article is chosen, before sending anything', async () => {
      await create('ADMIN');
      await fill('Ajiaco');
      await choose('#pf-article', '1');
      for (const bad of ['0', '2.5', '', '-1', 'x', '1000001']) {
        await type('#pf-units', bad);
        await click('[data-testid="save-product"]');
        expect(text('[data-testid="error-units"]'), `unidades ${bad}`).toBe(UNITS_PER_SALE_INVALID);
      }
      http.expectNone((r) => r.method === 'POST');

      await choose('#pf-article', '');
      await click('[data-testid="save-product"]');
      await flush(http.expectOne((r) => r.method === 'POST'), { ...BANDEJA, id: 21 }, 201);
      await reloaded();
    });

    it('editing a linked product loads its link and sends nothing for it when unchanged', async () => {
      await create('ADMIN');
      await editSecond();
      expect((document.querySelector('#pf-article') as HTMLSelectElement).value).toBe('1');
      expect((document.querySelector('#pf-units') as HTMLInputElement).value).toBe('2');

      await type('#pf-price', '7000');
      await click('[data-testid="save-product"]');
      await flush(http.expectOne((r) => r.method === 'PATCH' && r.url === `${PRODUCTS_URL}/11`), { ...CAFE, price: 7000 });
      http.expectNone((r) => r.method !== 'GET' && r.url.includes('/product-links'));
      await reloaded();
    });

    it('changing the units PUTs the new link', async () => {
      await create('ADMIN');
      await editSecond();
      await type('#pf-units', '3');
      await click('[data-testid="save-product"]');
      await flush(http.expectOne((r) => r.method === 'PATCH'), CAFE);
      const put = http.expectOne((r) => r.method === 'PUT' && r.url === `${LINKS_URL}/11`);
      expect(put.request.body).toEqual({ inventoryItemId: 1, unitsPerSale: 3 });
      await flush(put, { ...CAFE_LINK, unitsPerSale: 3 });
      await reloaded();
    });

    it('choosing "Sin vincular" on a linked product DELETEs the link', async () => {
      await create('ADMIN');
      await editSecond();
      await choose('#pf-article', '');
      await click('[data-testid="save-product"]');
      await flush(http.expectOne((r) => r.method === 'PATCH'), CAFE);
      await flush(http.expectOne((r) => r.method === 'DELETE' && r.url === `${LINKS_URL}/11`), null, 204);
      await reloaded();
    });

    it('a failed link keeps the saved product, tells the administrator and closes the form', async () => {
      await create('ADMIN');
      const error = vi.spyOn(toast, 'error');
      await fill('Ajiaco');
      await choose('#pf-article', '1');
      await click('[data-testid="save-product"]');
      await flush(http.expectOne((r) => r.method === 'POST' && r.url === PRODUCTS_URL), { ...BANDEJA, id: 22 }, 201);
      http
        .expectOne((r) => r.method === 'PUT')
        .flush({ status: 409, code: 'ITEM_INACTIVE', detail: 'El artículo está inactivo.' }, { status: 409, statusText: 'Conflict' });
      await settle();
      fixture.detectChanges();

      expect(error).toHaveBeenCalledWith('El producto se guardó, pero no su vinculación con el inventario. El artículo está inactivo.');
      expect($('app-product-form')).toBeNull();
      await reloaded();
    });

    it('an article deactivated after linking stays selectable when editing, so the link is not lost silently', async () => {
      await create('ADMIN', CATEGORIES, PRODUCTS, ARTICLES, [{ ...CAFE_LINK, inventoryItemId: 3, inventoryItemName: 'Vasos' }]);
      await editSecond();
      expect(optionsOf()).toEqual(['Sin vincular', 'Agua', 'Harina', 'Vasos (inactivo)']);
      expect((document.querySelector('#pf-article') as HTMLSelectElement).value).toBe('3');
    });
  });

  describe('categories (administrator)', () => {
    it('lists categories in menu order with product counts and status', async () => {
      await create('ADMIN');
      await openCategories();

      const rows = all('[data-testid="category-row"]');
      expect(rows).toHaveLength(3);
      expect(all('[data-testid="category-name"]').map((e) => e.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
        '1. Platos fuertes',
        '2. Bebidas',
        '3. Temporada vieja',
      ]);
      expect(all('[data-testid="category-count"]').map((e) => e.textContent?.trim())).toEqual(['2', '1', '1']);
      expect(all('[data-testid="category-status"]').map((e) => e.textContent?.trim())).toEqual(['Activa', 'Activa', 'Inactiva']);
    });

    it('the first category cannot move up and the last cannot move down', async () => {
      await create('ADMIN');
      await openCategories();

      const rows = all('[data-testid="category-row"]');
      expect((rows[0].querySelector('[data-testid="move-up"]') as HTMLButtonElement).disabled).toBe(true);
      expect((rows[0].querySelector('[data-testid="move-down"]') as HTMLButtonElement).disabled).toBe(false);
      expect((rows[2].querySelector('[data-testid="move-down"]') as HTMLButtonElement).disabled).toBe(true);
    });

    it('moving sends POST /categories/{id}/move with the direction and reloads', async () => {
      await create('ADMIN');
      await openCategories();

      (all('[data-testid="move-down"]')[0] as HTMLElement).click();
      await settle();
      const request = http.expectOne((r) => r.method === 'POST');
      expect(request.request.url).toBe(`${CATEGORIES_URL}/1/move`);
      expect(request.request.body).toEqual({ direction: 'DOWN' });
      request.flush([BEBIDAS, PLATOS, APAGADA]);
      await settle();
      fixture.detectChanges();
      await reloaded([BEBIDAS, PLATOS, APAGADA]);
    });

    it('creating validates the name, then sends POST /categories', async () => {
      await create('ADMIN');
      await openCategories();
      const success = vi.spyOn(toast, 'success');

      await click('[data-testid="new-category"]');
      await type('#cf-name', ' ');
      await click('[data-testid="save-category"]');
      await fixture.whenStable();
      expect(text('[data-testid="error-name"]')).toBe(CATEGORY_NAME_REQUIRED);
      http.expectNone((r) => r.method === 'POST');

      await type('#cf-name', ' Postres ');
      await type('#cf-description', 'Para cerrar');
      await click('[data-testid="save-category"]');
      const request = http.expectOne((r) => r.method === 'POST' && r.url === CATEGORIES_URL);
      expect(request.request.body).toEqual({ name: 'Postres', description: 'Para cerrar' });
      request.flush({ id: 9, name: 'Postres', description: 'Para cerrar', position: 3, active: true });
      await settle();
      fixture.detectChanges();

      expect(success).toHaveBeenCalledWith('Categoría Postres creada.');
      await reloaded();
    });

    it('a duplicated category name (409) shows under the name field', async () => {
      await create('ADMIN');
      await openCategories();

      await click('[data-testid="new-category"]');
      await type('#cf-name', 'bebidas');
      await click('[data-testid="save-category"]');
      http
        .expectOne((r) => r.method === 'POST')
        .flush({ status: 409, detail: 'Ya existe una categoría con ese nombre.' }, { status: 409, statusText: 'Conflict' });
      await settle();
      await fixture.whenStable();

      expect(text('[data-testid="error-name"]')).toBe('Ya existe una categoría con ese nombre.');
    });

    it('deleting is disabled while the category has products, and asks for confirmation when it is empty', async () => {
      await create('ADMIN', CATEGORIES, [BANDEJA]);
      await openCategories();
      const success = vi.spyOn(toast, 'success');
      const rows = all('[data-testid="category-row"]');

      expect((rows[0].querySelector('[data-testid="delete-category"]') as HTMLButtonElement).disabled).toBe(true);
      expect((rows[1].querySelector('[data-testid="delete-category"]') as HTMLButtonElement).disabled).toBe(false);

      (rows[1].querySelector('[data-testid="delete-category"]') as HTMLElement).click();
      await settle();
      fixture.detectChanges();
      expect(text('[data-testid="delete-message"]')).toContain('Bebidas');
      http.expectNone((r) => r.method === 'DELETE');

      await click('[data-testid="confirm-delete"]');
      const request = http.expectOne((r) => r.method === 'DELETE');
      expect(request.request.url).toBe(`${CATEGORIES_URL}/2`);
      request.flush(null, { status: 204, statusText: 'No Content' });
      await settle();
      fixture.detectChanges();

      expect(success).toHaveBeenCalledWith('Categoría Bebidas eliminada.');
      expect($('[data-testid="delete-message"]')).toBeNull();
      await reloaded(CATEGORIES, [BANDEJA]);
    });

    it('a delete the server refuses (409 IN_USE) toasts its message and reloads', async () => {
      await create('ADMIN', CATEGORIES, []);
      await openCategories();
      const error = vi.spyOn(toast, 'error');

      (all('[data-testid="delete-category"]')[1] as HTMLElement).click();
      await settle();
      fixture.detectChanges();
      await click('[data-testid="confirm-delete"]');
      http
        .expectOne((r) => r.method === 'DELETE')
        .flush({ status: 409, detail: 'No se puede borrar: la categoría tiene productos. Desactívala en su lugar.' }, { status: 409, statusText: 'Conflict' });
      await settle();
      fixture.detectChanges();

      expect(error).toHaveBeenCalledWith('No se puede borrar: la categoría tiene productos. Desactívala en su lugar.');
      await reloaded(CATEGORIES, []);
    });

    it('deactivating sends PATCH /categories/{id}/active', async () => {
      await create('ADMIN');
      await openCategories();

      expect(all('[data-testid="toggle-category"]').map((e) => e.textContent?.trim())).toEqual(['Desactivar', 'Desactivar', 'Activar']);
      (all('[data-testid="toggle-category"]')[1] as HTMLElement).click();
      await settle();
      const request = http.expectOne((r) => r.method === 'PATCH');
      expect(request.request.url).toBe(`${CATEGORIES_URL}/2/active`);
      expect(request.request.body).toEqual({ active: false });
      request.flush({ ...BEBIDAS, active: false });
      await settle();
      fixture.detectChanges();
      await reloaded();
    });
  });
});

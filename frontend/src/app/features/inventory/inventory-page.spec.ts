import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { storeTestSession } from '../../core/auth/testing';
import { ToastService } from '../../core/notifications/toast.service';
import { ARTICLE_NAME_REQUIRED, UNIT_REQUIRED } from './article-form';
import { Article, DEFAULT_UNITS, Movement, MovementPage, Presentation, StockAlert, formatQuantity, parseDecimal, stockStatus, toBase, unitLabel } from './inventory.model';
import { ALERTS_URL, INVENTORY_URL, ITEMS_URL, UNITS_URL } from './inventory.service';
import { InventoryPage } from './inventory-page';
import { COUNT_INVALID, COUNT_NO_DIFFERENCE, COUNT_STALE_NOTICE, QUANTITY_INVALID, QUANTITY_NOT_EXACT, REASON_REQUIRED } from './movement-form';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const AGUA: Article = {
  id: 1,
  name: 'Agua',
  itemType: 'BEVERAGE',
  unitType: 'UNIT',
  unit: 'botella',
  active: true,
  quantityOnHand: 12,
  linkedProductCount: 2,
};
const HARINA: Article = { ...AGUA, id: 2, name: 'Harina', itemType: 'INGREDIENT', unitType: 'GRAM', unit: 'g', quantityOnHand: 2500, linkedProductCount: 1 };
const LECHE: Article = { ...AGUA, id: 3, name: 'Leche', itemType: 'INGREDIENT', unitType: 'MILLILITER', unit: 'ml', quantityOnHand: 0, linkedProductCount: 0 };
const VASOS: Article = { ...AGUA, id: 4, name: 'Vasos', itemType: 'SUPPLY', unit: 'paquete', active: false, quantityOnHand: 5, linkedProductCount: 0 };
const ITEMS = [AGUA, HARINA, LECHE, VASOS];

const COUNT_MOVE: Movement = {
  id: 10,
  itemId: 4,
  itemName: 'Vasos',
  type: 'ADJUSTMENT',
  quantityChange: 2,
  quantityAfter: 7,
  reason: 'Conteo físico',
  reasonCode: 'OTHER',
  expectedBefore: 5,
  counted: 7,
  difference: 2,
  userId: 1,
  userName: 'Administrador',
  createdAt: '2026-12-03T15:00:00Z',
};

const MOVE: Movement = {
  id: 9,
  itemId: 1,
  itemName: 'Agua',
  type: 'ENTRY',
  quantityChange: 6,
  quantityAfter: 12,
  reason: 'Compra',
  userId: 1,
  userName: 'Administrador',
  createdAt: '2026-12-03T15:00:00Z',
};

describe('stockStatus and unitLabel', () => {
  it('tells inactive, out and available apart', () => {
    expect(stockStatus(VASOS)).toBe('inactive');
    expect(stockStatus({ active: false, quantityOnHand: 0 })).toBe('inactive');
    expect(stockStatus(LECHE)).toBe('out');
    expect(stockStatus(AGUA)).toBe('available');
  });

  it('uses the fixed label for measured units and the free label for counted ones', () => {
    expect(unitLabel(AGUA)).toBe('botella');
    expect(unitLabel(HARINA)).toBe('g');
    expect(unitLabel({ unitType: 'MILLILITER', unit: 'whatever' })).toBe('ml');
  });
});

describe('decimal quantities', () => {
  it('formats fractions of the base unit exactly with the es-CO comma', () => {
    expect(formatQuantity(6.85, HARINA)).toBe('6,85 g');
    expect(formatQuantity(1234.5, HARINA)).toBe('1.234,5 g'); // not whole base units: never collapsed to kg
    expect(formatQuantity(0.5, LECHE)).toBe('0,5 ml');
  });

  it('converts typed text to base units exactly, with comma or point', () => {
    expect(parseDecimal('6,85')).toBe(6.85);
    expect(parseDecimal('6.85')).toBe(6.85);
    expect(toBase(6.85, 1)).toBe(6.85);
    expect(toBase(0.001, 0.5)).toBeNull(); // a non-integer factor could need more than 3 decimals
    expect(toBase(1.5, 1, false)).toBeNull(); // unit-counted articles admit no fractions
    expect(toBase(2, 1, false)).toBe(2);
  });
});

describe('formatQuantity', () => {
  it('shows kg and l from 1000 base units with exact decimals, and keeps small amounts in g and ml', () => {
    expect(formatQuantity(1500, HARINA)).toBe('1,5 kg');
    expect(formatQuantity(1234, HARINA)).toBe('1,234 kg');
    expect(formatQuantity(999, HARINA)).toBe('999 g');
    expect(formatQuantity(0, HARINA)).toBe('0 g');
    expect(formatQuantity(2000, LECHE)).toBe('2 l');
    expect(formatQuantity(250, LECHE)).toBe('250 ml');
    expect(formatQuantity(-1500, HARINA)).toBe('-1,5 kg');
    expect(formatQuantity(1500, AGUA)).toBe('1.500 botella');
  });
});

describe('InventoryPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<InventoryPage>;
  let root: HTMLElement;
  let toast: ToastService;
  let presentationList: Presentation[] = [];

  async function create(items: Article[] = ITEMS, alerts: StockAlert[] = []): Promise<void> {
    storeTestSession('ADMIN');
    fixture = TestBed.createComponent(InventoryPage);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    http.expectOne((r) => r.method === 'GET' && r.url === ITEMS_URL).flush(items);
    http.expectOne((r) => r.method === 'GET' && r.url === ALERTS_URL).flush(alerts);
    await settle();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  /** Answers the unit catalog and the presentations requests that opening a form triggers (harmless when absent). */
  function answerSetup(): void {
    http.match((r) => r.method === 'GET' && r.url === UNITS_URL).forEach((r) => r.flush(DEFAULT_UNITS));
    http.match((r) => r.method === 'GET' && r.url.endsWith('/presentations')).forEach((r) => r.flush(presentationList));
  }

  /** `httpResource.reload()` issues its request from an effect: flush it before expecting the GET. */
  async function reloaded(items: Article[]): Promise<void> {
    fixture.detectChanges();
    await settle();
    http.expectOne((r) => r.method === 'GET' && r.url === ITEMS_URL).flush(items);
    http.expectOne((r) => r.method === 'GET' && r.url === ALERTS_URL).flush([]);
    await settle();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const $ = (selector: string) => root.querySelector<HTMLElement>(selector);
  const all = (selector: string) => Array.from(root.querySelectorAll<HTMLElement>(selector));
  const text = (selector: string) => $(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const texts = (selector: string) => all(selector).map((e) => e.textContent?.replace(/\s+/g, ' ').trim());
  const names = () => texts('[data-testid="inventory-name"]');

  async function type(selector: string, value: string): Promise<void> {
    const input = $(selector) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  async function choose(selector: string, value: string): Promise<void> {
    const select = $(selector) as HTMLSelectElement;
    select.value = value;
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function click(selector: string, index = 0): Promise<void> {
    all(selector)[index].click();
    await settle();
    fixture.detectChanges();
    answerSetup();
    await settle();
    fixture.detectChanges();
  }

  const rowOf = (name: string) => all('[data-testid="inventory-row"]').find((r) => r.querySelector('[data-testid="inventory-name"]')?.textContent?.trim() === name) as HTMLElement;
  async function clickIn(name: string, testid: string): Promise<void> {
    (rowOf(name).querySelector(`[data-testid="${testid}"]`) as HTMLElement).click();
    await settle();
    fixture.detectChanges();
    answerSetup();
    await settle();
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    toast = TestBed.inject(ToastService);
    presentationList = [];
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  describe('list', () => {
    it('lists every article with type, quantity and unit label, state and menu usage', async () => {
      await create();

      expect(names()).toEqual(['Agua', 'Harina', 'Leche', 'Vasos']);
      expect(texts('[data-testid="inventory-type"]')).toEqual(['Bebida', 'Ingrediente', 'Ingrediente', 'Insumo']);
      expect(texts('[data-testid="inventory-quantity"]')).toEqual(['12 botella', '2,5 kg', '0 ml', '5 paquete']);
      expect(texts('[data-testid="inventory-status"]')).toEqual(['Disponible', 'Disponible', 'Agotado', 'Inactivo']);
      expect(texts('[data-testid="inventory-links"]')).toEqual([
        'Usado en 2 productos del menú',
        'Usado en 1 producto del menú',
        'Usado en 0 productos del menú',
        'Usado en 0 productos del menú',
      ]);
    });

    it('counts active, inactive and out-of-stock articles', async () => {
      await create();
      expect(text('[data-testid="stat-active"]')).toBe('3');
      expect(text('[data-testid="stat-inactive"]')).toBe('1');
      expect(text('[data-testid="stat-out"]')).toBe('1');
    });

    it('filters by name (ignoring accents), type and state, with an empty state', async () => {
      await create([...ITEMS, { ...AGUA, id: 5, name: 'Café molido', itemType: 'INGREDIENT' }]);
      await type('[data-testid="inventory-search"]', 'cafe');
      fixture.detectChanges();
      expect(names()).toEqual(['Café molido']);

      await type('[data-testid="inventory-search"]', '');
      await choose('[data-testid="inventory-type-filter"]', 'INGREDIENT');
      expect(names()).toEqual(['Harina', 'Leche', 'Café molido']);
      await choose('[data-testid="inventory-type-filter"]', '');

      await choose('[data-testid="inventory-filter"]', 'inactive');
      expect(names()).toEqual(['Vasos']);
      await choose('[data-testid="inventory-filter"]', 'active');
      expect(names()).toEqual(['Agua', 'Harina', 'Leche', 'Café molido']);
      await choose('[data-testid="inventory-filter"]', 'out');
      expect(names()).toEqual(['Leche']);
      await type('[data-testid="inventory-search"]', 'zzz');
      fixture.detectChanges();
      expect(text('[data-testid="inventory-empty"]')).toBe('Ningún artículo coincide con los filtros.');
    });

    it('says so when the catalog is empty', async () => {
      await create([]);
      expect(text('[data-testid="inventory-empty"]')).toBe('Todavía no hay artículos.');
    });

    it('offers movement, history, edit and (de)activate on every article, inactive ones included', async () => {
      await create();
      const actions = (name: string) =>
        Array.from(rowOf(name).querySelectorAll('button')).map((b) => `${b.getAttribute('data-testid')}:${b.textContent?.trim()}`);
      expect(actions('Agua')).toEqual(['register-movement:Movimiento', 'manage-presentations:Presentaciones', 'view-history:Historial', 'edit-article:Editar', 'toggle-article:Desactivar']);
      expect(actions('Vasos')).toEqual(['register-movement:Movimiento', 'manage-presentations:Presentaciones', 'view-history:Historial', 'edit-article:Editar', 'toggle-article:Activar']);
    });
  });

  describe('create and edit an article', () => {
    it('validates the name and, for unit-counted articles only, the unit label before sending anything', async () => {
      await create();
      await click('[data-testid="new-article"]');
      await type('[data-testid="article-name"]', '   ');
      await type('[data-testid="article-unit"]', '   ');
      await click('[data-testid="save-article"]');
      expect(text('[data-testid="error-name"]')).toBe(ARTICLE_NAME_REQUIRED);
      expect(text('[data-testid="error-unit"]')).toBe(UNIT_REQUIRED);
      http.expectNone((r) => r.method === 'POST');

      await choose('[data-testid="article-unit-type"]', 'GRAM');
      expect($('[data-testid="article-unit"]')).toBeNull();
      expect(text('[data-testid="article-unit-fixed"]')).toContain('de g');
      await type('[data-testid="article-name"]', 'x'.repeat(61));
      await click('[data-testid="save-article"]');
      expect(text('[data-testid="error-name"]')).toBe('Máximo 60 caracteres.');
      http.expectNone((r) => r.method === 'POST');
    });

    it('creates a unit-counted article with its free label', async () => {
      await create();
      const success = vi.spyOn(toast, 'success');
      await click('[data-testid="new-article"]');
      expect(texts('[data-testid="article-type"] option')).toEqual(['Bebida', 'Ingrediente', 'Insumo', 'Otro']);
      expect(texts('[data-testid="article-unit-type"] option')).toEqual(['Unidades', 'Gramos (g)', 'Mililitros (ml)']);

      await type('[data-testid="article-name"]', ' Cerveza ');
      await type('[data-testid="article-unit"]', ' botella ');
      await click('[data-testid="save-article"]');
      const post = http.expectOne((r) => r.method === 'POST' && r.url === ITEMS_URL);
      expect(post.request.body).toEqual({ name: 'Cerveza', itemType: 'BEVERAGE', unitType: 'UNIT', unit: 'botella' });
      post.flush({ ...AGUA, id: 7, name: 'Cerveza' }, { status: 201, statusText: 'Created' });
      await settle();
      fixture.detectChanges();
      expect(success).toHaveBeenCalledWith('Artículo Cerveza creado.');
      expect($('app-article-form')).toBeNull();
      await reloaded(ITEMS);
    });

    it('creates a GRAM ingredient sending the fixed label "g", whatever was typed before', async () => {
      await create();
      await click('[data-testid="new-article"]');
      await type('[data-testid="article-name"]', 'Azúcar');
      await choose('[data-testid="article-type"]', 'INGREDIENT');
      await choose('[data-testid="article-unit-type"]', 'GRAM');
      await click('[data-testid="save-article"]');
      const post = http.expectOne((r) => r.method === 'POST' && r.url === ITEMS_URL);
      expect(post.request.body).toEqual({ name: 'Azúcar', itemType: 'INGREDIENT', unitType: 'GRAM', unit: 'g' });
      post.flush({ ...HARINA, id: 8, name: 'Azúcar', quantityOnHand: 0 }, { status: 201, statusText: 'Created' });
      await settle();
      await reloaded(ITEMS);
    });

    it('a DUPLICATE conflict is shown under the name and the dialog stays open', async () => {
      await create();
      await click('[data-testid="new-article"]');
      await type('[data-testid="article-name"]', 'Agua');
      await click('[data-testid="save-article"]');
      http
        .expectOne((r) => r.method === 'POST')
        .flush({ status: 409, code: 'DUPLICATE', detail: 'Ya existe un artículo con ese nombre.' }, { status: 409, statusText: 'Conflict' });
      await settle();
      fixture.detectChanges();
      expect(text('[data-testid="error-name"]')).toBe('Ya existe un artículo con ese nombre.');
      expect($('[data-testid="error-unit-type"]')).toBeNull();
      expect($('app-article-form')).not.toBeNull();
    });

    it('editing loads the article, sends PATCH and maps UNIT_TYPE_LOCKED to the unit type field', async () => {
      await create();
      await clickIn('Harina', 'edit-article');
      expect(($('[data-testid="article-name"]') as HTMLInputElement).value).toBe('Harina');
      expect(($('[data-testid="article-unit-type"]') as HTMLSelectElement).value).toBe('GRAM');
      expect(($('[data-testid="article-type"]') as HTMLSelectElement).value).toBe('INGREDIENT');

      await choose('[data-testid="article-unit-type"]', 'UNIT');
      await type('[data-testid="article-unit"]', 'bulto');
      await click('[data-testid="save-article"]');
      const patch = http.expectOne((r) => r.method === 'PATCH' && r.url === `${ITEMS_URL}/2`);
      expect(patch.request.body).toEqual({ name: 'Harina', itemType: 'INGREDIENT', unitType: 'UNIT', unit: 'bulto' });
      patch.flush(
        { status: 409, code: 'UNIT_TYPE_LOCKED', detail: 'El artículo ya tiene movimientos: no se puede cambiar su unidad base.' },
        { status: 409, statusText: 'Conflict' },
      );
      await settle();
      fixture.detectChanges();
      expect(text('[data-testid="error-unit-type"]')).toBe('El artículo ya tiene movimientos: no se puede cambiar su unidad base.');
      expect($('[data-testid="error-name"]')).toBeNull();

      await choose('[data-testid="article-unit-type"]', 'GRAM');
      await click('[data-testid="save-article"]');
      const retry = http.expectOne((r) => r.method === 'PATCH');
      expect(retry.request.body).toMatchObject({ unitType: 'GRAM', unit: 'g' });
      retry.flush({ ...HARINA });
      await settle();
      await reloaded(ITEMS);
      expect($('app-article-form')).toBeNull();
    });

    it('a generic failure shows a toast and keeps the dialog open', async () => {
      await create();
      const error = vi.spyOn(toast, 'error');
      await click('[data-testid="new-article"]');
      await type('[data-testid="article-name"]', 'Nuevo');
      await click('[data-testid="save-article"]');
      http.expectOne((r) => r.method === 'POST').flush({ status: 500, detail: 'Error interno.' }, { status: 500, statusText: 'Server Error' });
      await settle();
      expect(error).toHaveBeenCalledWith('Error interno.');
      expect($('app-article-form')).not.toBeNull();
    });
  });

  describe('activate and deactivate', () => {
    it('deactivating sends PATCH /items/{id}/active with false, toasts and reloads', async () => {
      await create();
      const success = vi.spyOn(toast, 'success');
      await clickIn('Agua', 'toggle-article');
      const patch = http.expectOne((r) => r.method === 'PATCH' && r.url === `${ITEMS_URL}/1/active`);
      expect(patch.request.body).toEqual({ active: false });
      patch.flush({ ...AGUA, active: false });
      await settle();
      expect(success).toHaveBeenCalledWith('Agua quedó inactivo: solo admite ajustes.');
      await reloaded(ITEMS);
    });

    it('activating sends true; a failure shows the server message', async () => {
      await create();
      const error = vi.spyOn(toast, 'error');
      await clickIn('Vasos', 'toggle-article');
      const patch = http.expectOne((r) => r.method === 'PATCH');
      expect(patch.request.body).toEqual({ active: true });
      patch.flush({ status: 404, detail: 'El artículo no existe.' }, { status: 404, statusText: 'Not Found' });
      await settle();
      expect(error).toHaveBeenCalledWith('El artículo no existe.');
    });
  });

  describe('movements', () => {
    async function openMovement(name = 'Agua'): Promise<void> {
      await create();
      await clickIn(name, 'register-movement');
    }

    it('shows the current stock with its unit and previews the result before saving', async () => {
      await openMovement();
      expect(text('[data-testid="movement-stock"]')).toBe('Existencia actual: 12 botella');
      await type('[data-testid="movement-quantity"]', '5');
      fixture.detectChanges();
      expect(text('[data-testid="movement-preview"]')).toBe('+5 botella · quedará en 17 botella');

      await choose('[data-testid="movement-type"]', 'EXIT');
      expect(text('[data-testid="movement-preview"]')).toBe('-5 botella · quedará en 7 botella');
      await choose('[data-testid="movement-type"]', 'ADJUSTMENT');
      await type('[data-testid="movement-quantity"]', '20');
      fixture.detectChanges();
      expect(text('[data-testid="movement-stock"]')).toBe('Existencia teórica: 12 botella');
      expect(text('[data-testid="movement-preview"]')).toBe('Diferencia: +8 botella · quedará en 20 botella');
    });

    it('offers only the units of the article type, shows the pound equivalence and converts exactly', async () => {
      await openMovement('Harina');
      expect(text('[data-testid="movement-stock"]')).toBe('Existencia actual: 2,5 kg');
      expect(texts('[data-testid="movement-unit"] option')).toEqual(['g', 'kg', 'lb']);
      expect(text('[data-testid="pound-note"]')).toBe('1 lb = 500 g');
      await choose('[data-testid="movement-unit"]', 'KG');
      await type('[data-testid="movement-quantity"]', '1,5');
      fixture.detectChanges();
      expect(text('[data-testid="movement-preview"]')).toBe('+1,5 kg · quedará en 4 kg');
      await choose('[data-testid="movement-unit"]', 'LB');
      await type('[data-testid="movement-quantity"]', '0,25');
      fixture.detectChanges();
      expect(text('[data-testid="movement-preview"]')).toBe('+125 g · quedará en 2,625 kg');
      await type('[data-testid="movement-quantity"]', '0,001');
      fixture.detectChanges();
      expect(text('[data-testid="movement-preview"]')).toBe('+0,5 g · quedará en 2.500,5 g'); // fractions of a gram are exact now
      await type('[data-testid="movement-quantity"]', '0,0001');
      await click('[data-testid="save-movement"]');
      expect(text('[data-testid="error-quantity"]')).toBe(QUANTITY_INVALID); // more than 3 decimals is never rounded
      http.expectNone((r) => r.method === 'POST');
    });

    it('sends the typed quantity and unit, never a pre-converted amount', async () => {
      await openMovement('Harina');
      await choose('[data-testid="movement-unit"]', 'KG');
      await type('[data-testid="movement-quantity"]', '1,5');
      await click('[data-testid="save-movement"]');
      const post = http.expectOne((r) => r.method === 'POST' && r.url === `${ITEMS_URL}/2/movements`);
      expect(post.request.body).toEqual({ type: 'ENTRY', reasonCode: 'PURCHASE', quantity: 1.5, unit: 'KG' });
      post.flush(MOVE, { status: 201, statusText: 'Created' });
      await settle();
      await reloaded(ITEMS);
    });

    it('accepts 6,85 g typed with a comma and sends the normalized decimal', async () => {
      await openMovement('Harina');
      await type('[data-testid="movement-quantity"]', '6,85');
      fixture.detectChanges();
      expect(text('[data-testid="movement-preview"]')).toBe('+6,85 g · quedará en 2.506,85 g');
      await click('[data-testid="save-movement"]');
      const post = http.expectOne((r) => r.method === 'POST' && r.url === `${ITEMS_URL}/2/movements`);
      expect(post.request.body).toEqual({ type: 'ENTRY', reasonCode: 'PURCHASE', quantity: 6.85, unit: 'G' });
      post.flush(MOVE, { status: 201, statusText: 'Created' });
      await settle();
      await reloaded(ITEMS);
    });

    it('offers the reason catalog allowed for each type and nothing else', async () => {
      await openMovement();
      expect(texts('[data-testid="movement-reason-code"] option')).toEqual(['Compra', 'Otro']);
      await choose('[data-testid="movement-type"]', 'EXIT');
      expect(texts('[data-testid="movement-reason-code"] option')).toEqual(['Desperdicio', 'Otro']);
      expect(($('[data-testid="movement-reason-code"]') as HTMLSelectElement).value).toBe('WASTE');
      await choose('[data-testid="movement-type"]', 'ADJUSTMENT');
      expect(texts('[data-testid="movement-reason-code"] option')).toEqual(['Otro']);
      expect(($('[data-testid="movement-reason-code"]') as HTMLSelectElement).value).toBe('OTHER');
    });

    it('an entry can be registered by purchase presentation: quantity is the number of packages, no unit', async () => {
      presentationList = [
        { id: 5, itemId: 2, name: 'bulto', baseQuantity: 50000, baseLabel: '50 kg', active: true },
        { id: 6, itemId: 2, name: 'viejo', baseQuantity: 1000, baseLabel: '1 kg', active: false },
      ];
      await openMovement('Harina');
      expect(texts('[data-testid="movement-presentation"] option')).toEqual(['Sin presentación (por unidad)', 'bulto (50 kg)']);
      await choose('[data-testid="movement-presentation"]', '5');
      expect($('[data-testid="movement-unit"]')).toBeNull();
      await type('[data-testid="movement-quantity"]', '2');
      fixture.detectChanges();
      expect(text('[data-testid="movement-preview"]')).toBe('+100 kg · quedará en 102,5 kg');
      await click('[data-testid="save-movement"]');
      const post = http.expectOne((r) => r.method === 'POST');
      expect(post.request.body).toEqual({ type: 'ENTRY', reasonCode: 'PURCHASE', quantity: 2, presentationId: 5 });
      post.flush(MOVE, { status: 201, statusText: 'Created' });
      await settle();
      await reloaded(ITEMS);
    });

    it('presentations are offered on entries only', async () => {
      presentationList = [{ id: 5, itemId: 1, name: 'caja', baseQuantity: 6, baseLabel: '6 botella', active: true }];
      await openMovement();
      expect($('[data-testid="movement-presentation"]')).not.toBeNull();
      await choose('[data-testid="movement-type"]', 'EXIT');
      expect($('[data-testid="movement-presentation"]')).toBeNull();
    });

    it('validates quantity per type and the reason of an adjustment before sending anything', async () => {
      await openMovement();
      await type('[data-testid="movement-quantity"]', '0');
      await click('[data-testid="save-movement"]');
      expect(text('[data-testid="error-quantity"]')).toBe(QUANTITY_INVALID);

      await type('[data-testid="movement-quantity"]', '2.5');
      fixture.detectChanges();
      expect(text('[data-testid="error-quantity"]')).toBe(QUANTITY_NOT_EXACT); // units admit no fractions

      await choose('[data-testid="movement-type"]', 'ADJUSTMENT');
      await type('[data-testid="movement-quantity"]', '-1');
      await click('[data-testid="save-movement"]');
      expect(text('[data-testid="error-quantity"]')).toBe(COUNT_INVALID);
      await type('[data-testid="movement-quantity"]', '0');
      await click('[data-testid="save-movement"]');
      expect(text('[data-testid="error-reason"]')).toBe(REASON_REQUIRED);
      expect($('[data-testid="error-quantity"]')).toBeNull(); // a count of 0 is valid
      http.expectNone((r) => r.method === 'POST');
    });

    it('registers an entry on the article with its reason and an idempotency key', async () => {
      await openMovement();
      await type('[data-testid="movement-quantity"]', '6');
      await type('[data-testid="movement-reason"]', ' Compra proveedor ');
      await click('[data-testid="save-movement"]');

      const post = http.expectOne((r) => r.method === 'POST' && r.url === `${ITEMS_URL}/1/movements`);
      expect(post.request.body).toEqual({ type: 'ENTRY', reasonCode: 'PURCHASE', quantity: 6, unit: 'UNIT', reason: 'Compra proveedor' });
      expect(post.request.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/);
      post.flush(MOVE, { status: 201, statusText: 'Created' });
      await settle();
      await reloaded(ITEMS);
      expect($('app-movement-form')).toBeNull();
    });

    it('an entry does not need a reason', async () => {
      await openMovement();
      await type('[data-testid="movement-quantity"]', '1');
      await click('[data-testid="save-movement"]');
      const post = http.expectOne((r) => r.method === 'POST');
      expect(post.request.body).toEqual({ type: 'ENTRY', reasonCode: 'PURCHASE', quantity: 1, unit: 'UNIT' });
      post.flush(MOVE, { status: 201, statusText: 'Created' });
      await settle();
      await reloaded(ITEMS);
    });

    it('shows a rejected exit on the quantity field and keeps the dialog open', async () => {
      await openMovement();
      await choose('[data-testid="movement-type"]', 'EXIT');
      await type('[data-testid="movement-quantity"]', '50');
      await click('[data-testid="save-movement"]');
      http
        .expectOne((r) => r.method === 'POST')
        .flush({ status: 409, code: 'INSUFFICIENT_STOCK', detail: 'Existencia insuficiente. Hay 12 y se piden 50.' }, { status: 409, statusText: 'Conflict' });
      await settle();
      fixture.detectChanges();
      expect(text('[data-testid="error-quantity"]')).toBe('Existencia insuficiente. Hay 12 y se piden 50.');
      expect($('app-movement-form')).not.toBeNull();
    });

    it('does not submit twice while the request is in flight', async () => {
      await openMovement();
      await type('[data-testid="movement-quantity"]', '3');
      await click('[data-testid="save-movement"]');
      expect(($('[data-testid="save-movement"]') as HTMLButtonElement).disabled).toBe(true);
      await click('[data-testid="save-movement"]');
      const post = http.expectOne((r) => r.method === 'POST');
      post.flush(MOVE, { status: 201, statusText: 'Created' });
      await settle();
      await reloaded(ITEMS);
    });

    it('reuses the key when the outcome is unknown (server error) and takes a new one after a definitive answer', async () => {
      await openMovement();
      await type('[data-testid="movement-quantity"]', '3');
      await click('[data-testid="save-movement"]');
      const first = http.expectOne((r) => r.method === 'POST');
      const key = first.request.headers.get('Idempotency-Key');
      first.flush({ status: 500, detail: 'Error' }, { status: 500, statusText: 'Server Error' });
      await settle();
      fixture.detectChanges();

      await click('[data-testid="save-movement"]');
      const retry = http.expectOne((r) => r.method === 'POST');
      expect(retry.request.headers.get('Idempotency-Key')).toBe(key);
      retry.flush({ status: 409, code: 'INSUFFICIENT_STOCK', detail: 'Existencia insuficiente.' }, { status: 409, statusText: 'Conflict' });
      await settle();
      fixture.detectChanges();

      await type('[data-testid="movement-quantity"]', '2');
      await click('[data-testid="save-movement"]');
      const next = http.expectOne((r) => r.method === 'POST');
      expect(next.request.headers.get('Idempotency-Key')).not.toBe(key);
      next.flush(MOVE, { status: 201, statusText: 'Created' });
      await settle();
      await reloaded(ITEMS);
    });

    it('an inactive article only admits an adjustment', async () => {
      await openMovement('Vasos');
      expect(texts('[data-testid="movement-type"] option')).toEqual(['Ajuste (conteo físico)']);
      expect(text('[data-testid="inactive-note"]')).toContain('solo se admite un ajuste');
    });

    it('an adjustment on an inactive article is sent as a count with expectedBefore and counted, not as the default entry', async () => {
      await openMovement('Vasos');
      expect(($('[data-testid="movement-type"]') as HTMLSelectElement).value).toBe('ADJUSTMENT');
      await type('[data-testid="movement-quantity"]', '7');
      await type('[data-testid="movement-reason"]', 'Conteo físico');
      await click('[data-testid="save-movement"]');
      const post = http.expectOne((r) => r.method === 'POST' && r.url === `${ITEMS_URL}/4/movements`);
      expect(post.request.body).toEqual({
        type: 'ADJUSTMENT',
        reasonCode: 'OTHER',
        reason: 'Conteo físico',
        expectedBefore: 5,
        counted: 7,
        unit: 'UNIT',
      });
      expect(post.request.body).not.toHaveProperty('quantity');
      post.flush(COUNT_MOVE, { status: 201, statusText: 'Created' });
      await settle();
      fixture.detectChanges();
      // The result stays on screen until the administrator closes it.
      expect(text('[data-testid="result-expected"]')).toBe('5 paquete');
      expect(text('[data-testid="result-counted"]')).toBe('7 paquete');
      expect(text('[data-testid="result-difference"]')).toBe('+2 paquete');
      expect(text('[data-testid="result-after"]')).toBe('7 paquete');
      await click('[data-testid="close-count"]');
      await reloaded(ITEMS);
      expect($('app-movement-form')).toBeNull();
    });

    it('a count equal to the theoretical stock is refused before sending (zero difference)', async () => {
      await openMovement();
      await choose('[data-testid="movement-type"]', 'ADJUSTMENT');
      await type('[data-testid="movement-quantity"]', '12');
      await type('[data-testid="movement-reason"]', 'Conteo');
      await click('[data-testid="save-movement"]');
      expect(text('[data-testid="error-quantity"]')).toBe(COUNT_NO_DIFFERENCE);
      http.expectNone((r) => r.method === 'POST');
    });

    it('COUNT_STALE keeps the dialog open, refreshes the theoretical stock and needs a new confirmation with a new key and expectedBefore', async () => {
      await openMovement();
      await choose('[data-testid="movement-type"]', 'ADJUSTMENT');
      await type('[data-testid="movement-quantity"]', '10');
      await type('[data-testid="movement-reason"]', 'Conteo semanal');
      expect(text('[data-testid="movement-preview"]')).toBe('Diferencia: -2 botella · quedará en 10 botella');
      await click('[data-testid="save-movement"]');

      const first = http.expectOne((r) => r.method === 'POST');
      const key = first.request.headers.get('Idempotency-Key');
      expect((first.request.body as { expectedBefore: number }).expectedBefore).toBe(12);
      first.flush(
        { status: 409, code: 'COUNT_STALE', detail: 'El inventario cambió.', currentQuantity: 15, expectedBefore: 12 },
        { status: 409, statusText: 'Conflict' },
      );
      await settle();
      fixture.detectChanges();

      // Nothing was retried by itself; the dialog explains and shows the new stock and difference.
      http.expectNone((r) => r.method === 'POST');
      expect($('app-movement-form')).not.toBeNull();
      expect(text('[data-testid="count-stale"]')).toBe(COUNT_STALE_NOTICE);
      expect(text('[data-testid="movement-stock"]')).toBe('Existencia teórica: 15 botella');
      expect(text('[data-testid="movement-preview"]')).toBe('Diferencia: -5 botella · quedará en 10 botella');
      expect(($('[data-testid="movement-quantity"]') as HTMLInputElement).value).toBe('10');
      expect(text('[data-testid="save-movement"]')).toBe('Confirmar conteo');

      await click('[data-testid="save-movement"]');
      const second = http.expectOne((r) => r.method === 'POST');
      expect(second.request.headers.get('Idempotency-Key')).not.toBe(key);
      expect(second.request.body).toMatchObject({ type: 'ADJUSTMENT', expectedBefore: 15, counted: 10 });
      second.flush({ ...COUNT_MOVE, itemId: 1, expectedBefore: 15, counted: 10, difference: -5, quantityAfter: 10 }, { status: 201, statusText: 'Created' });
      await settle();
      fixture.detectChanges();
      expect(text('[data-testid="result-difference"]')).toBe('-5 botella');
      expect($('[data-testid="count-stale"]')).toBeNull();
      await click('[data-testid="close-count"]');
      await reloaded(ITEMS);
    });

    it('sends a count typed in kilograms in base units so the comparison is exact', async () => {
      await openMovement('Harina');
      await choose('[data-testid="movement-type"]', 'ADJUSTMENT');
      await choose('[data-testid="movement-unit"]', 'KG');
      await type('[data-testid="movement-quantity"]', '2,2');
      await type('[data-testid="movement-reason"]', 'Conteo');
      await click('[data-testid="save-movement"]');
      const post = http.expectOne((r) => r.method === 'POST');
      expect(post.request.body).toMatchObject({ expectedBefore: 2500, counted: 2200, unit: 'G' });
      post.flush({ ...COUNT_MOVE, itemId: 2 }, { status: 201, statusText: 'Created' });
      await settle();
    });

    it('a 422 from the server is shown on the quantity field', async () => {
      await openMovement();
      await type('[data-testid="movement-quantity"]', '5');
      await click('[data-testid="save-movement"]');
      http
        .expectOne((r) => r.method === 'POST')
        .flush({ status: 422, code: 'QUANTITY_OUT_OF_RANGE', detail: 'La cantidad está fuera de rango.' }, { status: 422, statusText: 'Unprocessable' });
      await settle();
      fixture.detectChanges();
      expect(text('[data-testid="error-quantity"]')).toBe('La cantidad está fuera de rango.');
    });

    it('ITEM_INACTIVE is shown on the quantity field too (the article was deactivated meanwhile)', async () => {
      await openMovement();
      await type('[data-testid="movement-quantity"]', '1');
      await click('[data-testid="save-movement"]');
      http
        .expectOne((r) => r.method === 'POST')
        .flush({ status: 409, code: 'ITEM_INACTIVE', detail: 'El artículo está inactivo: solo admite ajustes.' }, { status: 409, statusText: 'Conflict' });
      await settle();
      fixture.detectChanges();
      expect(text('[data-testid="error-quantity"]')).toBe('El artículo está inactivo: solo admite ajustes.');
    });
  });

  describe('history', () => {
    function page(content: Movement[], pageNumber: number, totalPages: number): MovementPage {
      return { content, page: pageNumber, size: 10, totalElements: content.length, totalPages };
    }

    it('labels the automatic sale discount and its reversal (4B)', async () => {
      await create();
      await clickIn('Agua', 'view-history');
      http.expectOne((r) => r.method === 'GET' && r.url === `${INVENTORY_URL}/movements`).flush(
        page(
          [
            { ...MOVE, id: 9, type: 'SALE_REVERSAL', quantityChange: 2, quantityAfter: 8, reasonCode: 'OTHER', reason: 'Reposición por plato cancelado' },
            { ...MOVE, id: 8, type: 'SALE', quantityChange: -2, quantityAfter: 6, reasonCode: 'OTHER', reason: 'Venta: Gaseosa' },
          ],
          0,
          1,
        ),
      );
      await settle();
      fixture.detectChanges();
      expect(texts('[data-testid="move-type"]')).toEqual(['Reposición por cancelación', 'Venta']);
      expect(texts('[data-testid="move-change"]')).toEqual(['+2 botella', '-2 botella']);
    });

    it('shows the movements of the article with sign, resulting stock, reason, who and when, and pages through them', async () => {
      await create();
      await clickIn('Agua', 'view-history');
      const first = http.expectOne((r) => r.method === 'GET' && r.url === `${INVENTORY_URL}/movements`);
      expect(first.request.params.get('itemId')).toBe('1');
      expect(first.request.params.get('page')).toBe('0');
      first.flush(
        page(
          [
            { ...MOVE, reasonCode: 'PURCHASE', inputLabel: '1 caja' },
            { ...MOVE, id: 8, type: 'EXIT', quantityChange: -2, quantityAfter: 6, reason: null },
          ],
          0,
          2,
        ),
      );
      await settle();
      fixture.detectChanges();

      expect(all('[data-testid="history-item"]').length).toBe(2);
      expect(texts('[data-testid="move-change"]')).toEqual(['+6 botella', '-2 botella']);
      expect(texts('[data-testid="move-reason-code"]')).toEqual(['Motivo: Compra']);
      expect(texts('[data-testid="move-type"]')).toEqual(['Entrada', 'Salida']);
      expect(text('[data-testid="move-after"]')).toBe('Quedó en 12 botella');
      expect(text('[data-testid="move-input"]')).toBe('Registrado como: 1 caja');
      expect(text('[data-testid="move-reason"]')).toBe('Compra');
      expect(all('[data-testid="move-reason"]').length).toBe(1);
      expect(text('[data-testid="history-item"]')).toContain('Administrador');
      expect(($('[data-testid="history-prev"]') as HTMLButtonElement).disabled).toBe(true);

      await click('[data-testid="history-next"]');
      const second = http.expectOne((r) => r.method === 'GET' && r.url === `${INVENTORY_URL}/movements`);
      expect(second.request.params.get('page')).toBe('1');
      second.flush(page([{ ...MOVE, id: 7 }], 1, 2));
      await settle();
      fixture.detectChanges();
      expect(text('[data-testid="history-page"]')).toBe('2 de 2');
      expect(($('[data-testid="history-next"]') as HTMLButtonElement).disabled).toBe(true);
    });

    it('traces a purchase entry (purchase, supplier, costs) and tells it apart from manual entries, exits, adjustments and pre-V16 history', async () => {
      await create();
      await clickIn('Agua', 'view-history');
      http.expectOne((r) => r.method === 'GET' && r.url === `${INVENTORY_URL}/movements`).flush(
        page(
          [
            { ...MOVE, id: 20, reasonCode: 'PURCHASE', reason: 'Compra #12 · FAC-9', inputLabel: '5 kg', purchaseId: 12, supplierId: 3, unitCost: 3000, lineCost: 15000 },
            { ...MOVE, id: 19, reasonCode: 'PURCHASE', reason: 'Compra', purchaseId: null, supplierId: null, unitCost: null, lineCost: null },
            { ...MOVE, id: 18, type: 'EXIT', quantityChange: -2, quantityAfter: 4, reason: null },
            { ...MOVE, id: 17, type: 'ADJUSTMENT', quantityChange: -1, quantityAfter: 3, reason: 'Conteo', counted: 3, expectedBefore: 4, difference: -1 },
          ],
          0,
          1,
        ),
      );
      await settle();
      http.expectOne('/api/v1/suppliers/3').flush({ id: 3, name: 'Plaza Mayorista', active: true, createdAt: '', updatedAt: '' });
      await settle();
      fixture.detectChanges();
      expect(texts('[data-testid="move-type"]')).toEqual(['Entrada por compra', 'Entrada', 'Salida', 'Ajuste']);
      expect(all('[data-testid="move-purchase"]').length).toBe(1); // only the purchase entry has the trace: nothing is invented for the rest
      expect(text('[data-testid="move-purchase-link"]')).toBe('#12');
      expect($('[data-testid="move-purchase-link"]')?.getAttribute('href')).toBe('/compras/12');
      expect(text('[data-testid="move-supplier"]')).toBe('Plaza Mayorista');
      expect(text('[data-testid="move-unit-cost"]')).toMatch(/3\.000/);
      expect(text('[data-testid="move-line-cost"]')).toMatch(/15\.000/);
      expect(text('[data-testid="move-input"]')).toBe('Registrado como: 5 kg');
      expect(text('[data-testid="move-change"]')).toBe('+6 botella');
    });

    it('if the supplier cannot be read it shows its number, not an invented name; one request per distinct supplier', async () => {
      await create();
      await clickIn('Agua', 'view-history');
      http.expectOne((r) => r.method === 'GET' && r.url === `${INVENTORY_URL}/movements`).flush(
        page(
          [
            { ...MOVE, id: 22, purchaseId: 13, supplierId: 4, unitCost: 100, lineCost: 600 },
            { ...MOVE, id: 21, purchaseId: 12, supplierId: 4, unitCost: 100, lineCost: 600 },
          ],
          0,
          1,
        ),
      );
      await settle();
      http.expectOne('/api/v1/suppliers/4').flush({ detail: 'x' }, { status: 500, statusText: 'Error' });
      await settle();
      fixture.detectChanges();
      expect(texts('[data-testid="move-supplier"]')).toEqual(['Proveedor #4', 'Proveedor #4']);
    });

    it('says so when there are no movements', async () => {
      await create();
      await clickIn('Harina', 'view-history');
      const request = http.expectOne((r) => r.url === `${INVENTORY_URL}/movements`);
      expect(request.request.params.get('itemId')).toBe('2');
      request.flush(page([], 0, 0));
      await settle();
      fixture.detectChanges();
      expect(text('[data-testid="history-empty"]')).toContain('Todavía no hay movimientos');
    });
  });

  describe('minimum stock and alerts', () => {
    it('the article form sends the minimum with its unit, and nothing when it is empty (PATCH clears it)', async () => {
      await create();
      await clickIn('Harina', 'edit-article');
      expect(texts('[data-testid="article-min-unit"] option')).toEqual(['g', 'kg', 'lb']);
      await type('[data-testid="article-min-stock"]', '1,5');
      await choose('[data-testid="article-min-unit"]', 'KG');
      await click('[data-testid="save-article"]');
      const patch = http.expectOne((r) => r.method === 'PATCH' && r.url === `${ITEMS_URL}/2`);
      expect(patch.request.body).toEqual({ name: 'Harina', itemType: 'INGREDIENT', unitType: 'GRAM', unit: 'g', minStock: 1.5, minStockUnit: 'KG' });
      patch.flush({ ...HARINA, minStock: 1500 });
      await settle();
      await reloaded(ITEMS);

      await clickIn('Harina', 'edit-article');
      await type('[data-testid="article-min-stock"]', '');
      await click('[data-testid="save-article"]');
      const clear = http.expectOne((r) => r.method === 'PATCH');
      expect(clear.request.body).not.toHaveProperty('minStock');
      clear.flush({ ...HARINA });
      await settle();
      await reloaded(ITEMS);
    });

    it('editing shows the stored minimum (base units) and accepts decimals, except for unit-counted articles', async () => {
      await create([{ ...HARINA, minStock: 800 }, { ...AGUA, minStock: 2 }]);
      await clickIn('Harina', 'edit-article');
      expect(($('[data-testid="article-min-stock"]') as HTMLInputElement).value).toBe('800');
      await type('[data-testid="article-min-stock"]', '6,85');
      await click('[data-testid="save-article"]');
      const patch = http.expectOne((r) => r.method === 'PATCH' && r.url.endsWith('/items/2'));
      expect(patch.request.body.minStock).toBe(6.85);
      patch.flush({ ...HARINA, minStock: 6.85 });
      await fixture.whenStable();
      http.match(() => true).forEach((r) => r.flush([]));
    });

    it('refuses a fractional minimum for an article counted in whole units', async () => {
      await create([{ ...AGUA, minStock: 2 }]);
      await clickIn('Agua', 'edit-article');
      await type('[data-testid="article-min-stock"]', '1,5');
      await click('[data-testid="save-article"]');
      expect(text('[data-testid="error-min-stock"]')).toContain('unidades enteras');
      http.expectNone((r) => r.method === 'PATCH');
    });

    it('shows the minimum and a low-stock mark on the article, and the alerts counter and list', async () => {
      await create(
        [{ ...HARINA, quantityOnHand: 400, minStock: 800, lowLevel: 'LOW' }, { ...AGUA, minStock: 2 }],
        [
          { itemId: 2, name: 'Harina', unitType: 'GRAM', unit: 'g', quantityOnHand: 400, minStock: 800, level: 'LOW' },
          { itemId: 3, name: 'Leche', unitType: 'MILLILITER', unit: 'ml', quantityOnHand: 0, minStock: 2000, level: 'OUT' },
        ],
      );
      expect(text('[data-testid="stat-alerts"]')).toBe('2');
      expect(texts('[data-testid="alert-name"]')).toEqual(['Harina', 'Leche']);
      expect(texts('[data-testid="alert-detail"]')).toEqual(['400 g de mínimo 800 g', '0 ml de mínimo 2 l']);
      expect(texts('[data-testid="alert-level"]')).toEqual(['Stock bajo', 'Agotado']);
      expect(texts('[data-testid="inventory-min"]')).toEqual(['Mínimo: 800 g', 'Mínimo: 2 botella']);
      expect(texts('[data-testid="inventory-low"]')).toEqual(['Stock bajo']);
    });

    it('without alerts the counter is zero and there is no list', async () => {
      await create();
      expect(text('[data-testid="stat-alerts"]')).toBe('0');
      expect($('[data-testid="alerts-panel"]')).toBeNull();
    });
  });

  describe('presentations', () => {
    it('lists, creates, edits and deactivates the presentations of an article', async () => {
      presentationList = [{ id: 5, itemId: 2, name: 'bulto', baseQuantity: 50000, baseLabel: '50 kg', active: true }];
      await create();
      await clickIn('Harina', 'manage-presentations');
      expect(texts('[data-testid="presentation-name"]')).toEqual(['bulto']);
      expect(text('[data-testid="presentation-base"]')).toBe('50 kg');

      await click('[data-testid="new-presentation"]');
      await type('[data-testid="presentation-name-input"]', ' costal ');
      await type('[data-testid="presentation-quantity"]', '25');
      await choose('[data-testid="presentation-unit"]', 'KG');
      await click('[data-testid="save-presentation"]');
      const post = http.expectOne((r) => r.method === 'POST' && r.url === `${ITEMS_URL}/2/presentations`);
      expect(post.request.body).toEqual({ name: 'costal', quantity: 25, unit: 'KG' });
      post.flush({ id: 6, itemId: 2, name: 'costal', baseQuantity: 25000, baseLabel: '25 kg', active: true }, { status: 201, statusText: 'Created' });
      await settle();
      presentationList = [...presentationList, { id: 6, itemId: 2, name: 'costal', baseQuantity: 25000, baseLabel: '25 kg', active: true }];
      answerSetup();
      await settle();
      fixture.detectChanges();
      expect(texts('[data-testid="presentation-name"]')).toEqual(['bulto', 'costal']);

      await click('[data-testid="toggle-presentation"]');
      const patch = http.expectOne((r) => r.method === 'PATCH' && r.url === `${ITEMS_URL}/2/presentations/5/active`);
      expect(patch.request.body).toEqual({ active: false });
      patch.flush({ ...presentationList[0], active: false });
      await settle();
      answerSetup();
      await settle();
    });

    it('a duplicated name is explained and invalid sizes are refused before sending', async () => {
      await create();
      await clickIn('Harina', 'manage-presentations');
      await click('[data-testid="new-presentation"]');
      await type('[data-testid="presentation-name-input"]', 'bulto');
      await type('[data-testid="presentation-quantity"]', '0');
      await click('[data-testid="save-presentation"]');
      expect(text('[data-testid="presentation-error"]')).toContain('mayor que 0');
      http.expectNone((r) => r.method === 'POST');

      await type('[data-testid="presentation-quantity"]', '5');
      await click('[data-testid="save-presentation"]');
      http
        .expectOne((r) => r.method === 'POST')
        .flush({ status: 409, code: 'DUPLICATE_PRESENTATION', detail: 'duplicada' }, { status: 409, statusText: 'Conflict' });
      await settle();
      fixture.detectChanges();
      expect(text('[data-testid="presentation-error"]')).toBe('Ya existe una presentación con ese nombre en este artículo.');
    });
  });
});

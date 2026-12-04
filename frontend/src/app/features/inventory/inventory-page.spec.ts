import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { storeTestSession } from '../../core/auth/testing';
import { ToastService } from '../../core/notifications/toast.service';
import { ARTICLE_NAME_REQUIRED, UNIT_REQUIRED } from './article-form';
import { Article, Movement, MovementPage, stockStatus, unitLabel } from './inventory.model';
import { INVENTORY_URL, ITEMS_URL } from './inventory.service';
import { InventoryPage } from './inventory-page';
import { COUNT_INVALID, QUANTITY_INVALID, REASON_REQUIRED } from './movement-form';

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

describe('InventoryPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<InventoryPage>;
  let root: HTMLElement;
  let toast: ToastService;

  async function create(items: Article[] = ITEMS): Promise<void> {
    storeTestSession('ADMIN');
    fixture = TestBed.createComponent(InventoryPage);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    http.expectOne((r) => r.method === 'GET' && r.url === ITEMS_URL).flush(items);
    await settle();
    await fixture.whenStable();
  }

  /** `httpResource.reload()` issues its request from an effect: flush it before expecting the GET. */
  async function reloaded(items: Article[]): Promise<void> {
    fixture.detectChanges();
    await settle();
    http.expectOne((r) => r.method === 'GET' && r.url === ITEMS_URL).flush(items);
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
  }

  const rowOf = (name: string) => all('[data-testid="inventory-row"]').find((r) => r.querySelector('[data-testid="inventory-name"]')?.textContent?.trim() === name) as HTMLElement;
  async function clickIn(name: string, testid: string): Promise<void> {
    (rowOf(name).querySelector(`[data-testid="${testid}"]`) as HTMLElement).click();
    await settle();
    fixture.detectChanges();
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

  describe('list', () => {
    it('lists every article with type, quantity and unit label, state and menu usage', async () => {
      await create();

      expect(names()).toEqual(['Agua', 'Harina', 'Leche', 'Vasos']);
      expect(texts('[data-testid="inventory-type"]')).toEqual(['Bebida', 'Ingrediente', 'Ingrediente', 'Insumo']);
      expect(texts('[data-testid="inventory-quantity"]')).toEqual(['12 botella', '2500 g', '0 ml', '5 paquete']);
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
      expect(actions('Agua')).toEqual(['register-movement:Movimiento', 'view-history:Historial', 'edit-article:Editar', 'toggle-article:Desactivar']);
      expect(actions('Vasos')).toEqual(['register-movement:Movimiento', 'view-history:Historial', 'edit-article:Editar', 'toggle-article:Activar']);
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
      expect(text('[data-testid="movement-preview"]')).toBe('+5 · quedará en 17');

      await choose('[data-testid="movement-type"]', 'EXIT');
      expect(text('[data-testid="movement-preview"]')).toBe('-5 · quedará en 7');
      await choose('[data-testid="movement-type"]', 'ADJUSTMENT');
      await type('[data-testid="movement-quantity"]', '20');
      fixture.detectChanges();
      expect(text('[data-testid="movement-preview"]')).toBe('+8 · quedará en 20');
    });

    it('uses the fixed unit label of a measured article', async () => {
      await openMovement('Harina');
      expect(text('[data-testid="movement-stock"]')).toBe('Existencia actual: 2500 g');
      expect(text('label[for="mf-quantity"]')).toBe('Cantidad * (g)');
    });

    it('validates quantity per type and the reason of an adjustment before sending anything', async () => {
      await openMovement();
      await type('[data-testid="movement-quantity"]', '0');
      await click('[data-testid="save-movement"]');
      expect(text('[data-testid="error-quantity"]')).toBe(QUANTITY_INVALID);

      await type('[data-testid="movement-quantity"]', '2.5');
      fixture.detectChanges();
      expect(text('[data-testid="error-quantity"]')).toBe(QUANTITY_INVALID);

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
      expect(post.request.body).toEqual({ type: 'ENTRY', quantity: 6, reason: 'Compra proveedor' });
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
      expect(post.request.body).toEqual({ type: 'ENTRY', quantity: 1, reason: '' });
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

    it('an adjustment on an inactive article is sent as ADJUSTMENT, not as the default entry', async () => {
      await openMovement('Vasos');
      expect(($('[data-testid="movement-type"]') as HTMLSelectElement).value).toBe('ADJUSTMENT');
      await type('[data-testid="movement-quantity"]', '7');
      await type('[data-testid="movement-reason"]', 'Conteo físico');
      await click('[data-testid="save-movement"]');
      const post = http.expectOne((r) => r.method === 'POST' && r.url === `${ITEMS_URL}/4/movements`);
      expect(post.request.body).toEqual({ type: 'ADJUSTMENT', quantity: 7, reason: 'Conteo físico' });
      post.flush({ ...MOVE, itemId: 4, type: 'ADJUSTMENT' }, { status: 201, statusText: 'Created' });
      await settle();
      await reloaded(ITEMS);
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

    it('shows the movements of the article with sign, resulting stock, reason, who and when, and pages through them', async () => {
      await create();
      await clickIn('Agua', 'view-history');
      const first = http.expectOne((r) => r.method === 'GET' && r.url === `${INVENTORY_URL}/movements`);
      expect(first.request.params.get('itemId')).toBe('1');
      expect(first.request.params.get('page')).toBe('0');
      first.flush(page([MOVE, { ...MOVE, id: 8, type: 'EXIT', quantityChange: -2, quantityAfter: 6, reason: null }], 0, 2));
      await settle();
      fixture.detectChanges();

      expect(all('[data-testid="history-item"]').length).toBe(2);
      expect(texts('[data-testid="move-change"]')).toEqual(['+6 botella', '-2 botella']);
      expect(texts('[data-testid="move-type"]')).toEqual(['Entrada', 'Salida']);
      expect(text('[data-testid="move-after"]')).toBe('Quedó en 12 botella');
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
});

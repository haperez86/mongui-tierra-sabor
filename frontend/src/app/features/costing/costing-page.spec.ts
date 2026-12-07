import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Page } from '../../shared/http/page';
import { CostingPage } from './costing-page';
import { ProductCost } from './costing.model';
import { COSTING_URL } from './costing.service';

const settle = async () => new Promise((r) => setTimeout(r));
const base: ProductCost = {
  productId: 1, name: 'Arepa', category: 'Platos', active: true, stockMode: 'RECIPE', price: 8000, status: 'COMPLETE', estimated: true,
  costIsMinimum: false, cost: 950, margin: 7050, marginPercent: 88.13, ingredientCount: 2, missingCount: 0,
};
const incomplete: ProductCost = { ...base, productId: 2, name: 'Buñuelo', status: 'INCOMPLETE', costIsMinimum: true, cost: 680, margin: null, marginPercent: null, ingredientCount: 2, missingCount: 1 };
const notTracked: ProductCost = { ...base, productId: 3, name: 'Tinto', stockMode: 'NONE', price: 2000, status: 'NOT_TRACKED', cost: null, margin: null, marginPercent: null, ingredientCount: 0, active: false };
const noRecipe: ProductCost = { ...notTracked, productId: 4, name: 'Vacío', stockMode: 'RECIPE', status: 'NO_RECIPE', active: true };
const page = (content: ProductCost[], p = 0, total = content.length, size = 10): Page<ProductCost> => ({
  content, page: p, size, totalElements: total, totalPages: Math.max(1, Math.ceil(total / size)),
});

describe('CostingPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<CostingPage>;
  let root: HTMLElement;
  const $ = (id: string) => root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const all = (id: string) => Array.from(root.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`));
  const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const refresh = async () => {
    await settle();
    fixture.detectChanges();
  };
  const list = () => http.expectOne((r) => r.url === COSTING_URL);

  async function create(first: Page<ProductCost> = page([base, incomplete, notTracked, noRecipe])): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CostingPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    list().flush(first);
    await refresh();
  }

  afterEach(() => {
    try {
      http.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it('is marked as an estimate and asks for page 0 sorted by name with no filters', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CostingPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    const req = list();
    expect(req.request.params.keys().sort()).toEqual(['direction', 'page', 'size', 'sort']);
    expect(req.request.params.get('sort')).toBe('name');
    expect(req.request.params.get('direction')).toBe('asc');
    req.flush(page([]));
    await refresh();
    expect(root.textContent).toContain('estimados');
    expect(text($('cs-empty'))).toContain('Aún no hay productos');
  });

  it('shows price, cost, margin and margin % in pesos for a complete product', async () => {
    await create();
    const row = all('cost-row')[0];
    expect(row.querySelector('[data-testid="cost-name"]')?.textContent).toBe('Arepa');
    expect(text(row.querySelector('[data-testid="cost-price"]'))).toBe('$ 8.000,00');
    expect(text(row.querySelector('[data-testid="cost-cost"]'))).toBe('$ 950,00');
    expect(text(row.querySelector('[data-testid="cost-margin"]'))).toBe('$ 7.050,00');
    expect(text(row.querySelector('[data-testid="cost-margin-percent"]'))).toBe('88,13 %');
    expect(text(row.querySelector('[data-testid="cost-status"]'))).toBe('Completo');
  });

  it('an incomplete product shows a minimum cost, no margin (never zero) and how many ingredients are missing', async () => {
    await create();
    const row = all('cost-row')[1];
    expect(text(row.querySelector('[data-testid="cost-cost"]'))).toBe('Mínimo $ 680,00');
    expect(text(row.querySelector('[data-testid="cost-margin"]'))).toBe('No disponible');
    expect(text(row.querySelector('[data-testid="cost-margin-percent"]'))).toBe('No disponible');
    expect(text(row.querySelector('[data-testid="cost-status"]'))).toBe('Incompleto');
    expect(text(row.querySelector('[data-testid="cost-missing"]'))).toBe('1 insumo sin costo');
  });

  it('products without tracking or without recipe show every figure as not available, and inactive ones say so', async () => {
    await create();
    for (const [i, label] of [[2, 'Sin control de inventario'], [3, 'Sin receta']] as const) {
      const row = all('cost-row')[i];
      expect(text(row.querySelector('[data-testid="cost-cost"]'))).toBe('No disponible');
      expect(text(row.querySelector('[data-testid="cost-margin"]'))).toBe('No disponible');
      expect(text(row.querySelector('[data-testid="cost-status"]'))).toBe(label);
    }
    expect(all('cost-row')[2].textContent).toContain('Inactivo');
    expect(all('cost-row')[0].textContent).not.toContain('Inactivo');
  });

  it('has no low-margin alerts or traffic lights: nothing is flagged by margin', async () => {
    await create();
    expect(root.querySelectorAll('.pill.danger').length).toBe(0);
    expect(root.textContent).not.toMatch(/margen bajo|alerta/i);
  });

  it('search, status filter, sort and direction go to the server and restart at page 0', async () => {
    await create(page(Array.from({ length: 10 }, (_, i) => ({ ...base, productId: i + 10, name: `P${i}` })), 0, 45));
    $('pager-next')?.click();
    let req = list();
    expect(req.request.params.get('page')).toBe('1');
    req.flush(page([base], 1, 45));
    await refresh();

    const search = $('cs-search') as HTMLInputElement;
    search.value = 'are';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    ($('cs-apply') as HTMLButtonElement).click();
    req = list();
    expect(req.request.params.get('q')).toBe('are');
    expect(req.request.params.get('page')).toBe('0');
    req.flush(page([base]));
    await refresh();

    const status = $('cs-status') as HTMLSelectElement;
    status.value = 'INCOMPLETE';
    status.dispatchEvent(new Event('change'));
    req = list();
    expect(req.request.params.get('status')).toBe('INCOMPLETE');
    expect(req.request.params.get('q')).toBe('are');
    req.flush(page([incomplete]));
    await refresh();

    const sort = $('cs-sort') as HTMLSelectElement;
    sort.value = 'margin';
    sort.dispatchEvent(new Event('change'));
    req = list();
    expect(req.request.params.get('sort')).toBe('margin');
    req.flush(page([incomplete]));
    await refresh();

    const direction = $('cs-direction') as HTMLSelectElement;
    direction.value = 'desc';
    direction.dispatchEvent(new Event('change'));
    req = list();
    expect(req.request.params.get('direction')).toBe('desc');
    expect(req.request.params.get('sort')).toBe('margin');
    req.flush(page([]));
    await refresh();
    expect(text($('cs-empty'))).toContain('Ningún producto coincide');

    $('cs-clear')?.click();
    req = list();
    expect(req.request.params.has('q')).toBe(false);
    req.flush(page([base]));
    await refresh();
  });

  it('paginates on the server and shows the range', async () => {
    await create(page(Array.from({ length: 10 }, (_, i) => ({ ...base, productId: i + 10, name: `P${i}` })), 0, 45));
    expect(text($('pager-range'))).toContain('Mostrando 1–10 de 45');
    $('pager-next')?.click();
    const req = list();
    expect(req.request.params.get('page')).toBe('1');
    req.flush(page(Array.from({ length: 10 }, (_, i) => ({ ...base, productId: i + 20, name: `Q${i}` })), 1, 45));
    await refresh();
    expect(text($('pager-range'))).toContain('Mostrando 11–20 de 45');
  });

  it('a failed load shows the error and Reintentar loads again', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CostingPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    list().flush({}, { status: 500, statusText: 'Error' });
    await refresh();
    expect($('cs-error')).not.toBeNull();
    $('cs-retry')?.click();
    list().flush(page([base]));
    await refresh();
    expect($('cs-error')).toBeNull();
    expect(all('cost-row')).toHaveLength(1);
  });

  describe('detail', () => {
    const detail: ProductCost = {
      ...incomplete,
      ingredients: [
        { itemId: 10, itemName: 'Harina', quantity: 200, unit: 'g', unitCost: 3.4, lineCost: 680, costStatus: 'COSTED', purchaseId: 7, receivedAt: '2026-12-05T15:00:00Z' },
        { itemId: 13, itemName: 'Sal', quantity: 5, unit: 'g', unitCost: null, lineCost: null, costStatus: 'NO_COST' },
      ],
    };

    it('opens the breakdown of the product: quantity, last cost per base unit, line cost, state and source', async () => {
      await create();
      all('cost-detail')[1].click();
      fixture.detectChanges();
      http.expectOne(`${COSTING_URL}/2`).flush(detail);
      await refresh();
      expect(text($('cd-estimated'))).toContain('estimados');
      expect(text($('cd-cost'))).toBe('$ 680,00');
      expect(root.textContent).toContain('Costo mínimo');
      expect(text($('cd-margin'))).toBe('No disponible');
      expect(text($('cd-margin-percent'))).toBe('No disponible');
      expect(text($('cd-status'))).toBe('Incompleto');
      expect(text($('cd-hint'))).toContain('margen no está disponible');
      const rows = all('cd-ingredient');
      expect(rows).toHaveLength(2);
      expect(text(rows[0].querySelector('[data-testid="cd-quantity"]'))).toBe('200 g');
      expect(text(rows[0].querySelector('[data-testid="cd-unit-cost"]'))).toBe('$ 3,40 / g');
      expect(text(rows[0].querySelector('[data-testid="cd-line-cost"]'))).toBe('$ 680,00');
      expect(text(rows[0].querySelector('[data-testid="cd-source"]'))).toContain('Compra #7');
      expect(text(rows[1].querySelector('[data-testid="cd-unit-cost"]'))).toBe('Sin costo');
      expect(text(rows[1].querySelector('[data-testid="cd-line-cost"]'))).toBe('Sin costo');
      expect(text(rows[1].querySelector('[data-testid="cd-ingredient-status"]'))).toBe('Sin compras recibidas');
    });

    it('a failed detail says so and can be retried', async () => {
      await create();
      all('cost-detail')[0].click();
      fixture.detectChanges();
      http.expectOne(`${COSTING_URL}/1`).flush({}, { status: 500, statusText: 'Error' });
      await refresh();
      expect($('cd-error')).not.toBeNull();
      $('cd-retry')?.click();
      http.expectOne(`${COSTING_URL}/1`).flush({ ...base, ingredients: [] });
      await refresh();
      expect($('cd-error')).toBeNull();
      expect(text($('cd-margin'))).toBe('$ 7.050,00');
    });
  });
});

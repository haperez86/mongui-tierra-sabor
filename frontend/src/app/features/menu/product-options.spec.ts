import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { OPTION_GROUPS_URL, OptionGroup } from '../../shared/options/option.model';
import { Category, Product } from './menu.model';
import { PRODUCTS_URL } from './menu.service';
import { ProductForm } from './product-form';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const group = (id: number, name: string): OptionGroup => ({
  id, name, required: true, multiple: false, minSelect: 1, maxSelect: 1, sortOrder: id, active: true, choices: [],
});
const SABOR = group(1, 'Sabor');
const MARCA = group(2, 'Marca');
const CATEGORY: Category = { id: 1, name: 'Bebidas', description: null, position: 0, active: true };
const GASEOSA: Product = {
  id: 7, name: 'Gaseosa personal 350ml', description: null, categoryId: 1, categoryName: 'Bebidas', price: 3500, kind: 'DIRECT',
  active: true, optionGroups: [SABOR],
};

describe('ProductForm option groups', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<ProductForm>;

  const doc = () => document.body;
  const all = (s: string) => Array.from(doc().querySelectorAll<HTMLElement>(s));
  const names = () => all('[data-testid="assigned-group"] .name').map((e) => e.textContent?.trim());

  async function open(product: Product | null): Promise<void> {
    fixture = TestBed.createComponent(ProductForm);
    fixture.componentRef.setInput('categories', [CATEGORY]);
    fixture.componentRef.setInput('product', product);
    fixture.detectChanges();
    http.expectOne((r) => r.method === 'GET' && r.url === OPTION_GROUPS_URL).flush([SABOR, MARCA]);
    await settle();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    fixture.destroy();
  });

  it('pre-selects the groups of the product being edited', async () => {
    await open(GASEOSA);
    expect(names()).toEqual(['Sabor']);
    expect(all('[data-testid="group-chip"]').map((c) => c.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
  });

  it('assigns, orders and sends optionGroupIds in the product body', async () => {
    await open(GASEOSA);
    all('[data-testid="group-chip"]')[1].click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(names()).toEqual(['Sabor', 'Marca']);
    all('[data-testid="assigned-up"]')[1].click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(names()).toEqual(['Marca', 'Sabor']);
    (doc().querySelector('[data-testid="save-product"]') as HTMLElement).click();
    await settle();
    const req = http.expectOne((r) => r.method === 'PATCH' && r.url === `${PRODUCTS_URL}/7`);
    expect(req.request.body.optionGroupIds).toEqual([2, 1]);
    req.flush(GASEOSA);
    await settle();
  });

  it('unassigning a group removes it from the body', async () => {
    await open(GASEOSA);
    all('[data-testid="group-chip"]')[0].click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(names()).toEqual([]);
  });
});

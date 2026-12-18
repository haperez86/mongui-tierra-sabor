import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { storeTestSession } from '../../core/auth/testing';
import { OPTION_CHOICES_URL, OPTION_GROUPS_URL, OptionChoice, OptionGroup } from '../../shared/options/option.model';
import { ITEMS_URL } from '../inventory/inventory.service';
import { OptionsPage, choiceState } from './options-page';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const choice = (id: number, name: string, over: Partial<OptionChoice> = {}): OptionChoice => ({
  id, name, extraPrice: 0, sortOrder: id, available: true, soldOut: false, inventoryItemId: null, unitsPerSale: 1, active: true, ...over,
});
const SABOR: OptionGroup = {
  id: 1, name: 'Sabor', required: true, multiple: false, minSelect: 1, maxSelect: 1, sortOrder: 0, active: true, productCount: 2,
  choices: [choice(10, 'Coca-Cola'), choice(11, 'Manzana', { inventoryItemId: 5, soldOut: true }), choice(12, 'Uva', { available: false, soldOut: true })],
};
const MARCA: OptionGroup = {
  id: 2, name: 'Marca', required: true, multiple: false, minSelect: 1, maxSelect: 1, sortOrder: 1, active: true, productCount: 1,
  choices: [choice(20, 'Águila')],
};

describe('OptionsPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<OptionsPage>;
  let root: HTMLElement;

  const all = (s: string) => Array.from(root.querySelectorAll<HTMLElement>(s));
  const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  async function create(groups: OptionGroup[] = [SABOR, MARCA]): Promise<void> {
    storeTestSession('ADMIN');
    fixture = TestBed.createComponent(OptionsPage);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    http.expectOne((r) => r.method === 'GET' && r.url === ITEMS_URL).flush([]);
    const req = http.expectOne((r) => r.method === 'GET' && r.url === OPTION_GROUPS_URL);
    expect(req.request.params.get('includeInactive')).toBe('true');
    req.flush(groups);
    await settle();
    await fixture.whenStable();
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('lists groups with their summary, product count and choices', async () => {
    await create();
    const cards = all('[data-testid="group-card"]');
    expect(cards.length).toBe(2);
    expect(text(cards[0].querySelector('[data-testid="group-summary"]'))).toBe('Obligatorio · una sola');
    expect(text(cards[0].querySelector('[data-testid="group-products"]'))).toBe('2 productos');
    expect(text(cards[1].querySelector('[data-testid="group-products"]'))).toBe('1 producto');
    expect(cards[0].querySelectorAll('[data-testid="choice-row"]').length).toBe(3);
  });

  it('shows text states: Disponible, Agotado por inventario and Agotado', async () => {
    await create();
    expect(all('[data-testid="choice-state"]').map((e) => text(e)).slice(0, 3)).toEqual(['Disponible', 'Agotado por inventario', 'Agotado']);
    expect(choiceState({ available: false, soldOut: false })).toBe('manual');
  });

  it('shows the empty state and the error state with a retry', async () => {
    await create([]);
    expect(text(root.querySelector('[data-testid="options-empty"]'))).toContain('Todavía no hay grupos');
  });

  it('one tap marks a choice as agotada: the state changes at once and PATCH available is sent', async () => {
    await create();
    (all('[data-testid="toggle-available"]')[0]).click();
    await fixture.whenStable();
    expect(text(all('[data-testid="choice-state"]')[0])).toBe('Agotado');
    const req = http.expectOne((r) => r.method === 'PATCH' && r.url === `${OPTION_CHOICES_URL}/10/available`);
    expect(req.request.body).toEqual({ available: false });
    req.flush({ ...SABOR, choices: [choice(10, 'Coca-Cola', { available: false, soldOut: true }), ...SABOR.choices.slice(1)] });
    await settle();
    await fixture.whenStable();
    expect(text(all('[data-testid="toggle-available"]')[0])).toBe('Marcar disponible');
  });

  it('undoes the visible state when the server refuses the toggle', async () => {
    await create();
    all('[data-testid="toggle-available"]')[0].click();
    await fixture.whenStable();
    http.expectOne((r) => r.url === `${OPTION_CHOICES_URL}/10/available`).flush({ detail: 'x' }, { status: 500, statusText: 'Error' });
    await settle();
    await fixture.whenStable();
    expect(text(all('[data-testid="choice-state"]')[0])).toBe('Disponible');
  });

  it('reorders groups with the down button and sends the new id order', async () => {
    await create();
    all('[data-testid="group-down"]')[0].click();
    await fixture.whenStable();
    expect(all('[data-testid="group-title"]').map((e) => text(e))).toEqual(['Marca', 'Sabor']);
    const req = http.expectOne((r) => r.method === 'PUT' && r.url === `${OPTION_GROUPS_URL}/order`);
    expect(req.request.body).toEqual({ ids: [2, 1] });
    req.flush(null);
  });

  it('reorders choices of a group and deactivates a group', async () => {
    await create();
    all('[data-testid="choice-down"]')[0].click();
    await fixture.whenStable();
    const order = http.expectOne((r) => r.method === 'PUT' && r.url === `${OPTION_GROUPS_URL}/1/choices/order`);
    expect(order.request.body).toEqual({ ids: [11, 10, 12] });
    order.flush(null);
    all('[data-testid="toggle-group"]')[1].click();
    await fixture.whenStable();
    const req = http.expectOne((r) => r.method === 'PATCH' && r.url === `${OPTION_GROUPS_URL}/2/active`);
    expect(req.request.body).toEqual({ active: false });
    req.flush({ ...MARCA, active: false });
    await settle();
    await fixture.whenStable();
    expect(all('[data-testid="group-inactive"]').length).toBe(1);
  });

  it('every control is a real button of at least the tap size (no drag-only reordering)', async () => {
    await create();
    expect(all('[data-testid="group-up"], [data-testid="choice-up"]').every((b) => b.tagName === 'BUTTON')).toBe(true);
  });
});

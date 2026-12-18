import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Product } from '../menu/menu.model';
import { ACCOUNTS_URL } from './accounts.service';
import { OFFLINE_MESSAGE, OrderDialog } from './order-dialog';

const PRODUCTS: Product[] = [
  { id: 1, name: 'Papas fritas', description: null, categoryId: 1, categoryName: 'Acompañamientos', price: 7000, kind: 'DISH', active: true },
  { id: 2, name: 'Trucha', description: null, categoryId: 2, categoryName: 'Platos típicos', price: 36000, kind: 'DISH', active: true },
];
const SENT = { id: 9, sequence: 1, accountVersion: 3, items: [{ id: 1, status: 'PENDING' }] };
const URL = `${ACCOUNTS_URL}/5/commands`;

describe('OrderDialog', () => {
  let fixture: ComponentFixture<OrderDialog>;
  let root: HTMLElement;
  let http: HttpTestingController;
  const sent = vi.fn();
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  };
  const $ = (s: string) => document.querySelector<HTMLElement>(s) ?? root.querySelector<HTMLElement>(s);
  const all = (s: string) => Array.from(root.querySelectorAll<HTMLElement>(s));
  const addProduct = (n: number) => all('[data-testid="add-product"]')[n].click();

  async function create(products: Product[] = PRODUCTS): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(OrderDialog);
    fixture.componentRef.setInput('accountId', 5);
    fixture.componentRef.setInput('tableNumber', 4);
    fixture.componentInstance.sent.subscribe(sent);
    root = fixture.nativeElement;
    fixture.detectChanges();
    http.expectOne('/api/v1/products').flush(products);
    await settle();
  }

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });
  afterEach(() => {
    localStorage.clear();
    document.body.classList.remove('scroll-locked');
    vi.restoreAllMocks();
  });

  it('shows the menu grouped by category with prices', async () => {
    await create();
    expect(root.textContent).toContain('Acompañamientos');
    expect(root.textContent).toContain('Platos típicos');
    expect(all('[data-testid="add-product"]')).toHaveLength(2);
    expect(all('[data-testid="add-product"]')[0].textContent).toMatch(/7\.000/);
  });

  it('adds dishes to the cart, changes quantity and shows the total', async () => {
    await create();
    expect($('[data-testid="cart-empty"]')).not.toBeNull();
    addProduct(0);
    addProduct(0);
    addProduct(1);
    await settle();
    expect(all('[data-testid="cart-line"]')).toHaveLength(2);
    expect($('[data-testid="cart-total"]')?.textContent).toMatch(/50\.000/);
    all('[data-testid="qty-minus"]')[0].click();
    await settle();
    expect($('[data-testid="cart-total"]')?.textContent).toMatch(/43\.000/);
    all('[data-testid="remove-line"]')[1].click();
    await settle();
    expect(all('[data-testid="cart-line"]')).toHaveLength(1);
  });

  it('cannot send an empty cart', async () => {
    await create();
    expect(($('[data-testid="send-command"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('sends the lines with an Idempotency-Key and the notes, then clears the cart', async () => {
    await create();
    addProduct(0);
    await settle();
    const note = $('[data-testid="line-note"]') as HTMLInputElement;
    note.value = 'sin sal';
    note.dispatchEvent(new Event('input'));
    await settle();
    $('[data-testid="send-command"]')?.click();
    const req = http.expectOne(URL);
    expect(req.request.headers.get('Idempotency-Key')).toBeTruthy();
    expect(req.request.body).toEqual({ items: [{ productId: 1, quantity: 1, note: 'sin sal' }] });
    req.flush(SENT, { status: 201, statusText: 'Created' });
    await settle();
    expect(sent).toHaveBeenCalledTimes(1);
    expect(sent.mock.calls[0][0].replayed).toBe(false);
    expect(all('[data-testid="cart-line"]')).toHaveLength(0);
  });

  it('treats a replay (200 + Idempotency-Replayed) as success without a second command', async () => {
    await create();
    addProduct(0);
    await settle();
    $('[data-testid="send-command"]')?.click();
    http.expectOne(URL).flush(SENT, { status: 200, statusText: 'OK', headers: { 'Idempotency-Replayed': 'true' } });
    await settle();
    expect(sent.mock.calls[0][0].replayed).toBe(true);
    expect(all('[data-testid="cart-line"]')).toHaveLength(0);
  });

  it('keeps the cart and reuses the same key when the send fails', async () => {
    await create();
    addProduct(0);
    await settle();
    $('[data-testid="send-command"]')?.click();
    const first = http.expectOne(URL);
    const key = first.request.headers.get('Idempotency-Key');
    first.error(new ProgressEvent('error'));
    await settle();
    expect($('[data-testid="send-error"]')).not.toBeNull();
    expect(sent).not.toHaveBeenCalled();
    expect(all('[data-testid="cart-line"]')).toHaveLength(1);
    $('[data-testid="send-command"]')?.click();
    const retry = http.expectOne(URL);
    expect(retry.request.headers.get('Idempotency-Key')).toBe(key);
    retry.flush(SENT, { status: 201, statusText: 'Created' });
    await settle();
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('shows the server message and keeps the cart when the account is no longer open', async () => {
    await create();
    addProduct(0);
    await settle();
    $('[data-testid="send-command"]')?.click();
    http.expectOne(URL).flush({ detail: 'La cuenta no está abierta.', code: 'ACCOUNT_NOT_OPEN' }, { status: 409, statusText: 'Conflict' });
    await settle();
    expect($('[data-testid="send-error"]')?.textContent).toContain('La cuenta no está abierta.');
    expect(all('[data-testid="cart-line"]')).toHaveLength(1);
  });

  it('shows which ingredient is short and keeps the cart when the inventory is not enough (4B)', async () => {
    await create();
    addProduct(0);
    await settle();
    $('[data-testid="send-command"]')?.click();
    http.expectOne(URL).flush(
      { detail: 'No hay inventario suficiente de «Papa» para «Papas»: faltan 100 g.', code: 'INSUFFICIENT_STOCK', itemName: 'Papa', missing: 100 },
      { status: 409, statusText: 'Conflict' },
    );
    await settle();
    expect($('[data-testid="send-error"]')?.textContent).toContain('faltan 100 g');
    expect(all('[data-testid="cart-line"]')).toHaveLength(1);
  });

  it('does not send while offline and says so (FA-04)', async () => {
    await create();
    addProduct(0);
    await settle();
    window.dispatchEvent(new Event('offline'));
    await settle();
    expect($('[data-testid="offline-notice"]')?.textContent).toContain(OFFLINE_MESSAGE);
    expect(($('[data-testid="send-command"]') as HTMLButtonElement).disabled).toBe(true);
    window.dispatchEvent(new Event('online'));
    await settle();
    expect(($('[data-testid="send-command"]') as HTMLButtonElement).disabled).toBe(false);
  });

  it('blocks the send when a note is longer than 140 characters', async () => {
    await create();
    addProduct(0);
    await settle();
    const note = $('[data-testid="line-note"]') as HTMLInputElement;
    note.value = 'x'.repeat(141);
    note.dispatchEvent(new Event('input'));
    await settle();
    expect(($('[data-testid="send-command"]') as HTMLButtonElement).disabled).toBe(true);
  });
  it('below desktop the order is a collapsible summary with portions and total, closed by default', async () => {
    await create();
    const toggle = $('[data-testid="cart-toggle"]') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(($('#cart-body') as HTMLElement).hidden).toBe(true);
    expect($('[data-testid="cart-summary"]')?.textContent?.replace(/\s+/g, ' ').trim()).toMatch(/^0 porciones · \$\s0$/);

    addProduct(0);
    await settle();
    expect($('[data-testid="cart-summary"]')?.textContent).toMatch(/1 porción.*7\.000/);
    expect(($('#cart-body') as HTMLElement).hidden).toBe(true);

    toggle.click();
    await settle();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(($('#cart-body') as HTMLElement).hidden).toBe(false);
    expect(all('[data-testid="cart-line"]')).toHaveLength(1);
  });

  it('keeps the send error inside the pinned footer so it stays visible', async () => {
    await create();
    addProduct(0);
    await settle();
    ($('[data-testid="send-command"]') as HTMLElement).click();
    await settle();
    http.expectOne(URL).flush({ status: 409, detail: 'La cuenta ya no está abierta.' }, { status: 409, statusText: 'Conflict' });
    await settle();
    await settle();
    expect($('[data-testid="send-error"]')?.closest('[dialogActions]')).not.toBeNull();
  });
  it('opens with an order saved on the device and shows its lines (regression: NG0600 in the cart computed)', async () => {
    localStorage.setItem(
      'mongui.cart.5',
      JSON.stringify({ lines: [{ lid: 1, productId: 2, name: 'Trucha', unitPrice: 36000, kind: 'DISH', quantity: 2, note: 'sin sal' }], key: 'k-1' }),
    );
    await create();
    expect(all('[data-testid="cart-line"]')).toHaveLength(1);
    expect(($('[data-testid="line-note"]') as HTMLInputElement).value).toBe('sin sal');
    expect($('[data-testid="cart-summary"]')?.textContent).toMatch(/2 porciones.*72\.000/);
    expect(($('[data-testid="send-command"]') as HTMLButtonElement).disabled).toBe(false);
  });

  describe('products with options', () => {
    const choice = (id: number, name: string, extraPrice = 0, soldOut = false) => ({
      id, name, extraPrice, sortOrder: id, available: !soldOut, soldOut, inventoryItemId: null, unitsPerSale: 1, active: true,
    });
    const SABOR = {
      id: 1, name: 'Sabor', required: true, multiple: false, minSelect: 1, maxSelect: 1, sortOrder: 1, active: true,
      choices: [choice(1, 'Coca-Cola'), choice(2, 'Manzana', 500), choice(3, 'Uva', 0, true)],
    };
    const WITH_OPTIONS: Product[] = [
      { id: 7, name: 'Gaseosa personal', description: null, categoryId: 3, categoryName: 'Bebidas', price: 3000, kind: 'DIRECT', active: true, optionGroups: [SABOR] },
      PRODUCTS[0],
    ];
    const pick = async (n: number, confirm = true) => {
      all('[data-testid="option-choice"]')[n].click();
      fixture.detectChanges();
      if (confirm) {
        $('[data-testid="option-confirm"]')!.click();
      }
      await settle();
    };

    it('opens the options sheet instead of adding, and keeps one tap for products without options', async () => {
      await create(WITH_OPTIONS);
      addProduct(1);
      await settle();
      expect(all('[data-testid="cart-line"]')).toHaveLength(1);
      addProduct(0);
      await settle();
      expect($('[data-testid="option-sheet"]')).not.toBeNull();
      expect(all('[data-testid="cart-line"]')).toHaveLength(1);
    });

    it('adds the same product with different options as separate lines and shows the option under the name', async () => {
      await create(WITH_OPTIONS);
      for (const n of [0, 0, 1]) {
        addProduct(0);
        await settle();
        await pick(n);
      }
      expect(all('[data-testid="cart-line"]')).toHaveLength(2);
      expect(all('[data-testid="line-options"]').map((e) => e.textContent!.replace(/\s+/g, ' ').trim())).toEqual([
        expect.stringContaining('Coca-Cola'),
        expect.stringMatching(/Manzana.*500/),
      ]);
      expect(all('[data-testid="line-quantity"]').map((e) => e.textContent)).toEqual(['2', '1']);
      expect($('[data-testid="cart-total"]')?.textContent).toMatch(/9\.500/);
    });

    it('edits the options of a line with the sheet preselected and sends optionIds', async () => {
      await create(WITH_OPTIONS);
      addProduct(0);
      await settle();
      await pick(0);
      $('[data-testid="edit-options"]')!.click();
      await settle();
      expect(all('[data-testid="option-choice"]')[0].getAttribute('aria-checked')).toBe('true');
      await pick(1);
      expect($('[data-testid="cart-total"]')?.textContent).toMatch(/3\.500/);
      $('[data-testid="send-command"]')?.click();
      const req = http.expectOne(URL);
      expect(req.request.body).toEqual({ items: [{ productId: 7, quantity: 1, optionIds: [2] }] });
      req.flush(SENT, { status: 201, statusText: 'Created' });
      await settle();
    });

    it('shows a clear message and refreshes the menu on OPTION_SOLD_OUT', async () => {
      await create(WITH_OPTIONS);
      addProduct(0);
      await settle();
      await pick(1);
      $('[data-testid="send-command"]')?.click();
      http.expectOne(URL).flush({ detail: 'x', code: 'OPTION_SOLD_OUT' }, { status: 409, statusText: 'Conflict' });
      await settle();
      expect($('[data-testid="send-error"]')?.textContent).toContain('se agotó');
      http.expectOne('/api/v1/products').flush(WITH_OPTIONS);
    });
  });
});

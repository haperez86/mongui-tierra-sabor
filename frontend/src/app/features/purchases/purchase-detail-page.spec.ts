import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Article, DEFAULT_UNITS, Presentation } from '../inventory/inventory.model';
import { ITEMS_URL, UNITS_URL } from '../inventory/inventory.service';
import { SUPPLIERS_URL } from '../suppliers/supplier.service';
import { Purchase } from './purchase.model';
import { PURCHASES_URL } from './purchase.service';
import { PurchaseDetailPage } from './purchase-detail-page';

@Component({ template: '' })
class Blank {}

const settle = async () => new Promise((r) => setTimeout(r));

const article = (id: number, name: string, unitType: Article['unitType'], unit: string, active = true): Article => ({
  id, name, itemType: 'INGREDIENT', unitType, unit, active, quantityOnHand: 0, linkedProductCount: 0,
});
const ARTICLES = [article(10, 'Harina', 'GRAM', 'g'), article(11, 'Aceite', 'MILLILITER', 'ml'), article(12, 'Sal vieja', 'GRAM', 'g', false)];
const BULTO: Presentation = { id: 20, itemId: 10, name: 'Bulto', baseQuantity: 50000, baseLabel: '50 kg', active: true };
const SUPPLIERS = { content: [{ id: 3, name: 'Plaza Mayorista', active: true, createdAt: '', updatedAt: '' }], page: 0, size: 100, totalElements: 1, totalPages: 1 };

const DRAFT: Purchase = {
  id: 50, supplierId: 3, supplierName: 'Plaza Mayorista', date: '2026-12-05', documentNumber: 'FAC-100', notes: 'Pedido semanal',
  status: 'DRAFT', total: 33000, createdAt: '2026-12-05T15:00:00Z', createdBy: 'Administrador demo',
  lines: [
    { id: 500, lineNumber: 1, inventoryItemId: 10, itemName: 'Harina', quantity: 5, unit: 'KG', unitLabel: 'kg', unitCost: 3000, subtotal: 15000 },
    { id: 501, lineNumber: 2, inventoryItemId: 11, itemName: 'Aceite', quantity: 2, unit: 'L', unitLabel: 'l', unitCost: 9000, subtotal: 18000 },
  ],
};
const RECEIVED: Purchase = {
  ...DRAFT, status: 'RECEIVED', receivedAt: '2026-12-06T15:00:00Z', receivedBy: 'Administrador demo',
  lines: DRAFT.lines.map((l, i) => ({ ...l, baseQuantity: i === 0 ? 5000 : 2000 })),
};

describe('PurchaseDetailPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<PurchaseDetailPage>;
  let root: HTMLElement;
  const $ = (id: string) => root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const all = (id: string) => Array.from(root.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`));
  const text = (id: string) => $(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const refresh = async () => {
    await settle();
    fixture.detectChanges();
  };

  /** Opens the page (a new purchase, or the one with `existing`) and answers its reference data. */
  async function open(existing: Purchase | null = null): Promise<void> {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([{ path: '**', component: Blank }])],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PurchaseDetailPage);
    if (existing) fixture.componentRef.setInput('id', String(existing.id));
    root = fixture.nativeElement;
    fixture.detectChanges();
    http.expectOne((r) => r.url === SUPPLIERS_URL).flush(SUPPLIERS);
    http.expectOne(ITEMS_URL).flush(ARTICLES);
    http.expectOne(UNITS_URL).flush(DEFAULT_UNITS);
    await settle();
    if (existing) {
      http.expectOne(`${PURCHASES_URL}/${existing.id}`).flush(existing);
      await settle();
      for (const id of new Set(existing.lines.map((l) => l.inventoryItemId))) {
        http.expectOne(`${ITEMS_URL}/${id}/presentations`).flush(id === 10 ? [BULTO] : []);
      }
      await settle();
    }
    await refresh();
  }

  const fill = async (id: string, value: string, index = 0) => {
    const el = all(id)[index] as HTMLInputElement | HTMLTextAreaElement;
    el.value = value;
    el.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const choose = async (id: string, value: string, index = 0) => {
    const el = all(id)[index] as HTMLSelectElement;
    el.value = value;
    el.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  };
  const pickItem = async (index: number, itemId: number) => {
    await choose('pd-item', String(itemId), index);
    http.expectOne(`${ITEMS_URL}/${itemId}/presentations`).flush(itemId === 10 ? [BULTO] : []);
    await refresh();
  };
  const click = (id: string) => ($(id) as HTMLButtonElement).click();

  afterEach(() => {
    try {
      http.verify();
    } finally {
      TestBed.resetTestingModule(); // a failed check must not leave the module instantiated for the next test
    }
  });

  describe('a new purchase', () => {
    it('starts with one empty line, today as the date and a zero total; costs are not sale prices', async () => {
      await open();
      expect(text('pd-total')).toMatch(/0/);
      expect(all('pd-line')).toHaveLength(1);
      expect(($('pd-date') as HTMLInputElement).value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(root.textContent).toContain('no cambian el precio de venta');
      expect($('pd-receive')).toBeNull(); // nothing to receive until it is saved
      expect(Array.from(($('pd-supplier') as HTMLSelectElement).options).map((o) => o.textContent?.trim())).toEqual(['Selecciona…', 'Plaza Mayorista']);
    });

    it('offers only active articles and, once one is chosen, its units and presentations (largest unit by default)', async () => {
      await open();
      const offered = Array.from(($('pd-item') as HTMLSelectElement).options).map((o) => o.textContent?.trim());
      expect(offered).toEqual(['Selecciona…', 'Harina', 'Aceite']);
      await pickItem(0, 10);
      const units = Array.from(($('pd-unit') as HTMLSelectElement).options).map((o) => [o.value, o.textContent?.trim()]);
      expect(units).toEqual([['U:G', 'g'], ['U:KG', 'kg'], ['U:LB', 'lb'], ['P:20', 'Bulto (50 kg)']]);
      expect(($('pd-unit') as HTMLSelectElement).value).toBe('U:KG');
    });

    it('computes each subtotal and the total live, rounding to the peso, and removing a line updates the total', async () => {
      await open();
      await pickItem(0, 10);
      await fill('pd-quantity', '4,2');
      await fill('pd-cost', '3333');
      expect(text('pd-subtotal')).toMatch(/13\.999/);
      click('pd-add-line');
      fixture.detectChanges();
      await pickItem(1, 11);
      await fill('pd-quantity', '2', 1);
      await fill('pd-cost', '9000', 1);
      expect(all('pd-subtotal').map((e) => e.textContent?.replace(/\D/g, ''))).toEqual(['13999', '18000']);
      expect(text('pd-total')).toMatch(/31\.999/);
      all('pd-remove')[0].click();
      fixture.detectChanges();
      expect(all('pd-line')).toHaveLength(1);
      expect(text('pd-total')).toMatch(/18\.000/);
    });

    it('saving an incomplete form shows every error and sends nothing', async () => {
      await open();
      await fill('pd-quantity', '0');
      await fill('pd-cost', '-5');
      click('pd-save');
      fixture.detectChanges();
      expect(text('pd-supplier-error')).toContain('proveedor');
      expect(text('pd-item-error')).toContain('artículo');
      expect(text('pd-quantity-error')).toContain('mayor que 0');
      expect(text('pd-cost-error')).toContain('costo entero');
      http.expectNone((r) => r.url === PURCHASES_URL);
    });

    it('rejects a future date, an over-long document, an empty list and the same article twice', async () => {
      await open();
      await fill('pd-date', '2999-01-01');
      await fill('pd-document', 'd'.repeat(41));
      click('pd-save');
      fixture.detectChanges();
      expect(text('pd-date-error')).toContain('futura');
      expect(text('pd-document-error')).toContain('40');

      all('pd-remove')[0].click();
      fixture.detectChanges();
      expect(text('pd-lines-error')).toContain('al menos una línea');

      click('pd-add-line');
      click('pd-add-line');
      fixture.detectChanges();
      await pickItem(0, 10);
      await choose('pd-item', '10', 1);
      http.expectNone(`${ITEMS_URL}/10/presentations`); // already loaded
      fixture.detectChanges();
      expect(all('pd-item-error').map((e) => e.textContent?.trim())).toEqual(['Este artículo ya está en la compra.', 'Este artículo ya está en la compra.']);
    });

    it('saves the draft with every line as typed (unit or presentation), then goes to the saved purchase', async () => {
      await open();
      await choose('pd-supplier', '3');
      await fill('pd-document', ' FAC-100 ');
      await fill('pd-notes', 'Pedido semanal');
      await pickItem(0, 10);
      await fill('pd-quantity', '5');
      await fill('pd-cost', '3000');
      click('pd-add-line');
      fixture.detectChanges();
      await pickItem(1, 10 + 1);
      await fill('pd-quantity', '2', 1);
      await choose('pd-unit', 'U:L', 1);
      await fill('pd-cost', '9000', 1);
      click('pd-save');
      const req = http.expectOne((r) => r.url === PURCHASES_URL && r.method === 'POST');
      expect(req.request.body).toMatchObject({ supplierId: 3, documentNumber: 'FAC-100', notes: 'Pedido semanal' });
      expect(req.request.body.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(req.request.body.lines).toEqual([
        { inventoryItemId: 10, quantity: 5, unit: 'KG', unitCost: 3000 },
        { inventoryItemId: 11, quantity: 2, unit: 'L', unitCost: 9000 },
      ]);
      req.flush(DRAFT, { status: 201, statusText: 'Created' });
      await refresh();
      await settle();
      expect(TestBed.inject(Router).url).toBe('/compras/50');
    });

    it('a presentation is sent as presentationId, not as a unit', async () => {
      await open();
      await choose('pd-supplier', '3');
      await pickItem(0, 10);
      await choose('pd-unit', 'P:20');
      await fill('pd-quantity', '3');
      await fill('pd-cost', '120000');
      expect(text('pd-subtotal')).toMatch(/360\.000/);
      click('pd-save');
      const req = http.expectOne((r) => r.url === PURCHASES_URL && r.method === 'POST');
      expect(req.request.body.lines).toEqual([{ inventoryItemId: 10, quantity: 3, presentationId: 20, unitCost: 120000 }]);
      req.flush(DRAFT, { status: 201, statusText: 'Created' });
      await refresh();
    });

    it('a failed save keeps everything typed and says why; the retry works', async () => {
      await open();
      await choose('pd-supplier', '3');
      await pickItem(0, 10);
      await fill('pd-quantity', '5');
      await fill('pd-cost', '3000');
      click('pd-save');
      http.expectOne((r) => r.method === 'POST').flush(
        { status: 409, code: 'DUPLICATE_DOCUMENT', detail: 'Ya hay una compra de este proveedor con ese documento.' }, { status: 409, statusText: 'Conflict' });
      await refresh();
      expect(text('pd-save-error')).toContain('con ese documento');
      expect(($('pd-quantity') as HTMLInputElement).value).toBe('5');
      expect(($('pd-cost') as HTMLInputElement).value).toBe('3000');
      expect(($('pd-supplier') as HTMLSelectElement).value).toBe('3');
      click('pd-save');
      http.expectOne((r) => r.method === 'POST').flush(DRAFT, { status: 201, statusText: 'Created' });
      await refresh();
      expect($('pd-save-error')).toBeNull();
    });
  });

  describe('a draft', () => {
    it('loads its header, lines and units/presentations; saving and receiving need a saved, valid draft', async () => {
      await open(DRAFT);
      expect(text('pd-status')).toBe('Borrador');
      expect(($('pd-supplier') as HTMLSelectElement).value).toBe('3');
      expect(($('pd-document') as HTMLInputElement).value).toBe('FAC-100');
      expect(all('pd-line')).toHaveLength(2);
      expect(($('pd-unit') as HTMLSelectElement).value).toBe('U:KG');
      expect(text('pd-total')).toMatch(/33\.000/);
      expect(($('pd-save') as HTMLButtonElement).disabled).toBe(true); // nothing changed yet
      expect(($('pd-receive') as HTMLButtonElement).disabled).toBe(false);
    });

    it('after an edit Recibir waits until the changes are saved, and saving sends PUT', async () => {
      await open(DRAFT);
      await fill('pd-quantity', '6');
      expect(($('pd-receive') as HTMLButtonElement).disabled).toBe(true);
      expect(text('pd-save-first')).toContain('Guarda los cambios');
      expect(text('pd-total')).toMatch(/36\.000/);
      click('pd-save');
      const req = http.expectOne(`${PURCHASES_URL}/50`);
      expect(req.request.method).toBe('PUT');
      expect(req.request.body.lines[0]).toEqual({ inventoryItemId: 10, quantity: 6, unit: 'KG', unitCost: 3000 });
      req.flush({ ...DRAFT, total: 36000, lines: [{ ...DRAFT.lines[0], quantity: 6, subtotal: 18000 }, DRAFT.lines[1]] });
      await refresh();
      expect(($('pd-receive') as HTMLButtonElement).disabled).toBe(false);
      expect($('pd-save-first')).toBeNull();
    });

    it('receiving asks for confirmation first: Volver sends nothing', async () => {
      await open(DRAFT);
      click('pd-receive');
      fixture.detectChanges();
      expect(text('pd-confirm-text')).toContain('recibir la compra');
      expect(text('pd-confirm-text')).toContain('#50');
      expect(text('pd-confirm-text')).toContain('2 líneas entran');
      expect(text('pd-confirm-text')).toMatch(/33\.000/);
      expect(root.textContent).toContain('no se puede modificar ni cancelar');
      (root.querySelector('app-dialog .btn:not(.primary)') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect($('pd-confirm')).toBeNull();
      http.expectNone(`${PURCHASES_URL}/50/receive`);
    });

    it('confirming sends POST receive once (button busy meanwhile) and the purchase becomes read-only with what entered', async () => {
      await open(DRAFT);
      click('pd-receive');
      fixture.detectChanges();
      click('pd-confirm');
      fixture.detectChanges();
      expect(($('pd-confirm') as HTMLButtonElement).disabled).toBe(true);
      expect(text('pd-confirm')).toContain('Procesando');
      click('pd-confirm'); // a double click while busy sends nothing more
      const req = http.expectOne(`${PURCHASES_URL}/50/receive`);
      expect(req.request.method).toBe('POST');
      req.flush(RECEIVED);
      await refresh();
      expect(text('pd-status')).toBe('Recibida');
      expect($('pd-save')).toBeNull();
      expect($('pd-receive')).toBeNull();
      expect($('pd-add-line')).toBeNull();
      expect(all('pd-read-line')).toHaveLength(2);
      expect(all('pd-entered').map((e) => e.textContent?.trim())).toEqual(['5 kg', '2 l']);
      expect(text('pd-received')).toContain('Administrador demo');
    });

    it('a second reception (409 ALREADY_RECEIVED) closes the dialog and shows the real, received state', async () => {
      await open(DRAFT);
      click('pd-receive');
      fixture.detectChanges();
      click('pd-confirm');
      http.expectOne(`${PURCHASES_URL}/50/receive`).flush(
        { status: 409, code: 'ALREADY_RECEIVED', detail: 'La compra ya fue recibida: no se registró ningún movimiento nuevo.' }, { status: 409, statusText: 'Conflict' });
      await settle();
      http.expectOne((r) => r.url === SUPPLIERS_URL).flush(SUPPLIERS);
      http.expectOne(ITEMS_URL).flush(ARTICLES); // the unit catalog is cached: it is not asked again
      await settle();
      http.expectOne(`${PURCHASES_URL}/50`).flush(RECEIVED);
      await refresh();
      expect($('pd-confirm')).toBeNull();
      expect(text('pd-status')).toBe('Recibida');
      expect($('pd-receive')).toBeNull();
    });

    it('any other reception error keeps the dialog open with the reason, and nothing changes', async () => {
      await open(DRAFT);
      click('pd-receive');
      fixture.detectChanges();
      click('pd-confirm');
      http.expectOne(`${PURCHASES_URL}/50/receive`).flush(
        { status: 409, code: 'ITEM_INACTIVE', detail: 'El artículo "Aceite" está inactivo: no se puede recibir una compra con él.' }, { status: 409, statusText: 'Conflict' });
      await refresh();
      expect(text('pd-confirm-error')).toContain('Aceite');
      expect($('pd-confirm')).not.toBeNull();
      expect(($('pd-confirm') as HTMLButtonElement).disabled).toBe(false);
      expect(text('pd-status')).toBe('Borrador');
    });

    it('cancelling asks for confirmation and sends POST cancel; the draft becomes Cancelada and read-only', async () => {
      await open(DRAFT);
      click('pd-cancel');
      fixture.detectChanges();
      expect(text('pd-confirm-text')).toContain('no mueve el inventario');
      click('pd-confirm');
      const req = http.expectOne(`${PURCHASES_URL}/50/cancel`);
      expect(req.request.method).toBe('POST');
      req.flush({ ...DRAFT, status: 'CANCELLED', cancelledAt: '2026-12-06T16:00:00Z', cancelledBy: 'Administrador demo' });
      await refresh();
      expect(text('pd-status')).toBe('Cancelada');
      expect($('pd-receive')).toBeNull();
      expect($('pd-cancel')).toBeNull();
    });

    it('a draft whose supplier was deactivated keeps it selected and marked', async () => {
      TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
      http = TestBed.inject(HttpTestingController);
      fixture = TestBed.createComponent(PurchaseDetailPage);
      fixture.componentRef.setInput('id', '50');
      root = fixture.nativeElement;
      fixture.detectChanges();
      http.expectOne((r) => r.url === SUPPLIERS_URL).flush({ ...SUPPLIERS, content: [] });
      http.expectOne(ITEMS_URL).flush(ARTICLES);
      http.expectOne(UNITS_URL).flush(DEFAULT_UNITS);
      await settle();
      http.expectOne(`${PURCHASES_URL}/50`).flush(DRAFT);
      await settle();
      http.expectOne(`${ITEMS_URL}/10/presentations`).flush([]);
      http.expectOne(`${ITEMS_URL}/11/presentations`).flush([]);
      await refresh();
      const select = $('pd-supplier') as HTMLSelectElement;
      expect(select.value).toBe('3');
      expect(select.selectedOptions[0].textContent?.trim()).toBe('Plaza Mayorista (inactivo)');
    });
  });

  describe('a received purchase', () => {
    it('is read-only: supplier, date, document, what was bought, what entered the inventory and who received it', async () => {
      await open(RECEIVED);
      expect(text('pd-status')).toBe('Recibida');
      expect(text('pd-supplier-name')).toBe('Plaza Mayorista');
      expect($('pd-supplier')).toBeNull();
      expect($('pd-quantity')).toBeNull();
      expect($('pd-remove')).toBeNull();
      expect(all('pd-read-line')[0].textContent).toContain('5 kg');
      expect(all('pd-entered').map((e) => e.textContent?.trim())).toEqual(['5 kg', '2 l']);
      expect(text('pd-total')).toMatch(/33\.000/);
      expect(text('pd-received')).toContain('Administrador demo');
    });
  });

  it('a failed load shows the error and Reintentar loads again', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PurchaseDetailPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    http.expectOne((r) => r.url === SUPPLIERS_URL).flush({}, { status: 500, statusText: 'Error' });
    http.expectOne(ITEMS_URL).flush(ARTICLES);
    http.expectOne(UNITS_URL).flush(DEFAULT_UNITS);
    await refresh();
    expect(text('pd-load-error')).toContain('No se pudo cargar');
    click('pd-retry');
    http.expectOne((r) => r.url === SUPPLIERS_URL).flush(SUPPLIERS);
    http.expectOne(ITEMS_URL).flush(ARTICLES);
    await refresh();
    expect($('pd-load-error')).toBeNull();
    expect($('pd-supplier')).not.toBeNull();
  });
});

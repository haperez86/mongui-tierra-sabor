import { methodsWithReference } from './void-abono-dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ACCOUNTS_URL } from '../accounts/accounts.service';
import { OpenAccount } from './corrections.model';
import { CORRECTIONS_URL } from './corrections.service';
import { VoidAbonoDialog } from './void-abono-dialog';
import { WriteOffDialog } from './write-off-dialog';

const ACCOUNT: OpenAccount = {
  accountId: 5, ticketNumber: 12, tableId: 3, tableNumber: 4, waiterName: 'Laura', status: 'PAYMENT_REQUESTED', version: 9,
  total: 62000, paid: 30000,
  items: [
    { itemId: 1, commandSequence: 1, productName: 'Trucha', quantity: 1, unitPrice: 40000, subtotal: 40000, status: 'DELIVERED', restockDefault: false, stockDeducted: true },
    { itemId: 2, commandSequence: 2, productName: 'Postre', quantity: 1, unitPrice: 22000, subtotal: 22000, status: 'PENDING', restockDefault: true, stockDeducted: true },
  ],
};

describe('partial payment corrections', () => {
  let fixture: ComponentFixture<unknown>;
  let http: HttpTestingController;
  const $ = (s: string) => document.body.querySelector<HTMLElement>(s);
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  };

  async function create(dialog: Type<unknown>): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(dialog);
    fixture.componentRef.setInput('account', ACCOUNT);
    await settle();
  }

  const reason = async (testid: string, value: string) => {
    const el = $(`[data-testid="${testid}"]`) as HTMLTextAreaElement;
    el.value = value;
    el.dispatchEvent(new Event('input'));
    await settle();
  };
  const confirm = (testid: string) => $(`[data-testid="${testid}"]`) as HTMLButtonElement;

  afterEach(() => {
    fixture.destroy();
    http.verify();
  });

  it('voids the chosen partial payment with the account version and a reason', async () => {
    await create(VoidAbonoDialog);
    http.expectOne(`${ACCOUNTS_URL}/5/payments`).flush({
      payments: [
        { id: 71, at: '2026-12-06T15:00:00Z', cashier: 'Caja', amount: 30000, status: 'ACTIVE', lines: [{ methodName: 'Nequi', reference: 'NQ-77' }] },
        { id: 70, at: '2026-12-06T14:00:00Z', cashier: 'Caja', amount: 10000, status: 'VOIDED', lines: [] },
      ],
    });
    await settle();
    expect(document.body.querySelectorAll('[data-testid="void-abono-option"]')).toHaveLength(1);
    expect($('[data-testid="void-abono-list"]')?.textContent).toContain('Nequi · NQ-77');
    await reason('void-abono-reason', 'Se registró dos veces');
    expect(confirm('confirm-void-abono').disabled).toBe(true);
    ($('[data-testid="void-abono-option"]') as HTMLInputElement).click();
    await settle();
    confirm('confirm-void-abono').click();
    const req = http.expectOne(`${CORRECTIONS_URL}/payments/71/void`);
    expect(req.request.body).toEqual({ expectedVersion: 9, reason: 'Se registró dos veces' });
    req.flush({});
    await settle();
  });

  const abonos = async () => {
    http.expectOne(`${ACCOUNTS_URL}/5/payments`).flush({
      payments: [{ id: 71, at: '2026-12-06T15:00:00Z', cashier: 'Caja', amount: 30000, status: 'ACTIVE', lines: [{ methodName: 'Nequi', reference: 'NQ-77' }] }],
    });
    await settle();
  };

  it('writes off what was delivered and not paid, after listing the partial payments as final', async () => {
    await create(WriteOffDialog);
    await reason('write-off-reason', 'El cliente se fue sin pagar');
    expect(confirm('confirm-write-off').disabled).toBe(true);
    await abonos();
    expect($('[data-testid="write-off-abonos"]')?.textContent).toContain('Nequi · NQ-77');
    expect($('[data-testid="write-off-final"]')?.textContent).toContain('Es definitivo');
    expect($('app-correction-summary')?.textContent).toMatch(/10\.000/);
    await reason('write-off-reason', 'El cliente se fue sin pagar');
    confirm('confirm-write-off').click();
    const req = http.expectOne(`${CORRECTIONS_URL}/accounts/5/write-off`);
    expect(req.request.body).toEqual({ expectedVersion: 9, reason: 'El cliente se fue sin pagar' });
    req.flush({});
    await settle();
  });

  it('shows the difference when more was paid than delivered', async () => {
    await create(WriteOffDialog);
    await abonos();
    await reason('write-off-reason', 'El cliente se fue sin pagar');
    confirm('confirm-write-off').click();
    http.expectOne(`${CORRECTIONS_URL}/accounts/5/write-off`).flush(
      { code: 'PAID_EXCEEDS_DELIVERED', delivered: 40000, paid: 50000, difference: 10000 },
      { status: 409, statusText: 'Conflict' },
    );
    await settle();
    expect($('[data-testid="write-off-error"]')?.textContent).toMatch(/diferencia \$\s*10\.000/);
  });
});

describe('methodsWithReference', () => {
  it('shows the value of each line when a payment has several', () => {
    const text = methodsWithReference([
      { methodName: 'Nequi', amount: 50000, reference: 'A1' },
      { methodName: 'Nequi', amount: 60000, reference: 'B2' },
    ]);
    expect(text.replace(/\s/g, ' ')).toBe('Nequi $ 50.000 · A1 + Nequi $ 60.000 · B2');
  });
});

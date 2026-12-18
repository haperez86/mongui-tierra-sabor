import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { PaymentReceiptTicket } from './payment-receipt';
import { PaymentReceipt } from './payments.model';

const BASE: PaymentReceipt = {
  paymentId: 1, ticketNumber: 7, tableNumber: 3, total: 9000, paidAt: '2026-12-06T15:00:00Z',
  lines: [{ method: 'CASH', methodName: 'Efectivo', amount: 9000 }],
};

function render(receipt: PaymentReceipt): HTMLElement {
  const fixture = TestBed.createComponent(PaymentReceiptTicket);
  fixture.componentRef.setInput('receipt', receipt);
  fixture.componentRef.setInput('identity', { name: 'Monguí', logoUrl: null });
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('PaymentReceiptTicket options', () => {
  it('prints each product line with its options and the surcharge only when above 0', () => {
    const el = render({
      ...BASE,
      items: [{
        product: 'Cerveza', quantity: 2, unitPrice: 4500, subtotal: 9000,
        options: [{ groupName: 'Marca', name: 'Club Colombia', extraPrice: 500 }, { groupName: 'Vaso', name: 'Frío', extraPrice: 0 }],
      }],
    });
    expect(el.querySelectorAll('[data-testid="receipt-item"]')).toHaveLength(1);
    const options = Array.from(el.querySelectorAll('[data-testid="receipt-option"]')).map((o) => o.textContent?.replace(/\s+/g, ' ').trim());
    expect(options[0]).toContain('Club Colombia');
    expect(options[0]).toContain('+');
    expect(options[1]).toBe('· Frío');
  });

  it('prints no items block when the server sends none', () => {
    expect(render(BASE).querySelector('[data-testid="receipt-items"]')).toBeNull();
  });
});

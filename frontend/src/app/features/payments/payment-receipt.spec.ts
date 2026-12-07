import { TestBed } from '@angular/core/testing';
import { PaymentReceipt } from './payments.model';
import { PaymentReceiptTicket } from './payment-receipt';

const BASE: PaymentReceipt = { paymentId: 55, ticketNumber: 12, tableNumber: 4, total: 39500, paidAt: '2026-12-06T15:00:00Z', lines: [] };

function render(receipt: PaymentReceipt): HTMLElement {
  const fixture = TestBed.createComponent(PaymentReceiptTicket);
  fixture.componentRef.setInput('receipt', receipt);
  fixture.detectChanges();
  return fixture.nativeElement;
}
const text = (root: HTMLElement, id: string) => root.querySelector(`[data-testid="${id}"]`)?.textContent?.replace(/\s+/g, ' ').trim();

describe('PaymentReceiptTicket', () => {
  it('shows the applied value, the cash received and the change for a cash line', () => {
    const root = render({ ...BASE, lines: [{ method: 'CASH', methodName: 'Efectivo', amount: 39500, cashReceivedAmount: 100000, cashChange: 60500 }] });
    expect(text(root, 'receipt-line')).toContain('Valor: $ 39.500');
    expect(text(root, 'receipt-received')).toMatch(/Efectivo recibido: \$\s?100\.000/);
    expect(text(root, 'receipt-change')).toMatch(/Cambio: \$\s?60\.500/);
    expect(text(root, 'receipt-total')).toMatch(/TOTAL: \$\s?39\.500/);
  });

  it('a combined payment keeps references on the digital lines and cash received only on the cash line', () => {
    const root = render({
      ...BASE,
      total: 100000,
      lines: [
        { method: 'NEQUI', methodName: 'Nequi', amount: 30000, reference: 'NQ123456' },
        { method: 'DAVIPLATA', methodName: 'Daviplata', amount: 20000, reference: 'DV987654' },
        { method: 'CASH', methodName: 'Efectivo', amount: 50000, cashReceivedAmount: 100000, cashChange: 50000 },
      ],
    });
    expect(root.querySelectorAll('[data-testid="receipt-reference"]')).toHaveLength(2);
    expect(root.querySelectorAll('[data-testid="receipt-received"]')).toHaveLength(1);
    expect(text(root, 'receipt-change')).toMatch(/\$\s?50\.000/);
  });

  it('a historical payment with no saved cash received shows neither received nor change', () => {
    const root = render({ ...BASE, lines: [{ method: 'CASH', methodName: 'Efectivo', amount: 39500 }] });
    expect(root.querySelector('[data-testid="receipt-received"]')).toBeNull();
    expect(root.querySelector('[data-testid="receipt-change"]')).toBeNull();
  });
});

import { TestBed } from '@angular/core/testing';
import { PaymentReceipt } from './payments.model';
import { PaymentReceiptTicket, ReceiptIdentity } from './payment-receipt';

const BASE: PaymentReceipt = { paymentId: 55, ticketNumber: 12, tableNumber: 4, total: 39500, paidAt: '2026-12-06T15:00:00Z', lines: [] };

function render(receipt: PaymentReceipt): HTMLElement {
  const fixture = TestBed.createComponent(PaymentReceiptTicket);
  fixture.componentRef.setInput('receipt', receipt);
  fixture.detectChanges();
  return fixture.nativeElement;
}
const text = (root: HTMLElement, id: string) => root.querySelector(`[data-testid="${id}"]`)?.textContent?.replace(/\s+/g, ' ').trim();

describe('PaymentReceiptTicket', () => {
  it('the receipt of the payment that closes the account shows total, earlier partial payments and this one', () => {
    const root = render({ ...BASE, total: 500000, accountTotal: 640000, paidBefore: 140000, lines: [] });
    expect(text(root, 'receipt-account-total')).toMatch(/TOTAL CUENTA: \$\s?640\.000/);
    expect(text(root, 'receipt-paid-before')).toMatch(/ABONOS ANTERIORES: \$\s?140\.000/);
    expect(text(root, 'receipt-total')).toMatch(/ESTE PAGO: \$\s?500\.000/);
  });

  it('a partial payment says so and prints what is left to pay', () => {
    const root = render({ ...BASE, total: 100000, balanceAfter: 540000, accountTotal: 640000, paidBefore: 0, lines: [{ method: 'NEQUI', methodName: 'Nequi', amount: 100000 }] });
    expect(text(root, 'receipt-title')).toBe('COMPROBANTE DE ABONO');
    expect(text(root, 'receipt-total')).toMatch(/ESTE ABONO: \$\s?100\.000/);
    expect(text(root, 'receipt-account-total')).toMatch(/640\.000/);
    expect(text(root, 'receipt-balance')).toMatch(/SALDO PENDIENTE: \$\s?540\.000/);
  });

  it('the final receipt lists every partial payment, even with the same method twice', () => {
    const line = { method: 'NEQUI', methodName: 'Nequi', amount: 20000 };
    const part = { paidAt: BASE.paidAt, total: 20000, lines: [line] };
    const root = render({ ...BASE, total: 40000, lines: [line, line], payments: [{ ...part, paymentId: 1 }, { ...part, paymentId: 2 }] });
    expect(root.querySelectorAll('[data-testid="receipt-payment"]')).toHaveLength(2);
    expect(text(root, 'receipt-title')).toBe('COMPROBANTE DE PAGO');
    expect(text(root, 'receipt-total')).toMatch(/TOTAL: \$\s?40\.000/);
  });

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

  it('prints each product line with its options and the surcharge only when above 0', () => {
    const root = render({
      ...BASE,
      items: [{
        product: 'Cerveza', quantity: 2, unitPrice: 4500, subtotal: 9000,
        options: [{ groupName: 'Marca', name: 'Club Colombia', extraPrice: 500 }, { groupName: 'Vaso', name: 'Frío', extraPrice: 0 }],
      }],
    });
    expect(root.querySelectorAll('[data-testid="receipt-item"]')).toHaveLength(1);
    const options = Array.from(root.querySelectorAll('[data-testid="receipt-option"]')).map((o) => o.textContent?.replace(/\s+/g, ' ').trim());
    expect(options[0]).toContain('Club Colombia');
    expect(options[0]).toContain('+');
    expect(options[1]).toBe('· Frío');
  });

  it('prints no items block when the server sends none', () => {
    expect(render(BASE).querySelector('[data-testid="receipt-items"]')).toBeNull();
  });

  describe('establishment identity', () => {
    function renderWith(identity: ReceiptIdentity | null, preview = false): HTMLElement {
      const fixture = TestBed.createComponent(PaymentReceiptTicket);
      fixture.componentRef.setInput('receipt', { ...BASE, lines: [{ method: 'CASH', methodName: 'Efectivo', amount: 39500 }] });
      fixture.componentRef.setInput('identity', identity);
      fixture.componentRef.setInput('preview', preview);
      fixture.detectChanges();
      return fixture.nativeElement;
    }

    it('prints the configured logo, name, address, phone and footer message', () => {
      const root = renderWith({ name: 'La Cava del Sol', address: 'Calle 1 # 2-3', phone: '3001234567', footer: 'Gracias por su visita', logoUrl: 'blob:logo' });
      expect((root.querySelector('[data-testid="receipt-logo"]') as HTMLImageElement).getAttribute('src')).toBe('blob:logo');
      expect(text(root, 'receipt-brand')).toBe('LA CAVA DEL SOL');
      expect(text(root, 'receipt-address')).toBe('Calle 1 # 2-3');
      expect(text(root, 'receipt-phone')).toBe('Tel. 3001234567');
      expect(text(root, 'receipt-footer')).toBe('Gracias por su visita');
    });

    it('leaves out what is not configured: no logo, address, phone or footer', () => {
      const root = renderWith({ name: 'La Cava', logoUrl: null });
      for (const id of ['receipt-logo', 'receipt-address', 'receipt-phone', 'receipt-footer']) expect(root.querySelector(`[data-testid="${id}"]`), id).toBeNull();
      expect(text(root, 'receipt-brand')).toBe('LA CAVA');
    });

    it('without a configuration it keeps the current Monguí name', () => {
      const root = renderWith(null);
      expect(text(root, 'receipt-brand')).toBe('MONGUÍ TIERRA Y SABOR');
    });

    it('is hidden from assistive tech unless it is the on-screen preview', () => {
      expect(renderWith({ name: 'A', logoUrl: null }).getAttribute('aria-hidden')).toBe('true');
      expect(renderWith({ name: 'A', logoUrl: null }, true).getAttribute('aria-hidden')).toBeNull();
    });

    it('keeps the totals and lines untouched by the identity', () => {
      const root = renderWith({ name: 'A', footer: 'Gracias', logoUrl: null });
      expect(text(root, 'receipt-total')).toMatch(/TOTAL: \$\s?39\.500/);
      expect(text(root, 'receipt-line')).toContain('Valor: $ 39.500');
    });
  });
});

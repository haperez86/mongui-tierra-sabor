import { Component, input } from '@angular/core';
import { formatCop } from '../accounts/accounts.model';
import { PaymentReceipt } from './payments.model';

const WHEN = new Intl.DateTimeFormat('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Bogota' });

/**
 * Payment receipt laid out for an 80 mm thermal printer, built only from the saved payment (method, value and the
 * reference of each line). Like the kitchen ticket it is hidden on screen and shown, alone, when printing.
 * It carries no tax or establishment data: the system does not store any.
 */
@Component({
  selector: 'app-payment-receipt',
  host: { 'aria-hidden': 'true' },
  templateUrl: './payment-receipt.html',
  styleUrl: './payment-receipt.scss',
})
export class PaymentReceiptTicket {
  readonly receipt = input.required<PaymentReceipt>();
  protected readonly money = formatCop;
  protected when(iso: string): string {
    return WHEN.format(new Date(iso));
  }
}

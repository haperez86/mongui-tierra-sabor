import { Component, OnInit, computed, inject, input } from '@angular/core';
import { formatCop } from '../accounts/accounts.model';
import { RestaurantIdentity } from '../restaurant/restaurant-identity';
import { PaymentReceipt } from './payments.model';

/** What the header and footer of the receipt show. The settings page passes the draft to preview it. */
export interface ReceiptIdentity {
  readonly name: string;
  readonly address?: string;
  readonly phone?: string;
  readonly footer?: string;
  readonly logoUrl: string | null;
}

const WHEN = new Intl.DateTimeFormat('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Bogota' });

/**
 * Payment receipt laid out for an 80 mm thermal printer, built only from the saved payment (method, value and the
 * reference of each line). Like the kitchen ticket it is hidden on screen and shown, alone, when printing.
 * The header (logo, name, address, phone) and the footer message come from the restaurant profile; it carries no tax
 * data: the system does not store any. With `preview` it is also shown on screen (the settings page).
 */
@Component({
  selector: 'app-payment-receipt',
  host: { '[attr.aria-hidden]': "preview() ? null : 'true'", '[class.preview]': 'preview()' },
  templateUrl: './payment-receipt.html',
  styleUrl: './payment-receipt.scss',
})
export class PaymentReceiptTicket implements OnInit {
  readonly #restaurant = inject(RestaurantIdentity);
  readonly receipt = input.required<PaymentReceipt>();
  readonly preview = input(false);
  /** Overrides the saved identity (preview of unsaved changes). */
  readonly identity = input<ReceiptIdentity | null>(null);
  protected readonly shown = computed<ReceiptIdentity>(() => {
    const own = this.identity();
    if (own) return own;
    const saved = this.#restaurant.identity();
    return { name: saved.name, address: saved.address, phone: saved.phone, footer: saved.receiptFooter, logoUrl: this.#restaurant.logoUrl() };
  });
  ngOnInit(): void {
    if (!this.identity()) this.#restaurant.ensureLoaded();
  }

  protected readonly money = formatCop;
  protected when(iso: string): string {
    return WHEN.format(new Date(iso));
  }
}

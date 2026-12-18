import { httpResource } from '@angular/common/http';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { DESKTOP_QUERY } from '../../core/layout/breakpoints';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { Dialog } from '../../shared/dialog/dialog';
import { Product } from '../menu/menu.model';
import { PRODUCTS_URL } from '../menu/menu.service';
import { MAX_NOTE_LENGTH, SendResult, formatCop } from './accounts.model';
import { AccountsService } from './accounts.service';
import { CartService } from './cart';

export const OFFLINE_MESSAGE = 'Sin conexión: no se pueden enviar comandas. Tu pedido se guarda en este dispositivo.';
export const SEND_FAILED_MESSAGE = 'No se pudo enviar la comanda. Tu pedido sigue aquí: reintenta y no se duplicará.';

interface MenuGroup {
  readonly name: string;
  readonly products: readonly Product[];
}

/**
 * Cart and send of a command (E5-1, E5-3). The order stays on the device until the server accepts it (FA-03); a
 * retry reuses the same `Idempotency-Key`; with no connection nothing is sent (FA-04).
 */
@Component({
  selector: 'app-order-dialog',
  imports: [Dialog],
  templateUrl: './order-dialog.html',
  styleUrl: './order-dialog.scss',
})
export class OrderDialog {
  readonly accountId = input.required<number>();
  readonly tableNumber = input.required<number>();
  readonly sent = output<SendResult>();
  readonly closed = output<void>();

  readonly #accounts = inject(AccountsService);
  readonly #carts = inject(CartService);
  readonly #toast = inject(ToastService);

  protected readonly products = httpResource<Product[]>(() => PRODUCTS_URL);
  protected readonly cart = computed(() => this.#carts.forAccount(this.accountId()));
  protected readonly groups = computed<MenuGroup[]>(() => {
    const byCategory = new Map<string, Product[]>();
    for (const product of this.products.hasValue() ? this.products.value() : []) {
      byCategory.set(product.categoryName, [...(byCategory.get(product.categoryName) ?? []), product]);
    }
    return [...byCategory].map(([name, products]) => ({ name, products }));
  });
  /** Category filter chips: `null` shows every category. */
  protected readonly category = signal<string | null>(null);
  protected readonly visibleGroups = computed(() => {
    const selected = this.category();
    return selected === null ? this.groups() : this.groups().filter((g) => g.name === selected);
  });
  protected readonly online = signal(typeof navigator === 'undefined' ? true : navigator.onLine);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  /** From the desktop breakpoint the order sits beside the menu and is always open; below it, it folds into a sticky summary. */
  protected readonly wide = signal(typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(DESKTOP_QUERY).matches);
  protected readonly cartOpen = signal(false);
  protected readonly cartVisible = computed(() => this.wide() || this.cartOpen());
  protected readonly maxNote = MAX_NOTE_LENGTH;
  protected readonly offlineMessage = OFFLINE_MESSAGE;
  protected readonly money = formatCop;
  protected readonly canSend = computed(
    () => !this.cart().isEmpty() && !this.cart().hasInvalidNote() && this.online() && !this.busy(),
  );

  constructor() {
    const on = () => this.online.set(true);
    const off = () => this.online.set(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    const query = typeof window.matchMedia === 'function' ? window.matchMedia(DESKTOP_QUERY) : null;
    const onWidth = (event: MediaQueryListEvent) => this.wide.set(event.matches);
    query?.addEventListener('change', onWidth);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      query?.removeEventListener('change', onWidth);
    });
  }

  /** Portions of `productId` already in the order, shown on its card. */
  protected inCart(productId: number): number {
    return this.cart()
      .lines()
      .filter((l) => l.productId === productId)
      .reduce((sum, l) => sum + l.quantity, 0);
  }

  protected noteOf(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected async send(): Promise<void> {
    if (!this.canSend()) {
      return;
    }
    const cart = this.cart();
    this.busy.set(true);
    this.error.set('');
    try {
      const result = await this.#accounts.send(this.accountId(), cart.key(), cart.body());
      cart.clear();
      this.#toast.success(
        result.replayed ? `La comanda ${result.command.sequence} ya estaba enviada.` : `Comanda ${result.command.sequence} enviada a cocina.`,
      );
      this.sent.emit(result);
    } catch (e) {
      // The cart and its key stay: the server did not consume the key, and a retry cannot duplicate the command.
      this.error.set(e instanceof HttpErrorResponse && e.status === 0 ? SEND_FAILED_MESSAGE : problemMessage(e, SEND_FAILED_MESSAGE));
    } finally {
      this.busy.set(false);
    }
  }
}

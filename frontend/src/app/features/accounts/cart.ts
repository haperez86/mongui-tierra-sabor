import { Service, computed, signal } from '@angular/core';
import { Product, ProductKind } from '../menu/menu.model';
import { CommandLine, MAX_NOTE_LENGTH } from './accounts.model';

export interface CartLine {
  /** Local id of the line (the same product may appear twice with different notes). */
  readonly lid: number;
  readonly productId: number;
  readonly name: string;
  readonly unitPrice: number;
  readonly kind: ProductKind;
  readonly quantity: number;
  readonly note: string;
}

interface StoredCart {
  readonly lines: readonly CartLine[];
  readonly key: string;
}

const STORAGE_PREFIX = 'mongui.cart.';

/** A new `Idempotency-Key`. `crypto.randomUUID` only exists in secure contexts; the fallback keeps the same shape. */
export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The cart of one account, kept on the device (FA-03) so a reload or a lost connection does not lose the order.
 * The `Idempotency-Key` belongs to the current content: retrying a failed send reuses it (so nothing is sent twice),
 * and any edit changes it (the server rejects the same key with a different body).
 */
export class Cart {
  readonly #lines = signal<readonly CartLine[]>([]);
  readonly #key = signal(newIdempotencyKey());
  #nextLid = 1;

  readonly lines = this.#lines.asReadonly();
  readonly key = this.#key.asReadonly();
  readonly count = computed(() => this.#lines().reduce((sum, l) => sum + l.quantity, 0));
  readonly total = computed(() => this.#lines().reduce((sum, l) => sum + l.quantity * l.unitPrice, 0));
  readonly isEmpty = computed(() => this.#lines().length === 0);
  /** Lines in the shape of `POST /accounts/{id}/commands`; an empty note is left out. */
  readonly body = computed<CommandLine[]>(() =>
    this.#lines().map((l) => {
      const note = l.note.trim();
      return note ? { productId: l.productId, quantity: l.quantity, note } : { productId: l.productId, quantity: l.quantity };
    }),
  );
  readonly hasInvalidNote = computed(() => this.#lines().some((l) => l.note.trim().length > MAX_NOTE_LENGTH));

  constructor(private readonly accountId: number) {
    const stored = readStored(accountId);
    if (stored) {
      this.#lines.set(stored.lines);
      this.#key.set(stored.key);
      this.#nextLid = Math.max(0, ...stored.lines.map((l) => l.lid)) + 1;
    }
  }

  /** Adds one portion; a product already in the cart without a note just gets one more. */
  add(product: Pick<Product, 'id' | 'name' | 'kind'> & { price?: number }): void {
    this.#change((lines) => {
      const same = lines.find((l) => l.productId === product.id && l.note === '');
      if (same) {
        return lines.map((l) => (l === same ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...lines,
        { lid: this.#nextLid++, productId: product.id, name: product.name, unitPrice: product.price ?? 0, kind: product.kind, quantity: 1, note: '' },
      ];
    });
  }

  /** Sets the quantity of a line; below 1 the line is removed. */
  setQuantity(lid: number, quantity: number): void {
    if (quantity < 1) {
      this.remove(lid);
      return;
    }
    this.#change((lines) => lines.map((l) => (l.lid === lid ? { ...l, quantity: Math.floor(quantity) } : l)));
  }

  setNote(lid: number, note: string): void {
    this.#change((lines) => lines.map((l) => (l.lid === lid ? { ...l, note } : l)));
  }

  remove(lid: number): void {
    this.#change((lines) => lines.filter((l) => l.lid !== lid));
  }

  /** After a successful send (201 or the 200 replay): the order is on the server, the cart starts over. */
  clear(): void {
    this.#lines.set([]);
    this.#key.set(newIdempotencyKey());
    this.#persist();
  }

  #change(update: (lines: readonly CartLine[]) => readonly CartLine[]): void {
    this.#lines.update(update);
    this.#key.set(newIdempotencyKey());
    this.#persist();
  }

  #persist(): void {
    try {
      if (this.#lines().length === 0) {
        localStorage.removeItem(STORAGE_PREFIX + this.accountId);
      } else {
        const stored: StoredCart = { lines: this.#lines(), key: this.#key() };
        localStorage.setItem(STORAGE_PREFIX + this.accountId, JSON.stringify(stored));
      }
    } catch {
      // No storage (private mode): the cart lives in memory for this visit.
    }
  }
}

function readStored(accountId: number): StoredCart | null {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + accountId);
    const parsed = raw ? (JSON.parse(raw) as Partial<StoredCart>) : null;
    if (!parsed || !Array.isArray(parsed.lines) || typeof parsed.key !== 'string') {
      return null;
    }
    const valid = parsed.lines.every(
      (l) => typeof l?.lid === 'number' && typeof l.productId === 'number' && typeof l.quantity === 'number' && l.quantity >= 1 && typeof l.note === 'string',
    );
    return valid && parsed.lines.length > 0 ? { lines: parsed.lines, key: parsed.key } : null;
  } catch {
    return null;
  }
}

/** One cart per account for the whole visit. */
@Service()
export class CartService {
  readonly #carts = new Map<number, Cart>();

  forAccount(accountId: number): Cart {
    let cart = this.#carts.get(accountId);
    if (!cart) {
      cart = new Cart(accountId);
      this.#carts.set(accountId, cart);
    }
    return cart;
  }
}

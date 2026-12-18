import { Service, Signal, WritableSignal, computed, signal } from '@angular/core';
import { Product, ProductKind } from '../menu/menu.model';
import { ChosenOption, unitPriceWith } from '../../shared/options/option-sheet/option-selection';
import { CommandLine, MAX_NOTE_LENGTH } from './accounts.model';

export interface CartLine {
  /** Local id of the line (the same product may appear twice with different notes). */
  readonly lid: number;
  readonly productId: number;
  readonly name: string;
  /** Price of one portion including the surcharge of the chosen options. */
  readonly unitPrice: number;
  /** Price without options (absent in carts stored before options existed: then it is derived from unitPrice). */
  readonly basePrice?: number;
  /** Chosen options (absent in carts stored before options existed). */
  readonly options?: readonly ChosenOption[];
  readonly kind: ProductKind;
  readonly quantity: number;
  readonly note: string;
}

interface StoredCart {
  readonly lines: readonly CartLine[];
  readonly key: string;
}

const STORAGE_PREFIX = 'mongui.cart.';

/** What the waiter picked in the options sheet. */
export interface LineChoice {
  readonly options?: readonly ChosenOption[];
  readonly quantity?: number;
  readonly note?: string;
}

/** Sorted option ids of a line. */
export function optionIdsOf(line: { readonly options?: readonly { readonly id: number }[] }): number[] {
  return (line.options ?? []).map((o) => o.id).sort((a, b) => a - b);
}

/** Same product, same chosen options and same note: those lines merge their quantities. */
function sameLine(line: CartLine, productId: number, optionIds: readonly number[], note: string): boolean {
  const ids = optionIdsOf(line);
  return line.productId === productId && line.note === note && ids.length === optionIds.length && ids.every((id, i) => id === optionIds[i]);
}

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
  // Created in the constructor with the stored values already in them: a `Cart` can be built inside a `computed`
  // (CartService.forAccount from a component), where writing to a signal (NG0600) is not allowed.
  readonly #lines: WritableSignal<readonly CartLine[]>;
  readonly #key: WritableSignal<string>;
  #nextLid: number;

  readonly lines: Signal<readonly CartLine[]>;
  readonly key: Signal<string>;
  readonly count = computed(() => this.#lines().reduce((sum, l) => sum + l.quantity, 0));
  readonly total = computed(() => this.#lines().reduce((sum, l) => sum + l.quantity * l.unitPrice, 0));
  readonly isEmpty = computed(() => this.#lines().length === 0);
  /** Lines in the shape of `POST /accounts/{id}/commands`; an empty note is left out. */
  readonly body = computed<CommandLine[]>(() =>
    this.#lines().map((l) => {
      const note = l.note.trim();
      const optionIds = optionIdsOf(l);
      return {
        productId: l.productId,
        quantity: l.quantity,
        ...(note ? { note } : {}),
        ...(optionIds.length > 0 ? { optionIds } : {}),
      };
    }),
  );
  readonly hasInvalidNote = computed(() => this.#lines().some((l) => l.note.trim().length > MAX_NOTE_LENGTH));

  constructor(private readonly accountId: number) {
    const stored = readStored(accountId);
    this.#lines = signal<readonly CartLine[]>(stored?.lines ?? []);
    this.#key = signal(stored?.key ?? newIdempotencyKey());
    this.#nextLid = Math.max(0, ...(stored?.lines ?? []).map((l) => l.lid)) + 1;
    this.lines = this.#lines.asReadonly();
    this.key = this.#key.asReadonly();
  }

  /**
   * Adds portions of a product. A line with the same product, options and note just gets more portions; the same
   * product with other options is a separate line.
   */
  add(product: Pick<Product, 'id' | 'name' | 'kind'> & { price?: number }, choice: LineChoice = {}): void {
    const options = choice.options ?? [];
    const quantity = Math.max(1, Math.floor(choice.quantity ?? 1));
    const note = choice.note ?? '';
    const optionIds = optionIdsOf({ options });
    const base = product.price ?? 0;
    this.#change((lines) => {
      const same = lines.find((l) => sameLine(l, product.id, optionIds, note));
      if (same) {
        return lines.map((l) => (l === same ? { ...l, quantity: l.quantity + quantity } : l));
      }
      return [
        ...lines,
        {
          lid: this.#nextLid++,
          productId: product.id,
          name: product.name,
          unitPrice: unitPriceWith(base, options),
          basePrice: base,
          options,
          kind: product.kind,
          quantity,
          note,
        },
      ];
    });
  }

  /** Changes the options (and optionally quantity and note) of a line; it merges into an identical line if there is one. */
  edit(lid: number, choice: LineChoice): void {
    this.#change((lines) => {
      const line = lines.find((l) => l.lid === lid);
      if (!line) {
        return lines;
      }
      const options = choice.options ?? line.options ?? [];
      const base = line.basePrice ?? line.unitPrice - (line.options ?? []).reduce((sum, o) => sum + o.extraPrice, 0);
      const updated: CartLine = {
        ...line,
        options,
        basePrice: base,
        unitPrice: unitPriceWith(base, options),
        quantity: Math.max(1, Math.floor(choice.quantity ?? line.quantity)),
        note: choice.note ?? line.note,
      };
      const twin = lines.find((l) => l.lid !== lid && sameLine(l, updated.productId, optionIdsOf(updated), updated.note));
      if (twin) {
        return lines.filter((l) => l.lid !== lid).map((l) => (l === twin ? { ...l, quantity: l.quantity + updated.quantity } : l));
      }
      return lines.map((l) => (l.lid === lid ? updated : l));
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
      (l) => typeof l?.lid === 'number' && typeof l.productId === 'number' && typeof l.quantity === 'number' && l.quantity >= 1 && typeof l.note === 'string' &&
        (l.options === undefined || Array.isArray(l.options)),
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

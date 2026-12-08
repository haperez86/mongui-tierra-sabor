import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Cart, CartService, newIdempotencyKey } from './cart';

const SOPA = { id: 10, name: 'Sopa', kind: 'DISH' as const, price: 4000 };
const JUGO = { id: 11, name: 'Jugo', kind: 'DIRECT' as const, price: 3000 };

describe('Cart', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('adds portions, merging a product that has no note, and totals the order', () => {
    const cart = new Cart(1);
    cart.add(SOPA);
    cart.add(SOPA);
    cart.add(JUGO);
    expect(cart.lines().map((l) => [l.name, l.quantity])).toEqual([['Sopa', 2], ['Jugo', 1]]);
    expect(cart.count()).toBe(3);
    expect(cart.total()).toBe(11_000);
  });

  it('keeps a product with a note as its own line', () => {
    const cart = new Cart(1);
    cart.add(SOPA);
    cart.setNote(cart.lines()[0].lid, 'sin sal');
    cart.add(SOPA);
    expect(cart.lines()).toHaveLength(2);
    expect(cart.body()).toEqual([
      { productId: 10, quantity: 1, note: 'sin sal' },
      { productId: 10, quantity: 1 },
    ]);
  });

  it('removes a line when its quantity goes below 1 and leaves blank notes out of the body', () => {
    const cart = new Cart(1);
    cart.add(SOPA);
    cart.add(JUGO);
    cart.setNote(cart.lines()[1].lid, '   ');
    cart.setQuantity(cart.lines()[0].lid, 0);
    expect(cart.lines().map((l) => l.name)).toEqual(['Jugo']);
    expect(cart.body()).toEqual([{ productId: 11, quantity: 1 }]);
  });

  it('flags a note longer than 140 characters', () => {
    const cart = new Cart(1);
    cart.add(SOPA);
    cart.setNote(cart.lines()[0].lid, 'x'.repeat(140));
    expect(cart.hasInvalidNote()).toBe(false);
    cart.setNote(cart.lines()[0].lid, 'x'.repeat(141));
    expect(cart.hasInvalidNote()).toBe(true);
  });

  it('changes the Idempotency-Key with every edit and keeps it while nothing changes (a retry reuses it)', () => {
    const cart = new Cart(1);
    cart.add(SOPA);
    const afterAdd = cart.key();
    expect(cart.key()).toBe(afterAdd);
    cart.setQuantity(cart.lines()[0].lid, 3);
    expect(cart.key()).not.toBe(afterAdd);
  });

  it('survives a reload: lines and key come back from the device', () => {
    const cart = new Cart(7);
    cart.add(SOPA);
    cart.setNote(cart.lines()[0].lid, 'sin sal');
    const again = new Cart(7);
    expect(again.lines()).toEqual(cart.lines());
    expect(again.key()).toBe(cart.key());
    again.add(JUGO);
    expect(again.lines().map((l) => l.lid)).toEqual([1, 2]);
  });

  it('keeps one cart per account', () => {
    new Cart(1).add(SOPA);
    expect(new Cart(2).isEmpty()).toBe(true);
    expect(new Cart(1).isEmpty()).toBe(false);
  });

  it('clear empties the cart, forgets the stored copy and starts a new key', () => {
    const cart = new Cart(1);
    cart.add(SOPA);
    const key = cart.key();
    cart.clear();
    expect(cart.isEmpty()).toBe(true);
    expect(cart.key()).not.toBe(key);
    expect(localStorage.getItem('mongui.cart.1')).toBeNull();
  });

  it('restores a stored cart even when the Cart is first built inside a computed (no NG0600)', () => {
    const first = new Cart(7);
    first.add(SOPA);
    const key = first.key();
    TestBed.runInInjectionContext(() => {
      const service = TestBed.inject(CartService);
      const restored = computed(() => service.forAccount(7));
      expect(() => restored()).not.toThrow();
      expect(restored().lines().map((l) => [l.name, l.quantity])).toEqual([['Sopa', 1]]);
      expect(restored().key()).toBe(key);
      restored().add(JUGO);
      expect(restored().lines().map((l) => l.lid)).toEqual([1, 2]);
    });
  });

  it('ignores a damaged stored cart', () => {
    localStorage.setItem('mongui.cart.1', '{"lines":[{"lid":"x"}],"key":1}');
    expect(new Cart(1).isEmpty()).toBe(true);
    localStorage.setItem('mongui.cart.2', 'not json');
    expect(new Cart(2).isEmpty()).toBe(true);
  });

  it('CartService gives the same cart to the same account', () => {
    const service = TestBed.inject(CartService);
    expect(service.forAccount(5)).toBe(service.forAccount(5));
    expect(service.forAccount(5)).not.toBe(service.forAccount(6));
  });

  it('generates distinct keys', () => {
    expect(newIdempotencyKey()).not.toBe(newIdempotencyKey());
  });
});

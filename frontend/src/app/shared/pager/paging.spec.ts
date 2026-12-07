import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { createPaging } from './paging';

describe('createPaging', () => {
  const run = <T>(fn: () => T): T => TestBed.runInInjectionContext(fn);

  it('slices by page and size, with the total of the whole list', () => {
    const list = signal(Array.from({ length: 45 }, (_, i) => i + 1));
    const p = run(() => createPaging(list));
    expect(p.total()).toBe(45);
    expect(p.slice()).toHaveLength(20);
    p.setPage(2);
    expect(p.slice()).toEqual([41, 42, 43, 44, 45]);
    p.setSize(10);
    expect(p.page()).toBe(0); // changing the size starts again
    expect(p.slice()).toHaveLength(10);
  });

  it('goes back to page 1 when the filters change, but keeps the page when only the data reloads', () => {
    const list = signal(Array.from({ length: 100 }, (_, i) => i));
    const filter = signal('a');
    const p = run(() => createPaging(list, filter));
    p.setPage(3);
    expect(p.page()).toBe(3);
    list.set(Array.from({ length: 100 }, (_, i) => i)); // reload
    expect(p.page()).toBe(3);
    filter.set('b');
    expect(p.page()).toBe(0);
  });

  it('clamps the page when the list shrinks', () => {
    const list = signal(Array.from({ length: 100 }, (_, i) => i));
    const p = run(() => createPaging(list));
    p.setPage(4);
    list.set([1, 2, 3]);
    expect(p.page()).toBe(0);
    expect(p.slice()).toEqual([1, 2, 3]);
  });
});

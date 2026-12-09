import { Signal, computed, linkedSignal, signal } from '@angular/core';

export const PAGE_SIZES = [10, 20, 50] as const;
export const DEFAULT_PAGE_SIZE = 20;

/**
 * Client-side paging of a list the server already returns whole (and small). `resetKey` is the filters: when it
 * changes the view goes back to page 1; while only the data changes (a reload) the current page is kept and clamped.
 * Lists the server pages itself do not use this: they pass their own page to `app-pager`.
 */
export function createPaging<T>(source: () => readonly T[], resetKey: () => unknown = () => null) {
  const size = signal<number>(DEFAULT_PAGE_SIZE);
  const requested = linkedSignal<unknown, number>({ source: resetKey, computation: () => 0 });
  const total = computed(() => source().length);
  const lastPage = computed(() => Math.max(0, Math.ceil(total() / size()) - 1));
  const page: Signal<number> = computed(() => Math.min(requested(), lastPage()));
  const slice = computed(() => source().slice(page() * size(), page() * size() + size()));
  return {
    page,
    size,
    total,
    slice,
    setPage: (p: number) => requested.set(Math.max(0, p)),
    setSize: (s: number) => {
      size.set(s);
      requested.set(0);
    },
  };
}

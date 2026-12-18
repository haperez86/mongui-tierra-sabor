import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { OrderBoard } from './order-board';
import { BoardTicket } from './order-board.model';
import { CLOSED_STATUSES } from './status-meta';

const NOW = Date.parse('2026-12-05T18:00:00Z');
const sentAt = new Date(NOW - 12 * 60_000).toISOString();
const TICKETS: BoardTicket[] = [
  {
    id: 1, sequence: 3, table: 7, sentAt,
    items: [
      { id: 1, product: 'A', quantity: 2, note: 'sin sal', status: 'PENDING' },
      { id: 2, product: 'B', quantity: 1, note: null, status: 'PENDING' },
      { id: 3, product: 'C', quantity: 1, note: null, status: 'DELIVERED' },
      { id: 4, product: 'D', quantity: 1, note: null, status: 'CANCELLED' },
    ],
  },
];

@Component({
  imports: [OrderBoard],
  template: `<app-order-board [tickets]="tickets" [nowMs]="now" [closedStatuses]="closed" [loading]="loading()" [allowAdvance]="true" [allowRevert]="revert"
    (advance)="advanced.push($event.id)" (revert)="reverted.push($event.id)" />`,
})
class Host {
  tickets: readonly BoardTicket[] = TICKETS;
  now = NOW;
  closed = CLOSED_STATUSES;
  revert = false;
  loading = signal(false);
  advanced: number[] = [];
  reverted: number[] = [];
}

describe('OrderBoard', () => {
  function create(setup: (h: Host) => void = () => undefined) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(Host);
    setup(fixture.componentInstance);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    return { fixture, root, $: (s: string) => root.querySelector<HTMLElement>(s), $$: (s: string) => [...root.querySelectorAll<HTMLElement>(s)] };
  }

  it('counts the dishes per tab and hides delivered and cancelled until asked', () => {
    const { $, $$ } = create();
    expect($$('[role="tab"]').map((t) => t.dataset['testid'])).toEqual(['tab-PENDING', 'tab-IN_PREPARATION', 'tab-READY']);
    expect(['PENDING', 'IN_PREPARATION', 'READY'].map((s) => $(`[data-testid="count-${s}"]`)?.textContent?.trim())).toEqual(['2', '0', '0']);
    expect($('[data-testid="toggle-closed"]')?.textContent).toContain('(2)');
  });

  it('the toggle adds the delivered and cancelled columns with their counts and text', () => {
    const { fixture, $, $$ } = create();
    $('[data-testid="toggle-closed"]')?.click();
    fixture.detectChanges();
    expect($$('[role="tab"]')).toHaveLength(5);
    expect($('[data-testid="count-DELIVERED"]')?.textContent?.trim()).toBe('1');
    expect($('[data-testid="column-CANCELLED"]')?.textContent).toContain('Cancelado');
    expect($('[data-testid="toggle-closed"]')?.textContent).toContain('Ocultar');
  });

  it('shows the highlighted note, the big table and a late label with text (not only color)', () => {
    const { $ } = create();
    expect($('[data-testid="ticket-note"]')?.textContent).toContain('OBS: sin sal');
    expect($('.table-num')?.textContent).toBe('7');
    expect($('[data-testid="ticket"]')?.dataset['age']).toBe('warn');
    expect($('[data-testid="ticket-late"]')?.textContent).toContain('Demorado');
  });

  it('shows the chosen options highlighted under the product, apart from the note; surcharge only with prices and > 0', () => {
    const opts = [{ groupName: 'Tipo', name: 'Ranchera', extraPrice: 1000 }, { groupName: 'Salsa', name: 'Rosada', extraPrice: 0 }];
    const withPrice = create((h) => {
      h.tickets = [{ ...TICKETS[0], items: [{ id: 1, product: 'Arepa', quantity: 1, note: 'sin sal', options: opts, status: 'PENDING', priceText: '$ 9.000' }] }];
    });
    const chips = withPrice.$$('[data-testid="ticket-option"]');
    expect(chips.map((c) => c.querySelector('b')?.textContent)).toEqual(['Ranchera', 'Rosada']);
    expect(withPrice.$$('[data-testid="ticket-option-extra"]')).toHaveLength(1);
    expect(withPrice.$('[data-testid="ticket-option-extra"]')?.textContent).toMatch(/\+ .*1\.000/);
    expect(withPrice.$('[data-testid="ticket-note"]')?.textContent).toContain('OBS: sin sal');

  });

  it('hides the surcharge where prices are not allowed (kitchen)', () => {
    const opts = [{ groupName: 'Tipo', name: 'Ranchera', extraPrice: 1000 }, { groupName: 'Salsa', name: 'Rosada', extraPrice: 0 }];
    const kitchen = create((h) => {
      h.tickets = [{ ...TICKETS[0], items: [{ id: 1, product: 'Arepa', quantity: 1, note: null, options: opts, status: 'PENDING' }] }];
    });
    expect(kitchen.$$('[data-testid="ticket-option"]')).toHaveLength(2);
    expect(kitchen.$('[data-testid="ticket-option-extra"]')).toBeNull();
  });

  it('renders no options block when the dish has none', () => {
    expect(create().$('[data-testid="ticket-options"]')).toBeNull();
  });

  it('emits advance with the dish and offers the return button only when allowed', () => {
    const { fixture, $, $$ } = create();
    const host = fixture.componentInstance;
    expect($('[data-testid="revert"]')).toBeNull();
    ($$('[data-testid="advance"]')[1] as HTMLButtonElement).click();
    expect(host.advanced).toEqual([2]);
  });

  it('shows the return action (small, separate) for a dish that has a previous state', () => {
    const { fixture, $ } = create((h) => {
      h.revert = true;
      h.tickets = [{ ...TICKETS[0], items: [{ id: 9, product: 'Z', quantity: 1, note: null, status: 'IN_PREPARATION' }] }];
    });
    expect($('[data-testid="revert"]')?.textContent).toContain('Devolver al estado anterior');
    $('[data-testid="revert"]')?.click();
    expect(fixture.componentInstance.reverted).toEqual([9]);
  });

  it('shows a loading message while there is nothing yet', () => {
    const { $ } = create((h) => {
      h.tickets = [];
      h.loading.set(true);
    });
    expect($('[data-testid="board-loading"]')?.textContent).toContain('Cargando');
  });

  it('shows a per-column empty message', () => {
    const { $ } = create();
    expect($('[data-testid="column-READY"] [data-testid="column-empty"]')?.textContent).toContain('Listo');
  });
});

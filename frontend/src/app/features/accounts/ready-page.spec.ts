import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { ReadyItem } from '../../core/alerts/alerts.model';
import { AlertsService } from '../../core/alerts/alerts.service';
import { ITEMS_URL } from './accounts.service';
import { ReadyPage } from './ready-page';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const ITEM: ReadyItem = {
  itemId: 22, commandId: 7, accountId: 1041, table: 4, product: 'Papas fritas', quantity: 1, note: 'sin sal',
  readyAt: '2026-12-02T18:09:40Z', notificationId: 77, notificationStatus: 'RECEIVED',
};

describe('ReadyPage', () => {
  const ready = signal<readonly ReadyItem[]>([]);
  const connection = signal<'online' | 'connecting' | 'offline'>('online');
  const refresh = vi.fn(() => Promise.resolve());
  let root: HTMLElement;
  let http: HttpTestingController;

  async function create(): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: AlertsService, useValue: { ready, connection, refresh } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ReadyPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
  }
  const $ = (s: string) => root.querySelector<HTMLElement>(s);

  beforeEach(() => { ready.set([]); connection.set('online'); vi.clearAllMocks(); });

  it('refreshes on entry and says when nothing is ready', async () => {
    await create();
    expect(refresh).toHaveBeenCalled();
    expect($('[data-testid="ready-empty"]')).not.toBeNull();
  });

  it('lists ready dishes with table, quantity, note and account link; direct-sale dishes too', async () => {
    ready.set([ITEM, { ...ITEM, itemId: 23, notificationId: null, notificationStatus: null, note: null }]);
    await create();
    const rows = root.querySelectorAll('[data-testid="ready-item"]');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Mesa 4');
    expect(rows[0].textContent).toContain('Papas fritas ×1');
    expect(rows[0].textContent).toContain('Observación: sin sal');
    expect(rows[1].textContent).not.toContain('Observación');
    expect(rows[0].querySelector('a')?.getAttribute('href')).toBe('/cuentas/1041');
  });

  it('"Entregado" patches READY → DELIVERED and refreshes', async () => {
    ready.set([ITEM]);
    await create();
    refresh.mockClear();
    $('[data-testid="deliver"]')?.click();
    const req = http.expectOne(`${ITEMS_URL}/22/status`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ from: 'READY', to: 'DELIVERED' });
    req.flush({ id: 22, status: 'DELIVERED' });
    await settle();
    expect(refresh).toHaveBeenCalled();
  });

  it('shows the server message when the delivery is refused', async () => {
    ready.set([ITEM]);
    await create();
    $('[data-testid="deliver"]')?.click();
    http.expectOne(`${ITEMS_URL}/22/status`).flush({ detail: 'Solo el mesero responsable puede entregar.', code: 'NOT_RESPONSIBLE' }, { status: 403, statusText: 'Forbidden' });
    await settle();
    expect($('[data-testid="ready-error"]')?.textContent).toContain('Solo el mesero responsable');
  });

  it('shows the connection state', async () => {
    connection.set('offline');
    await create();
    expect($('[data-testid="connection"]')?.textContent).toContain('Sin conexión');
  });
});

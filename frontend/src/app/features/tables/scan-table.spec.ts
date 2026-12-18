import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { ToastService } from '../../core/notifications/toast.service';
import { ACCOUNTS_URL } from '../accounts/accounts.service';
import { EXISTING_ACCOUNT_MESSAGE, INVALID_QR_MESSAGE, ScanTable } from './scan-table';
import { Resolved } from './tables.model';
import { TABLES_URL } from './tables.service';

const QR = 'MONGUI:MESA:2:abcdefghijklmnopqrstuv';
const RESOLVED: Resolved = {
  table: { id: 2, number: 2, capacity: 4, active: true, status: 'FREE' },
  pass: { token: 't', expiresAt: new Date(Date.now() + 3_600_000).toISOString() },
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('ScanTable', () => {
  let http: HttpTestingController;
  let component: ScanTable & { onScanned(text: string): Promise<void>; phase(): string; error(): string };
  let navigate: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    // Avoid opening a real camera in the test.
    const fixture = TestBed.createComponent(ScanTable);
    component = fixture.componentInstance as never;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('rejects text that is not a table QR without calling the server and lets the waiter retry', async () => {
    await component.onScanned('hello');
    expect(component.phase()).toBe('error');
    expect(component.error()).toBe(INVALID_QR_MESSAGE);
    http.expectNone(`${TABLES_URL}/resolve`);
    (component as never as { retry(): void }).retry();
    expect(component.phase()).toBe('scanning');
  });

  it('shows a friendly error when the table is unknown', async () => {
    const run = component.onScanned(QR);
    http.expectOne(`${TABLES_URL}/resolve`).flush({ status: 404, detail: 'Mesa no encontrada.' }, { status: 404, statusText: 'x' });
    await run;
    expect(component.phase()).toBe('error');
    expect(component.error()).toBe('Mesa no encontrada.');
  });

  it('a good scan resolves the table, opens the account and goes to the order screen', async () => {
    const run = component.onScanned(QR);
    http.expectOne(`${TABLES_URL}/resolve`).flush(RESOLVED);
    await vi.advanceTimersByTimeAsync(900);
    http.expectOne(ACCOUNTS_URL).flush({ id: 5, tableId: 2 }, { status: 201, statusText: 'Created' });
    await vi.advanceTimersByTimeAsync(0);
    await run;
    expect(navigate).toHaveBeenCalledWith(['/cuentas', 5]);
  });

  it('a table that already has my open account goes to it and says so', async () => {
    const info = vi.spyOn(TestBed.inject(ToastService), 'info');
    const run = component.onScanned(QR);
    http.expectOne(`${TABLES_URL}/resolve`).flush(RESOLVED);
    await vi.advanceTimersByTimeAsync(900);
    http.expectOne((r) => r.method === 'POST' && r.url === ACCOUNTS_URL)
      .flush({ detail: 'Ocupada', code: 'TABLE_OCCUPIED' }, { status: 409, statusText: 'Conflict' });
    await vi.advanceTimersByTimeAsync(0);
    http.expectOne((r) => r.method === 'GET' && r.url === ACCOUNTS_URL).flush([{ id: 8, tableId: 2 }]);
    await vi.advanceTimersByTimeAsync(0);
    await run;
    expect(navigate).toHaveBeenCalledWith(['/cuentas', 8]);
    expect(info).toHaveBeenCalledWith(EXISTING_ACCOUNT_MESSAGE);
    await settle;
  });
});

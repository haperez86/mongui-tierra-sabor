import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { CorrectionsService } from './corrections.service';

describe('CorrectionsService', () => {
  let service: CorrectionsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(CorrectionsService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('reads the three lists with their limit', async () => {
    const open = service.openAccounts();
    http.expectOne((r) => r.method === 'GET' && r.url === '/api/v1/corrections/open-accounts').flush([]);
    expect(await open).toEqual([]);

    const paid = service.paidAccounts();
    const paidReq = http.expectOne((r) => r.url === '/api/v1/corrections/paid-accounts');
    expect(paidReq.request.params.get('limit')).toBe('30');
    paidReq.flush([]);
    await paid;

    const cash = service.cashSessions(10);
    const req = http.expectOne((r) => r.url === '/api/v1/corrections/cash-sessions');
    expect(req.request.params.get('limit')).toBe('10');
    req.flush([]);
    await cash;
  });

  it('audit sends page, size and each filter only when set', async () => {
    const all = service.audit(0, 20, { kind: '', from: '', to: '', actorId: null });
    const first = http.expectOne((r) => r.url === '/api/v1/corrections/audit');
    expect(first.request.params.get('page')).toBe('0');
    expect(first.request.params.get('size')).toBe('20');
    for (const key of ['kind', 'from', 'to', 'actorId']) expect(first.request.params.has(key)).toBe(false);
    first.flush({ content: [], page: 0, size: 20, totalElements: 0 });
    await all;

    const filtered = service.audit(2, 50, { kind: 'DATA_RESET', from: '2026-12-01', to: '2026-12-20', actorId: 7 });
    const second = http.expectOne((r) => r.url === '/api/v1/corrections/audit');
    expect(second.request.params.get('kind')).toBe('DATA_RESET');
    expect(second.request.params.get('from')).toBe('2026-12-01');
    expect(second.request.params.get('to')).toBe('2026-12-20');
    expect(second.request.params.get('actorId')).toBe('7');
    expect(second.request.params.get('page')).toBe('2');
    expect(second.request.params.get('size')).toBe('50');
    second.flush({ content: [], page: 2, size: 50, totalElements: 0 });
    await filtered;
  });

  it('users reads the users endpoint', async () => {
    const users = service.users();
    http.expectOne((r) => r.method === 'GET' && r.url === '/api/v1/users').flush([]);
    expect(await users).toEqual([]);
  });

  it('posts each action to its endpoint with its body', async () => {
    const calls: [Promise<unknown>, string, unknown][] = [
      [service.removeItem(9, { expectedVersion: 1, restock: true, reason: 'x' }), '/api/v1/corrections/items/9/remove', { expectedVersion: 1, restock: true, reason: 'x' }],
      [service.voidAccount(5, { expectedVersion: 2, restock: false, reason: 'y' }), '/api/v1/corrections/accounts/5/void', { expectedVersion: 2, restock: false, reason: 'y' }],
      [service.voidCashSession(3, { expectedVersion: 4, reason: 'z' }), '/api/v1/corrections/cash-sessions/3/void', { expectedVersion: 4, reason: 'z' }],
      [service.reset({ confirmation: 'REINICIAR', reason: 'w' }), '/api/v1/corrections/reset', { confirmation: 'REINICIAR', reason: 'w' }],
    ];
    for (const [promise, url, body] of calls) {
      const req = http.expectOne((r) => r.method === 'POST' && r.url === url);
      expect(req.request.body).toEqual(body);
      req.flush({});
      await promise;
    }
  });
});

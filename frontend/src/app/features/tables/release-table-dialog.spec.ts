import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReleaseTableDialog } from './release-table-dialog';
import { DiningTable } from './tables.model';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const table = (hasOrders: boolean, version = 3): DiningTable => ({
  id: 1,
  number: 4,
  capacity: 4,
  active: true,
  status: 'OCCUPIED',
  account: { waiter: { id: 4, name: 'Laura Gómez' }, id: 50, version, ticketNumber: 17, hasOrders },
});

describe('ReleaseTableDialog', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<ReleaseTableDialog>;
  let root: HTMLElement;

  function create(t: DiningTable, canForce: boolean): void {
    fixture = TestBed.createComponent(ReleaseTableDialog);
    fixture.componentRef.setInput('table', t);
    fixture.componentRef.setInput('canForce', canForce);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  }

  const $ = (selector: string) => root.querySelector<HTMLElement>(selector);
  const button = () => $('[data-testid="confirm-release"]') as HTMLButtonElement;

  async function click(selector: string): Promise<void> {
    ($(selector) as HTMLElement).click();
    await settle();
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('without orders it sends the version and the optional reason, and emits the result', async () => {
    create(table(false, 7), false);
    const released = vi.fn();
    fixture.componentInstance.released.subscribe(released);
    const textarea = $('[data-testid="release-reason"]') as HTMLTextAreaElement;
    textarea.value = '  Cliente se fue  ';
    textarea.dispatchEvent(new Event('input'));
    await click('[data-testid="confirm-release"]');

    const req = http.expectOne((r) => r.method === 'POST' && r.url === '/api/v1/tables/1/release');
    expect(req.request.body).toEqual({ expectedVersion: 7, force: false, reason: 'Cliente se fue' });
    req.flush({ accountId: 50, tableNumber: 4, status: 'CANCELLED' });
    await settle();
    expect(released).toHaveBeenCalledOnce();
  });

  it('with orders and no force permission the button stays disabled and says why', () => {
    create(table(true), false);
    expect(button().disabled).toBe(true);
    expect($('[data-testid="release-blocked"]')).not.toBeNull();
  });

  it('with orders the administrator needs the force box and a reason before the button enables', async () => {
    create(table(true), true);
    expect(button().disabled).toBe(true);
    await click('[data-testid="release-force"]');
    expect(button().disabled).toBe(true);
    const textarea = $('[data-testid="release-reason"]') as HTMLTextAreaElement;
    textarea.value = 'Mesa abandonada';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(button().disabled).toBe(false);

    await click('[data-testid="release-force"]'); // unchecking disables it again
    expect(button().disabled).toBe(true);
  });

  it('a 409 shows the server message and asks the list to reload', async () => {
    create(table(false), true);
    const stale = vi.fn();
    fixture.componentInstance.stale.subscribe(stale);
    await click('[data-testid="confirm-release"]');
    http
      .expectOne((r) => r.url === '/api/v1/tables/1/release')
      .flush({ detail: 'La mesa tiene pedidos sin cobrar' }, { status: 409, statusText: 'Conflict' });
    await settle();
    fixture.detectChanges();
    expect($('[data-testid="release-error"]')?.textContent).toContain('La mesa tiene pedidos sin cobrar');
    expect(stale).toHaveBeenCalledOnce();
    expect(button().disabled).toBe(false);
  });
});

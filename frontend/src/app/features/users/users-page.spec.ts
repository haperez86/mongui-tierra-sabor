import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { Role } from '../../core/auth/role';
import { storeTestSession } from '../../core/auth/testing';
import { navItemsFor } from '../../core/layout/nav-items';
import { ToastService } from '../../core/notifications/toast.service';
import { USERNAME_INVALID, NAME_REQUIRED, PASSWORD_LENGTH } from './user-form';
import { User } from './user.model';
import { USERS_URL } from './user.service';
import { SELF_DEACTIVATE_HINT, UsersPage } from './users-page';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const ADMIN: User = { id: 1, username: 'admin', fullName: 'Administrador demo', role: 'ADMIN', active: true };
const LAURA: User = { id: 2, username: 'laura', fullName: 'Laura Gómez', role: 'WAITER', active: true };
const BETO: User = { id: 3, username: 'beto', fullName: 'Beto Inactivo', role: 'WAITER', active: false };

describe('UsersPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<UsersPage>;
  let root: HTMLElement;
  let toast: ToastService;

  async function create(list: User[] = [ADMIN, LAURA, BETO]): Promise<void> {
    storeTestSession('ADMIN');
    fixture = TestBed.createComponent(UsersPage);
    root = fixture.nativeElement as HTMLElement;
    // El loader de httpResource corre en un effect: hace falta un ciclo para que salga la petición.
    fixture.detectChanges();
    http.expectOne(USERS_URL).flush(list);
    await settle();
    await fixture.whenStable();
  }

  const $ = (selector: string) => root.querySelector<HTMLElement>(selector);
  const text = (selector: string) => $(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const rows = () => Array.from(root.querySelectorAll<HTMLElement>('[data-testid="user-row"]'));

  async function type(selector: string, value: string): Promise<void> {
    const input = $(selector) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  /** Clic sin esperar estabilidad: si dispara una petición, se responde con `http.expectOne` antes de esperarla. */
  async function click(selector: string): Promise<void> {
    ($(selector) as HTMLElement).click();
    await settle();
  }

  async function fillNewUser(username: string, name: string, password: string): Promise<void> {
    await click('[data-testid="new-user"]');
    await type('#uf-username', username);
    await type('#uf-name', name);
    await type('#uf-password', password);
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    toast = TestBed.inject(ToastService);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('lists active and inactive users with role label and state, marking the current session', async () => {
    await create();

    expect(rows()).toHaveLength(3);
    expect(rows()[0].textContent).toContain('Administrador demo');
    expect(rows()[0].textContent).toContain('(tú)');
    expect(rows()[1].querySelector('[data-testid="user-username"]')?.textContent?.trim()).toBe('laura');
    expect(rows()[1].querySelector('[data-testid="user-role"]')?.textContent?.trim()).toBe('Mesero');
    expect(rows()[1].querySelector('.pill')?.textContent?.trim()).toBe('Activo');
    expect(rows()[2].querySelector('.pill')?.textContent?.trim()).toBe('Inactivo');
    expect(rows()[2].querySelector('[data-testid="toggle-active"]')?.textContent?.trim()).toBe('Activar');
  });

  it('the new-user form offers the four roles, including Cocina', async () => {
    await create();
    await click('[data-testid="new-user"]');
    const options = Array.from(document.querySelectorAll('select option')).map((o) => o.textContent?.trim());
    expect(options).toEqual(['Administrador', 'Cajero', 'Mesero', 'Cocina']);
  });

  it('creating validates username, name and password before sending', async () => {
    await create();

    await fillNewUser('ab', ' ', 'corta12');
    await click('[data-testid="save-user"]');
    await fixture.whenStable();

    expect(text('[data-testid="error-username"]')).toBe(USERNAME_INVALID);
    expect(text('[data-testid="error-name"]')).toBe(NAME_REQUIRED);
    expect(text('[data-testid="error-password"]')).toBe(PASSWORD_LENGTH);
    http.expectNone(USERS_URL);

    await type('#uf-password', 'p'.repeat(73));
    await click('[data-testid="save-user"]');
    await fixture.whenStable();
    expect(text('[data-testid="error-password"]')).toBe(PASSWORD_LENGTH);
    http.expectNone(USERS_URL);
  });

  it('creating sends POST /users, closes the form, toasts and reloads the list', async () => {
    await create();
    const success = vi.spyOn(toast, 'success');

    await fillNewUser(' Andres.R ', 'Andrés Rojas', 'clave1234');
    await click('[data-testid="save-user"]');
    const request = http.expectOne((r) => r.method === 'POST' && r.url === USERS_URL);
    expect(request.request.body).toEqual({
      username: 'Andres.R',
      name: 'Andrés Rojas',
      role: 'WAITER',
      password: 'clave1234',
    });
    request.flush({ id: 4, username: 'andres.r', fullName: 'Andrés Rojas', role: 'WAITER', active: true });
    await settle();
    fixture.detectChanges();

    expect(success).toHaveBeenCalledWith('Usuario andres.r creado.');
    expect($('app-user-form')).toBeNull();
    http.expectOne((r) => r.method === 'GET' && r.url === USERS_URL).flush([ADMIN, LAURA, BETO]);
    await settle();
    await fixture.whenStable();
  });

  it('a duplicated username (409) is shown under the username field and the form stays open', async () => {
    await create();

    await fillNewUser('laura', 'Otra Laura', 'clave1234');
    await click('[data-testid="save-user"]');
    http
      .expectOne((r) => r.method === 'POST')
      .flush(
        { status: 409, detail: 'Ya existe un usuario con ese nombre de usuario.' },
        { status: 409, statusText: 'Conflict' },
      );
    await settle();
    await fixture.whenStable();

    expect(text('[data-testid="error-username"]')).toBe('Ya existe un usuario con ese nombre de usuario.');
    expect($('app-user-form')).not.toBeNull();
  });

  const toggle = (index: number) => rows()[index].querySelector('[data-testid="toggle-active"]') as HTMLElement;

  async function openDeactivate(index: number): Promise<void> {
    toggle(index).click();
    await settle();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('deactivating asks for confirmation first, naming the user and warning about losing access, and sends nothing yet', async () => {
    await create();

    await openDeactivate(1);

    expect($('app-deactivate-dialog')).not.toBeNull();
    expect(text('[data-testid="deactivate-target"]')).toContain('Laura Gómez');
    expect(text('[data-testid="deactivate-target"]')).toContain('laura');
    expect(text('[data-testid="deactivate-warning"]')).toContain('Perderá el acceso al sistema');
    http.expectNone((r) => r.method === 'PATCH');
  });

  it('cancelling the deactivation dialog closes it and modifies nothing', async () => {
    await create();

    await openDeactivate(1);
    await click('[data-testid="cancel-deactivate"]');
    fixture.detectChanges();

    expect($('app-deactivate-dialog')).toBeNull();
    http.expectNone((r) => r.method === 'PATCH');
    http.expectNone((r) => r.method === 'GET');
  });

  it('confirming sends PATCH /users/{id}/active with active=false, toasts and reloads', async () => {
    await create();
    const success = vi.spyOn(toast, 'success');

    await openDeactivate(1);
    await click('[data-testid="confirm-deactivate"]');
    const request = http.expectOne((r) => r.method === 'PATCH');
    expect(request.request.url).toBe(`${USERS_URL}/2/active`);
    expect(request.request.body).toEqual({ active: false });
    request.flush({ ...LAURA, active: false });
    await settle();
    fixture.detectChanges();

    expect(success).toHaveBeenCalledWith('Usuario laura desactivado.');
    expect($('app-deactivate-dialog')).toBeNull();
    http.expectOne((r) => r.method === 'GET').flush([ADMIN, { ...LAURA, active: false }, BETO]);
    await settle();
    await fixture.whenStable();
  });

  it('a double click on confirm sends a single request and disables the buttons meanwhile', async () => {
    await create();

    await openDeactivate(1);
    const confirmButton = $('[data-testid="confirm-deactivate"]') as HTMLButtonElement;
    confirmButton.click();
    confirmButton.click();
    await settle();
    fixture.detectChanges();

    const request = http.expectOne((r) => r.method === 'PATCH');
    expect(($('[data-testid="confirm-deactivate"]') as HTMLButtonElement).disabled).toBe(true);
    expect(($('[data-testid="cancel-deactivate"]') as HTMLButtonElement).disabled).toBe(true);
    request.flush({ ...LAURA, active: false });
    await settle();
    fixture.detectChanges();
    http.expectOne((r) => r.method === 'GET').flush([ADMIN, { ...LAURA, active: false }, BETO]);
    await settle();
    await fixture.whenStable();
  });

  it('an administrator cannot deactivate themselves: the button is disabled, a hint is shown and no request is sent', async () => {
    await create();
    const error = vi.spyOn(toast, 'error');
    const own = rows()[0].querySelector('[data-testid="toggle-active"]') as HTMLButtonElement;

    expect(own.disabled).toBe(true);
    expect(rows()[0].querySelector('[data-testid="self-hint"]')?.textContent?.trim()).toBe(SELF_DEACTIVATE_HINT);
    expect(rows()[1].querySelector('[data-testid="self-hint"]')).toBeNull();
    own.click();
    await settle();
    expect($('app-deactivate-dialog')).toBeNull();
    http.expectNone((r) => r.method === 'PATCH');
    expect(error).not.toHaveBeenCalled();
  });

  it('activating an inactive user sends active=true', async () => {
    await create();

    (rows()[2].querySelector('[data-testid="toggle-active"]') as HTMLElement).click();
    await settle();
    const request = http.expectOne((r) => r.method === 'PATCH');
    expect(request.request.url).toBe(`${USERS_URL}/3/active`);
    expect(request.request.body).toEqual({ active: true });
    request.flush({ ...BETO, active: true });
    await settle();
    fixture.detectChanges();
    http.expectOne((r) => r.method === 'GET').flush([ADMIN, LAURA, { ...BETO, active: true }]);
    await settle();
    await fixture.whenStable();
  });

  it('a 409 from the backend is shown inside the deactivation dialog, which stays open, and the list is not reloaded', async () => {
    await create();

    await openDeactivate(1);
    await click('[data-testid="confirm-deactivate"]');
    http
      .expectOne((r) => r.method === 'PATCH')
      .flush(
        { status: 409, detail: 'No se puede desactivar el último administrador activo.' },
        { status: 409, statusText: 'Conflict' },
      );
    await settle();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(text('[data-testid="deactivate-error"]')).toBe('No se puede desactivar el último administrador activo.');
    expect($('app-deactivate-dialog')).not.toBeNull();
    expect(($('[data-testid="confirm-deactivate"]') as HTMLButtonElement).disabled).toBe(false);
    http.expectNone((r) => r.method === 'GET');
  });

  it('activating does not ask for confirmation', async () => {
    await create();

    toggle(2).click();
    await settle();
    expect($('app-deactivate-dialog')).toBeNull();
    http.expectOne((r) => r.method === 'PATCH').flush({ ...BETO, active: true });
    await settle();
    fixture.detectChanges();
    http.expectOne((r) => r.method === 'GET').flush([ADMIN, LAURA, { ...BETO, active: true }]);
    await settle();
    await fixture.whenStable();
  });

  it('resetting the password validates 8 to 72 characters and sends POST /users/{id}/password', async () => {
    await create();
    const success = vi.spyOn(toast, 'success');

    (rows()[1].querySelector('[data-testid="reset-password"]') as HTMLElement).click();
    await settle();
    await fixture.whenStable();
    await type('#pw-password', 'corta');
    await click('[data-testid="save-password"]');
    await fixture.whenStable();
    expect(text('[data-testid="error-password"]')).toBe(PASSWORD_LENGTH);
    http.expectNone((r) => r.method === 'POST');

    await type('#pw-password', 'nueva-clave-1');
    await click('[data-testid="save-password"]');
    const request = http.expectOne((r) => r.method === 'POST');
    expect(request.request.url).toBe(`${USERS_URL}/2/password`);
    expect(request.request.body).toEqual({ password: 'nueva-clave-1' });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    await fixture.whenStable();

    expect(success).toHaveBeenCalledWith('Contraseña de laura restablecida.');
    expect($('app-password-dialog')).toBeNull();
  });
});

describe('/usuarios route', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.match(() => true);
    localStorage.clear();
  });

  it('ADMIN opens Usuarios and the navigation lists it only for ADMIN', async () => {
    storeTestSession('ADMIN');
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/usuarios');
    harness.detectChanges();

    expect(harness.fixture.debugElement.query((el) => el.componentInstance instanceof UsersPage)).not.toBeNull();
    expect(TestBed.inject(Router).url).toBe('/usuarios');
    expect(navItemsFor('ADMIN').some((i) => i.path === 'usuarios')).toBe(true);
    for (const role of ['CASHIER', 'WAITER', 'KITCHEN'] as Role[]) {
      expect(navItemsFor(role).some((i) => i.path === 'usuarios')).toBe(false);
    }
  });

  it.each<[Role, string]>([['CASHIER', '/cobros'], ['WAITER', '/mesas'], ['KITCHEN', '/cocina']])('%s is redirected from /usuarios to %s', async (role, home) => {
    storeTestSession(role);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/usuarios');

    expect(TestBed.inject(Router).url).toBe(home);
  });
});

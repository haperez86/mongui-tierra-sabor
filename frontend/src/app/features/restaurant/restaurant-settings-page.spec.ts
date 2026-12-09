import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { RestaurantProfile } from './restaurant.model';
import { RESTAURANT_URL } from './restaurant.service';
import { RestaurantSettingsPage } from './restaurant-settings-page';

const PROFILE: RestaurantProfile = {
  name: 'Monguí Tierra y Sabor', hasLogo: false, updatedAt: '2026-12-07T15:00:00Z', updatedBy: 'Administrador demo',
};

describe('RestaurantSettingsPage', () => {
  let fixture: ComponentFixture<RestaurantSettingsPage>;
  let root: HTMLElement;
  let http: HttpTestingController;
  const $ = (id: string) => root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const text = (id: string) => $(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();
    // identity requests of the receipt preview / the identity service: answered with the default
    for (const r of http.match((q) => q.url === `${RESTAURANT_URL}/identity`)) r.flush({ name: 'Monguí Tierra y Sabor', hasLogo: false });
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();
  };
  const type = async (id: string, value: string) => {
    const el = $(id) as HTMLInputElement | HTMLTextAreaElement;
    el.value = value;
    el.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await settle();
  };

  async function create(profile: RestaurantProfile | null = PROFILE): Promise<void> {
    URL.createObjectURL = vi.fn(() => 'blob:chosen');
    URL.revokeObjectURL = vi.fn();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RestaurantSettingsPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    if (profile) {
      http.expectOne(RESTAURANT_URL).flush(profile);
    } else {
      http.expectOne(RESTAURANT_URL).flush({ detail: 'x' }, { status: 500, statusText: 'Error' });
    }
    await settle();
  }

  async function chooseFile(file: File): Promise<void> {
    const input = $('rs-logo-input') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: { item: () => file, length: 1 }, configurable: true });
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await settle();
  }

  afterEach(() => http.verify());

  it('shows a loading state, then the profile in its three groups, with the audit line', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RestaurantSettingsPage);
    root = fixture.nativeElement;
    fixture.detectChanges();
    expect($('rs-loading')).not.toBeNull();
    http.expectOne(RESTAURANT_URL).flush(PROFILE);
    await settle();
    expect($('rs-loading')).toBeNull();
    expect(($('rs-name') as HTMLInputElement).value).toBe('Monguí Tierra y Sabor');
    expect(root.querySelectorAll('section.card h2')).toHaveLength(3);
    expect(text('rs-updated')).toContain('por Administrador demo');
    expect(($('rs-save') as HTMLButtonElement).disabled).toBe(true); // nothing to save yet
  });

  it('a failed load shows the error and Reintentar loads again', async () => {
    await create(null);
    expect($('rs-error')).not.toBeNull();
    $('rs-retry')?.click();
    http.expectOne(RESTAURANT_URL).flush(PROFILE);
    await settle();
    expect($('rs-error')).toBeNull();
    expect($('rs-form')).not.toBeNull();
  });

  it('the name is required: saving a blank name shows the error and sends nothing', async () => {
    await create();
    await type('rs-name', '   ');
    $('rs-save')?.click();
    await settle();
    expect(text('rs-name-error')).toContain('obligatorio');
    http.expectNone(RESTAURANT_URL);
  });

  it('validates phone and e-mail before sending', async () => {
    await create();
    await type('rs-phone', 'llámanos');
    await type('rs-email', 'sin-arroba');
    $('rs-save')?.click();
    await settle();
    expect(text('rs-phone-error')).toContain('solo admite');
    expect(text('rs-email-error')).toContain('formato');
    http.expectNone(RESTAURANT_URL);
  });

  it('saves the typed values (contact and receipt message optional), confirms it and shows the new data', async () => {
    await create();
    await type('rs-name', 'La Cava del Sol');
    await type('rs-address', 'Calle 1 # 2-3');
    await type('rs-footer', 'Gracias por su visita');
    expect(($('rs-save') as HTMLButtonElement).disabled).toBe(false);
    $('rs-save')?.click();
    const req = http.expectOne(RESTAURANT_URL);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ name: 'La Cava del Sol', address: 'Calle 1 # 2-3', phone: '', email: '', receiptFooter: 'Gracias por su visita' });
    req.flush({ ...PROFILE, name: 'La Cava del Sol', address: 'Calle 1 # 2-3', receiptFooter: 'Gracias por su visita' });
    await settle();
    expect(text('rs-saved')).toContain('Cambios guardados');
    expect(($('rs-save') as HTMLButtonElement).disabled).toBe(true);
  });

  it('a failed save keeps everything the user typed, says why, and the retry works', async () => {
    await create();
    await type('rs-name', 'La Cava');
    await type('rs-address', 'Calle 9');
    $('rs-save')?.click();
    http.expectOne(RESTAURANT_URL).flush({ detail: 'Revisa los datos enviados.', errors: [{ field: 'name', message: 'El nombre comercial admite máximo 80 caracteres.' }] }, { status: 400, statusText: 'Bad Request' });
    await settle();
    expect(text('rs-save-error')).toContain('máximo 80');
    expect(($('rs-name') as HTMLInputElement).value).toBe('La Cava');
    expect(($('rs-address') as HTMLInputElement).value).toBe('Calle 9');
    expect(($('rs-save') as HTMLButtonElement).disabled).toBe(false);
    $('rs-save')?.click();
    http.expectOne(RESTAURANT_URL).flush({ ...PROFILE, name: 'La Cava', address: 'Calle 9' });
    await settle();
    expect($('rs-save-error')).toBeNull();
    expect(text('rs-saved')).toContain('Cambios guardados');
  });

  it('the receipt preview follows the form while typing: name, address, phone and message', async () => {
    await create();
    await type('rs-name', 'Otro Restaurante');
    await type('rs-address', 'Carrera 7');
    await type('rs-phone', '3001234567');
    await type('rs-footer', 'Vuelve pronto');
    const preview = text('rs-receipt-preview');
    expect(preview).toContain('OTRO RESTAURANTE');
    expect(preview).toContain('Carrera 7');
    expect(preview).toContain('Tel. 3001234567');
    expect(preview).toContain('Vuelve pronto');
    expect(preview).toContain('COMPROBANTE DE PAGO');
    expect(preview).toContain('Efectivo recibido');
    expect($('rs-receipt-preview')?.querySelector('app-payment-receipt')?.getAttribute('aria-hidden')).toBeNull(); // visible on screen
  });

  describe('logo', () => {
    const png = new File([new Uint8Array(10)], 'logo.png', { type: 'image/png' });

    it('with no logo it says so and offers "Subir logo"', async () => {
      await create();
      expect($('rs-logo-empty')).not.toBeNull();
      expect(text('rs-logo-choose')).toBe('Subir logo');
      expect($('rs-logo-delete')).toBeNull();
    });

    it('rejects a wrong type or size on the spot, without sending anything', async () => {
      await create();
      await chooseFile(new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' }));
      expect(text('rs-logo-error')).toContain('PNG o JPEG');
      await chooseFile(new File([new Uint8Array(1024 * 1024 + 1)], 'big.png', { type: 'image/png' }));
      expect(text('rs-logo-error')).toContain('1 MB');
      expect($('rs-logo-pending')).toBeNull();
    });

    it('previews the chosen image, uploads it as multipart and then shows the saved logo', async () => {
      await create();
      await chooseFile(png);
      expect(($('rs-logo-preview') as HTMLImageElement).getAttribute('src')).toBe('blob:chosen');
      expect(text('rs-logo-pending')).toContain('logo.png');
      $('rs-logo-apply')?.click();
      fixture.detectChanges();
      expect(text('rs-logo-apply')).toContain('Subiendo');
      const req = http.expectOne(`${RESTAURANT_URL}/logo`);
      expect(req.request.method).toBe('PUT');
      expect((req.request.body as FormData).get('file')).toBeInstanceOf(File);
      req.flush({ ...PROFILE, hasLogo: true, logoVersion: 5 });
      await new Promise((r) => setTimeout(r));
      http.expectOne(`${RESTAURANT_URL}/identity`).flush({ name: 'Monguí Tierra y Sabor', hasLogo: true, logoVersion: 5 });
      await new Promise((r) => setTimeout(r));
      http.expectOne(`${RESTAURANT_URL}/logo`).flush(new Blob(['x'], { type: 'image/png' }));
      await settle();
      expect($('rs-logo-pending')).toBeNull();
      expect(text('rs-logo-choose')).toBe('Reemplazar logo');
      expect(text('rs-saved')).toContain('Logo actualizado');
    });

    it('a failed upload keeps the chosen file and says why; Cancelar drops it', async () => {
      await create();
      await chooseFile(png);
      $('rs-logo-apply')?.click();
      http.expectOne(`${RESTAURANT_URL}/logo`).flush({ detail: 'El logo debe ser una imagen PNG o JPEG válida.' }, { status: 422, statusText: 'Unprocessable' });
      await settle();
      expect(text('rs-logo-error')).toContain('PNG o JPEG válida');
      expect($('rs-logo-pending')).not.toBeNull(); // retry without choosing it again
      $('rs-logo-cancel')?.click();
      fixture.detectChanges();
      expect($('rs-logo-pending')).toBeNull();
      expect($('rs-logo-error')).toBeNull();
    });

    it('removing the logo asks first; confirming deletes it, cancelling keeps it', async () => {
      await create({ ...PROFILE, hasLogo: true, logoVersion: 5 });
      expect(text('rs-logo-choose')).toBe('Reemplazar logo');
      $('rs-logo-delete')?.click();
      fixture.detectChanges();
      expect(text('rs-logo-confirm')).toContain('¿Quitar el logo?');
      $('rs-logo-delete-cancel')?.click();
      fixture.detectChanges();
      expect($('rs-logo-confirm')).toBeNull();
      http.expectNone(`${RESTAURANT_URL}/logo`);

      $('rs-logo-delete')?.click();
      fixture.detectChanges();
      $('rs-logo-delete-confirm')?.click();
      const req = http.expectOne(`${RESTAURANT_URL}/logo`);
      expect(req.request.method).toBe('DELETE');
      req.flush({ ...PROFILE, hasLogo: false });
      await settle();
      expect(text('rs-saved')).toContain('Logo eliminado');
      expect(text('rs-logo-choose')).toBe('Subir logo');
    });
  });
});

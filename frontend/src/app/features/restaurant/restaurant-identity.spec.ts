import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { RestaurantIdentity } from './restaurant-identity';
import { RESTAURANT_URL } from './restaurant.service';

describe('RestaurantIdentity', () => {
  let http: HttpTestingController;
  let identity: RestaurantIdentity;
  let n = 0;

  beforeEach(() => {
    n = 0;
    URL.createObjectURL = vi.fn(() => `blob:logo-${++n}`);
    URL.revokeObjectURL = vi.fn();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    identity = TestBed.inject(RestaurantIdentity);
  });
  afterEach(() => http.verify());

  it('starts with the current Monguí name so printing works before anything loads', () => {
    expect(identity.identity().name).toBe('Monguí Tierra y Sabor');
    expect(identity.logoUrl()).toBeNull();
  });

  it('loads once and uses what the server says', async () => {
    identity.ensureLoaded();
    identity.ensureLoaded();
    http.expectOne(`${RESTAURANT_URL}/identity`).flush({ name: 'La Cava', address: 'Calle 1', receiptFooter: 'Gracias', hasLogo: false });
    await new Promise((r) => setTimeout(r));
    expect(identity.identity().name).toBe('La Cava');
    expect(identity.identity().address).toBe('Calle 1');
    expect(identity.logoUrl()).toBeNull();
  });

  it('fetches the logo with the session only when there is one, and revokes the old copy on refresh', async () => {
    const first = identity.refresh();
    http.expectOne(`${RESTAURANT_URL}/identity`).flush({ name: 'La Cava', hasLogo: true, logoVersion: 1 });
    await new Promise((r) => setTimeout(r));
    http.expectOne(`${RESTAURANT_URL}/logo`).flush(new Blob(['x'], { type: 'image/png' }));
    await first;
    expect(identity.logoUrl()).toBe('blob:logo-1');

    const second = identity.refresh();
    http.expectOne(`${RESTAURANT_URL}/identity`).flush({ name: 'La Cava', hasLogo: true, logoVersion: 2 });
    await new Promise((r) => setTimeout(r));
    http.expectOne(`${RESTAURANT_URL}/logo`).flush(new Blob(['y'], { type: 'image/png' }));
    await second;
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:logo-1');
    expect(identity.logoUrl()).toBe('blob:logo-2');

    const third = identity.refresh();
    http.expectOne(`${RESTAURANT_URL}/identity`).flush({ name: 'La Cava', hasLogo: false });
    await third;
    expect(identity.logoUrl()).toBeNull();
  });

  it('keeps the default when the request fails: printing never depends on it', async () => {
    const done = identity.refresh();
    http.expectOne(`${RESTAURANT_URL}/identity`).flush({ detail: 'x' }, { status: 500, statusText: 'Error' });
    await done;
    expect(identity.identity().name).toBe('Monguí Tierra y Sabor');
  });
});

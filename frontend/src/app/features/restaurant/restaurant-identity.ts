import { Service, inject, signal } from '@angular/core';
import { DEFAULT_RESTAURANT_NAME, RestaurantIdentityData } from './restaurant.model';
import { RestaurantService } from './restaurant.service';

/**
 * The commercial identity printed on receipts and kitchen tickets. It loads on first use and falls back to the current
 * Monguí name if the request fails, so printing never breaks. The logo is fetched with the session and shown from a
 * local object URL.
 */
@Service()
export class RestaurantIdentity {
  readonly #api = inject(RestaurantService);

  readonly identity = signal<RestaurantIdentityData>({ name: DEFAULT_RESTAURANT_NAME, hasLogo: false });
  readonly logoUrl = signal<string | null>(null);
  #started = false;

  /** Loads once; call `refresh()` to load again (after the administrator saves). */
  ensureLoaded(): void {
    if (this.#started) return;
    this.#started = true;
    void this.refresh();
  }

  async refresh(): Promise<void> {
    this.#started = true;
    try {
      const data = await this.#api.identity();
      this.identity.set(data);
      if (data.hasLogo) {
        const url = URL.createObjectURL(await this.#api.logo());
        this.#setLogo(url);
      } else {
        this.#setLogo(null);
      }
    } catch {
      // Keep what is shown (the default name): printing must not depend on this call.
    }
  }

  #setLogo(url: string | null): void {
    const old = this.logoUrl();
    if (old) URL.revokeObjectURL(old);
    this.logoUrl.set(url);
  }
}

import { HttpClient } from '@angular/common/http';
import { Service, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ProfileForm, RestaurantIdentityData, RestaurantProfile } from './restaurant.model';

export const RESTAURANT_URL = '/api/v1/restaurant-profile';

/** API of the restaurant profile. Writes are the administrator's; `identity` and `logo` are read by every role. */
@Service()
export class RestaurantService {
  readonly #http = inject(HttpClient);

  profile(): Promise<RestaurantProfile> {
    return firstValueFrom(this.#http.get<RestaurantProfile>(RESTAURANT_URL));
  }

  save(form: ProfileForm): Promise<RestaurantProfile> {
    return firstValueFrom(this.#http.put<RestaurantProfile>(RESTAURANT_URL, form));
  }

  identity(): Promise<RestaurantIdentityData> {
    return firstValueFrom(this.#http.get<RestaurantIdentityData>(`${RESTAURANT_URL}/identity`));
  }

  /** The logo bytes (authenticated: an <img> cannot send the token, so they are fetched and shown from a local URL). */
  logo(): Promise<Blob> {
    return firstValueFrom(this.#http.get(`${RESTAURANT_URL}/logo`, { responseType: 'blob' }));
  }

  uploadLogo(file: File): Promise<RestaurantProfile> {
    const body = new FormData();
    body.append('file', file);
    return firstValueFrom(this.#http.put<RestaurantProfile>(`${RESTAURANT_URL}/logo`, body));
  }

  deleteLogo(): Promise<RestaurantProfile> {
    return firstValueFrom(this.#http.delete<RestaurantProfile>(`${RESTAURANT_URL}/logo`));
  }
}

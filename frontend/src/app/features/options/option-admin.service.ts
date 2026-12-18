import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  OPTION_CHOICES_URL,
  OPTION_GROUPS_URL,
  OptionChoiceBody,
  OptionGroup,
  OptionGroupBody,
} from '../../shared/options/option.model';

/** Option groups and their choices (Administrator). Endpoints are listed in `shared/options/option.model.ts`. */
@Injectable({ providedIn: 'root' })
export class OptionAdminService {
  readonly #http = inject(HttpClient);

  list(includeInactive: boolean): Promise<OptionGroup[]> {
    const params = includeInactive ? new HttpParams().set('includeInactive', 'true') : undefined;
    return firstValueFrom(this.#http.get<OptionGroup[]>(OPTION_GROUPS_URL, { params }));
  }

  createGroup(body: OptionGroupBody): Promise<OptionGroup> {
    return firstValueFrom(this.#http.post<OptionGroup>(OPTION_GROUPS_URL, body));
  }

  updateGroup(id: number, body: OptionGroupBody): Promise<OptionGroup> {
    return firstValueFrom(this.#http.put<OptionGroup>(`${OPTION_GROUPS_URL}/${id}`, body));
  }

  setGroupActive(id: number, active: boolean): Promise<OptionGroup> {
    return firstValueFrom(this.#http.patch<OptionGroup>(`${OPTION_GROUPS_URL}/${id}/active`, { active }));
  }

  reorderGroups(ids: readonly number[]): Promise<void> {
    return firstValueFrom(this.#http.put<void>(`${OPTION_GROUPS_URL}/order`, { ids }));
  }

  createChoice(groupId: number, body: OptionChoiceBody): Promise<OptionGroup> {
    return firstValueFrom(this.#http.post<OptionGroup>(`${OPTION_GROUPS_URL}/${groupId}/choices`, body));
  }

  updateChoice(id: number, body: OptionChoiceBody): Promise<OptionGroup> {
    return firstValueFrom(this.#http.put<OptionGroup>(`${OPTION_CHOICES_URL}/${id}`, body));
  }

  /** One-tap "Agotado" / "Disponible". */
  setChoiceAvailable(id: number, available: boolean): Promise<OptionGroup> {
    return firstValueFrom(this.#http.patch<OptionGroup>(`${OPTION_CHOICES_URL}/${id}/available`, { available }));
  }

  setChoiceActive(id: number, active: boolean): Promise<OptionGroup> {
    return firstValueFrom(this.#http.patch<OptionGroup>(`${OPTION_CHOICES_URL}/${id}/active`, { active }));
  }

  reorderChoices(groupId: number, ids: readonly number[]): Promise<void> {
    return firstValueFrom(this.#http.put<void>(`${OPTION_GROUPS_URL}/${groupId}/choices/order`, { ids }));
  }
}

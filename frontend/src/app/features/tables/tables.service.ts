import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DiningTable, ReleaseBody, Released, ResolveBody, Resolved, TableAccess, TablePass } from './tables.model';

export const TABLES_URL = '/api/v1/tables';

/** Tables: administration (Administrator) and identification by QR or number + PIN (Waiter). */
@Injectable({ providedIn: 'root' })
export class TablesService {
  readonly #http = inject(HttpClient);

  /**
   * The table the waiter identified and its pass (4 hours). Kept in memory only: the orders phase will read it,
   * and a reload asks the waiter to identify the table again.
   */
  readonly #current = signal<Resolved | null>(null);
  readonly current = this.#current.asReadonly();

  create(body: { number: number; capacity: number }): Promise<DiningTable> {
    return firstValueFrom(this.#http.post<DiningTable>(TABLES_URL, body));
  }

  updateCapacity(id: number, capacity: number): Promise<DiningTable> {
    return firstValueFrom(this.#http.patch<DiningTable>(`${TABLES_URL}/${id}`, { capacity }));
  }

  setActive(id: number, active: boolean): Promise<DiningTable> {
    return firstValueFrom(this.#http.patch<DiningTable>(`${TABLES_URL}/${id}/active`, { active }));
  }

  access(id: number): Promise<TableAccess> {
    return firstValueFrom(this.#http.get<TableAccess>(`${TABLES_URL}/${id}/qr`));
  }

  regenerateQr(id: number): Promise<TableAccess> {
    return firstValueFrom(this.#http.post<TableAccess>(`${TABLES_URL}/${id}/qr/regenerate`, {}));
  }

  regeneratePin(id: number): Promise<TableAccess> {
    return firstValueFrom(this.#http.post<TableAccess>(`${TABLES_URL}/${id}/pin/regenerate`, {}));
  }

  /** Administrator and cashier: frees an occupied table (its account is cancelled). `force` is administrator only. */
  release(id: number, body: ReleaseBody): Promise<Released> {
    return firstValueFrom(this.#http.post<Released>(`${TABLES_URL}/${id}/release`, body));
  }

  async resolve(body: ResolveBody): Promise<Resolved> {
    const resolved = await firstValueFrom(this.#http.post<Resolved>(`${TABLES_URL}/resolve`, body));
    this.#current.set(resolved);
    return resolved;
  }

  /** True when the pass of the current table is still valid at `now`. */
  hasValidPass(now: Date = new Date()): boolean {
    const pass: TablePass | undefined = this.#current()?.pass;
    return !!pass && new Date(pass.expiresAt).getTime() > now.getTime();
  }

  clearCurrent(): void {
    this.#current.set(null);
  }
}

import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { problemMessage } from '../../core/http/problem';
import { problemCode } from '../../shared/forms/problem-code';
import { AccountsService } from '../accounts/accounts.service';

/** Why the order screen could not be reached; `message` is ready to show. */
export class OrderFlowError extends Error {}

/**
 * From an identified table to its order screen: opens the account, or, when the table already has one of mine,
 * goes to that account instead of creating a duplicate (E5-1). Shared by the number + PIN panel and the QR scanner.
 */
@Injectable({ providedIn: 'root' })
export class TableOrderFlow {
  readonly #accounts = inject(AccountsService);
  readonly #router = inject(Router);

  /** Navigates to the account of `tableId`. Resolves `{ existing: true }` when it was already open. */
  async enter(tableId: number): Promise<{ existing: boolean }> {
    try {
      const account = await this.#accounts.open(tableId);
      await this.#router.navigate(['/cuentas', account.id]);
      return { existing: false };
    } catch (e) {
      if (problemCode(e) !== 'TABLE_OCCUPIED') {
        throw new OrderFlowError(problemMessage(e, 'No se pudo abrir la cuenta.'));
      }
      const serverMessage = problemMessage(e, 'La mesa ya tiene una cuenta abierta.');
      try {
        const mine = (await this.#accounts.list()).find((a) => a.tableId === tableId);
        if (mine) {
          await this.#router.navigate(['/cuentas', mine.id]);
          return { existing: true };
        }
      } catch {
        // Fall through to the server message.
      }
      throw new OrderFlowError(serverMessage);
    }
  }
}

import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { Dialog } from '../../shared/dialog/dialog';
import { QrCode } from '../../shared/qr/qr-code';
import { DiningTable, TableAccess } from './tables.model';
import { TablesService } from './tables.service';

type Pending = 'qr' | 'pin' | null;

/**
 * QR and backup PIN of one table (Administrator). Regenerating the QR invalidates the printed one and keeps the PIN;
 * regenerating the PIN keeps the QR. Both release a PIN lock, and both ask for confirmation first.
 */
@Component({
  selector: 'app-table-access-dialog',
  imports: [Dialog, QrCode, DatePipe, RouterLink],
  templateUrl: './table-access-dialog.html',
  styleUrl: './table-access-dialog.scss',
})
export class TableAccessDialog implements OnInit {
  readonly #service = inject(TablesService);
  readonly #toast = inject(ToastService);

  readonly table = input.required<DiningTable>();
  /** Set right after a table is activated: its QR is new, so the printed one must be replaced. */
  readonly reprintNotice = input(false);
  readonly closed = output<void>();

  protected readonly access = signal<TableAccess | null>(null);
  protected readonly failed = signal(false);
  protected readonly busy = signal(false);
  protected readonly pending = signal<Pending>(null);

  async ngOnInit(): Promise<void> {
    try {
      this.access.set(await this.#service.access(this.table().id));
    } catch (e) {
      this.failed.set(true);
      this.#toast.error(problemMessage(e, 'No se pudo cargar el acceso de la mesa.'));
    }
  }

  protected async confirm(): Promise<void> {
    const action = this.pending();
    if (!action) {
      return;
    }
    this.busy.set(true);
    try {
      const id = this.table().id;
      this.access.set(await (action === 'qr' ? this.#service.regenerateQr(id) : this.#service.regeneratePin(id)));
      this.#toast.success(action === 'qr' ? 'QR regenerado: el anterior ya no sirve.' : 'PIN regenerado.');
    } catch (e) {
      this.#toast.error(problemMessage(e, 'No se pudo regenerar.'));
    } finally {
      this.pending.set(null);
      this.busy.set(false);
    }
  }
}

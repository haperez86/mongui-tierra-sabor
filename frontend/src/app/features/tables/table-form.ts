import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FieldTree, FormField, form, readonly, submit, validate } from '@angular/forms/signals';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { Dialog } from '../../shared/dialog/dialog';
import { serverFieldErrors } from '../../shared/forms/server-errors';
import { DiningTable, MAX_TABLE_CAPACITY, MAX_TABLE_NUMBER } from './tables.model';
import { TablesService } from './tables.service';

export const NUMBER_INVALID = `El número de mesa debe ser un entero entre 1 y ${MAX_TABLE_NUMBER}.`;
export const CAPACITY_INVALID = `La capacidad debe ser un entero entre 1 y ${MAX_TABLE_CAPACITY}.`;

const INTEGER = /^\d{1,5}$/;

function inRange(value: string, max: number): boolean {
  const text = value.trim();
  return INTEGER.test(text) && Number(text) >= 1 && Number(text) <= max;
}

interface TableModel {
  number: string;
  capacity: string;
}

/** "Nueva mesa" / "Editar mesa" dialog. Editing only changes the capacity: the number identifies the table. */
@Component({
  selector: 'app-table-form',
  imports: [FormField, Dialog],
  templateUrl: './table-form.html',
})
export class TableForm implements OnInit {
  readonly #service = inject(TablesService);
  readonly #toast = inject(ToastService);

  /** The table to edit; `null` creates a new one. */
  readonly table = input<DiningTable | null>(null);
  readonly saved = output<DiningTable>();
  readonly closed = output<void>();

  protected readonly submitting = signal(false);
  protected readonly model = signal<TableModel>({ number: '', capacity: '4' });
  protected readonly tableForm = form(this.model, (p) => {
    // The number identifies the table (and its QR): editing changes the capacity only.
    readonly(p.number, () => this.table() !== null);
    validate(p.number, ({ value }) => (inRange(value(), MAX_TABLE_NUMBER) ? undefined : { kind: 'number', message: NUMBER_INVALID }));
    validate(p.capacity, ({ value }) =>
      inRange(value(), MAX_TABLE_CAPACITY) ? undefined : { kind: 'capacity', message: CAPACITY_INVALID },
    );
  });

  ngOnInit(): void {
    const table = this.table();
    if (table) {
      this.model.set({ number: String(table.number), capacity: String(table.capacity) });
    }
  }

  protected errorOf(field: FieldTree<unknown>): string {
    const state = field();
    return state.touched() && state.errors().length ? (state.errors()[0].message ?? '') : '';
  }

  protected onClose(): void {
    this.closed.emit();
  }

  protected async onSubmit(): Promise<void> {
    await submit(this.tableForm, async () => {
      this.submitting.set(true);
      try {
        const m = this.model();
        const capacity = Number(m.capacity.trim());
        const current = this.table();
        this.saved.emit(
          current
            ? await this.#service.updateCapacity(current.id, capacity)
            : await this.#service.create({ number: Number(m.number.trim()), capacity }),
        );
        return undefined;
      } catch (e) {
        const mapped = serverFieldErrors(
          e,
          { number: this.tableForm.number, capacity: this.tableForm.capacity },
          this.tableForm.number,
        );
        if (!mapped) {
          this.#toast.error(problemMessage(e, 'No se pudo guardar la mesa.'));
        }
        return mapped;
      } finally {
        this.submitting.set(false);
      }
    });
  }
}

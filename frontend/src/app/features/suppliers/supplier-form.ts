import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { problemMessage, problemOf } from '../../core/http/problem';
import { Dialog } from '../../shared/dialog/dialog';
import { SUPPLIER_LIMITS, Supplier, SupplierForm as FormValue, validateSupplier } from './supplier.model';
import { SupplierService } from './supplier.service';

/** "Nuevo proveedor" / "Editar proveedor": only the name is required; what the user typed is never lost on a failed save. */
@Component({
  selector: 'app-supplier-form',
  imports: [Dialog],
  templateUrl: './supplier-form.html',
})
export class SupplierForm implements OnInit {
  readonly #service = inject(SupplierService);

  /** The supplier being edited, or null for a new one. */
  readonly supplier = input<Supplier | null>(null);
  readonly saved = output<Supplier>();
  readonly closed = output<void>();

  protected readonly name = signal('');
  protected readonly taxId = signal('');
  protected readonly contactName = signal('');
  protected readonly phone = signal('');
  protected readonly email = signal('');
  protected readonly address = signal('');
  protected readonly attempted = signal(false);
  protected readonly submitting = signal(false);
  /** Errors the server sent for a field (duplicate name or tax id, field rules). */
  protected readonly serverErrors = signal<Record<string, string>>({});
  protected readonly generalError = signal('');
  protected readonly limits = SUPPLIER_LIMITS;

  protected readonly value = computed<FormValue>(() => ({
    name: this.name(), taxId: this.taxId(), contactName: this.contactName(), phone: this.phone(), email: this.email(), address: this.address(),
  }));
  protected readonly errors = computed(() => validateSupplier(this.value()));

  ngOnInit(): void {
    const s = this.supplier();
    if (s) {
      this.name.set(s.name);
      this.taxId.set(s.taxId ?? '');
      this.contactName.set(s.contactName ?? '');
      this.phone.set(s.phone ?? '');
      this.email.set(s.email ?? '');
      this.address.set(s.address ?? '');
    }
  }

  /** Error of a field: local rules after the first attempt, then whatever the server said about it. */
  protected errorOf(field: keyof FormValue): string {
    const local = this.attempted() ? this.errors()[field] : undefined;
    return local ?? this.serverErrors()[field] ?? '';
  }

  /** Typing clears the server's message for that field: it was about the previous value. */
  protected edit(field: keyof FormValue, target: EventTarget | null): void {
    const text = (target as HTMLInputElement).value;
    this[field].set(text);
    if (this.serverErrors()[field]) {
      this.serverErrors.update(({ [field]: _gone, ...rest }) => rest);
    }
  }

  protected async submit(): Promise<void> {
    this.attempted.set(true);
    this.generalError.set('');
    if (Object.keys(this.errors()).length > 0) return;
    this.submitting.set(true);
    const body = {
      name: this.name().trim(), taxId: this.taxId().trim(), contactName: this.contactName().trim(),
      phone: this.phone().trim(), email: this.email().trim(), address: this.address().trim(),
    };
    try {
      const current = this.supplier();
      this.saved.emit(current ? await this.#service.update(current.id, body) : await this.#service.create(body));
    } catch (e) {
      this.#showServerError(e);
    } finally {
      this.submitting.set(false);
    }
  }

  #showServerError(error: unknown): void {
    const problem = problemOf(error) as (ReturnType<typeof problemOf> & { code?: string }) | null;
    const fields: Record<string, string> = {};
    if (problem?.code === 'DUPLICATE') fields['name'] = problemMessage(error);
    else if (problem?.code === 'DUPLICATE_TAX_ID') fields['taxId'] = problemMessage(error);
    for (const { field, message } of problem?.errors ?? []) fields[field] = message;
    if (Object.keys(fields).length > 0) {
      this.serverErrors.set(fields);
    } else {
      this.generalError.set(problemMessage(error, 'No se pudo guardar el proveedor. Intenta de nuevo.'));
    }
  }

  protected onClose(): void {
    this.closed.emit();
  }
}

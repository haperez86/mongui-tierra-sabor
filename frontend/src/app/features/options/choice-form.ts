import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FieldTree, FormField, form, maxLength, submit, validate } from '@angular/forms/signals';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { Dialog } from '../../shared/dialog/dialog';
import { serverFieldErrors } from '../../shared/forms/server-errors';
import { OptionChoice, OptionGroup } from '../../shared/options/option.model';
import { Article, unitLabel } from '../inventory/inventory.model';
import { OptionAdminService } from './option-admin.service';
import { CHOICE_NAME_REQUIRED, ChoiceDraft, MAX_CHOICE_NAME, choiceBodyOf, choiceErrors } from './option-rules';

/** "Nueva opción" / "Editar opción" dialog: name, extra price, optional linked inventory article and units per sale. */
@Component({
  selector: 'app-choice-form',
  imports: [FormField, Dialog],
  templateUrl: './choice-form.html',
  styleUrl: './options-page.scss',
})
export class ChoiceForm implements OnInit {
  readonly #service = inject(OptionAdminService);
  readonly #toast = inject(ToastService);

  readonly groupId = input.required<number>();
  /** The choice to edit; `null` adds a new one to the group. */
  readonly choice = input<OptionChoice | null>(null);
  readonly articles = input<readonly Article[]>([]);
  /** The updated group (the API answers with the whole group). */
  readonly saved = output<OptionGroup>();
  readonly closed = output<void>();

  protected readonly submitting = signal(false);
  protected readonly model = signal<ChoiceDraft>({ name: '', extraPrice: '0', inventoryItemId: '', unitsPerSale: '1' });
  /** Active articles; the linked one stays selectable even if it was deactivated since. */
  protected readonly articleOptions = computed(() => {
    const own = this.choice()?.inventoryItemId;
    return this.articles().filter((a) => a.active || a.id === own);
  });
  protected readonly unit = computed(() => {
    const a = this.articles().find((x) => String(x.id) === this.model().inventoryItemId);
    return a ? unitLabel(a) : '';
  });
  protected readonly linked = computed(() => !!this.model().inventoryItemId);
  protected readonly choiceForm = form(this.model, (p) => {
    validate(p.name, ({ value }) => (value().trim() ? undefined : { kind: 'name', message: CHOICE_NAME_REQUIRED }));
    maxLength(p.name, MAX_CHOICE_NAME, { message: `Máximo ${MAX_CHOICE_NAME} caracteres.` });
    validate(p.extraPrice, ({ value }) => {
      const message = choiceErrors({ ...this.model(), extraPrice: value() }).extraPrice;
      return message ? { kind: 'price', message } : undefined;
    });
    validate(p.unitsPerSale, ({ value, valueOf }) => {
      const message = choiceErrors({ ...this.model(), inventoryItemId: valueOf(p.inventoryItemId), unitsPerSale: value() }).unitsPerSale;
      return message ? { kind: 'units', message } : undefined;
    });
  });

  ngOnInit(): void {
    const c = this.choice();
    if (c) {
      this.model.set({
        name: c.name,
        extraPrice: String(c.extraPrice),
        inventoryItemId: c.inventoryItemId === null ? '' : String(c.inventoryItemId),
        unitsPerSale: String(c.unitsPerSale ?? 1).replace('.', ','),
      });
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
    await submit(this.choiceForm, async () => {
      this.submitting.set(true);
      try {
        const body = choiceBodyOf(this.model());
        const current = this.choice();
        const saved = current
          ? await this.#service.updateChoice(current.id, body)
          : await this.#service.createChoice(this.groupId(), body);
        this.saved.emit(saved);
        return undefined;
      } catch (e) {
        const mapped = serverFieldErrors(
          e,
          {
            name: this.choiceForm.name,
            extraPrice: this.choiceForm.extraPrice,
            unitsPerSale: this.choiceForm.unitsPerSale,
            inventoryItemId: this.choiceForm.inventoryItemId,
          },
          this.choiceForm.name,
        );
        if (!mapped) {
          this.#toast.error(problemMessage(e, 'No se pudo guardar la opción.'));
        }
        return mapped;
      } finally {
        this.submitting.set(false);
      }
    });
  }
}

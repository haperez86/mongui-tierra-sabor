import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FieldTree, FormField, form, maxLength, submit, validate } from '@angular/forms/signals';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { Dialog } from '../../shared/dialog/dialog';
import { serverFieldErrors } from '../../shared/forms/server-errors';
import { OptionGroup } from '../../shared/options/option.model';
import { OptionAdminService } from './option-admin.service';
import { GROUP_NAME_REQUIRED, GroupDraft, MAX_GROUP_NAME, groupBodyOf, groupDraftOf, selectionErrors } from './option-rules';

/** "Nuevo grupo" / "Editar grupo" dialog: name, required or optional, one or several choices with min and max. */
@Component({
  selector: 'app-group-form',
  imports: [FormField, Dialog],
  templateUrl: './group-form.html',
  styleUrl: './options-page.scss',
})
export class GroupForm implements OnInit {
  readonly #service = inject(OptionAdminService);
  readonly #toast = inject(ToastService);

  readonly group = input<OptionGroup | null>(null);
  readonly saved = output<OptionGroup>();
  readonly closed = output<void>();

  protected readonly submitting = signal(false);
  protected readonly model = signal<GroupDraft>(groupDraftOf(null));
  protected readonly groupForm = form(this.model, (p) => {
    validate(p.name, ({ value }) => (value().trim() ? undefined : { kind: 'name', message: GROUP_NAME_REQUIRED }));
    maxLength(p.name, MAX_GROUP_NAME, { message: `Máximo ${MAX_GROUP_NAME} caracteres.` });
    validate(p.minSelect, ({ valueOf }) => {
      const message = selectionErrors({
        required: valueOf(p.required),
        multiple: valueOf(p.multiple),
        minSelect: valueOf(p.minSelect),
        maxSelect: valueOf(p.maxSelect),
      }).min;
      return message ? { kind: 'min', message } : undefined;
    });
    validate(p.maxSelect, ({ valueOf }) => {
      const message = selectionErrors({
        required: valueOf(p.required),
        multiple: valueOf(p.multiple),
        minSelect: valueOf(p.minSelect),
        maxSelect: valueOf(p.maxSelect),
      }).max;
      return message ? { kind: 'max', message } : undefined;
    });
  });
  protected readonly multiple = computed(() => this.model().multiple);

  ngOnInit(): void {
    this.model.set(groupDraftOf(this.group()));
  }

  protected errorOf(field: FieldTree<unknown>): string {
    const state = field();
    return state.touched() && state.errors().length ? (state.errors()[0].message ?? '') : '';
  }

  protected onClose(): void {
    this.closed.emit();
  }

  protected async onSubmit(): Promise<void> {
    await submit(this.groupForm, async () => {
      this.submitting.set(true);
      try {
        const body = groupBodyOf(this.model());
        const current = this.group();
        const saved = current ? await this.#service.updateGroup(current.id, body) : await this.#service.createGroup(body);
        this.saved.emit(saved);
        return undefined;
      } catch (e) {
        const mapped = serverFieldErrors(
          e,
          {
            name: this.groupForm.name,
            minSelect: this.groupForm.minSelect,
            maxSelect: this.groupForm.maxSelect,
          },
          this.groupForm.name,
        );
        if (!mapped) {
          this.#toast.error(problemMessage(e, 'No se pudo guardar el grupo.'));
        }
        return mapped;
      } finally {
        this.submitting.set(false);
      }
    });
  }
}

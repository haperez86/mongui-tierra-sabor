import { httpResource } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { Icon } from '../../shared/icons/icon';
import { OptionChoice, OptionGroup } from '../../shared/options/option.model';
import { CopCurrencyPipe } from '../../shared/pipes/cop-currency.pipe';
import { Article } from '../inventory/inventory.model';
import { ITEMS_URL } from '../inventory/inventory.service';
import { ChoiceForm } from './choice-form';
import { GroupForm } from './group-form';
import { OptionAdminService } from './option-admin.service';
import { Direction, moveId, selectionSummary } from './option-rules';

export type ChoiceState = 'available' | 'manual' | 'inventory';

/** Availability of a choice as the admin sees it: manual "Agotado" beats the automatic inventory one. */
export function choiceState(c: Pick<OptionChoice, 'available' | 'soldOut'>): ChoiceState {
  if (!c.available) {
    return 'manual';
  }
  return c.soldOut ? 'inventory' : 'available';
}

/**
 * "Opciones" (Administrator): option groups (sabor, marca, tipo) and their choices. Create, edit, reorder with
 * up/down buttons, deactivate, and mark a choice "Agotado" with one tap.
 */
@Component({
  selector: 'app-options-page',
  imports: [Icon, CopCurrencyPipe, GroupForm, ChoiceForm],
  templateUrl: './options-page.html',
  styleUrl: './options-page.scss',
})
export class OptionsPage implements OnInit {
  readonly #service = inject(OptionAdminService);
  readonly #toast = inject(ToastService);

  protected readonly articles = httpResource<Article[]>(() => ITEMS_URL);
  protected readonly articleRows = computed(() => (this.articles.hasValue() ? this.articles.value() : []));

  protected readonly groups = signal<readonly OptionGroup[]>([]);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly busy = signal<string | null>(null);
  protected readonly groupDialog = signal<{ group: OptionGroup | null } | null>(null);
  protected readonly choiceDialog = signal<{ groupId: number; choice: OptionChoice | null } | null>(null);
  protected readonly summary = selectionSummary;
  protected readonly stateOf = choiceState;

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.failed.set(false);
    try {
      this.groups.set(await this.#service.list(true));
    } catch {
      this.failed.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  protected articleName(id: number | null): string | null {
    return id === null ? null : (this.articleRows().find((a) => a.id === id)?.name ?? `Artículo #${id}`);
  }

  #replace(group: OptionGroup): void {
    this.groups.update((all) => all.map((g) => (g.id === group.id ? group : g)));
  }

  protected onGroupSaved(group: OptionGroup): void {
    const created = !this.groups().some((g) => g.id === group.id);
    this.groups.update((all) => (created ? [...all, group] : all.map((g) => (g.id === group.id ? group : g))));
    this.groupDialog.set(null);
    this.#toast.success(`Grupo ${group.name} ${created ? 'creado' : 'actualizado'}.`);
  }

  protected onChoiceSaved(group: OptionGroup): void {
    const edited = this.choiceDialog()?.choice !== null;
    this.#replace(group);
    this.choiceDialog.set(null);
    this.#toast.success(`Opción ${edited ? 'actualizada' : 'creada'}.`);
  }

  /** One tap "Agotado" / "Disponible": the new state shows at once and is undone if the server refuses. */
  async toggleAvailable(group: OptionGroup, choice: OptionChoice): Promise<void> {
    const available = !choice.available;
    const before = this.groups();
    this.#replace({ ...group, choices: group.choices.map((c) => (c.id === choice.id ? { ...c, available } : c)) });
    this.busy.set(`c${choice.id}`);
    try {
      this.#replace(await this.#service.setChoiceAvailable(choice.id, available));
    } catch (e) {
      this.groups.set(before);
      this.#toast.error(problemMessage(e, 'No se pudo cambiar la disponibilidad de la opción.'));
    } finally {
      this.busy.set(null);
    }
  }

  async toggleChoiceActive(choice: OptionChoice): Promise<void> {
    this.busy.set(`c${choice.id}`);
    try {
      this.#replace(await this.#service.setChoiceActive(choice.id, !choice.active));
    } catch (e) {
      this.#toast.error(problemMessage(e, 'No se pudo cambiar el estado de la opción.'));
    } finally {
      this.busy.set(null);
    }
  }

  async toggleGroupActive(group: OptionGroup): Promise<void> {
    this.busy.set(`g${group.id}`);
    try {
      this.#replace(await this.#service.setGroupActive(group.id, !group.active));
    } catch (e) {
      this.#toast.error(problemMessage(e, 'No se pudo cambiar el estado del grupo.'));
    } finally {
      this.busy.set(null);
    }
  }

  async moveGroup(group: OptionGroup, direction: Direction): Promise<void> {
    const ids = moveId(this.groups().map((g) => g.id), group.id, direction);
    if (ids.every((id, i) => id === this.groups()[i].id)) {
      return;
    }
    const before = this.groups();
    this.groups.set(ids.map((id) => before.find((g) => g.id === id)!));
    try {
      await this.#service.reorderGroups(ids);
    } catch (e) {
      this.groups.set(before);
      this.#toast.error(problemMessage(e, 'No se pudo cambiar el orden de los grupos.'));
    }
  }

  async moveChoice(group: OptionGroup, choice: OptionChoice, direction: Direction): Promise<void> {
    const ids = moveId(group.choices.map((c) => c.id), choice.id, direction);
    if (ids.every((id, i) => id === group.choices[i].id)) {
      return;
    }
    const before = this.groups();
    this.#replace({ ...group, choices: ids.map((id) => group.choices.find((c) => c.id === id)!) });
    try {
      await this.#service.reorderChoices(group.id, ids);
    } catch (e) {
      this.groups.set(before);
      this.#toast.error(problemMessage(e, 'No se pudo cambiar el orden de las opciones.'));
    }
  }
}

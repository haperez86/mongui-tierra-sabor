import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { ToastService } from '../../core/notifications/toast.service';
import { Dialog } from '../../shared/dialog/dialog';
import { problemCode } from '../../shared/forms/problem-code';
import {
  Article,
  BASE_UNIT,
  DEFAULT_UNITS,
  InputUnit,
  MAX_MOVEMENT,
  MAX_NAME,
  Presentation,
  UNIT_NAMES,
  UnitInfo,
  parseDecimal,
  toBase,
} from './inventory.model';
import { InventoryService } from './inventory.service';

export const PRESENTATION_NAME_REQUIRED = 'El nombre de la presentación es obligatorio.';
export const PRESENTATION_QUANTITY_INVALID = `La cantidad debe ser un número mayor que 0 con hasta 3 decimales (máximo ${MAX_MOVEMENT} en unidades base; sin fracciones si el artículo se cuenta en unidades).`;
export const PRESENTATION_DUPLICATE = 'Ya existe una presentación con ese nombre en este artículo.';

/**
 * Purchase presentations of one article ("bulto de papa = 50 kg"): list, create, edit and deactivate. The stock is
 * always stored in base units; a presentation only tells how many base units one package holds.
 */
@Component({
  selector: 'app-presentations-dialog',
  imports: [Dialog],
  templateUrl: './presentations-dialog.html',
  styleUrl: './history-dialog.scss',
})
export class PresentationsDialog implements OnInit {
  readonly #service = inject(InventoryService);
  readonly #toast = inject(ToastService);

  readonly article = input.required<Article>();
  readonly closed = output<void>();

  protected readonly list = signal<readonly Presentation[]>([]);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly catalog = signal<readonly UnitInfo[]>(DEFAULT_UNITS);
  /** `null` = not editing, `0` = creating, otherwise the id being edited. */
  protected readonly editing = signal<number | null>(null);
  protected readonly name = signal('');
  protected readonly quantity = signal('');
  protected readonly unit = signal<InputUnit>('UNIT');
  protected readonly error = signal('');
  protected readonly maxName = MAX_NAME;
  protected readonly unitNames = UNIT_NAMES;
  protected readonly unitOptions = computed(() => this.catalog().filter((u) => u.unitType === this.article().unitType));

  ngOnInit(): void {
    this.unit.set(BASE_UNIT[this.article().unitType]);
    void this.#service.units().then((units) => this.catalog.set(units));
    void this.#load();
  }

  async #load(): Promise<void> {
    try {
      this.list.set(await this.#service.presentations(this.article().id));
    } catch (e) {
      this.#toast.error(problemMessage(e, 'No se pudieron cargar las presentaciones.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected startCreate(): void {
    this.#reset(0);
  }

  protected startEdit(p: Presentation): void {
    this.#reset(p.id);
    this.name.set(p.name);
    // The stored size is in base units: edit it in the base unit, which is always exact.
    this.quantity.set(String(p.baseQuantity));
  }

  protected cancel(): void {
    this.editing.set(null);
  }

  #reset(editing: number): void {
    this.editing.set(editing);
    this.name.set('');
    this.quantity.set('');
    this.unit.set(BASE_UNIT[this.article().unitType]);
    this.error.set('');
  }

  protected async save(): Promise<void> {
    const name = this.name().trim();
    const typed = parseDecimal(this.quantity());
    const factor = this.unitOptions().find((u) => u.unit === this.unit())?.factor ?? 1;
    const base = typed === null ? null : toBase(typed, factor, this.article().unitType !== 'UNIT');
    if (!name || name.length > MAX_NAME) {
      this.error.set(PRESENTATION_NAME_REQUIRED);
      return;
    }
    if (typed === null || base === null || base < 1 || base > MAX_MOVEMENT) {
      this.error.set(PRESENTATION_QUANTITY_INVALID);
      return;
    }
    const body = { name, quantity: typed, unit: this.unit() };
    const id = this.editing();
    this.busy.set(true);
    this.error.set('');
    try {
      if (id) {
        await this.#service.updatePresentation(this.article().id, id, body);
      } else {
        await this.#service.createPresentation(this.article().id, body);
      }
      this.editing.set(null);
      await this.#load();
    } catch (e) {
      this.error.set(
        problemCode(e) === 'DUPLICATE_PRESENTATION' ? PRESENTATION_DUPLICATE : problemMessage(e, 'No se pudo guardar la presentación.'),
      );
    } finally {
      this.busy.set(false);
    }
  }

  protected async toggle(p: Presentation): Promise<void> {
    this.busy.set(true);
    try {
      await this.#service.setPresentationActive(this.article().id, p.id, !p.active);
      await this.#load();
    } catch (e) {
      this.#toast.error(problemMessage(e, 'No se pudo cambiar el estado de la presentación.'));
    } finally {
      this.busy.set(false);
    }
  }
}

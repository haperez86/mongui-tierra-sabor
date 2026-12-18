import { CdkTrapFocus } from '@angular/cdk/a11y';
import { Component, DestroyRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { formatCop } from '../../../features/accounts/accounts.model';
import { Product } from '../../../features/menu/menu.model';
import { lockScroll } from '../../scroll-lock';
import { OptionChoice, OptionGroup } from '../option.model';
import { ChosenOption, chosenOptions, maxPicks, missingMessages, toggleChoice, unitPriceWith, visibleChoices } from './option-selection';

export interface OptionSheetResult {
  readonly options: readonly ChosenOption[];
  readonly quantity: number;
  readonly note: string;
}

const MAX_QUANTITY = 99;
let nextId = 0;

/**
 * Options of a product (flavour, brand, type...). Bottom sheet on phones (< 768px), centered modal from tablet width.
 * Choices are big chips: radio semantics for single-choice groups, checkbox semantics for multiple-choice ones.
 */
@Component({
  selector: 'app-option-sheet',
  imports: [CdkTrapFocus],
  templateUrl: './option-sheet.html',
  styleUrl: './option-sheet.scss',
  host: { '(keydown.escape)': 'cancel($event)' },
})
export class OptionSheet implements OnInit {
  readonly product = input.required<Pick<Product, 'name' | 'price' | 'optionGroups'>>();
  /** Preselected choices when editing a cart line. */
  readonly initialOptionIds = input<readonly number[]>([]);
  readonly initialQuantity = input(1);
  readonly initialNote = input('');
  readonly confirmLabel = input('Agregar');
  readonly confirmed = output<OptionSheetResult>();
  readonly cancelled = output<void>();

  protected readonly uid = `option-sheet-${nextId++}`;
  protected readonly groups = computed<readonly OptionGroup[]>(() => (this.product().optionGroups ?? []).filter((g) => g.active !== false));
  protected readonly selected = signal<ReadonlySet<number>>(new Set());
  protected readonly quantity = signal(1);
  protected readonly note = signal('');
  protected readonly missing = computed(() => missingMessages(this.groups(), this.selected()));
  protected readonly chosen = computed(() => chosenOptions(this.groups(), this.selected()));
  protected readonly unitPrice = computed(() => unitPriceWith(this.product().price ?? 0, this.chosen()));
  protected readonly linePrice = computed(() => this.unitPrice() * this.quantity());
  protected readonly money = formatCop;
  protected readonly visibleChoices = visibleChoices;

  constructor() {
    const release = lockScroll();
    inject(DestroyRef).onDestroy(release);
  }

  ngOnInit(): void {
    const known = new Set(this.groups().flatMap((g) => g.choices.filter((c) => !c.soldOut).map((c) => c.id)));
    this.selected.set(new Set(this.initialOptionIds().filter((id) => known.has(id))));
    this.quantity.set(Math.max(1, this.initialQuantity()));
    this.note.set(this.initialNote());
  }

  protected isSelected(choice: OptionChoice): boolean {
    return this.selected().has(choice.id);
  }

  protected pick(group: OptionGroup, choice: OptionChoice): void {
    this.selected.set(toggleChoice(group, this.selected(), choice));
  }

  /** Multiple-choice hint, e.g. "Elige hasta 2". */
  protected hint(group: OptionGroup): string {
    if (!group.multiple) {
      return group.required ? 'Obligatorio · elige una' : 'Opcional · elige una';
    }
    const max = maxPicks(group);
    return `${group.required ? 'Obligatorio' : 'Opcional'} · hasta ${max}`;
  }

  protected setQuantity(value: number): void {
    this.quantity.set(Math.min(MAX_QUANTITY, Math.max(1, value)));
  }

  protected noteOf(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected confirm(): void {
    if (this.missing().length > 0) {
      return;
    }
    this.confirmed.emit({ options: this.chosen(), quantity: this.quantity(), note: this.note().trim() });
  }

  protected cancel(event?: Event): void {
    // The sheet opens above the order dialog: Escape must close only the sheet.
    event?.stopPropagation();
    this.cancelled.emit();
  }
}

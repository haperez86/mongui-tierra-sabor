import { OptionChoice, OptionGroup } from '../option.model';

/** A chosen option as the cart keeps it: id for the API, name and surcharge for display. */
export interface ChosenOption {
  readonly id: number;
  readonly groupName: string;
  readonly name: string;
  readonly extraPrice: number;
}

/** Choices a waiter can still pick (inactive ones never show). */
export function visibleChoices(group: OptionGroup): readonly OptionChoice[] {
  return group.choices.filter((c) => c.active !== false);
}

/** Maximum number of picks of a group: one for single-choice groups. */
export function maxPicks(group: OptionGroup): number {
  if (!group.multiple) {
    return 1;
  }
  const available = visibleChoices(group).length;
  return group.maxSelect > 0 ? Math.min(group.maxSelect, available) : available;
}

/** Minimum number of picks needed: required groups need at least one; optional ones only if the waiter started picking. */
export function minPicks(group: OptionGroup, picked: number): number {
  if (!group.multiple) {
    return group.required ? 1 : 0;
  }
  if (group.required) {
    return Math.max(1, group.minSelect);
  }
  return picked > 0 ? group.minSelect : 0;
}

/** Spanish message naming what is missing in `group`, or null when the group is satisfied. */
export function missingMessage(group: OptionGroup, selected: ReadonlySet<number>): string | null {
  const picked = visibleChoices(group).filter((c) => selected.has(c.id)).length;
  const need = minPicks(group, picked);
  if (picked >= need) {
    return null;
  }
  const name = group.name.toLowerCase();
  return need <= 1 ? `Elige ${name}` : `Elige al menos ${need} en ${name}`;
}

/** Every unmet group message, in group order. */
export function missingMessages(groups: readonly OptionGroup[], selected: ReadonlySet<number>): string[] {
  return groups.map((g) => missingMessage(g, selected)).filter((m): m is string => m !== null);
}

/** Toggles `choice` honoring radio semantics (single) or maxSelect (multiple). Sold-out choices are ignored. */
export function toggleChoice(group: OptionGroup, selected: ReadonlySet<number>, choice: OptionChoice): Set<number> {
  const next = new Set(selected);
  if (choice.soldOut) {
    return next;
  }
  if (!group.multiple) {
    for (const c of group.choices) {
      next.delete(c.id);
    }
    next.add(choice.id);
    return next;
  }
  if (next.has(choice.id)) {
    next.delete(choice.id);
  } else if (group.choices.filter((c) => next.has(c.id)).length < maxPicks(group)) {
    next.add(choice.id);
  }
  return next;
}

/** Chosen options in group order, then choice order. */
export function chosenOptions(groups: readonly OptionGroup[], selected: ReadonlySet<number>): ChosenOption[] {
  return groups.flatMap((g) =>
    visibleChoices(g)
      .filter((c) => selected.has(c.id))
      .map((c) => ({ id: c.id, groupName: g.name, name: c.name, extraPrice: c.extraPrice })),
  );
}

/** Unit price: base plus the surcharge of every chosen option. */
export function unitPriceWith(basePrice: number, options: readonly { readonly extraPrice: number }[]): number {
  return basePrice + options.reduce((sum, o) => sum + o.extraPrice, 0);
}

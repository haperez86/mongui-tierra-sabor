import { OptionChoiceBody, OptionGroup, OptionGroupBody } from '../../shared/options/option.model';

export const MAX_GROUP_NAME = 60;
export const MAX_CHOICE_NAME = 60;
export const MAX_EXTRA_PRICE = 100_000_000;
export const MAX_SELECT = 20;

export const GROUP_NAME_REQUIRED = 'El nombre del grupo es obligatorio.';
export const CHOICE_NAME_REQUIRED = 'El nombre de la opción es obligatorio.';
export const EXTRA_PRICE_INVALID = 'El precio adicional debe ser un entero en pesos, 0 o más, sin puntos.';
export const UNITS_INVALID = 'Las unidades por venta deben ser un número mayor que 0, con hasta 3 decimales.';
export const MIN_INVALID = 'El mínimo debe ser un entero de 0 o más.';
export const MAX_INVALID = `El máximo debe ser un entero entre 1 y ${MAX_SELECT}.`;
export const MIN_ABOVE_MAX = 'El mínimo no puede ser mayor que el máximo.';
export const REQUIRED_MIN = 'Si el grupo es obligatorio, el mínimo debe ser al menos 1.';

export interface GroupDraft {
  name: string;
  required: boolean;
  multiple: boolean;
  minSelect: string;
  maxSelect: string;
}

export interface ChoiceDraft {
  name: string;
  extraPrice: string;
  inventoryItemId: string;
  unitsPerSale: string;
}

export type Direction = 'UP' | 'DOWN';

const INT = /^\d{1,9}$/;
const UNITS = /^\d{1,9}([.,]\d{1,3})?$/;

export function parseUnits(value: string): number {
  return Number(value.trim().replace(',', '.'));
}

/** Validation of the min/max selection of a group; a single-choice group ignores both fields. */
export function selectionErrors(d: Pick<GroupDraft, 'required' | 'multiple' | 'minSelect' | 'maxSelect'>): {
  min?: string;
  max?: string;
} {
  if (!d.multiple) {
    return {};
  }
  const errors: { min?: string; max?: string } = {};
  const min = d.minSelect.trim();
  const max = d.maxSelect.trim();
  if (!INT.test(min)) {
    errors.min = MIN_INVALID;
  }
  if (!INT.test(max) || Number(max) < 1 || Number(max) > MAX_SELECT) {
    errors.max = MAX_INVALID;
  }
  if (!errors.min && !errors.max) {
    if (Number(min) > Number(max)) {
      errors.min = MIN_ABOVE_MAX;
    } else if (d.required && Number(min) < 1) {
      errors.min = REQUIRED_MIN;
    }
  }
  return errors;
}

export function groupBodyOf(d: GroupDraft): OptionGroupBody {
  const multiple = d.multiple;
  return {
    name: d.name.trim(),
    required: d.required,
    multiple,
    minSelect: multiple ? Number(d.minSelect.trim()) : d.required ? 1 : 0,
    maxSelect: multiple ? Number(d.maxSelect.trim()) : 1,
  };
}

export function groupDraftOf(g: OptionGroup | null): GroupDraft {
  return g
    ? { name: g.name, required: g.required, multiple: g.multiple, minSelect: String(g.minSelect), maxSelect: String(g.maxSelect) }
    : { name: '', required: true, multiple: false, minSelect: '1', maxSelect: '1' };
}

export function choiceErrors(d: ChoiceDraft): { name?: string; extraPrice?: string; unitsPerSale?: string } {
  const errors: { name?: string; extraPrice?: string; unitsPerSale?: string } = {};
  if (!d.name.trim()) {
    errors.name = CHOICE_NAME_REQUIRED;
  }
  const price = d.extraPrice.trim();
  if (!INT.test(price) || Number(price) > MAX_EXTRA_PRICE) {
    errors.extraPrice = EXTRA_PRICE_INVALID;
  }
  if (d.inventoryItemId && (!UNITS.test(d.unitsPerSale.trim()) || parseUnits(d.unitsPerSale) <= 0)) {
    errors.unitsPerSale = UNITS_INVALID;
  }
  return errors;
}

export function choiceBodyOf(d: ChoiceDraft): OptionChoiceBody {
  return {
    name: d.name.trim(),
    extraPrice: Number(d.extraPrice.trim()),
    inventoryItemId: d.inventoryItemId ? Number(d.inventoryItemId) : null,
    unitsPerSale: d.inventoryItemId ? parseUnits(d.unitsPerSale) : 1,
  };
}

/** Ids reordered with `id` moved one step; the same array when it cannot move. */
export function moveId(ids: readonly number[], id: number, direction: Direction): readonly number[] {
  const i = ids.indexOf(id);
  const j = direction === 'UP' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) {
    return ids;
  }
  const next = [...ids];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** Adds the group at the end of the assignment, or removes it when it was already assigned. */
export function toggleAssignment(ids: readonly number[], id: number): readonly number[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

/** "Una opción", "Elige de 1 a 3"... summary of how a group is picked. */
export function selectionSummary(g: Pick<OptionGroup, 'required' | 'multiple' | 'minSelect' | 'maxSelect'>): string {
  const need = g.required ? 'Obligatorio' : 'Opcional';
  return g.multiple ? `${need} · varias (${g.minSelect} a ${g.maxSelect})` : `${need} · una sola`;
}

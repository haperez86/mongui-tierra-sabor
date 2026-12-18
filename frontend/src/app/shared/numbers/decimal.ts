import { Pipe, PipeTransform } from '@angular/core';

export interface DecimalOptions {
  /** Digits allowed before the separator (the backend stores `numeric(14,3)`: 11). */
  readonly maxIntegerDigits?: number;
  /** Digits allowed after the separator. */
  readonly maxDecimals?: number;
}

export const DEFAULT_MAX_INTEGER_DIGITS = 11;
export const DEFAULT_MAX_DECIMALS = 3;

/**
 * Normalizes what a person typed into a decimal text with a point separator ("6,85" and "6.85" both become
 * "6.85"). Colombian users type the comma, so both separators are accepted; thousands separators are not (an ambiguous
 * "1.500" is rejected rather than guessed). Returns `null` when the text is not a plain non-negative number within
 * the digit limits. Never rounds: more decimals than allowed is an error.
 */
export function normalizeDecimalText(text: string, options: DecimalOptions = {}): string | null {
  const maxInteger = options.maxIntegerDigits ?? DEFAULT_MAX_INTEGER_DIGITS;
  const maxDecimals = options.maxDecimals ?? DEFAULT_MAX_DECIMALS;
  const clean = text.trim();
  const match = new RegExp(`^(\\d{1,${maxInteger}})(?:[.,](\\d{1,${maxDecimals}}))?$|^[.,](\\d{1,${maxDecimals}})$`).exec(clean);
  if (!match) {
    return null;
  }
  const whole = match[1] ?? '0';
  const fraction = match[2] ?? match[3];
  return fraction === undefined ? whole : `${whole}.${fraction}`;
}

/** The typed decimal as a number (see {@link normalizeDecimalText}), or `null` when it is not valid. */
export function parseDecimalInput(text: string, options: DecimalOptions = {}): number | null {
  const normalized = normalizeDecimalText(text, options);
  return normalized === null ? null : Number(normalized);
}

/**
 * Multiplies a decimal with at most `maxDecimals` decimals by an integer factor without float drift:
 * `scaleDecimal(6.85, 1000)` is exactly `6850`. Returns `null` when the product needs more decimals than allowed.
 */
export function scaleDecimal(value: number, factor: number, maxDecimals: number = DEFAULT_MAX_DECIMALS): number | null {
  const unit = 10 ** maxDecimals;
  const product = Math.round(value * unit) * factor;
  const scaled = Math.round(product);
  return Number.isInteger(product) ? scaled / unit : null;
}

const formatters = new Map<number, Intl.NumberFormat>();

/** es-CO decimal text without trailing zeros: `6.85` -> `6,85`, `1500` -> `1.500`, `1.5` -> `1,5`. */
export function formatDecimal(value: number, maxDecimals: number = DEFAULT_MAX_DECIMALS): string {
  let formatter = formatters.get(maxDecimals);
  if (!formatter) {
    formatter = new Intl.NumberFormat('es-CO', { maximumFractionDigits: maxDecimals });
    formatters.set(maxDecimals, formatter);
  }
  return formatter.format(Number.isFinite(value) ? value : 0);
}

/** A quantity with its unit: `formatMeasure(6.85, 'g')` -> `6,85 g`. */
export function formatMeasure(value: number, unit: string, maxDecimals: number = DEFAULT_MAX_DECIMALS): string {
  const text = formatDecimal(value, maxDecimals);
  return unit ? `${text} ${unit}` : text;
}

/** `{{ 6.85 | quantity: 'g' }}` -> `6,85 g`. Same format on every inventory screen. */
@Pipe({ name: 'quantity' })
export class QuantityPipe implements PipeTransform {
  transform(value: number | string | null | undefined, unit = ''): string {
    if (value === null || value === undefined || value === '') {
      return '—';
    }
    return formatMeasure(Number(value), unit);
  }
}

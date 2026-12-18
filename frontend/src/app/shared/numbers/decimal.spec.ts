import { QuantityPipe, formatDecimal, formatMeasure, normalizeDecimalText, parseDecimalInput, scaleDecimal } from './decimal';

describe('normalizeDecimalText', () => {
  it('accepts both the point and the Colombian comma as separator', () => {
    expect(normalizeDecimalText('6.85')).toBe('6.85');
    expect(normalizeDecimalText('6,85')).toBe('6.85');
    expect(normalizeDecimalText(' 12 ')).toBe('12');
    expect(normalizeDecimalText(',5')).toBe('0.5');
    expect(normalizeDecimalText('0,001')).toBe('0.001');
  });

  it('rejects what is not a plain number or has more decimals than allowed (never rounds)', () => {
    for (const bad of ['', 'abc', '6,8512', '6.8512', '-1', '1,5,2', '1.500,5', '6,', '1e3', '12345678901234']) {
      expect(normalizeDecimalText(bad)).toBeNull();
    }
    expect(normalizeDecimalText('6,85', { maxDecimals: 1 })).toBeNull();
  });
});

describe('parseDecimalInput', () => {
  it('turns the typed text into a number', () => {
    expect(parseDecimalInput('6,85')).toBe(6.85);
    expect(parseDecimalInput('6.85')).toBe(6.85);
    expect(parseDecimalInput('x')).toBeNull();
  });
});

describe('scaleDecimal', () => {
  it('multiplies without floating point drift', () => {
    expect(scaleDecimal(6.85, 1)).toBe(6.85);
    expect(scaleDecimal(6.85, 1000)).toBe(6850);
    expect(scaleDecimal(0.1, 3)).toBe(0.3);
    expect(scaleDecimal(0.25, 500)).toBe(125);
  });

  it('is null when the product needs more decimals than the stored scale', () => {
    expect(scaleDecimal(0.001, 0.5)).toBeNull();
  });
});

describe('formatDecimal / formatMeasure / QuantityPipe', () => {
  it('uses es-CO separators and drops trailing zeros', () => {
    expect(formatDecimal(6.85)).toBe('6,85');
    expect(formatDecimal(1500)).toBe('1.500');
    expect(formatDecimal(1.5)).toBe('1,5');
    expect(formatMeasure(6.85, 'g')).toBe('6,85 g');
    expect(formatMeasure(3, '')).toBe('3');
  });

  it('formats through the pipe and shows a dash when empty', () => {
    const pipe = new QuantityPipe();
    expect(pipe.transform(6.85, 'g')).toBe('6,85 g');
    expect(pipe.transform('0.5', 'ml')).toBe('0,5 ml');
    expect(pipe.transform(null, 'g')).toBe('—');
  });
});

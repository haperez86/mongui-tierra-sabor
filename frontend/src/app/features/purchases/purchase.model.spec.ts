import { lineSubtotal, parseCost, parseQuantity } from './purchase.model';

describe('parseQuantity', () => {
  it('accepts comma or point and up to 3 decimals, and returns the exact text', () => {
    expect(parseQuantity('5')).toBe('5');
    expect(parseQuantity(' 4,25 ')).toBe('4.25');
    expect(parseQuantity('0.001')).toBe('0.001');
  });

  it('rejects zero, negatives, letters, empty text and a 4th decimal', () => {
    for (const bad of ['', '0', '0.000', '-1', 'abc', '1,2,3', '1.0001', '123456789012']) {
      expect(parseQuantity(bad), bad).toBeNull();
    }
  });
});

describe('parseCost', () => {
  it('accepts whole pesos, also typed with thousand separators', () => {
    expect(parseCost('3000')).toBe(3000);
    expect(parseCost('12.500')).toBe(12500);
    expect(parseCost('100000000')).toBe(100_000_000);
  });

  it('rejects zero, negatives, decimals, empty text and what is over the maximum', () => {
    for (const bad of ['', '0', '-5', '3.5x', 'abc', '100000001', '1234567890']) {
      expect(parseCost(bad), bad).toBeNull();
    }
  });
});

describe('lineSubtotal', () => {
  it('multiplies exactly and rounds half up to the peso, like the server', () => {
    expect(lineSubtotal('5', 3000)).toBe(15000);
    expect(lineSubtotal('4.2', 3333)).toBe(13999); // 13998.6
    expect(lineSubtotal('0.5', 3001)).toBe(1501); // 1500.5 rounds up
    expect(lineSubtotal('0.001', 1)).toBe(0);
    expect(lineSubtotal('2.5', 3)).toBe(8); // 7.5
  });

  it('does not lose precision with big numbers', () => {
    expect(lineSubtotal('99999999999', 100_000_000)).toBeNull(); // does not fit a safe integer: refused, never wrong
    expect(lineSubtotal('1000000', 99_999_999)).toBe(99_999_999_000_000);
  });
});

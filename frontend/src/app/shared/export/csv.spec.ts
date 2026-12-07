import { csvCell, csvLine, toCsv } from './csv';

describe('csv', () => {
  it('writes numbers raw (decimals with comma) and leaves null/undefined empty', () => {
    expect(csvCell(1500000)).toBe('1500000');
    expect(csvCell(12.3)).toBe('12,3');
    expect(csvCell(-20000)).toBe('-20000');
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
  });

  it('quotes text with the separator, quotes or line breaks, and doubles inner quotes', () => {
    expect(csvCell('a;b')).toBe('"a;b"');
    expect(csvCell('dijo "hola"')).toBe('"dijo ""hola"""');
    expect(csvCell('uno\ndos')).toBe('"uno\ndos"');
    expect(csvCell('Café con leche')).toBe('Café con leche');
  });

  it('neutralizes text a spreadsheet would run as a formula', () => {
    expect(csvCell('=1+1')).toBe("'=1+1");
    expect(csvCell('+57 300')).toBe("'+57 300");
    expect(csvCell('@cmd')).toBe("'@cmd");
    expect(csvCell('-x')).toBe("'-x");
  });

  it('builds a file with BOM, title, headers, rows, totals and blank-line separated blocks', () => {
    const csv = toCsv([
      { title: 'Ventas', headers: ['Medio', 'Total'], rows: [['Efectivo', 100], ['Nequi', 50]], totals: ['Total', 150] },
      { headers: ['A'], rows: [['x']] },
    ]);
    expect(csv).toBe('﻿Ventas\r\nMedio;Total\r\nEfectivo;100\r\nNequi;50\r\nTotal;150\r\n\r\nA\r\nx\r\n');
    expect(csvLine(['a', 1])).toBe('a;1');
  });
});

/**
 * CSV for Excel (Spanish locale): UTF-8 with BOM, `;` as the separator, CRLF line ends, text quoted when needed.
 * It is a plain table: one header row, the data rows and, when the data allows it, a totals row. No `.xlsx` library is
 * installed and adding one only to write tables is not justified; Excel opens this file directly.
 */
export type CsvCell = string | number | null | undefined;

const SEPARATOR = ';';
const EOL = '\r\n';
const BOM = '﻿';

/** One cell. Text that a spreadsheet would run as a formula (`=`, `+`, `-`, `@`) is neutralized with a leading apostrophe. */
export function csvCell(value: CsvCell): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value).replace('.', ',') : '';
  }
  let text = value;
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function csvLine(cells: readonly CsvCell[]): string {
  return cells.map(csvCell).join(SEPARATOR);
}

/** A block of the file: an optional title, headers, rows and an optional totals row, with its own blank-line separation. */
export interface CsvBlock {
  readonly title?: string;
  readonly headers: readonly string[];
  readonly rows: readonly (readonly CsvCell[])[];
  readonly totals?: readonly CsvCell[];
}

export function toCsv(blocks: readonly CsvBlock[]): string {
  const parts = blocks.map((b) => {
    const lines: string[] = [];
    if (b.title) lines.push(csvLine([b.title]));
    lines.push(csvLine(b.headers));
    for (const row of b.rows) lines.push(csvLine(row));
    if (b.totals) lines.push(csvLine(b.totals));
    return lines.join(EOL);
  });
  return BOM + parts.join(EOL + EOL) + EOL;
}

/** Saves `content` as a file through a temporary link (no server round trip). */
export function downloadCsv(filename: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

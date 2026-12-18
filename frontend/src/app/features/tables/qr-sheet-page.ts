import { httpResource } from '@angular/common/http';
import { Component, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { QrCode, qrPath } from '../../shared/qr/qr-code';
import { TableAccess } from './tables.model';
import { TABLES_URL } from './tables.service';

/**
 * Printable QR sheet (Administrator): one card per active table, 2 columns x 3 rows per A4 page when printed and a
 * single column on phones. The PIN is printed with the QR so the table card also works as a backup.
 */
@Component({
  selector: 'app-qr-sheet-page',
  imports: [QrCode, RouterLink],
  templateUrl: './qr-sheet-page.html',
  styleUrl: './qr-sheet-page.scss',
})
export class QrSheetPage {
  protected readonly sheet = httpResource<TableAccess[]>(() => `${TABLES_URL}/qr-sheet`);
  protected readonly cards = computed(() =>
    this.sheet.hasValue() ? [...this.sheet.value()].sort((a, b) => a.number - b.number) : [],
  );

  protected print(): void {
    window.print();
  }

  /** Downloads the QR of one table as an SVG file, ready to print or send. */
  protected download(card: TableAccess): void {
    const { size, d } = qrPath(card.qr);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="512" height="512" shape-rendering="crispEdges">` +
      `<rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `qr-mesa-${card.number}.svg`;
    link.click();
    URL.revokeObjectURL(url);
  }
}

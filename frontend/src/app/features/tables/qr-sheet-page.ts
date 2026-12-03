import { httpResource } from '@angular/common/http';
import { Component, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { QrCode } from '../../shared/qr/qr-code';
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
}

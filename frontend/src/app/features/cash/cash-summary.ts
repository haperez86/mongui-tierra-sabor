import { Component, input } from '@angular/core';
import { CopCurrencyPipe } from '../../shared/pipes/cop-currency.pipe';
import { CashSession } from './cash.model';

/** Open-register summary (base, cash sales, in, out and expected cash), shared by Caja and Arqueo. Figures come from the server. */
@Component({
  selector: 'app-cash-summary',
  imports: [CopCurrencyPipe],
  templateUrl: './cash-summary.html',
  styleUrl: './cash-summary.scss',
})
export class CashSummary {
  readonly session = input.required<CashSession>();
}

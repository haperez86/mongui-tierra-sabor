import { Component, input } from '@angular/core';
import { CopCurrencyPipe } from '../../shared/pipes/cop-currency.pipe';
import { MethodReconciliation } from './cash.model';

/**
 * Read-only recap of the electronic methods of a session: registered sales, verified amount and difference per method.
 * Apart from the cash figures on purpose: these amounts are not in the drawer. Renders nothing without methods.
 */
@Component({
  selector: 'app-electronic-recap',
  imports: [CopCurrencyPipe],
  template: `
    @if (methods().length > 0) {
      <section class="recap" data-testid="electronic-recap" aria-label="Medios electrónicos">
        <h3 class="recap-title">Medios electrónicos <span class="muted">(no son efectivo del cajón)</span></h3>
        <ul>
          @for (m of methods(); track m.code) {
            <li data-testid="recap-row" [attr.data-method]="m.code">
              <b>{{ m.name }}</b>
              <span>Ventas {{ m.sales | cop }}</span>
              @if (m.reported === null) {
                <span class="muted" data-testid="recap-reported">Sin verificar</span>
              } @else {
                <span data-testid="recap-reported">Verificado {{ m.reported | cop }}</span>
                <span data-testid="recap-difference" [class.short]="(m.difference ?? 0) < 0">Diferencia {{ m.difference | cop }}</span>
              }
            </li>
          }
        </ul>
      </section>
    }
  `,
  styles: `
    .recap { margin-top: 12px; }
    .recap-title { margin: 0 0 6px; font-size: 15px; }
    ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
    li { display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: baseline; }
    .short { color: var(--danger); }
  `,
})
export class ElectronicRecap {
  readonly methods = input.required<readonly MethodReconciliation[]>();
}

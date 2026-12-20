import { Component, input } from '@angular/core';

/** One line of the before/after comparison. `after` equal to `before` means the value does not change. */
export interface SummaryRow {
  readonly label: string;
  readonly before: string;
  readonly after: string;
}

/**
 * Before/after table of a correction, built only from data the list already sent plus the deterministic result of the
 * action (e.g. item "Cancelado"). Changed rows are marked with text ("cambia"), never only with color.
 */
@Component({
  selector: 'app-correction-summary',
  template: `
    <table class="summary-table">
      <caption>{{ caption() }}</caption>
      <thead>
        <tr>
          <th scope="col">Dato</th>
          <th scope="col">Antes</th>
          <th scope="col">Después</th>
        </tr>
      </thead>
      <tbody>
        @for (r of rows(); track r.label) {
          <tr data-testid="summary-row" [class.changed]="r.before !== r.after">
            <th scope="row">{{ r.label }}</th>
            <td data-testid="summary-before">{{ r.before }}</td>
            <td data-testid="summary-after">
              {{ r.after }}
              @if (r.before !== r.after) {
                <span class="tag">cambia</span>
              }
            </td>
          </tr>
        }
      </tbody>
    </table>
  `,
  styles: `
    :host {
      display: block;
      margin: 0 0 14px;
    }
    .summary-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 14px;
      table-layout: fixed;
    }
    caption {
      text-align: left;
      font-weight: 700;
      padding-bottom: 6px;
    }
    th,
    td {
      text-align: left;
      padding: 7px 6px;
      border-top: 1px solid var(--line);
      vertical-align: top;
      overflow-wrap: anywhere;
    }
    thead th {
      color: var(--muted);
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.6px;
      border-top: 0;
    }
    tbody th {
      font-weight: 600;
      color: var(--muted);
    }
    tr.changed td:last-child {
      font-weight: 700;
    }
    .tag {
      display: inline-block;
      margin-left: 4px;
      padding: 0 6px;
      border: 1px solid var(--danger-line);
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      color: var(--danger);
      background: var(--danger-bg);
    }
  `,
})
export class CorrectionSummary {
  readonly caption = input('Resumen del cambio');
  readonly rows = input.required<readonly SummaryRow[]>();
}

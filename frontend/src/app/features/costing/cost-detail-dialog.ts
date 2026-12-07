import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { problemMessage } from '../../core/http/problem';
import { Dialog } from '../../shared/dialog/dialog';
import {
  COST_STATUS_HINTS,
  COST_STATUS_LABELS,
  ProductCost,
  costText,
  formatAmount,
  formatPercent,
  formatPesos,
  formatUnitCost,
} from './costing.model';
import { CostingService } from './costing.service';

/** Ingredient breakdown of one product: quantity, last purchase cost per base unit, line cost and where the cost comes from. */
@Component({
  selector: 'app-cost-detail-dialog',
  imports: [Dialog, DatePipe],
  templateUrl: './cost-detail-dialog.html',
  styleUrl: './cost-detail-dialog.scss',
})
export class CostDetailDialog implements OnInit {
  readonly #service = inject(CostingService);

  readonly productId = input.required<number>();
  readonly closed = output<void>();

  protected readonly detail = signal<ProductCost | null>(null);
  protected readonly failed = signal<string | null>(null);
  protected readonly statusLabels = COST_STATUS_LABELS;
  protected readonly hints = COST_STATUS_HINTS;
  protected readonly pesos = formatPesos;
  protected readonly unitCost = formatUnitCost;
  protected readonly percent = formatPercent;
  protected readonly amount = formatAmount;
  protected readonly costText = costText;

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.failed.set(null);
    try {
      this.detail.set(await this.#service.get(this.productId()));
    } catch (e) {
      this.failed.set(problemMessage(e, 'No se pudo cargar el detalle del costo.'));
    }
  }
}

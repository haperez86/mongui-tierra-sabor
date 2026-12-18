import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ItemStatus } from '../../features/accounts/accounts.model';
import { Icon } from '../icons/icon';
import { STATUS_META } from './status-meta';

/** Dish state as icon + text on its own color, so it is never conveyed by color alone. */
@Component({
  selector: 'app-status-chip',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="chip" [class]="'chip ' + meta().css"><app-icon [name]="meta().icon" [size]="16" />{{ meta().label }}</span>`,
  styleUrl: './status-chip.scss',
})
export class StatusChip {
  readonly status = input.required<ItemStatus>();
  protected readonly meta = computed(() => STATUS_META[this.status()]);
}

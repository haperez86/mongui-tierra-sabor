import { CdkTrapFocus } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output } from '@angular/core';
import { lockScroll } from '../scroll-lock';

let nextId = 0;

/**
 * Responsive dialog shell. Full-screen sheet on phones (header and actions pinned, body scrolls), centered
 * modal from tablet width. Closes with Escape, the backdrop or the X button unless `busy`.
 * Focus is trapped while open and the page behind does not scroll.
 *
 * Usage: put the form fields as content and the buttons in an element with the `dialogActions` attribute;
 * a submit button outside the <form> uses `form="<form id>"`.
 */
@Component({
  selector: 'app-dialog',
  imports: [CdkTrapFocus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './dialog.scss',
  host: { '(document:keydown.escape)': 'requestClose()' },
  template: `
    <div class="backdrop" (click)="requestClose()">
      <section
        class="sheet"
        role="dialog"
        aria-modal="true"
        [attr.aria-labelledby]="titleId"
        cdkTrapFocus
        [cdkTrapFocusAutoCapture]="true"
        (click)="$event.stopPropagation()"
      >
        <header class="head">
          <h2 [id]="titleId">{{ title() }}</h2>
          <button type="button" class="icon-btn" aria-label="Cerrar" [disabled]="busy()" (click)="requestClose()">
            ×
          </button>
        </header>
        <div class="body"><ng-content /></div>
        <footer class="actions"><ng-content select="[dialogActions]" /></footer>
      </section>
    </div>
  `,
})
export class Dialog {
  readonly title = input.required<string>();
  /** While busy (saving) the dialog cannot be dismissed. */
  readonly busy = input(false);
  readonly closed = output<void>();

  protected readonly titleId = `dialog-title-${nextId++}`;

  constructor() {
    const release = lockScroll();
    inject(DestroyRef).onDestroy(release);
  }

  protected requestClose(): void {
    if (!this.busy()) {
      this.closed.emit();
    }
  }
}

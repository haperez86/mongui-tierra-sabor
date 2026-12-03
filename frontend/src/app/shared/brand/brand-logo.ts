import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Monguí logo: the round emblem (public/mongui-logo.png, taken from the demo) plus, optionally, the
 * "Monguí · Tierra y Sabor" wordmark. `size` is the emblem diameter in px; `layout` is `inline` (emblem
 * left of the text, sidebar/drawer) or `stacked` (centered, login).
 */
@Component({
  selector: 'app-brand-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
      max-width: 100%;
    }

    :host(.stacked) {
      flex-direction: column;
      text-align: center;
    }

    img {
      display: block;
      flex: none;
      border-radius: 50%;
      object-fit: cover;
      background: var(--white);
      box-shadow: var(--shadow);
    }

    .words {
      display: grid;
      gap: 2px;
      min-width: 0;
      font-family: var(--font-title);
      line-height: 1.1;
    }

    strong {
      font-size: 20px;
      letter-spacing: -0.3px;
    }

    span {
      color: var(--muted);
      font: 12px/1.2 var(--font-body);
    }
  `,
  host: { '[class.stacked]': "layout() === 'stacked'" },
  template: `
    <img
      src="mongui-logo.png"
      [attr.width]="size()"
      [attr.height]="size()"
      [style.width.px]="size()"
      [style.height.px]="size()"
      alt="Monguí, Tierra y Sabor"
    />
    @if (showText()) {
      <span class="words" aria-hidden="true">
        <strong>Monguí</strong>
        <span>Tierra y Sabor</span>
      </span>
    }
  `,
})
export class BrandLogo {
  /** Emblem diameter in px. */
  readonly size = input(72);
  readonly layout = input<'inline' | 'stacked'>('inline');
  readonly showText = input(true);
}

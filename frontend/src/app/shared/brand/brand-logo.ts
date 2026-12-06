import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Monguí logo: the round emblem (public/mongui-logo.png, taken from the demo). The image already carries the
 * "Monguí Tierra y Sabor" lettering, so no text is rendered next to it. `size` is the diameter in px.
 */
@Component({
  selector: 'app-brand-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      min-width: 0;
      max-width: 100%;
    }

    img {
      display: block;
      flex: none;
      border-radius: 50%;
      object-fit: cover;
      background: var(--white);
      box-shadow: var(--shadow);
    }
  `,
  template: `
    <img
      src="mongui-logo.png"
      [attr.width]="size()"
      [attr.height]="size()"
      [style.width.px]="size()"
      [style.height.px]="size()"
      alt="Monguí, Tierra y Sabor"
    />
  `,
})
export class BrandLogo {
  /** Emblem diameter in px. */
  readonly size = input(72);
}

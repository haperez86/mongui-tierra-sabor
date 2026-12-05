import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type IconName = 'home' | 'users' | 'menu' | 'close' | 'logout' | 'carta' | 'mesa' | 'qr' | 'inventario' | 'bell' | 'cuenta';

/** Strokes (viewBox 24x24) of each icon; inline SVG so there are no glyph or library dependencies. */
export const ICON_PATHS: Readonly<Record<IconName, readonly string[]>> = {
  home: ['M3 11l9-8 9 8', 'M5 10v10h14V10', 'M10 20v-6h4v6'],
  users: ['M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M3 20a6 6 0 0 1 12 0', 'M16 5.5a3 3 0 0 1 0 5.5', 'M18 14.5A6 6 0 0 1 21 20'],
  menu: ['M4 6h16', 'M4 12h16', 'M4 18h16'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  logout: ['M9 4H5v16h4', 'M16 8l4 4-4 4', 'M20 12H9'],
  // Open menu card: a folded sheet with text lines.
  carta: ['M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4z', 'M9 9h6', 'M9 13h6'],
  // Table seen from the side: top and two legs.
  mesa: ['M3 9h18', 'M5 9v10', 'M19 9v10', 'M9 9v5', 'M15 9v5'],
  // Open box: lid line, body and a front slot.
  inventario: ['M3 8l9-4 9 4-9 4-9-4z', 'M3 8v9l9 4 9-4V8', 'M12 12v9'],
  // Bell: dome with a clapper.
  bell: ['M6 17h12l-1.5-2V11a4.5 4.5 0 0 0-9 0v4L6 17z', 'M10 20a2 2 0 0 0 4 0'],
  // Receipt: a sheet with a zigzag foot and two text lines.
  cuenta: ['M6 3h12v18l-3-2-3 2-3-2-3 2V3z', 'M9 8h6', 'M9 12h6'],
  qr: ['M4 4h6v6H4z', 'M14 4h6v6h-6z', 'M4 14h6v6H4z', 'M14 14h2v2h-2z', 'M18 14h2v6h-4', 'M14 18h2v2h-2z'],
};

/** Decorative SVG icon; inherits color via `currentColor` and takes its size from `size`. */
@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', style: 'display: inline-flex; flex: none' },
  template: `
    <svg
      [attr.width]="size()"
      [attr.height]="size()"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      @for (d of paths(); track d) {
        <path [attr.d]="d" />
      }
    </svg>
  `,
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly size = input(20);
  protected readonly paths = computed(() => ICON_PATHS[this.name()]);
}

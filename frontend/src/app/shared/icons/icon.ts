import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type IconName =
  | 'home' | 'users' | 'menu' | 'close' | 'logout' | 'carta' | 'mesa' | 'qr' | 'inventario' | 'bell' | 'cuenta'
  | 'dashboard' | 'pedidos' | 'caja' | 'arqueo' | 'historial' | 'cocina' | 'informes' | 'cobros' | 'more' | 'settings' | 'cart' | 'truck' | 'costos'
  | 'clock' | 'flame' | 'check' | 'check-all' | 'ban' | 'undo' | 'alert' | 'opciones' | 'arrow-up' | 'arrow-down' | 'pencil';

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
  // Indicator panel: four tiles of different size.
  dashboard: ['M4 4h7v8H4z', 'M13 4h7v4h-7z', 'M13 10h7v10h-7z', 'M4 14h7v6H4z'],
  // Clipboard with order lines.
  pedidos: ['M9 4h6v3H9z', 'M7 5.5H5.5v15h13v-15H17', 'M9 12h6', 'M9 16h4'],
  // Cash register: display, body and keys.
  caja: ['M7 3h10v6H7z', 'M4 9h16v11H4z', 'M8 13h2', 'M12 13h4', 'M8 16.5h8'],
  // Calculator: body, display and keypad dots.
  arqueo: ['M6 3h12v18H6z', 'M9 6h6v3H9z', 'M9 13h.01', 'M12 13h.01', 'M15 13h.01', 'M9 17h.01', 'M12 17h.01', 'M15 17h.01'],
  // Clock with a back arrow: history.
  historial: ['M3 12a9 9 0 1 0 3-6.7', 'M3 4v5h5', 'M12 8v4.5l3 2'],
  // Chef hat.
  cocina: ['M7 15a4 4 0 0 1-.5-7.9A4 4 0 0 1 12 4.5a4 4 0 0 1 5.5 2.6A4 4 0 0 1 17 15', 'M7 15v5h10v-5', 'M7 18h10'],
  // Bar chart.
  informes: ['M4 20h16', 'M7 20v-7', 'M12 20V6', 'M17 20v-10'],
  // Payment card.
  cobros: ['M3 6h18v12H3z', 'M3 10h18', 'M7 15h3'],
  // Three dots: the "Más" entry of the mobile bar.
  more: ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'],
  // Gear (settings).
  settings: ['M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z'],
  // Shopping cart: handle, basket and two wheels (compras).
  cart: ['M3 4h2l2.2 11h10.6l2-8H6.3', 'M10 19.5a1 1 0 1 1-2 0 1 1 0 0 1 2 0z', 'M18 19.5a1 1 0 1 1-2 0 1 1 0 0 1 2 0z'],
  // Delivery truck: cargo box, cab and two wheels (proveedores).
  truck: ['M3 6h11v10H3z', 'M14 9h4l3 3v4h-7', 'M8.5 18.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z', 'M18.5 18.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z'],
  // Price tag with a coin mark (costos y rentabilidad).
  costos: ['M4 12V5h7l9 9-7 7-9-9z', 'M8 8.5h.01', 'M13 12.5l3 3'],
  // Clock: pending dishes and elapsed time.
  clock: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 7v5l3 2'],
  // Flame: in preparation.
  flame: ['M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2.5-4.5C9.5 10.5 10.5 11 11 12c1-3 1-6 1-9z'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  'check-all': ['M2.5 12.5L7 17l8-9.5', 'M12 15.5l1.5 1.5L21.5 7.5'],
  ban: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M5.6 5.6l12.8 12.8'],
  undo: ['M9 7L4 12l5 5', 'M4 12h9a5 5 0 0 1 0 10h-4'],
  alert: ['M12 3l10 18H2L12 3z', 'M12 10v5', 'M12 18h.01'],
  // Sliders: option groups (sabor, marca, tipo).
  opciones: ['M4 7h10', 'M18 7h2', 'M16 5v4', 'M4 17h2', 'M10 17h10', 'M8 15v4'],
  'arrow-up': ['M12 19V5', 'M6 11l6-6 6 6'],
  'arrow-down': ['M12 5v14', 'M6 13l6 6 6-6'],
  pencil: ['M4 20l1-4L16 5l3 3L8 19l-4 1z', 'M14 7l3 3'],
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

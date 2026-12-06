import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import qrcode from 'qrcode-generator';

/** Quiet zone around the symbol, in modules (the QR specification asks for 4). */
const QUIET_ZONE = 4;

export interface QrPath {
  /** Side of the square viewBox, in modules, quiet zone included. */
  readonly size: number;
  /** One SVG path: a horizontal run of dark modules per subpath. */
  readonly d: string;
}

/** Encodes `content` (error correction M) as an SVG path; the same content always gives the same path. */
export function qrPath(content: string): QrPath {
  const qr = qrcode(0, 'M');
  qr.addData(content);
  qr.make();
  const count = qr.getModuleCount();
  const runs: string[] = [];
  for (let row = 0; row < count; row++) {
    let col = 0;
    while (col < count) {
      if (!qr.isDark(row, col)) {
        col++;
        continue;
      }
      const start = col;
      while (col < count && qr.isDark(row, col)) {
        col++;
      }
      runs.push(`M${start + QUIET_ZONE} ${row + QUIET_ZONE}h${col - start}v1h-${col - start}z`);
    }
  }
  return { size: count + QUIET_ZONE * 2, d: runs.join('') };
}

/** QR as inline SVG: scales to its container, crisp when printed, no canvas or image request. */
@Component({
  selector: 'app-qr-code',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: block' },
  template: `
    <svg
      [attr.viewBox]="'0 0 ' + qr().size + ' ' + qr().size"
      role="img"
      [attr.aria-label]="label()"
      shape-rendering="crispEdges"
      style="display: block; width: 100%; height: auto; background: #fff"
    >
      <path [attr.d]="qr().d" fill="#000" />
    </svg>
  `,
})
export class QrCode {
  readonly content = input.required<string>();
  readonly label = input('Código QR');
  protected readonly qr = computed(() => qrPath(this.content()));
}

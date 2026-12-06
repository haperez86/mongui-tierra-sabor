import { TestBed } from '@angular/core/testing';
import { QrCode, qrPath } from './qr-code';

const CONTENT = 'MONGUI:MESA:12:abcdefghijklmnopqrstuv';

describe('qrPath', () => {
  it('is deterministic and depends on the content', () => {
    expect(qrPath(CONTENT)).toEqual(qrPath(CONTENT));
    expect(qrPath(CONTENT).d).not.toEqual(qrPath('MONGUI:MESA:13:abcdefghijklmnopqrstuv').d);
  });

  it('adds the 4-module quiet zone around a symbol that starts with a 7-module finder pattern', () => {
    const { size, d } = qrPath(CONTENT);
    expect((size - 8) % 4).toBe(1); // modules = 17 + 4 * version
    expect(d.startsWith('M4 4h7v1h-7z')).toBe(true);
  });
});

describe('QrCode', () => {
  it('renders one accessible SVG with a single path', () => {
    const fixture = TestBed.createComponent(QrCode);
    fixture.componentRef.setInput('content', CONTENT);
    fixture.componentRef.setInput('label', 'QR de la mesa 12');
    fixture.detectChanges();
    const svg: SVGElement = fixture.nativeElement.querySelector('svg');
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toBe('QR de la mesa 12');
    expect(svg.querySelectorAll('path').length).toBe(1);
  });
});

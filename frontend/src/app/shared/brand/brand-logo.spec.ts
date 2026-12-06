import { TestBed } from '@angular/core/testing';
import { BrandLogo } from './brand-logo';

describe('BrandLogo', () => {
  it('renders only the emblem image (it already contains the "Monguí Tierra y Sabor" lettering)', () => {
    const fixture = TestBed.createComponent(BrandLogo);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    const img = el.querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('alt')).toBe('Monguí, Tierra y Sabor');
    // No duplicated wordmark next to the image.
    expect(el.textContent?.trim()).toBe('');
    expect(el.querySelector('.words')).toBeNull();
  });

  it('uses the requested emblem size', () => {
    const fixture = TestBed.createComponent(BrandLogo);
    fixture.componentRef.setInput('size', 120);
    fixture.detectChanges();
    const img = (fixture.nativeElement as HTMLElement).querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('width')).toBe('120');
    expect(img.getAttribute('height')).toBe('120');
  });
});

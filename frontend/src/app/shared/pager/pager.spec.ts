import { TestBed } from '@angular/core/testing';
import { Pager } from './pager';

describe('Pager', () => {
  function render(total: number, page: number, size = 10) {
    const fixture = TestBed.createComponent(Pager);
    fixture.componentRef.setInput('total', total);
    fixture.componentRef.setInput('page', page);
    fixture.componentRef.setInput('size', size);
    fixture.detectChanges();
    return fixture;
  }
  const q = (f: { nativeElement: HTMLElement }, id: string) => f.nativeElement.querySelector<HTMLButtonElement | HTMLSelectElement>(`[data-testid="${id}"]`);

  it('shows "Mostrando X–Y de N" and the three page sizes', () => {
    const f = render(45, 1);
    expect(q(f, 'pager-range')?.textContent?.trim()).toBe('Mostrando 11–20 de 45');
    expect(Array.from(q(f, 'pager-size')!.querySelectorAll('option')).map((o) => o.textContent?.trim())).toEqual(['10', '20', '50']);
  });

  it('the last page ends at the total, and Siguiente is disabled there; Anterior is disabled on the first', () => {
    const last = render(45, 4);
    expect(q(last, 'pager-range')?.textContent?.trim()).toBe('Mostrando 41–45 de 45');
    expect((q(last, 'pager-next') as HTMLButtonElement).disabled).toBe(true);
    expect((q(last, 'pager-prev') as HTMLButtonElement).disabled).toBe(false);
    const first = render(45, 0);
    expect((q(first, 'pager-prev') as HTMLButtonElement).disabled).toBe(true);
  });

  it('emits the next/previous page and the new size', () => {
    const f = render(45, 1);
    const pages: number[] = [];
    const sizes: number[] = [];
    f.componentInstance.pageChange.subscribe((p) => pages.push(p));
    f.componentInstance.sizeChange.subscribe((s) => sizes.push(s));
    q(f, 'pager-next')?.click();
    q(f, 'pager-prev')?.click();
    const select = q(f, 'pager-size') as HTMLSelectElement;
    select.value = '50';
    select.dispatchEvent(new Event('change'));
    expect(pages).toEqual([2, 0]);
    expect(sizes).toEqual([50]);
  });

  it('does not show for a list that fits in the smallest page', () => {
    expect(q(render(10, 0), 'pager')).toBeNull();
    expect(q(render(0, 0), 'pager')).toBeNull();
  });

  it('disables the controls while a server page is loading', () => {
    const fixture = TestBed.createComponent(Pager);
    fixture.componentRef.setInput('total', 45);
    fixture.componentRef.setInput('page', 1);
    fixture.componentRef.setInput('size', 10);
    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();
    expect((q(fixture, 'pager-next') as HTMLButtonElement).disabled).toBe(true);
    expect((q(fixture, 'pager-prev') as HTMLButtonElement).disabled).toBe(true);
  });
});

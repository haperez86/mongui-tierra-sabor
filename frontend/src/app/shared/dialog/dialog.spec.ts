import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Dialog } from './dialog';

@Component({
  imports: [Dialog],
  template: `
    <app-dialog title="Prueba" [busy]="busy()" (closed)="closes = closes + 1">
      <p id="body">contenido</p>
      <div dialogActions><button type="button" id="act">Aceptar</button></div>
    </app-dialog>
  `,
})
class Host {
  readonly busy = signal(false);
  closes = 0;
}

describe('Dialog', () => {
  afterEach(() => document.body.classList.remove('scroll-locked'));

  function create() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    return { fixture, host: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  it('is a labelled modal dialog with projected body and actions', () => {
    const { el } = create();
    const dialog = el.querySelector('[role="dialog"]')!;
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(el.querySelector(`#${dialog.getAttribute('aria-labelledby')}`)?.textContent?.trim()).toBe('Prueba');
    expect(el.querySelector('.body #body')).not.toBeNull();
    expect(el.querySelector('.actions #act')).not.toBeNull();
  });

  it('locks the page scroll while open and releases it when destroyed', () => {
    const { fixture } = create();
    expect(document.body.classList.contains('scroll-locked')).toBe(true);
    fixture.destroy();
    expect(document.body.classList.contains('scroll-locked')).toBe(false);
  });

  it('closes with Escape, the backdrop and the X button', () => {
    const { host, el, fixture } = create();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    el.querySelector<HTMLElement>('.backdrop')!.click();
    el.querySelector<HTMLButtonElement>('header button')!.click();
    fixture.detectChanges();
    expect(host.closes).toBe(3);
  });

  it('a click inside the sheet does not close it', () => {
    const { host, el } = create();
    el.querySelector<HTMLElement>('.sheet')!.click();
    expect(host.closes).toBe(0);
  });

  it('cannot be dismissed while busy', () => {
    const { host, el, fixture } = create();
    host.busy.set(true);
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    el.querySelector<HTMLElement>('.backdrop')!.click();
    expect(el.querySelector<HTMLButtonElement>('header button')!.disabled).toBe(true);
    expect(host.closes).toBe(0);
  });
});

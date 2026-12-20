import { afterNextRender, Directive, ElementRef, inject } from '@angular/core';

/**
 * Gives the host the focus when the dialog opens (the shared Dialog only focuses its first tabbable, the close button).
 * Destructive dialogs use it on "Cancelar" so Enter/Space never confirms by accident. Also marked `cdkFocusInitial` in
 * the templates so the dialog's focus trap agrees.
 */
@Directive({ selector: '[appInitialFocus]' })
export class InitialFocus {
  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => el.focus());
  }
}

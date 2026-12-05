import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { AlertBanner } from './alert-banner';
import { AlertSound } from './alert-sound';
import { CommandCompleteNotification, ReadyNotification } from './alerts.model';
import { AlertsService } from './alerts.service';

const N: ReadyNotification = {
  id: 77, status: 'CREATED', eventSeq: 214, itemId: 22, commandId: 7, accountId: 1041, table: 4,
  product: 'Papas fritas', quantity: 2, note: 'sin sal', readyAt: '2026-12-02T18:09:40Z',
};

const C: CommandCompleteNotification = { id: 90, status: 'CREATED', eventSeq: 300, commandId: 7, accountId: 1041, table: 4, sequence: 2 };

describe('AlertBanner', () => {
  const alerts = signal<readonly ReadyNotification[]>([]);
  const completions = signal<readonly CommandCompleteNotification[]>([]);
  const pulse = signal(0);
  const dismiss = vi.fn();
  const enable = vi.fn();
  const notify = vi.fn();
  const soundState = signal<'off' | 'on' | 'blocked'>('off');
  let root: HTMLElement;

  async function create(): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AlertsService, useValue: { alerts, completions, pulse, dismiss } },
        { provide: AlertSound, useValue: { state: soundState, vibrationSupported: false, enable, notify } },
      ],
    });
    const fixture = TestBed.createComponent(AlertBanner);
    root = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
  }
  const $ = (s: string) => root.querySelector<HTMLElement>(s);

  beforeEach(() => {
    alerts.set([]);
    completions.set([]);
    pulse.set(0);
    soundState.set('off');
    vi.clearAllMocks();
  });

  it('shows nothing while there are no alerts', async () => {
    await create();
    expect($('[data-testid="alert-banner"]')).toBeNull();
  });

  it('shows table, dish with quantity and the note, with a link to the account', async () => {
    alerts.set([N]);
    await create();
    const text = $('[data-testid="ready-alert"]')?.textContent ?? '';
    expect(text).toContain('¡Pedido listo!');
    expect(text).toContain('Mesa 4');
    expect(text).toContain('Papas fritas ×2');
    expect(text).toContain('Observación: sin sal');
    expect($('[data-testid="alert-account"]')?.getAttribute('href')).toBe('/cuentas/1041');
  });

  it('omits the note line when the dish has none', async () => {
    alerts.set([{ ...N, note: null }]);
    await create();
    expect($('[data-testid="ready-alert"]')?.textContent).not.toContain('Observación');
  });

  it('"Entendido" dismisses that notification', async () => {
    alerts.set([N]);
    await create();
    $('[data-testid="alert-dismiss"]')?.click();
    expect(dismiss).toHaveBeenCalledWith(77);
  });

  it('shows the blue "Comanda N de Mesa M completa" banner with its own dismiss and account link, apart from the dish alerts', async () => {
    completions.set([C]);
    await create();
    const text = $('[data-testid="complete-alert"]')?.textContent ?? '';
    expect(text).toContain('Comanda 2 de Mesa 4 completa');
    expect($('[data-testid="complete-account"]')?.getAttribute('href')).toBe('/cuentas/1041');
    expect($('[data-testid="alert-banner"]')).toBeNull();
    $('[data-testid="complete-dismiss"]')?.click();
    expect(dismiss).toHaveBeenCalledWith(90);
  });

  it('plays the alert when the pulse advances, not before', async () => {
    await create();
    expect(notify).not.toHaveBeenCalled();
    pulse.set(1);
    TestBed.tick();
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('offers to turn the sound on, and says vibration is unavailable', async () => {
    await create();
    expect($('[data-testid="sound-note"]')?.textContent).toContain('Sonido desactivado');
    expect($('[data-testid="vibration-note"]')?.textContent).toContain('Vibración no disponible');
    $('[data-testid="enable-sound"]')?.click();
    expect(enable).toHaveBeenCalled();
  });

  it('hides the sound note once the sound is on', async () => {
    soundState.set('on');
    await create();
    expect($('[data-testid="sound-note"]')).toBeNull();
  });
});

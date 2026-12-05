import { Service, signal } from '@angular/core';

export type SoundState = 'off' | 'on' | 'blocked';

const SOUND_KEY = 'mongui.alerts.sound';
/** Two tones (docs/05 §6): 880 Hz then 1175 Hz. */
const TONES: readonly { readonly hz: number; readonly at: number }[] = [
  { hz: 880, at: 0 },
  { hz: 1175, at: 0.22 },
];
const TONE_SECONDS = 0.18;

/**
 * Sound and vibration of the "¡Pedido listo!" alert (docs/05 §6). Browsers only allow audio after a user gesture:
 * the waiter turns the sound on with a tap (`enable`), and a remembered preference without a gesture in this visit
 * shows as `blocked`, so the screen says "Sonido desactivado" instead of failing silently.
 */
@Service()
export class AlertSound {
  readonly #state = signal<SoundState>(readPreference() ? 'blocked' : 'off');
  readonly state = this.#state.asReadonly();
  #context: AudioContext | null = null;

  /** `navigator.vibrate` is missing on iOS Safari: the screen then says so. */
  readonly vibrationSupported = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

  /** Must run from a tap or click. */
  async enable(): Promise<void> {
    try {
      this.#context ??= new AudioContext();
      await this.#context.resume();
      this.#state.set('on');
      writePreference(true);
      this.#beep();
    } catch {
      this.#state.set('blocked');
    }
  }

  disable(): void {
    this.#state.set('off');
    writePreference(false);
  }

  /** Plays the alert tones and vibrates, when each is available. Never throws. */
  notify(): void {
    if (this.vibrationSupported) {
      try {
        navigator.vibrate([200, 100, 200]);
      } catch {
        // A blocked vibration must not stop the visual alert.
      }
    }
    if (this.#state() === 'on') {
      this.#beep();
    }
  }

  #beep(): void {
    const context = this.#context;
    if (!context || context.state !== 'running') {
      if (this.#state() === 'on') {
        this.#state.set('blocked');
      }
      return;
    }
    try {
      const start = context.currentTime;
      for (const tone of TONES) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.frequency.value = tone.hz;
        gain.gain.setValueAtTime(0.0001, start + tone.at);
        gain.gain.exponentialRampToValueAtTime(0.25, start + tone.at + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + tone.at + TONE_SECONDS);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(start + tone.at);
        oscillator.stop(start + tone.at + TONE_SECONDS + 0.02);
      }
    } catch {
      this.#state.set('blocked');
    }
  }
}

function readPreference(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) === 'on';
  } catch {
    return false;
  }
}

function writePreference(on: boolean): void {
  try {
    if (on) {
      localStorage.setItem(SOUND_KEY, 'on');
    } else {
      localStorage.removeItem(SOUND_KEY);
    }
  } catch {
    // Not remembered; the choice still applies for this visit.
  }
}

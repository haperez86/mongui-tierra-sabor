import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AlertSound } from './alert-sound';

/** Minimal AudioContext double: records the oscillators it creates; no real audio is ever produced. */
class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  static initialState: 'running' | 'suspended' = 'running';
  state: 'running' | 'suspended' = FakeAudioContext.initialState;
  currentTime = 10;
  destination = {};
  oscillators: { frequency: { value: number }; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[] = [];

  constructor() {
    FakeAudioContext.instances.push(this);
  }

  resume = vi.fn(async () => {
    this.state = 'running';
  });

  createOscillator() {
    const oscillator = { frequency: { value: 0 }, start: vi.fn(), stop: vi.fn(), connect: (next: unknown) => next };
    this.oscillators.push(oscillator);
    return oscillator;
  }

  createGain() {
    return { gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: (next: unknown) => next };
  }
}

function setVibrate(value: unknown): void {
  Object.defineProperty(navigator, 'vibrate', { value, configurable: true, writable: true });
}

describe('AlertSound (CA-07: sound and vibration)', () => {
  beforeEach(() => {
    localStorage.clear();
    FakeAudioContext.instances = [];
    FakeAudioContext.initialState = 'running';
    vi.stubGlobal('AudioContext', FakeAudioContext);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    try {
      delete (navigator as unknown as Record<string, unknown>)['vibrate'];
    } catch {
      // Nothing to restore when the property was never own.
    }
    localStorage.clear();
  });

  const create = () => TestBed.inject(AlertSound);
  const tones = () => FakeAudioContext.instances.flatMap((c) => c.oscillators);

  it('vibrates with the 200-100-200 pattern on every alert, even with the sound off, and plays nothing', () => {
    const vibrate = vi.fn();
    setVibrate(vibrate);
    const sound = create();
    expect(sound.vibrationSupported).toBe(true);
    sound.notify();
    expect(vibrate).toHaveBeenCalledWith([200, 100, 200]);
    expect(FakeAudioContext.instances).toHaveLength(0);
  });

  it('plays the two tones (880 Hz then 1175 Hz, the second 0.22 s later) once the waiter turned the sound on', async () => {
    setVibrate(vi.fn());
    const sound = create();
    await sound.enable();
    expect(sound.state()).toBe('on');
    expect(localStorage.getItem('mongui.alerts.sound')).toBe('on');
    const [context] = FakeAudioContext.instances;
    context.oscillators.length = 0;
    sound.notify();
    expect(context.oscillators.map((o) => o.frequency.value)).toEqual([880, 1175]);
    expect(context.oscillators[0].start).toHaveBeenCalledWith(10);
    expect(context.oscillators[1].start).toHaveBeenCalledWith(10.22);
  });

  it('does not fail where vibration is unsupported (iOS): the alert still sounds', async () => {
    setVibrate(undefined);
    const sound = create();
    expect(sound.vibrationSupported).toBe(false);
    await sound.enable();
    expect(() => sound.notify()).not.toThrow();
    expect(tones().length).toBeGreaterThanOrEqual(2);
  });

  it('a vibration that throws never stops the sound', async () => {
    setVibrate(() => {
      throw new Error('blocked');
    });
    const sound = create();
    await sound.enable();
    FakeAudioContext.instances[0].oscillators.length = 0;
    expect(() => sound.notify()).not.toThrow();
    expect(FakeAudioContext.instances[0].oscillators).toHaveLength(2);
  });

  it('without AudioContext the sound is "blocked" and nothing throws', async () => {
    vi.stubGlobal('AudioContext', undefined);
    setVibrate(vi.fn());
    const sound = create();
    await expect(sound.enable()).resolves.toBeUndefined();
    expect(sound.state()).toBe('blocked');
    expect(() => sound.notify()).not.toThrow();
  });

  it('a suspended context (no user gesture yet) marks the sound "blocked" instead of failing silently', async () => {
    setVibrate(vi.fn());
    const sound = create();
    await sound.enable();
    FakeAudioContext.instances[0].state = 'suspended';
    sound.notify();
    expect(sound.state()).toBe('blocked');
  });

  it('a remembered preference without a gesture in this visit starts "blocked"; "disable" forgets it', () => {
    localStorage.setItem('mongui.alerts.sound', 'on');
    setVibrate(vi.fn());
    const sound = create();
    expect(sound.state()).toBe('blocked');
    sound.disable();
    expect(sound.state()).toBe('off');
    expect(localStorage.getItem('mongui.alerts.sound')).toBeNull();
  });
});

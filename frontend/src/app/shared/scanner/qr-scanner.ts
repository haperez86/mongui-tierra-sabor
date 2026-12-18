import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, afterNextRender, input, output, signal, viewChild } from '@angular/core';
import { CAMERA_MESSAGES, CameraProblem, cameraAvailable, classifyCameraError } from './camera-errors';

const FALLBACK_ELEMENT_ID = 'qr-fallback-reader';
const DETECT_INTERVAL_MS = 150;

interface Session {
  readonly torchSupported: boolean;
  setTorch(on: boolean): Promise<void>;
  stop(): Promise<void>;
}

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}


/**
 * Full-screen camera viewfinder that reads QR codes. Rear camera by default. Uses the native `BarcodeDetector` when
 * the browser has it and falls back to `html5-qrcode` (loaded on demand) otherwise. It only reports raw text:
 * validating and resolving it is up to the parent. The camera stream is stopped on close and on destroy.
 */
@Component({
  selector: 'app-qr-scanner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './qr-scanner.html',
  styleUrl: './qr-scanner.scss',
})
export class QrScanner implements OnDestroy {
  /** While true, detections are ignored (the parent is resolving or showing a result). */
  readonly paused = input(false);
  readonly scanned = output<string>();
  readonly closed = output<void>();
  /** The camera cannot be used: the parent offers the manual fallback. */
  readonly unavailable = output<CameraProblem>();

  protected readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  protected readonly starting = signal(true);
  protected readonly problem = signal<CameraProblem | null>(null);
  protected readonly torchSupported = signal(false);
  protected readonly torchOn = signal(false);
  protected readonly engine = signal<'native' | 'fallback'>('native');
  protected readonly fallbackId = FALLBACK_ELEMENT_ID;
  protected readonly messages = CAMERA_MESSAGES;

  #session: Session | null = null;
  #destroyed = false;

  constructor() {
    afterNextRender(() => void this.start());
  }

  ngOnDestroy(): void {
    this.#destroyed = true;
    void this.#stop();
  }

  /** Starts (or restarts, after a failure) the camera. */
  async start(): Promise<void> {
    await this.#stop();
    this.problem.set(null);
    this.starting.set(true);
    const blocked = cameraAvailable({ isSecureContext: window.isSecureContext, mediaDevices: navigator.mediaDevices });
    if (blocked) {
      this.#fail(blocked);
      return;
    }
    try {
      const session =
        'BarcodeDetector' in window ? await this.#startNative() : await this.#startFallback();
      if (this.#destroyed) {
        await session.stop();
        return;
      }
      this.#session = session;
      this.torchSupported.set(session.torchSupported);
      this.starting.set(false);
    } catch (e) {
      this.#fail(classifyCameraError(e));
    }
  }

  protected async toggleTorch(): Promise<void> {
    if (!this.#session?.torchSupported) return;
    const next = !this.torchOn();
    try {
      await this.#session.setTorch(next);
      this.torchOn.set(next);
    } catch {
      this.torchSupported.set(false);
    }
  }

  protected close(): void {
    void this.#stop();
    this.closed.emit();
  }

  #fail(problem: CameraProblem): void {
    this.starting.set(false);
    this.problem.set(problem);
    this.unavailable.emit(problem);
  }

  #report(text: string): void {
    if (!this.paused() && text) {
      this.scanned.emit(text);
    }
  }

  async #startNative(): Promise<Session> {
    this.engine.set('native');
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
    const element = this.video()?.nativeElement;
    if (!element) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error('video element missing');
    }
    element.srcObject = stream;
    await element.play();
    const Detector = (window as unknown as { BarcodeDetector: new (o: { formats: string[] }) => BarcodeDetectorLike }).BarcodeDetector;
    const detector = new Detector({ formats: ['qr_code'] });
    let busy = false;
    const timer = setInterval(async () => {
      if (busy || this.paused() || element.readyState < 2) return;
      busy = true;
      try {
        const found = await detector.detect(element);
        if (found.length > 0) this.#report(found[0].rawValue);
      } catch {
        // A frame that cannot be decoded is not an error: try the next one.
      } finally {
        busy = false;
      }
    }, DETECT_INTERVAL_MS);
    const track = stream.getVideoTracks()[0] as MediaStreamTrack | undefined;
    const torchSupported = !!(track?.getCapabilities?.() as { torch?: boolean } | undefined)?.torch;
    return {
      torchSupported,
      setTorch: (on) => track!.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }),
      stop: async () => {
        clearInterval(timer);
        stream.getTracks().forEach((t) => t.stop());
        element.srcObject = null;
      },
    };
  }

  async #startFallback(): Promise<Session> {
    this.engine.set('fallback');
    const { Html5Qrcode } = await import('html5-qrcode');
    // Wait for the fallback container to exist in the DOM.
    await new Promise<void>((resolve) => setTimeout(resolve));
    const reader = new Html5Qrcode(FALLBACK_ELEMENT_ID, { verbose: false });
    await reader.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: undefined },
      (text) => this.#report(text),
      () => undefined,
    );
    let torchSupported = false;
    try {
      torchSupported = !!(reader.getRunningTrackCapabilities() as { torch?: boolean }).torch;
    } catch {
      torchSupported = false;
    }
    return {
      torchSupported,
      setTorch: (on) => reader.applyVideoConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }),
      stop: async () => {
        try {
          await reader.stop();
        } catch {
          // Already stopped.
        }
        try {
          reader.clear();
        } catch {
          // Nothing to clear.
        }
      },
    };
  }

  async #stop(): Promise<void> {
    const session = this.#session;
    this.#session = null;
    this.torchOn.set(false);
    this.torchSupported.set(false);
    await session?.stop();
  }
}

import type { RibbonLayout } from "./ribbon-math";

/**
 * The ribbon's live state, shared by the pin (which writes the offset), the
 * DOM cards and the caption (which follow it), and the WebGL scene (which
 * draws it). Plain mutable fields read every frame, plus listeners for the
 * DOM and React; no React, GSAP or three.js in here.
 *
 *   offset    0 .. n-1, the scrubbed position (card i is centred at i)
 *   pinned    the pin is active (the canvas draws every frame only then)
 *   layout    the measured band and card sizes (null until measured)
 *   frames    frames the WebGL scene has drawn (for tests and QA)
 */
export class RibbonDriver {
  offset = 0;
  pinned = false;
  layout: RibbonLayout | null = null;
  frames = 0;

  private listeners = new Set<() => void>();
  private frameListener: ((frames: number) => void) | null = null;
  private wake: (() => void) | null = null;

  /** Listen to offset, pin and layout changes. Returns the unsubscribe. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  setOffset(offset: number): void {
    if (!Number.isFinite(offset) || offset === this.offset) return;
    this.offset = offset;
    this.emit();
    this.wake?.();
  }

  setPinned(pinned: boolean): void {
    if (pinned === this.pinned) return;
    this.pinned = pinned;
    this.emit();
    this.wake?.();
  }

  setLayout(layout: RibbonLayout | null): void {
    this.layout = layout;
    this.emit();
    this.wake?.();
  }

  /**
   * The WebGL scene asks to be woken (R3F's invalidate) when anything it
   * draws changes. Returns the detach; only the current waker is dropped.
   */
  attach(wake: () => void): () => void {
    this.wake = wake;
    return () => {
      if (this.wake === wake) this.wake = null;
    };
  }

  /** One frame drawn by the WebGL scene. */
  frameDrawn(): void {
    this.frames += 1;
    this.frameListener?.(this.frames);
  }

  /** Mirror the frame count somewhere (the stage's data-frames); null stops. */
  observeFrames(listener: ((frames: number) => void) | null): void {
    this.frameListener = listener;
    listener?.(this.frames);
  }

  /** Back to the start: the pin is gone. Listeners and the waker stay. */
  reset(): void {
    this.offset = 0;
    this.pinned = false;
    this.layout = null;
    this.emit();
  }

  private emit(): void {
    this.listeners.forEach((listener) => listener());
  }
}

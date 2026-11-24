/**
 * The velocity smear (master plan section 7): while the track moves, it
 * leans (skewX) and two aria-hidden copies of the big words, one red and one
 * blue, slide apart behind them. Everything is a transform or an opacity, so
 * it stays on the compositor: no text-shadow, which would repaint giant type
 * every frame.
 *
 * It is fed the track's speed from ScrollTrigger's own velocity (no scroll
 * listener of its own), and every value is driven through gsap.quickTo, so
 * each update retargets one running tween instead of stacking new ones. When
 * the updates stop, it eases back to rest.
 *
 * Create it inside the scene's gsap.matchMedia context: its tweens are then
 * reverted, and the inline styles cleared, when the context is.
 */
import type { gsap as Gsap } from "gsap";

import {
  SMEAR_EASE_S,
  SMEAR_IDLE_S,
  smearAt,
  smearFrame,
} from "./timeline-math";

type GsapLike = Pick<typeof Gsap, "quickTo" | "delayedCall">;

export type SmearTargets = {
  /** The element that leans: the track. */
  skew: HTMLElement;
  /** The red copies (they trail the motion). */
  red: readonly HTMLElement[];
  /** The blue copies (they lead). */
  blue: readonly HTMLElement[];
};

export type VelocitySmear = {
  /** A new track speed, in px/s (signed: positive moves the track left). */
  update(velocity: number): void;
  /** Ease back to rest now. */
  rest(): void;
};

export function createVelocitySmear(
  gsap: GsapLike,
  { skew, red, blue }: SmearTargets
): VelocitySmear {
  const ease = { duration: SMEAR_EASE_S, ease: "power3.out" };
  const copies = [...red, ...blue];
  const toSkew = gsap.quickTo(skew, "skewX", ease);
  const toRed = red.length > 0 ? gsap.quickTo([...red], "x", ease) : null;
  const toBlue = blue.length > 0 ? gsap.quickTo([...blue], "x", ease) : null;
  const toOpacity =
    copies.length > 0 ? gsap.quickTo(copies, "opacity", ease) : null;

  let current = 0;
  const apply = (strength: number) => {
    if (strength === current) return;
    current = strength;
    const frame = smearFrame(strength);
    toSkew(frame.skew);
    toRed?.(frame.red);
    toBlue?.(frame.blue);
    toOpacity?.(frame.opacity);
  };

  // No update for a moment: the scroll has stopped (or left the pin).
  const idle = gsap.delayedCall(SMEAR_IDLE_S, () => apply(0)).pause();

  return {
    update(velocity) {
      apply(smearAt(velocity));
      idle.restart(true);
    },
    rest() {
      idle.pause();
      apply(0);
    },
  };
}

// The engine module only loads GSAP and Lenis on demand (startEngine), so
// importing its names here pulls nothing heavy into this island.
import {
  INTRO_END,
  INTRO_REPLAY,
  INTRO_START,
  getEngine,
} from "@/components/motion/engine";
import { REDUCED_MOTION_QUERY } from "@/components/motion/motion";
import { getMotionAllowed } from "@/components/motion/use-motion-allowed";
import { INTRO_LIVE_TEXT } from "./constants";
import { findLogoDot, flipDelta, isOnScreen } from "./flip";

/**
 * The JavaScript layer over the CSS-only intro. CSS plays the whole sequence
 * and dismisses itself; this adds what needs a script:
 *   - `intro:start` / `intro:end` window events (the engine stops scrolling);
 *     `intro:end` carries `detail.reason`: "complete" | "skip";
 *   - skip on a key, pointer or touch (never scroll or wheel), and the SKIP pill;
 *   - `intro:replay` (the footer pill) replays it without a reload;
 *   - the coral dot flies to the nav logo's dot (FLIP) as the doors open;
 *   - the live region text.
 * It follows the CSS clock through animation events, never its own timers
 * (except a fallback where Web Animations are missing). If it arrives after
 * the CSS has already finished, it only takes the spent overlay down.
 */

export type IntroEndReason = "complete" | "skip";

export type IntroController = {
  skip(): void;
  replay(): void;
  destroy(): void;
};

export type IntroOptions = {
  /** Called with the live-region text ("" when the intro is not playing). */
  onLive?: (text: string) => void;
};

const EXPO_IN_OUT = "cubic-bezier(0.87, 0, 0.13, 1)";
const FLIGHT_MS = 600;
/** After a pointer skip, the overlay stays (invisible) to catch the click. */
const SHIELD_MS = 700;
/** Only where Web Animations are missing: end anyway after this long. */
const FALLBACK_MS = 8000;

/**
 * Whether a key that skips the intro also loses its default action. Space,
 * PageDown, the arrows and the rest would otherwise go on to scroll the page
 * the moment the lock lifts. Tab keeps its default (focus moves on, past the
 * hidden SKIP pill), and so do browser shortcuts and function keys. So does
 * Enter: it never scrolls, and a focused link (the skip link) must follow.
 */
export function swallowsKey(
  event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey">
): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  return (
    event.key !== "Tab" &&
    event.key !== "Enter" &&
    !/^F\d{1,2}$/.test(event.key)
  );
}

export function mountIntro(
  root: HTMLElement,
  options: IntroOptions = {}
): IntroController {
  const doc = root.ownerDocument;
  const win = doc.defaultView as Window;
  const html = doc.documentElement;
  const onLive = options.onLive ?? (() => {});
  const hasAnimations = typeof root.getAnimations === "function";

  let playing = false;
  let flight: Animation | null = null;
  let fallback: number | undefined;
  let shieldTimer: number | undefined;
  let releaseTimer: number | undefined;

  const door = () =>
    root.querySelector<HTMLElement>('[data-intro-door="left"]');
  const dot = () => root.querySelector<HTMLElement>("[data-intro-dot]");

  /** ms since the CSS sequence started (the root's own animation), if known. */
  function elapsed(): number | null {
    const t = hasAnimations ? root.getAnimations()[0]?.currentTime : null;
    return typeof t === "number" ? t : null;
  }

  /**
   * Whether the CSS sequence has already run to its end: the script arrived
   * after the intro (a slow network). The root's own animation is finished,
   * or its last keyframe has already hidden it.
   */
  function alreadyOver(): boolean {
    const own = hasAnimations ? root.getAnimations()[0] : undefined;
    if (own) {
      if (own.playState === "finished") return true;
      const now = own.currentTime;
      const end = own.effect?.getComputedTiming().endTime;
      if (typeof now === "number" && typeof end === "number" && now >= end)
        return true;
    }
    return win.getComputedStyle(root).visibility === "hidden";
  }

  /** When the doors open, in ms from the start (their animation delay). */
  function doorsAt(): number | null {
    const d = door();
    const delay =
      d && typeof d.getAnimations === "function"
        ? d.getAnimations()[0]?.effect?.getTiming().delay
        : undefined;
    return typeof delay === "number" ? delay : null;
  }

  function clearTimers() {
    win.clearTimeout(fallback);
    win.clearTimeout(shieldTimer);
    win.clearTimeout(releaseTimer);
    fallback = shieldTimer = releaseTimer = undefined;
    win.removeEventListener("click", onShieldClick, true);
  }

  function start() {
    playing = true;
    root.removeAttribute("data-skipped");
    // JS flies the dot only if it is here before the doors open; otherwise
    // the CSS fade (the no-JS path) stays in charge of it.
    const now = elapsed();
    const doors = doorsAt();
    root.dataset.js =
      now !== null && doors !== null && now > doors - 60 ? "late" : "on";
    win.addEventListener("keydown", onKey, true);
    win.addEventListener("pointerdown", onPointer, true);
    win.addEventListener("touchstart", onPointer, {
      capture: true,
      passive: true,
    });
    reduced?.addEventListener("change", onReducedChange);
    if (!hasAnimations)
      fallback = win.setTimeout(() => {
        finish("complete");
        release();
      }, FALLBACK_MS);
    // Decode every shot now, while it is still clipped away, so each one
    // paints on its first frame instead of opening on night.
    root.querySelectorAll("img").forEach((img) => {
      img.decode?.().catch(() => {});
    });
    onLive(INTRO_LIVE_TEXT);
    win.dispatchEvent(new CustomEvent(INTRO_START));
  }

  /** Stop listening for skips (no event). */
  function stopListening() {
    playing = false;
    win.removeEventListener("keydown", onKey, true);
    win.removeEventListener("pointerdown", onPointer, true);
    win.removeEventListener("touchstart", onPointer, true);
    reduced?.removeEventListener("change", onReducedChange);
    win.clearTimeout(fallback);
  }

  function finish(reason: IntroEndReason) {
    if (!playing) return;
    stopListening();
    onLive("");
    win.dispatchEvent(new CustomEvent(INTRO_END, { detail: { reason } }));
  }

  /** Take the overlay down (html[data-intro] off: display none). */
  function release() {
    clearTimers();
    html.removeAttribute("data-intro");
    root.removeAttribute("data-skipped");
    flight?.cancel();
    flight = null;
  }

  function skip(viaPointer = false) {
    if (!playing) return;
    root.setAttribute("data-skipped", "");
    flight?.cancel();
    finish("skip");
    if (viaPointer) {
      // Keep the (now invisible) overlay until the click that follows this
      // press, so the click cannot land on a link under the finger.
      win.addEventListener("click", onShieldClick, true);
      shieldTimer = win.setTimeout(release, SHIELD_MS);
    } else {
      // after this event: other listeners still see html[data-intro]
      // (the 3D mount gate ignores the skip key)
      releaseTimer = win.setTimeout(release, 0);
    }
  }

  function onShieldClick() {
    win.removeEventListener("click", onShieldClick, true);
    win.clearTimeout(shieldTimer);
    releaseTimer = win.setTimeout(release, 0);
  }

  const onKey = (event: KeyboardEvent) => {
    if (!playing) return;
    if (swallowsKey(event)) event.preventDefault();
    skip(false);
  };
  const onPointer = () => skip(true);
  const reduced =
    typeof win.matchMedia === "function"
      ? win.matchMedia(REDUCED_MOTION_QUERY)
      : null;
  const onReducedChange = (event: MediaQueryListEvent) => {
    if (event.matches) skip(false);
  };

  /** The dot flies from the lockup to the nav logo's dot. */
  function fly() {
    const from = dot();
    if (!playing || root.dataset.js !== "on" || !from) return;
    const target = findLogoDot(doc);
    const a = from.getBoundingClientRect();
    const b = target?.getBoundingClientRect();
    if (!b || !isOnScreen(b, win.innerWidth, win.innerHeight)) {
      flight = from.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 260,
        easing: "ease-in",
        fill: "forwards",
      });
      return;
    }
    // the unrounded layout width (offsetWidth rounds 21.6px to 22: a 2%
    // error over a 1100px flight)
    const layoutWidth = parseFloat(win.getComputedStyle(from).width);
    const ancestorScale = layoutWidth > 0 ? a.width / layoutWidth : 1;
    const { x, y, scale } = flipDelta(a, b, ancestorScale);
    flight = from.animate(
      [
        { transform: "translate(0px, 0px) scale(1)" },
        { transform: `translate(${x}px, ${y}px) scale(${scale})` },
      ],
      { duration: FLIGHT_MS, easing: EXPO_IN_OUT, fill: "forwards" }
    );
  }

  // The door's ::after edge glow starts with it and reports the door as its
  // target too: only the element's own animation counts, and only once.
  function onAnimationStart(event: AnimationEvent) {
    if (event.target === door() && !event.pseudoElement && !flight) fly();
  }

  function onAnimationEnd(event: AnimationEvent) {
    if (event.target !== root || event.pseudoElement) return;
    finish("complete");
    release();
  }

  function onAnimationCancel(event: AnimationEvent) {
    // the root's animation is cancelled when the overlay is taken down,
    // e.g. reduced motion switched on mid-play (CSS hides it)
    if (event.target === root && !event.pseudoElement) finish("complete");
  }

  function replay() {
    if (!getMotionAllowed()) return;
    stopListening();
    release();
    // flush style with the overlay down, so its animations restart
    void win.getComputedStyle(root).display;
    // The doors open on the hero, and the dot lands on a nav dot in view.
    // Jump natively, then tell Lenis: its scrollTo is a no-op when it still
    // thinks it is at the target (it learns of native scrolls a frame late),
    // and a smooth scroll it is running would otherwise pull the page back.
    win.scrollTo({ top: 0, left: 0, behavior: "instant" });
    getEngine()?.lenis.scrollTo(0, { immediate: true, force: true });
    // intro-seen stays as the REPLAY pill left it (cleared): the next home
    // load plays it again, and the head script marks the session then
    html.setAttribute("data-intro", "play");
    start();
  }

  const onReplay = () => replay();

  root.addEventListener("animationstart", onAnimationStart);
  root.addEventListener("animationend", onAnimationEnd);
  root.addEventListener("animationcancel", onAnimationCancel);
  win.addEventListener(INTRO_REPLAY, onReplay);

  if (html.getAttribute("data-intro") === "play") {
    // Too late to be part of it: no intro:start (no scroll lock), no
    // announcement; only take the spent overlay down (html[data-intro] off).
    if (alreadyOver()) release();
    else start();
  }

  return {
    skip: () => skip(false),
    replay,
    // Silent: React's dev StrictMode unmounts and remounts once, and the
    // remount picks the running intro up again (html[data-intro] is still on).
    destroy() {
      clearTimers();
      stopListening();
      root.removeEventListener("animationstart", onAnimationStart);
      root.removeEventListener("animationend", onAnimationEnd);
      root.removeEventListener("animationcancel", onAnimationCancel);
      win.removeEventListener(INTRO_REPLAY, onReplay);
      flight?.cancel();
    },
  };
}

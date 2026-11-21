import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installMatchMedia } from "./testing/match-media";

// GSAP, ScrollTrigger and Lenis are replaced by recording fakes: these tests
// cover the engine's own wiring, not the libraries.
const fakes = vi.hoisted(() => {
  const order: string[] = [];
  const ticker = {
    add: vi.fn(),
    remove: vi.fn(),
    lagSmoothing: vi.fn(),
  };
  const gsap = { registerPlugin: vi.fn(), ticker };
  const trigger = { kill: vi.fn() };
  const ScrollTrigger = {
    config: vi.fn(),
    update: vi.fn(),
    sort: vi.fn(() => order.push("sort")),
    refresh: vi.fn(() => order.push("refresh")),
    getAll: vi.fn(() => [trigger]),
  };
  const lenises: Array<{
    options: unknown;
    on: ReturnType<typeof vi.fn>;
    raf: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    start: ReturnType<typeof vi.fn>;
    destroy: ReturnType<typeof vi.fn>;
    scrollTo: ReturnType<typeof vi.fn>;
  }> = [];
  class FakeLenis {
    on = vi.fn();
    raf = vi.fn();
    stop = vi.fn();
    start = vi.fn();
    destroy = vi.fn();
    scrollTo = vi.fn();
    constructor(public options: unknown) {
      lenises.push(this);
    }
  }
  return { gsap, ScrollTrigger, trigger, FakeLenis, lenises, order };
});

vi.mock("gsap", () => ({ gsap: fakes.gsap, default: fakes.gsap }));
vi.mock("gsap/ScrollTrigger", () => ({
  ScrollTrigger: fakes.ScrollTrigger,
  default: fakes.ScrollTrigger,
}));
vi.mock("lenis", () => ({ default: fakes.FakeLenis }));

import {
  INTRO_END,
  INTRO_LOCK_MAX_MS,
  INTRO_START,
  LENIS_OPTIONS,
  createEngine,
  destroyEngine,
  getEngine,
  isScrollStopped,
  refreshAll,
  scrollToId,
  startEngine,
  startScroll,
  stopScroll,
  subscribeEngine,
  useEngine,
} from "./engine";

const REDUCE = "(prefers-reduced-motion: reduce)";
let media: ReturnType<typeof installMatchMedia>;

function wheel(): WheelEvent {
  const event = new WheelEvent("wheel", { cancelable: true, deltaY: 100 });
  window.dispatchEvent(event);
  return event;
}

beforeEach(() => {
  media = installMatchMedia();
  delete document.documentElement.dataset.qa;
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  destroyEngine();
  for (const reason of ["app", "intro", "menu"]) startScroll(reason);
  media.restore();
  fakes.lenises.length = 0;
  fakes.order.length = 0;
  vi.clearAllMocks();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("when motion is not allowed", () => {
  it("has no engine under reduced motion: the page scrolls natively", async () => {
    media.setMatches(REDUCE, true);
    await expect(createEngine()).resolves.toBeNull();
    expect(getEngine()).toBeNull();
    expect(fakes.lenises).toHaveLength(0);
    expect(fakes.gsap.ticker.add).not.toHaveBeenCalled();
  });

  it("has no engine with ?qa=freeze or data-qa=freeze", async () => {
    window.history.replaceState(null, "", "/?qa=freeze");
    await expect(createEngine()).resolves.toBeNull();
    window.history.replaceState(null, "", "/");
    document.documentElement.dataset.qa = "freeze";
    await expect(createEngine()).resolves.toBeNull();
    expect(fakes.lenises).toHaveLength(0);
  });

  it("scrollToId jumps without smoothing", () => {
    media.setMatches(REDUCE, true);
    document.body.innerHTML = `<section id="about"></section>`;
    const section = document.getElementById("about")!;
    section.scrollIntoView = vi.fn();
    expect(scrollToId("about")).toBe(true);
    expect(section.scrollIntoView).toHaveBeenCalledWith({
      behavior: "auto",
      block: "start",
    });
  });
});

describe("the engine", () => {
  it("wires one Lenis to ScrollTrigger the way V4 does", async () => {
    const engine = await createEngine();
    expect(engine).not.toBeNull();
    expect(getEngine()).toBe(engine);
    expect(fakes.lenises).toHaveLength(1);
    const [lenis] = fakes.lenises;

    expect(lenis.options).toEqual(LENIS_OPTIONS);
    expect(LENIS_OPTIONS).toEqual({
      lerp: 0.1,
      smoothWheel: true,
      syncTouch: false,
    });
    expect(fakes.gsap.registerPlugin).toHaveBeenCalledWith(fakes.ScrollTrigger);
    expect(fakes.ScrollTrigger.config).toHaveBeenCalledWith({
      ignoreMobileResize: true,
    });
    // every Lenis scroll updates ScrollTrigger ...
    expect(lenis.on).toHaveBeenCalledWith("scroll", fakes.ScrollTrigger.update);
    // ... and the GSAP ticker (seconds) drives lenis.raf (milliseconds)
    expect(fakes.gsap.ticker.add).toHaveBeenCalledTimes(1);
    const tick = fakes.gsap.ticker.add.mock.calls[0][0] as (t: number) => void;
    tick(1.5);
    expect(lenis.raf).toHaveBeenCalledWith(1500);
    expect(fakes.gsap.ticker.lagSmoothing).toHaveBeenCalledWith(0);
    expect(engine).toEqual({
      lenis,
      gsap: fakes.gsap,
      ScrollTrigger: fakes.ScrollTrigger,
    });
  });

  it("is a single instance, however many callers ask at once", async () => {
    const [a, b] = await Promise.all([createEngine(), createEngine()]);
    const c = await createEngine();
    expect(a).toBe(b);
    expect(a).toBe(c);
    expect(fakes.lenises).toHaveLength(1);
    expect(fakes.gsap.ticker.add).toHaveBeenCalledTimes(1);
  });

  it("tears down completely: ticker, Lenis and every trigger", async () => {
    await createEngine();
    const [lenis] = fakes.lenises;
    const tick = fakes.gsap.ticker.add.mock.calls[0][0];
    const seen = vi.fn();
    const unsubscribe = subscribeEngine(seen);

    destroyEngine();

    expect(fakes.gsap.ticker.remove).toHaveBeenCalledWith(tick);
    expect(lenis.destroy).toHaveBeenCalledTimes(1);
    expect(fakes.trigger.kill).toHaveBeenCalledTimes(1);
    expect(getEngine()).toBeNull();
    expect(seen).toHaveBeenCalled();
    unsubscribe();
  });

  it("drops a load that was torn down before it finished (React Strict Mode)", async () => {
    const stop = startEngine();
    stop();
    const stopAgain = startEngine();
    await vi.waitFor(() => expect(getEngine()).not.toBeNull());
    expect(fakes.lenises).toHaveLength(1);
    stopAgain();
    expect(getEngine()).toBeNull();
  });

  it("refreshAll sorts, then refreshes once; nothing without an engine", async () => {
    refreshAll();
    expect(fakes.ScrollTrigger.refresh).not.toHaveBeenCalled();
    await createEngine();
    fakes.order.length = 0;
    refreshAll();
    expect(fakes.order).toEqual(["sort", "refresh"]);
  });

  it("scrollToId uses Lenis when it runs, and reports a missing id", async () => {
    await createEngine();
    document.body.innerHTML = `<section id="work"></section>`;
    expect(scrollToId("work")).toBe(true);
    expect(fakes.lenises[0].scrollTo).toHaveBeenCalledWith(
      document.getElementById("work")
    );
    expect(scrollToId("nope")).toBe(false);
  });

  it("scrollToId scrolls smoothly before Lenis loads when motion is allowed", () => {
    document.body.innerHTML = `<section id="studio"></section>`;
    const section = document.getElementById("studio")!;
    section.scrollIntoView = vi.fn();
    scrollToId("studio");
    expect(section.scrollIntoView).toHaveBeenCalledWith({
      behavior: "smooth",
      block: "start",
    });
  });

  it("useEngine re-renders when the engine loads and goes away", async () => {
    const { result } = renderHook(() => useEngine());
    expect(result.current).toBeNull();
    await act(async () => {
      await createEngine();
    });
    expect(result.current).toBe(getEngine());
    act(() => destroyEngine());
    expect(result.current).toBeNull();
  });
});

describe("intro events and scroll locks", () => {
  it("intro:start stops Lenis; intro:end starts it and refreshes", async () => {
    await createEngine();
    const [lenis] = fakes.lenises;
    fakes.order.length = 0;

    window.dispatchEvent(new Event(INTRO_START));
    expect(lenis.stop).toHaveBeenCalledTimes(1);
    expect(isScrollStopped()).toBe(true);

    window.dispatchEvent(new Event(INTRO_END));
    expect(lenis.start).toHaveBeenCalled();
    expect(isScrollStopped()).toBe(false);
    expect(fakes.order).toEqual(["sort", "refresh"]);
  });

  it("an intro that starts before Lenis loads blocks native scrolling, then stops Lenis", async () => {
    window.dispatchEvent(new Event(INTRO_START));
    expect(wheel().defaultPrevented).toBe(true);

    await createEngine();
    expect(fakes.lenises[0].stop).toHaveBeenCalled();
    // Lenis owns the lock now: our native blocker is gone
    expect(wheel().defaultPrevented).toBe(false);

    window.dispatchEvent(new Event(INTRO_END));
    expect(fakes.lenises[0].start).toHaveBeenCalled();
  });

  it("the native blocker spares [data-lenis-prevent] (the menu sheet) and lifts on release", () => {
    stopScroll("menu");
    document.body.innerHTML = `<dialog data-lenis-prevent><p>Links</p></dialog>`;
    const inside = new WheelEvent("wheel", { cancelable: true, bubbles: true });
    document.querySelector("p")!.dispatchEvent(inside);
    expect(inside.defaultPrevented).toBe(false);
    expect(wheel().defaultPrevented).toBe(true);

    startScroll("menu");
    expect(wheel().defaultPrevented).toBe(false);
  });

  it("stays stopped while any reason still holds a lock", async () => {
    await createEngine();
    const [lenis] = fakes.lenises;
    lenis.start.mockClear();
    stopScroll("menu");
    window.dispatchEvent(new Event(INTRO_START));
    window.dispatchEvent(new Event(INTRO_END));
    expect(isScrollStopped()).toBe(true);
    expect(lenis.start).not.toHaveBeenCalled();
    startScroll("menu");
    expect(lenis.start).toHaveBeenCalledTimes(1);
    expect(isScrollStopped()).toBe(false);
  });

  it("releases the intro lock on its own if intro:end never arrives", () => {
    vi.useFakeTimers();
    window.dispatchEvent(new Event(INTRO_START));
    vi.advanceTimersByTime(INTRO_LOCK_MAX_MS - 1);
    expect(isScrollStopped()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(isScrollStopped()).toBe(false);
  });

  it("keeps locks across a teardown (the lock outlives a remount)", async () => {
    await createEngine();
    stopScroll("menu");
    destroyEngine();
    expect(isScrollStopped()).toBe(true);
    expect(wheel().defaultPrevented).toBe(true);
    await createEngine();
    expect(fakes.lenises[1].stop).toHaveBeenCalled();
  });
});

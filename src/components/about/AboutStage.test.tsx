import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Engine } from "@/components/motion/engine";
import { installMatchMedia } from "@/components/motion/testing/match-media";
import { refreshPriorityFor } from "@/components/shell/scenes";
import { installIntersectionObserver } from "@/components/shell/testing/intersection";

import {
  CARD_FROM,
  GROW_END,
  PIN_QUERY,
  SCRIM_FROM,
  SCRUB,
  clipPathOf,
  insetAt,
  pictureStartScale,
  shadeAt,
} from "./about-motion";
import {
  AboutStage,
  armReveal,
  buildPin,
  mountPin,
  whilePinnable,
} from "./AboutStage";

let media: ReturnType<typeof installMatchMedia>;
beforeEach(() => {
  media = installMatchMedia();
});
afterEach(() => {
  media.restore();
  vi.unstubAllGlobals();
});

/** A stage with the parts AboutSection renders, found by data attributes. */
function makeStage() {
  const { container } = render(
    <AboutStage>
      <div data-about-shade="" />
      <h2>
        <span data-about-word="left">About</span>
        <span data-about-word="right">Studio</span>
      </h2>
      <div data-about-card="">
        <picture>
          <img alt="" />
        </picture>
        <div data-about-scrim="" />
        <div data-about-content="">
          <p id="l0" data-about-line="">
            one
          </p>
          <p id="l1" data-about-line="">
            two
          </p>
          <a id="l2" data-about-line="" href="#work">
            three
          </a>
        </div>
      </div>
    </AboutStage>
  );
  return container.querySelector<HTMLElement>("[data-about-stage]")!;
}

/** Put a line's top at `top` px (jsdom lays nothing out). */
function placeLine(stage: HTMLElement, id: string, top: number) {
  const line = stage.querySelector<HTMLElement>(`#${id}`)!;
  line.getBoundingClientRect = () => ({ top }) as DOMRect;
  return line;
}

describe("AboutStage", () => {
  it("renders its children in the static layout (no engine: no pin)", () => {
    const stage = makeStage();
    expect(stage).not.toHaveAttribute("data-mode");
    expect(stage).not.toHaveAttribute("data-content");
    expect(stage.querySelector("#l0")).toHaveTextContent("one");
  });
});

describe("armReveal (phones)", () => {
  it("hides only the lines below the fold and brings them in, 60ms apart", () => {
    const io = installIntersectionObserver();
    const stage = makeStage();
    const onScreen = placeLine(stage, "l0", 100);
    const below1 = placeLine(stage, "l1", window.innerHeight + 10);
    const below2 = placeLine(stage, "l2", window.innerHeight + 80);

    const teardown = armReveal(stage);
    expect(onScreen).not.toHaveAttribute("data-reveal");
    expect(below1).toHaveAttribute("data-reveal", "pending");
    expect(below2).toHaveAttribute("data-reveal", "pending");

    io.cross(["l1", "l2"]);
    expect(below1).toHaveAttribute("data-reveal", "in");
    expect(below2).toHaveAttribute("data-reveal", "in");
    expect(below1.style.getPropertyValue("--reveal-delay")).toBe("0ms");
    expect(below2.style.getPropertyValue("--reveal-delay")).toBe("60ms");

    teardown();
    expect(below1).not.toHaveAttribute("data-reveal");
    expect(below2.style.getPropertyValue("--reveal-delay")).toBe("");
    expect(io.observers.at(-1)?.disconnected).toBe(true);
  });

  it("does nothing from 768px (the pin has its own entrance)", () => {
    installIntersectionObserver();
    media.setMatches(PIN_QUERY, true);
    const stage = makeStage();
    placeLine(stage, "l1", window.innerHeight + 10);
    armReveal(stage);
    expect(stage.querySelector("[data-reveal]")).toBeNull();
  });

  it("does nothing without IntersectionObserver", () => {
    const stage = makeStage();
    placeLine(stage, "l1", window.innerHeight + 10);
    armReveal(stage);
    expect(stage.querySelector("[data-reveal]")).toBeNull();
  });

  it("is not armed under reduced motion", () => {
    installIntersectionObserver();
    media.setMatches("(prefers-reduced-motion: reduce)", true);
    // the component arms it in an effect, before any line is placed: every
    // line counts as on screen at top 0, so check via a below-fold stub
    const proto = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = () =>
      ({ top: window.innerHeight + 50 }) as DOMRect;
    try {
      const stage = makeStage();
      expect(stage.querySelector("[data-reveal]")).toBeNull();
    } finally {
      HTMLElement.prototype.getBoundingClientRect = proto;
    }
  });

  it("is armed by the component when motion is allowed", () => {
    installIntersectionObserver();
    const proto = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = () =>
      ({ top: window.innerHeight + 50 }) as DOMRect;
    try {
      const stage = makeStage();
      expect(stage.querySelectorAll('[data-reveal="pending"]')).toHaveLength(3);
    } finally {
      HTMLElement.prototype.getBoundingClientRect = proto;
    }
  });
});

/* --- buildPin, against a recording fake of GSAP ---------------------------- */

type Call = {
  method: string;
  target: unknown;
  from?: unknown;
  to?: unknown;
  at?: unknown;
};

function fakeEngine() {
  const calls: Call[] = [];
  const reverts = vi.fn();
  const listeners = new Map<string, Set<() => void>>();
  const order: string[] = [];
  let vars: Record<string, unknown> = {};
  let progress = 0;
  const timeline = {
    scrollTrigger: { start: 1000, end: 2350 },
    progress: () => progress,
    fromTo(target: unknown, from: unknown, to: unknown, at?: unknown) {
      calls.push({ method: "fromTo", target, from, to, at });
      return timeline;
    },
    to(target: unknown, to: unknown) {
      calls.push({ method: "to", target, to });
      return timeline;
    },
  };
  const lenis = { scrollTo: vi.fn() };
  const engine = {
    gsap: {
      timeline: (v: Record<string, unknown>) => {
        vars = v;
        order.push("timeline");
        return timeline;
      },
      context: (run: () => void) => {
        run();
        return { revert: reverts };
      },
    },
    lenis,
    ScrollTrigger: {
      sort: vi.fn(),
      refresh: vi.fn(() => {
        order.push("refresh");
        listeners.get("refresh")?.forEach((listener) => listener());
      }),
      addEventListener: (type: string, listener: () => void) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(listener);
      },
      removeEventListener: (type: string, listener: () => void) => {
        listeners.get(type)?.delete(listener);
      },
    },
  } as unknown as Engine;
  return {
    engine,
    calls,
    reverts,
    order,
    listeners: (type: string) => listeners.get(type)?.size ?? 0,
    /** A refresh from elsewhere (a resize, the fonts): its event fires. */
    refresh: () => engine.ScrollTrigger.refresh(),
    lenis,
    vars: () => vars,
    /** Move the (scrubbed) timeline and let its onUpdate run. */
    seek(p: number) {
      progress = p;
      (vars.onUpdate as () => void)();
    },
  };
}

/** The computed layouts sizeContent gave, by element. */
const layouts = new Map<Element, { content: number; box: number }>();
afterEach(() => {
  layouts.clear();
  vi.restoreAllMocks();
});

/**
 * Give the content box a layout: `content` px of content in a `box` px box,
 * as the browser's computed style reports it (jsdom lays nothing out). Its
 * one `1fr` row takes up any slack, as the real rows do, so it is the box's
 * height while the content fits and the content's once it does not. Call
 * again to change it (a font swap, a shorter window).
 */
function sizeContent(stage: HTMLElement, content: number, box: number) {
  const el = stage.querySelector<HTMLElement>("[data-about-content]")!;
  if (layouts.size === 0) {
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation(
      (target, pseudo) => {
        const layout = layouts.get(target);
        if (!layout) return real(target, pseudo);
        return {
          gridTemplateRows: `${Math.max(layout.content, layout.box)}px`,
          rowGap: "normal",
          height: `${layout.box}px`,
          boxSizing: "content-box",
          paddingTop: "0px",
          paddingBottom: "0px",
          borderTopWidth: "0px",
          borderBottomWidth: "0px",
        } as CSSStyleDeclaration;
      }
    );
  }
  layouts.set(el, { content, box });
}

/**
 * What scrollHeight reports: it counts transforms, so a hidden line's 20px
 * drop (or a line on its way up) shows in it. The fit must never read it.
 */
function scrollHeightReads(stage: HTMLElement, height: number) {
  const el = stage.querySelector<HTMLElement>("[data-about-content]")!;
  Object.defineProperty(el, "scrollHeight", {
    configurable: true,
    get: () => height,
  });
}

describe("buildPin", () => {
  it("switches to the pin layout and scrubs the plan's grow over 150svh", () => {
    const stage = makeStage();
    sizeContent(stage, 600, 800);
    Object.defineProperty(stage, "offsetHeight", { value: 900 });
    const fake = fakeEngine();

    const undo = buildPin(stage, fake.engine);
    expect(stage).toHaveAttribute("data-mode", "pin");
    expect(stage).toHaveAttribute("data-content", "hidden");

    const st = fake.vars().scrollTrigger as Record<string, unknown>;
    expect(st).toMatchObject({
      trigger: stage,
      pin: true,
      start: "top top",
      scrub: SCRUB,
      invalidateOnRefresh: true,
      refreshPriority: refreshPriorityFor("about"),
    });
    expect(st).not.toHaveProperty("snap");
    expect((st.end as () => string)()).toBe("+=1350");

    const card = stage.querySelector("[data-about-card]");
    const grow = fake.calls.find((c) => c.target === card)!;
    expect(grow.from).toEqual({ clipPath: clipPathOf(CARD_FROM) });
    expect(grow.to).toEqual({
      clipPath: clipPathOf(insetAt(1)),
      duration: GROW_END,
    });
    const shade = stage.querySelector("[data-about-shade]");
    expect(fake.calls.find((c) => c.target === shade)?.to).toEqual({
      opacity: shadeAt(1),
      duration: GROW_END,
    });
    const left = stage.querySelector('[data-about-word="left"]');
    const right = stage.querySelector('[data-about-word="right"]');
    const leftTo = fake.calls.find((c) => c.target === left)!.to as {
      x: () => number;
    };
    const rightTo = fake.calls.find((c) => c.target === right)!.to as {
      x: () => number;
    };
    expect(leftTo.x()).toBe(-0.4 * window.innerWidth);
    expect(rightTo.x()).toBe(0.4 * window.innerWidth);

    // the whole robot fits the small card, then grows with it
    Object.defineProperty(stage, "offsetWidth", { value: 1440 });
    const picture = fake.calls.find(
      (c) => c.target === stage.querySelector("[data-about-card] picture")
    )!;
    expect((picture.from as { scale: () => number }).scale()).toBe(
      pictureStartScale(1440, 900)
    );
    expect(picture.to).toEqual({ scale: 1, duration: GROW_END });

    // the scrim stays off the small card: in over the grow's second half
    const scrim = fake.calls.find(
      (c) => c.target === stage.querySelector("[data-about-scrim]")
    )!;
    expect(scrim.from).toEqual({ opacity: 0 });
    expect(scrim.to).toEqual({
      opacity: 1,
      duration: GROW_END * (1 - SCRIM_FROM),
    });
    expect(scrim.at).toBe(GROW_END * SCRIM_FROM);

    undo?.();
    expect(fake.reverts).toHaveBeenCalledTimes(1);
    expect(stage).not.toHaveAttribute("data-mode");
    expect(stage).not.toHaveAttribute("data-content");
  });

  it("shows the content from 90% grown and hides it again below", () => {
    const stage = makeStage();
    sizeContent(stage, 600, 800);
    const fake = fakeEngine();
    buildPin(stage, fake.engine);

    fake.seek(0.9 * GROW_END - 0.01);
    expect(stage).toHaveAttribute("data-content", "hidden");
    fake.seek(0.9 * GROW_END);
    expect(stage).toHaveAttribute("data-content", "shown");
    fake.seek(1);
    expect(stage).toHaveAttribute("data-content", "shown");
    fake.seek(0.2);
    expect(stage).toHaveAttribute("data-content", "hidden");
  });

  it("jumps to the full card when keyboard focus lands in hidden content", () => {
    const stage = makeStage();
    sizeContent(stage, 600, 800);
    const fake = fakeEngine();
    buildPin(stage, fake.engine);

    stage.querySelector<HTMLElement>("#l2")!.focus();
    expect(fake.lenis.scrollTo).toHaveBeenCalledWith(1000 + 1350 * GROW_END, {
      immediate: true,
    });

    fake.lenis.scrollTo.mockClear();
    fake.seek(1);
    stage.querySelector<HTMLElement>("#l2")!.blur();
    stage.querySelector<HTMLElement>("#l2")!.focus();
    expect(fake.lenis.scrollTo).not.toHaveBeenCalled();
  });

  it("stays static when the content does not fit the pinned panel", () => {
    const stage = makeStage();
    sizeContent(stage, 900, 700);
    const fake = fakeEngine();
    expect(buildPin(stage, fake.engine)).toBeUndefined();
    expect(stage).not.toHaveAttribute("data-mode");
    expect(fake.calls).toHaveLength(0);
  });
});

describe("mountPin", () => {
  it("builds the pin, then measures once", () => {
    const stage = makeStage();
    sizeContent(stage, 600, 800);
    const fake = fakeEngine();
    const teardown = mountPin(stage, fake.engine);
    expect(stage).toHaveAttribute("data-mode", "pin");
    expect(fake.order).toEqual(["timeline", "refresh"]);
    expect(fake.listeners("refresh")).toBe(1);

    teardown();
    expect(fake.listeners("refresh")).toBe(0);
    expect(fake.reverts).toHaveBeenCalledTimes(1);
    expect(stage).not.toHaveAttribute("data-mode");
  });

  it("drops to the static card when a later refresh finds the content clipped", () => {
    const stage = makeStage();
    sizeContent(stage, 600, 800);
    const fake = fakeEngine();
    mountPin(stage, fake.engine);

    // a font swap or a shorter window: the content no longer fits
    sizeContent(stage, 820, 800);
    fake.refresh();
    expect(stage).not.toHaveAttribute("data-mode");
    expect(fake.reverts).toHaveBeenCalledTimes(1);
    // the static card stays static on the refreshes that follow
    fake.refresh();
    expect(stage).not.toHaveAttribute("data-mode");
    expect(fake.order.filter((o) => o === "timeline")).toHaveLength(1);
  });

  it("pins again once a refresh finds room", () => {
    const stage = makeStage();
    sizeContent(stage, 900, 700);
    const fake = fakeEngine();
    mountPin(stage, fake.engine);
    expect(stage).not.toHaveAttribute("data-mode");
    expect(fake.order).toEqual([]);

    sizeContent(stage, 600, 800);
    fake.refresh();
    expect(stage).toHaveAttribute("data-mode", "pin");
    expect(fake.order.filter((o) => o === "timeline")).toHaveLength(1);
  });

  it("gives the same window the same answer on every refresh, whatever the lines' transforms", () => {
    // the 1366x657 case: the content fills its box at rest, and the hidden
    // lines' 20px drop makes scrollHeight read 3px over it
    const stage = makeStage();
    sizeContent(stage, 618, 618);
    scrollHeightReads(stage, 621);
    const fake = fakeEngine();
    mountPin(stage, fake.engine);
    expect(stage).toHaveAttribute("data-mode", "pin");
    for (const progress of [0, 1, 0.3, 1, 0]) {
      fake.seek(progress); // the content in and out: its lines move
      scrollHeightReads(stage, progress === 1 ? 618 : 621);
      fake.refresh();
      expect(stage).toHaveAttribute("data-mode", "pin");
    }
    expect(fake.reverts).not.toHaveBeenCalled();
    expect(fake.order.filter((o) => o === "timeline")).toHaveLength(1);

    // and a window 2px too short stays static on every refresh
    const short = makeStage();
    sizeContent(short, 620, 618);
    scrollHeightReads(short, 600);
    const other = fakeEngine();
    mountPin(short, other.engine);
    for (let i = 0; i < 4; i += 1) {
      other.refresh();
      expect(short).not.toHaveAttribute("data-mode");
    }
    expect(other.order).not.toContain("timeline");
  });

  it("keeps a pin that still fits through other refreshes", () => {
    const stage = makeStage();
    sizeContent(stage, 600, 800);
    const fake = fakeEngine();
    mountPin(stage, fake.engine);
    fake.refresh();
    fake.refresh();
    expect(stage).toHaveAttribute("data-mode", "pin");
    expect(fake.reverts).not.toHaveBeenCalled();
    expect(fake.order.filter((o) => o === "timeline")).toHaveLength(1);
  });
});

describe("whilePinnable", () => {
  it("pins only while the tablet-and-up query matches, reverting cleanly", () => {
    const stage = makeStage();
    sizeContent(stage, 600, 800);
    const fake = fakeEngine();
    const teardown = whilePinnable(stage, fake.engine);
    expect(stage).not.toHaveAttribute("data-mode");

    media.setMatches(PIN_QUERY, true);
    expect(stage).toHaveAttribute("data-mode", "pin");

    // below 768px: the pin's context is reverted once, then everything re-measures
    media.setMatches(PIN_QUERY, false);
    expect(stage).not.toHaveAttribute("data-mode");
    expect(fake.reverts).toHaveBeenCalledTimes(1);
    expect(fake.order.at(-1)).toBe("refresh");
    expect(fake.listeners("refresh")).toBe(0);

    media.setMatches(PIN_QUERY, true);
    expect(stage).toHaveAttribute("data-mode", "pin");
    teardown();
    expect(stage).not.toHaveAttribute("data-mode");
    expect(fake.reverts).toHaveBeenCalledTimes(2);
    expect(media.listenerCount(PIN_QUERY)).toBe(0);
  });
});

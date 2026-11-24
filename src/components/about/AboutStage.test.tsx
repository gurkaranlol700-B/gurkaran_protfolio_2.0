import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Engine } from "@/components/motion/engine";
import { installMatchMedia } from "@/components/motion/testing/match-media";
import { installIntersectionObserver } from "@/components/shell/testing/intersection";

import {
  CARD_FROM,
  GROW_END,
  PIN_QUERY,
  SCRUB,
  clipPathOf,
  insetAt,
  refreshPriorityFor,
  shadeAt,
} from "./about-motion";
import { AboutStage, armReveal, buildPin } from "./AboutStage";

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

type Call = { method: string; target: unknown; from?: unknown; to?: unknown };

function fakeEngine() {
  const calls: Call[] = [];
  let vars: Record<string, unknown> = {};
  let progress = 0;
  const timeline = {
    scrollTrigger: { start: 1000, end: 2350 },
    progress: () => progress,
    fromTo(target: unknown, from: unknown, to: unknown) {
      calls.push({ method: "fromTo", target, from, to });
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
        return timeline;
      },
    },
    lenis,
    ScrollTrigger: { sort: vi.fn(), refresh: vi.fn() },
  } as unknown as Engine;
  return {
    engine,
    calls,
    lenis,
    vars: () => vars,
    /** Move the (scrubbed) timeline and let its onUpdate run. */
    seek(p: number) {
      progress = p;
      (vars.onUpdate as () => void)();
    },
  };
}

/** Give the content box a layout: `content` px of content in a `box` px box. */
function sizeContent(stage: HTMLElement, content: number, box: number) {
  const el = stage.querySelector<HTMLElement>("[data-about-content]")!;
  Object.defineProperty(el, "scrollHeight", { value: content });
  Object.defineProperty(el, "clientHeight", { value: box });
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

    undo?.();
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

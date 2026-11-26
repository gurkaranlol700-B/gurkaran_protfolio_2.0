import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Engine } from "@/components/motion/engine";
import { installMatchMedia } from "@/components/motion/testing/match-media";
import { refreshPriorityFor } from "@/components/shell/scenes";

import { SCRUB, TRACK_QUERY, pinLength } from "./timeline-math";
import {
  TimelineStage,
  buildTrack,
  mountTrack,
  whileTrackable,
} from "./TimelineStage";

let media: ReturnType<typeof installMatchMedia>;
beforeEach(() => {
  media = installMatchMedia();
});
afterEach(() => media.restore());

/** The parts TimelineView renders, found by data attributes. */
function makeStage() {
  const { container } = render(
    <TimelineStage>
      <p data-timeline-counter="">00 / 02</p>
      <span data-timeline-progress="" />
      <div data-timeline-viewport="" style={{ padding: "100px 0 50px" }}>
        <div data-timeline-ghost="">
          <span data-timeline-ghost-word="">JUL</span>
          <span data-timeline-ghost-word="">NOW</span>
        </div>
        <div data-timeline-track="">
          <header data-timeline-intro="">
            <span data-smear="red" />
            <span data-smear="blue" />
          </header>
          <ol>
            <li id="timeline-2026-07" data-timeline-slide="">
              <a href="/projects/a/">A</a>
            </li>
            <li id="timeline-now" data-timeline-slide="">
              <a href="/projects/b/">B</a>
            </li>
          </ol>
        </div>
      </div>
      <nav>
        <a data-timeline-pill="0" href="#timeline-2026-07">
          Jul
        </a>
        <a data-timeline-pill="1" href="#timeline-now">
          Now
        </a>
      </nav>
    </TimelineStage>
  );
  const stage = container.querySelector<HTMLElement>("[data-timeline-stage]")!;
  // jsdom lays nothing out: a 1000x800 window (700px free), a 4000x500 track
  const size = (el: Element, sizes: Record<string, number>) =>
    Object.entries(sizes).forEach(([key, value]) =>
      Object.defineProperty(el, key, { configurable: true, value })
    );
  size(stage, { offsetHeight: 900 });
  size(stage.querySelector("[data-timeline-viewport]")!, {
    clientWidth: 1000,
    clientHeight: 800,
  });
  size(stage.querySelector("[data-timeline-track]")!, {
    offsetWidth: 4000,
    offsetHeight: 500,
  });
  return stage;
}

type ScrollTriggerVars = {
  trigger: unknown;
  pin: boolean;
  scrub: number;
  snap?: unknown;
  refreshPriority: number;
  end: () => string;
  onUpdate: (self: {
    getVelocity: () => number;
    start: number;
    end: number;
  }) => void;
};

function fakeEngine() {
  const reverts = vi.fn();
  const quickTo = vi.fn(() => vi.fn());
  const refresh = vi.fn();
  const sort = vi.fn();
  const listeners = new Set<() => void>();
  const state: { vars?: ScrollTriggerVars } = {};
  const timeline = {
    scrollTrigger: { start: 1000, end: 3700 },
    progress: () => 0,
    fromTo() {
      return timeline;
    },
  };
  const lenis = { scrollTo: vi.fn() };
  const engine = {
    gsap: {
      timeline: (vars: { scrollTrigger: ScrollTriggerVars }) => {
        state.vars = vars.scrollTrigger;
        return timeline;
      },
      context: (run: () => void) => {
        run();
        return { revert: reverts };
      },
      quickTo,
      delayedCall: () => ({
        pause: () => ({ restart: vi.fn(), pause: vi.fn() }),
      }),
    },
    lenis,
    ScrollTrigger: {
      sort,
      refresh,
      addEventListener: (_type: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_type: string, fn: () => void) =>
        listeners.delete(fn),
    },
  } as unknown as Engine;
  return { engine, state, reverts, quickTo, lenis, refresh, sort, listeners };
}

describe("TimelineStage", () => {
  it("renders its children as the list (no engine: no track)", () => {
    const stage = makeStage();
    expect(stage).not.toHaveAttribute("data-mode");
    expect(stage.querySelectorAll("[data-timeline-slide]")).toHaveLength(2);
  });
});

describe("buildTrack", () => {
  it("pins through the shared ordering, scrubs, and never snaps", () => {
    const stage = makeStage();
    const { engine, state } = fakeEngine();
    const undo = buildTrack(stage, engine);

    expect(undo).toBeTypeOf("function");
    expect(stage).toHaveAttribute("data-mode", "track");
    expect(state.vars).toMatchObject({
      trigger: stage,
      pin: true,
      scrub: SCRUB,
      refreshPriority: refreshPriorityFor("timeline"),
    });
    expect(state.vars).not.toHaveProperty("snap");
    // 3000px of travel on a 900px stage: capped at 300svh (2700px)
    expect(state.vars?.end()).toBe(`+=${pinLength(3000, 900)}`);
    expect(state.vars?.end()).toBe("+=2700");
  });

  it("puts the ghost words where measured, and takes everything back on undo", () => {
    const stage = makeStage();
    const { engine, reverts } = fakeEngine();
    const undo = buildTrack(stage, engine)!;
    const [first] = stage.querySelectorAll<HTMLElement>(
      "[data-timeline-ghost-word]"
    );
    expect(first.style.left).not.toBe("");
    const pill = stage.querySelector<HTMLElement>("[data-timeline-pill]")!;
    pill.setAttribute("aria-current", "true");
    const slide = stage.querySelector<HTMLElement>("[data-timeline-slide]")!;

    // a pill click focuses the slide: that tabindex goes too
    pill.click();
    expect(slide).toHaveAttribute("tabindex", "-1");

    undo();
    expect(reverts).toHaveBeenCalledTimes(1);
    expect(stage).not.toHaveAttribute("data-mode");
    expect(first.style.left).toBe("");
    expect(pill).not.toHaveAttribute("aria-current");
    expect(slide).not.toHaveAttribute("tabindex");
    expect(stage.querySelector("[data-timeline-counter]")?.textContent).toBe(
      "00 / 02"
    );
  });

  it("does nothing after teardown: a late scroll update or click is ignored", () => {
    const stage = makeStage();
    const { engine, state, lenis, quickTo } = fakeEngine();
    const undo = buildTrack(stage, engine)!;
    const calls = quickTo.mock.results.map(
      (r) => r.value as ReturnType<typeof vi.fn>
    );
    undo();

    state.vars?.onUpdate({ getVelocity: () => 4000, start: 1000, end: 3700 });
    for (const call of calls) expect(call).not.toHaveBeenCalled();
    stage.querySelector<HTMLElement>("[data-timeline-pill]")!.click();
    expect(lenis.scrollTo).not.toHaveBeenCalled();
  });

  it("a pill click glides the page to that month and updates the hash", () => {
    const stage = makeStage();
    const { engine, lenis } = fakeEngine();
    buildTrack(stage, engine);
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    stage
      .querySelectorAll<HTMLElement>("[data-timeline-pill]")[1]
      .dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(lenis.scrollTo).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe("#timeline-now");
  });

  it("stays a list when the track does not fit the window's free height", () => {
    const stage = makeStage();
    Object.defineProperty(
      stage.querySelector("[data-timeline-track]")!,
      "offsetHeight",
      { configurable: true, value: 701 }
    );
    const { engine, state } = fakeEngine();
    expect(buildTrack(stage, engine)).toBeUndefined();
    expect(stage).not.toHaveAttribute("data-mode");
    expect(state.vars).toBeUndefined();
  });

  it("stays a list when the track has nowhere to go", () => {
    const stage = makeStage();
    Object.defineProperty(
      stage.querySelector("[data-timeline-track]")!,
      "offsetWidth",
      { configurable: true, value: 900 }
    );
    expect(buildTrack(stage, fakeEngine().engine)).toBeUndefined();
    expect(stage).not.toHaveAttribute("data-mode");
  });
});

describe("whileTrackable / mountTrack", () => {
  it("mounts from 768px up and unmounts when the query stops matching", () => {
    const stage = makeStage();
    const { engine, reverts, refresh } = fakeEngine();
    const stop = whileTrackable(stage, engine);
    expect(stage).not.toHaveAttribute("data-mode"); // a phone

    media.setMatches(TRACK_QUERY, true);
    expect(stage).toHaveAttribute("data-mode", "track");

    refresh.mockClear();
    media.setMatches(TRACK_QUERY, false);
    expect(reverts).toHaveBeenCalledTimes(1);
    expect(stage).not.toHaveAttribute("data-mode");
    expect(refresh).toHaveBeenCalled();

    stop();
    expect(media.listenerCount(TRACK_QUERY)).toBe(0);
  });

  it("drops to the list when a refresh finds the track too tall, and pins again when it fits", () => {
    media.setMatches(TRACK_QUERY, true);
    const stage = makeStage();
    const { engine, listeners, reverts } = fakeEngine();
    const stop = whileTrackable(stage, engine);
    expect(stage).toHaveAttribute("data-mode", "track");
    expect(listeners.size).toBe(1);

    const track = stage.querySelector("[data-timeline-track]")!;
    const height = (value: number) =>
      Object.defineProperty(track, "offsetHeight", {
        configurable: true,
        value,
      });

    height(760);
    listeners.forEach((fn) => fn());
    expect(stage).not.toHaveAttribute("data-mode");
    expect(reverts).toHaveBeenCalledTimes(1);

    height(500);
    listeners.forEach((fn) => fn());
    expect(stage).toHaveAttribute("data-mode", "track");

    stop();
    expect(listeners.size).toBe(0);
    expect(stage).not.toHaveAttribute("data-mode");
  });

  it("mountTrack on its own returns a teardown that reverts", () => {
    const stage = makeStage();
    const { engine, reverts, listeners } = fakeEngine();
    const stop = mountTrack(stage, engine);
    expect(listeners.size).toBe(1);
    stop();
    expect(reverts).toHaveBeenCalledTimes(1);
    expect(listeners.size).toBe(0);
  });
});

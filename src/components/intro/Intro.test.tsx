import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installMatchMedia } from "@/components/motion/testing/match-media";
import {
  INTRO_END,
  INTRO_REPLAY,
  INTRO_START,
} from "@/components/motion/engine";
import { INTRO_LIVE_TEXT, INTRO_SEEN_KEY } from "./constants";
import { mountIntro, swallowsKey } from "./controller";
import { Intro } from "./Intro";
import { INTRO_SHOTS } from "./shots.generated";

// jsdom has no Web Animations: the controller falls back to a timer there,
// so these tests drive it with fake timers and real DOM events.

const html = document.documentElement;
let media: ReturnType<typeof installMatchMedia>;
let events: { type: string; reason?: string }[];
const mounted: { destroy(): void }[] = [];
const record = (e: Event) =>
  events.push({
    type: e.type,
    reason: (e as CustomEvent<{ reason?: string }>).detail?.reason,
  });

beforeEach(() => {
  vi.useFakeTimers();
  media = installMatchMedia();
  events = [];
  sessionStorage.clear();
  html.removeAttribute("data-intro");
  window.addEventListener(INTRO_START, record);
  window.addEventListener(INTRO_END, record);
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

afterEach(() => {
  mounted.splice(0).forEach((c) => c.destroy());
  document.body.innerHTML = "";
  window.removeEventListener(INTRO_START, record);
  window.removeEventListener(INTRO_END, record);
  media.restore();
  vi.useRealTimers();
  html.removeAttribute("data-intro");
});

function mount(prepare?: (root: HTMLElement) => void) {
  const root = document.createElement("div");
  root.setAttribute("data-intro", "");
  document.body.append(root);
  prepare?.(root);
  const live: string[] = [];
  const controller = mountIntro(root, { onLive: (t) => live.push(t) });
  mounted.push(controller);
  return { root, controller, live };
}

describe("mountIntro", () => {
  it("does nothing when the head script did not ask it to play", () => {
    mount();
    expect(events).toEqual([]);
  });

  it("starts with intro:start and the live text, and ends on its own", () => {
    html.setAttribute("data-intro", "play");
    const { root, live } = mount();
    expect(events).toEqual([{ type: "intro:start", reason: undefined }]);
    expect(live).toEqual([INTRO_LIVE_TEXT]);
    expect(root.dataset.js).toBe("on");
    vi.advanceTimersByTime(8000);
    expect(events.at(-1)).toEqual({ type: "intro:end", reason: "complete" });
    expect(html.hasAttribute("data-intro")).toBe(false);
    expect(live.at(-1)).toBe("");
  });

  it("a key skips at once; the attribute comes off after the event", () => {
    html.setAttribute("data-intro", "play");
    const { root } = mount();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    expect(events.at(-1)).toEqual({ type: "intro:end", reason: "skip" });
    expect(root.hasAttribute("data-skipped")).toBe(true);
    // the 3D mount gate, listening to the same keydown, still sees it
    expect(html.getAttribute("data-intro")).toBe("play");
    vi.advanceTimersByTime(0);
    expect(html.hasAttribute("data-intro")).toBe(false);
  });

  it("the skipping key does not go on to scroll the page; Tab and Enter keep theirs", () => {
    const key = (init: KeyboardEventInit) =>
      new KeyboardEvent("keydown", { cancelable: true, ...init });
    for (const name of [" ", "PageDown", "ArrowDown", "End"]) {
      html.setAttribute("data-intro", "play");
      mount();
      const event = key({ key: name });
      window.dispatchEvent(event);
      expect(events.at(-1), name).toEqual({
        type: "intro:end",
        reason: "skip",
      });
      expect(event.defaultPrevented, name).toBe(true);
      vi.advanceTimersByTime(0);
      mounted.splice(0).forEach((c) => c.destroy());
    }

    // Enter follows a focused link (the skip link); Tab moves focus on
    for (const name of ["Enter", "Tab"]) {
      html.setAttribute("data-intro", "play");
      mount();
      const event = key({ key: name });
      window.dispatchEvent(event);
      expect(events.at(-1), name).toEqual({
        type: "intro:end",
        reason: "skip",
      });
      expect(event.defaultPrevented, name).toBe(false);
      vi.advanceTimersByTime(0);
      // the last one stays mounted for the check below
      if (name !== "Tab") mounted.splice(0).forEach((c) => c.destroy());
    }

    // once it has ended, keys are the page's again
    vi.advanceTimersByTime(0);
    const after = key({ key: " " });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });

  it("leaves browser shortcuts and function keys alone", () => {
    const swallows = (key: string, mods: Partial<KeyboardEvent> = {}) =>
      swallowsKey({
        key,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        ...mods,
      });
    expect(swallows(" ")).toBe(true);
    expect(swallows("PageDown")).toBe(true);
    expect(swallows("Tab")).toBe(false);
    // Enter never scrolls: a focused link (the skip link) still follows
    expect(swallows("Enter")).toBe(false);
    expect(swallows("r", { ctrlKey: true })).toBe(false);
    expect(swallows("l", { metaKey: true })).toBe(false);
    expect(swallows("ArrowLeft", { altKey: true })).toBe(false);
    expect(swallows("F5")).toBe(false);
  });

  it.each([
    [
      "its animation has finished",
      (root: HTMLElement) => {
        root.getAnimations = () =>
          [
            { playState: "finished", currentTime: 6200 },
          ] as unknown as Animation[];
      },
    ],
    [
      "its clock is past the end",
      (root: HTMLElement) => {
        root.getAnimations = () =>
          [
            {
              playState: "running",
              currentTime: 6400,
              effect: { getComputedTiming: () => ({ endTime: 6200 }) },
            },
          ] as unknown as Animation[];
      },
    ],
    [
      "its last keyframe has hidden it",
      (root: HTMLElement) => {
        root.style.visibility = "hidden";
      },
    ],
  ])(
    "arriving after the CSS has ended (%s): no start, no lock, no announcement",
    (_, arrange) => {
      html.setAttribute("data-intro", "play");
      const { root, live } = mount(arrange);
      expect(events).toEqual([]);
      expect(live).toEqual([]);
      // the spent overlay is taken down at once
      expect(html.hasAttribute("data-intro")).toBe(false);
      expect(root.dataset.js).toBeUndefined();
      // and nothing is listening for skips
      const key = new KeyboardEvent("keydown", { key: " ", cancelable: true });
      window.dispatchEvent(key);
      expect(key.defaultPrevented).toBe(false);
      vi.advanceTimersByTime(9000);
      expect(events).toEqual([]);
    }
  );

  it("still plays when it arrives in time (the clock is short of the end)", () => {
    html.setAttribute("data-intro", "play");
    mount((root) => {
      root.getAnimations = () =>
        [
          {
            playState: "running",
            currentTime: 1200,
            effect: {
              getComputedTiming: () => ({ endTime: 6200 }),
              getTiming: () => ({ delay: 5580 }),
            },
          },
        ] as unknown as Animation[];
    });
    expect(events).toEqual([{ type: "intro:start", reason: undefined }]);
    expect(html.getAttribute("data-intro")).toBe("play");
  });

  it("a press skips, and the overlay stays to catch the click that follows", () => {
    html.setAttribute("data-intro", "play");
    mount();
    window.dispatchEvent(new Event("pointerdown"));
    expect(events.at(-1)).toEqual({ type: "intro:end", reason: "skip" });
    vi.advanceTimersByTime(100);
    expect(html.getAttribute("data-intro")).toBe("play");
    window.dispatchEvent(new MouseEvent("click"));
    vi.advanceTimersByTime(0);
    expect(html.hasAttribute("data-intro")).toBe(false);
  });

  it("never skips on scroll or wheel", () => {
    html.setAttribute("data-intro", "play");
    mount();
    window.dispatchEvent(new Event("scroll"));
    window.dispatchEvent(new Event("wheel"));
    expect(events.map((e) => e.type)).toEqual(["intro:start"]);
  });

  it("ends only once", () => {
    html.setAttribute("data-intro", "play");
    const { controller } = mount();
    controller.skip();
    window.dispatchEvent(new KeyboardEvent("keydown"));
    vi.advanceTimersByTime(9000);
    expect(events.filter((e) => e.type === "intro:end")).toHaveLength(1);
  });

  it("intro:replay plays it again without a reload", () => {
    html.setAttribute("data-intro", "play");
    mount();
    vi.advanceTimersByTime(8000);
    sessionStorage.clear(); // the footer pill clears it first
    window.dispatchEvent(new Event(INTRO_REPLAY));
    expect(html.getAttribute("data-intro")).toBe("play");
    // the pill cleared it; the replay leaves it so
    expect(sessionStorage.getItem(INTRO_SEEN_KEY)).toBeNull();
    expect(window.scrollTo).toHaveBeenCalled();
    expect(events.map((e) => e.type)).toEqual([
      "intro:start",
      "intro:end",
      "intro:start",
    ]);
  });

  it("does not replay when motion is reduced", () => {
    media.setMatches("(prefers-reduced-motion: reduce)", true);
    mount();
    window.dispatchEvent(new Event(INTRO_REPLAY));
    expect(html.hasAttribute("data-intro")).toBe(false);
    expect(events).toEqual([]);
  });

  it("skips when reduced motion is switched on mid-play", () => {
    html.setAttribute("data-intro", "play");
    mount();
    media.setMatches("(prefers-reduced-motion: reduce)", true);
    expect(events.at(-1)).toEqual({ type: "intro:end", reason: "skip" });
  });

  it("tears down silently (React StrictMode remounts it)", () => {
    html.setAttribute("data-intro", "play");
    const { controller } = mount();
    controller.destroy();
    window.dispatchEvent(new KeyboardEvent("keydown"));
    vi.advanceTimersByTime(9000);
    expect(events.map((e) => e.type)).toEqual(["intro:start"]);
  });
});

describe("<Intro>", () => {
  it("renders the reel, the readout and a hidden-from-AT stage", () => {
    const { container } = render(<Intro projectCount={3} />);
    const root = container.querySelector("[data-intro-root]")!;
    expect(root).toHaveAttribute("data-intro", "");
    expect(root.querySelector("[data-intro-stage]")).toHaveAttribute(
      "aria-hidden",
      "true"
    );
    expect(root.querySelectorAll("figure")).toHaveLength(INTRO_SHOTS.length);
    expect(root.textContent).toContain("Loading 3 projects");
    for (const shot of INTRO_SHOTS) {
      expect(root.textContent).toContain(shot.verb);
      expect(root.textContent).toContain(shot.line);
    }
  });

  it("says project, not projects, for one", () => {
    const { container } = render(<Intro projectCount={1} />);
    expect(container.textContent).toContain("Loading 1 project");
    expect(container.textContent).not.toContain("1 projects");
  });

  it("lazy-loads the reel: only shot 1 asks for high priority", () => {
    const { container } = render(<Intro projectCount={3} />);
    const imgs = [...container.querySelectorAll("img")];
    expect(imgs.every((i) => i.getAttribute("loading") === "lazy")).toBe(true);
    expect(imgs.map((i) => i.getAttribute("fetchpriority"))).toEqual([
      "high",
      "low",
      "low",
      "low",
      "low",
    ]);
    expect(imgs.every((i) => i.alt === "")).toBe(true);
  });

  it("puts SKIP and the live region outside the aria-hidden stage", () => {
    html.setAttribute("data-intro", "play");
    const { container, getByRole } = render(<Intro projectCount={3} />);
    const skip = getByRole("button", { name: "Skip intro" });
    expect(skip.closest("[aria-hidden]")).toBeNull();
    const status = container.querySelector('[role="status"]')!;
    expect(status.closest("[aria-hidden]")).toBeNull();
    expect(status.textContent).toBe(INTRO_LIVE_TEXT);
    act(() => skip.click());
    expect(status.textContent).toBe("");
  });
});

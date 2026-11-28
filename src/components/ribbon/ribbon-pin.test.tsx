import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Engine } from "@/components/motion/engine";
import { installMatchMedia } from "@/components/motion/testing/match-media";
import { refreshPriorityFor } from "@/components/shell/scenes";

import { RibbonDriver } from "./ribbon-driver";
import { PIN_LENGTH, PIN_QUERY, SCRUB, scrollForIndex } from "./ribbon-math";
import {
  bindInput,
  buildPin,
  clearCards,
  findParts,
  mountPin,
  placeCards,
  whilePinnable,
  type RibbonParts,
} from "./ribbon-pin";

let media: ReturnType<typeof installMatchMedia>;
beforeEach(() => {
  media = installMatchMedia();
});
afterEach(() => {
  media.restore();
});

const N = 8;

/** The markup RibbonSection renders, found by data attributes. */
function makeStage(n = N) {
  const { container } = render(
    <div data-ribbon-stage="">
      <div data-ribbon-band="">
        <ol data-ribbon-track="">
          {Array.from({ length: n }, (_, i) => (
            <li key={i} data-ribbon-item="">
              {/* in-page hrefs: jsdom cannot navigate to another document */}
              <a href={`#p${i}`} data-ribbon-card="" data-index={i}>
                <picture>
                  <img alt="" loading="lazy" />
                </picture>
                {`card ${i}`}
              </a>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
  const stage = container.querySelector<HTMLElement>("[data-ribbon-stage]")!;
  // jsdom lays nothing out: give the band and the cards a size
  const parts = findParts(stage)!;
  Object.defineProperty(parts.band, "clientWidth", { value: 1440 });
  Object.defineProperty(parts.band, "clientHeight", { value: 390 });
  for (const item of parts.items) {
    Object.defineProperty(item, "offsetWidth", { value: 540 });
    Object.defineProperty(item, "offsetHeight", { value: 337.5 });
  }
  Object.defineProperty(stage, "offsetHeight", { value: 900 });
  return { stage, parts };
}

type Call = { target: unknown; from: unknown; to: unknown };

/** GSAP, ScrollTrigger and Lenis, recorded. */
function fakeEngine() {
  const calls: Call[] = [];
  const reverts = vi.fn();
  const listeners = new Map<string, Set<() => void>>();
  let vars: Record<string, unknown> = {};
  const trigger = { start: 1000, end: 2800, isActive: false };
  const timeline = {
    scrollTrigger: trigger,
    fromTo(target: unknown, from: unknown, to: unknown) {
      calls.push({ target, from, to });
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
      context: (run: () => void) => {
        run();
        return { revert: reverts };
      },
    },
    lenis,
    ScrollTrigger: {
      sort: vi.fn(),
      refresh: vi.fn(() => {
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
    lenis,
    trigger,
    vars: () => vars,
    scrollTrigger: () => vars.scrollTrigger as Record<string, unknown>,
    listeners: (type: string) => listeners.get(type)?.size ?? 0,
  };
}

const transforms = (parts: RibbonParts) =>
  parts.items.map((item) => item.style.transform);

describe("findParts", () => {
  it("finds the band, the track, the items and the cards", () => {
    const { parts } = makeStage();
    expect(parts.items).toHaveLength(N);
    expect(parts.cards).toHaveLength(N);
  });

  it("gives up on incomplete markup", () => {
    const stage = document.createElement("div");
    expect(findParts(stage)).toBeUndefined();
    stage.innerHTML =
      '<div data-ribbon-band=""><ol data-ribbon-track=""></ol></div>';
    expect(findParts(stage)).toBeUndefined();
  });
});

describe("placeCards / clearCards", () => {
  it("puts each card on the cylinder and marks the centre one, then takes it all back", () => {
    const { parts } = makeStage();
    const driver = new RibbonDriver();
    const fake = fakeEngine();
    buildPin(parts, fake.engine, driver)();
    const layout = {
      cardW: 540,
      cardH: 337.5,
      bandW: 1440,
      bandH: 390,
      pitch: 583.2,
      radius: 1872,
      distance: 1440,
      fov: 15,
      segments: 48,
    };
    placeCards(parts, 2, layout);
    expect(parts.items[2].style.transform).toBe(
      "translate3d(0px, 0px, 0px) rotateY(0rad)"
    );
    expect(parts.items[3].style.transform).toMatch(/rotateY\(0\.\d+rad\)/);
    expect(parts.items[1].style.transform).toMatch(/rotateY\(-0\.\d+rad\)/);
    expect(parts.cards[2]).toHaveAttribute("data-active");
    expect(
      parts.cards.filter((c) => c.hasAttribute("data-active"))
    ).toHaveLength(1);

    parts.track.style.perspective = "1440px";
    clearCards(parts);
    expect(transforms(parts).every((t) => t === "")).toBe(true);
    expect(
      parts.items.every(
        (item) =>
          item.getAttribute("style") === "" || !item.hasAttribute("style")
      )
    ).toBe(true);
    expect(parts.track.style.perspective).toBe("");
    expect(parts.cards.some((c) => c.hasAttribute("data-active"))).toBe(false);
  });
});

describe("buildPin", () => {
  it("pins the stage for 200svh with a 0.8s scrub, in page order", () => {
    const { parts, stage } = makeStage();
    const fake = fakeEngine();
    const driver = new RibbonDriver();
    const undo = buildPin(parts, fake.engine, driver);

    expect(stage).toHaveAttribute("data-mode", "pin");
    const st = fake.scrollTrigger();
    expect(st).toMatchObject({
      trigger: stage,
      pin: true,
      start: "top top",
      scrub: SCRUB,
      invalidateOnRefresh: true,
      refreshPriority: refreshPriorityFor("work"),
    });
    expect((st.end as () => string)()).toBe(`+=${900 * PIN_LENGTH}`);
    expect(st).not.toHaveProperty("snap");
    expect(fake.vars().defaults).toEqual({ ease: "none" });
    // one tween: the offset 0 -> n-1 on a plain object (no DOM styles)
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0].from).toEqual({ offset: 0 });
    expect(fake.calls[0].to).toMatchObject({ offset: N - 1 });
    expect(fake.calls[0].target).not.toBeInstanceOf(HTMLElement);
    undo();
  });

  it("measures the band, sets the track's perspective and places the cards", () => {
    const { parts } = makeStage();
    const fake = fakeEngine();
    const driver = new RibbonDriver();
    const undo = buildPin(parts, fake.engine, driver);
    expect(driver.layout).toMatchObject({ cardW: 540, bandW: 1440 });
    expect(parts.track.style.perspective).toBe(`${driver.layout!.distance}px`);
    expect(parts.items[0].style.transform).toBe(
      "translate3d(0px, 0px, 0px) rotateY(0rad)"
    );
    expect(parts.cards[0]).toHaveAttribute("data-active");
    undo();
  });

  it("follows the scrub: the timeline's update moves the offset and the cards", () => {
    const { parts } = makeStage();
    const fake = fakeEngine();
    const driver = new RibbonDriver();
    const undo = buildPin(parts, fake.engine, driver);
    const proxy = fake.calls[0].target as { offset: number };
    proxy.offset = 3;
    (fake.vars().onUpdate as () => void)();
    expect(driver.offset).toBe(3);
    expect(parts.items[3].style.transform).toBe(
      "translate3d(0px, 0px, 0px) rotateY(0rad)"
    );
    expect(parts.cards[3]).toHaveAttribute("data-active");
    expect(parts.cards[0]).not.toHaveAttribute("data-active");
    undo();
  });

  it("tells the driver when the pin is active", () => {
    const { parts } = makeStage();
    const fake = fakeEngine();
    const driver = new RibbonDriver();
    const undo = buildPin(parts, fake.engine, driver);
    const st = fake.scrollTrigger();
    (st.onToggle as (s: { isActive: boolean }) => void)({ isActive: true });
    expect(driver.pinned).toBe(true);
    (st.onToggle as (s: { isActive: boolean }) => void)({ isActive: false });
    expect(driver.pinned).toBe(false);
    (st.onRefresh as (s: { isActive: boolean }) => void)({ isActive: true });
    expect(driver.pinned).toBe(true);
    undo();
  });

  it("loads every picture now (the row's are lazy), and makes them lazy again after", () => {
    const { parts } = makeStage();
    const loading = () =>
      parts.cards.map((card) =>
        card.querySelector("img")!.getAttribute("loading")
      );
    expect(loading()).toEqual(Array(N).fill("lazy"));
    const undo = buildPin(parts, fakeEngine().engine, new RibbonDriver());
    expect(loading()).toEqual(Array(N).fill("eager"));
    undo();
    expect(loading()).toEqual(Array(N).fill("lazy"));
  });

  it("reverts cleanly: the context, every inline style, every attribute", () => {
    const { parts, stage } = makeStage();
    const fake = fakeEngine();
    const driver = new RibbonDriver();
    const undo = buildPin(parts, fake.engine, driver);
    const proxy = fake.calls[0].target as { offset: number };
    proxy.offset = 2.4;
    (fake.vars().onUpdate as () => void)();
    expect(transforms(parts).some((t) => t !== "")).toBe(true);

    undo();
    expect(fake.reverts).toHaveBeenCalledTimes(1);
    expect(stage).not.toHaveAttribute("data-mode");
    for (const item of parts.items) {
      expect(item.style.transform).toBe("");
      expect(item.style.translate).toBe("");
      expect(item.style.opacity).toBe("");
      expect(item.style.clipPath).toBe("");
    }
    expect(parts.track.style.perspective).toBe("");
    expect(parts.cards.some((c) => c.hasAttribute("data-active"))).toBe(false);
    expect(driver).toMatchObject({ offset: 0, pinned: false, layout: null });
    // a late scrub update after the revert writes nothing
    proxy.offset = 5;
    (fake.vars().onUpdate as () => void)();
    expect(transforms(parts).every((t) => t === "")).toBe(true);
  });
});

describe("mountPin", () => {
  it("re-measures after every refresh and stops listening on teardown", () => {
    const { stage } = makeStage();
    const fake = fakeEngine();
    const driver = new RibbonDriver();
    const undo = mountPin(stage, fake.engine, driver)!;
    expect(fake.engine.ScrollTrigger.sort).toHaveBeenCalled();
    expect(fake.engine.ScrollTrigger.refresh).toHaveBeenCalled();
    expect(fake.listeners("refresh")).toBe(1);
    const before = driver.layout;
    fake.engine.ScrollTrigger.refresh();
    expect(driver.layout).not.toBe(before);
    undo();
    expect(fake.listeners("refresh")).toBe(0);
  });

  it("leaves incomplete markup alone", () => {
    const stage = document.createElement("div");
    expect(mountPin(stage, fakeEngine().engine, new RibbonDriver())).toBe(
      undefined
    );
    expect(stage).not.toHaveAttribute("data-mode");
  });
});

describe("whilePinnable", () => {
  it("pins only while PIN_QUERY (768 x 600px) matches, and unpins (and refreshes) when it stops", () => {
    const { stage, parts } = makeStage();
    const fake = fakeEngine();
    const driver = new RibbonDriver();
    const modes: boolean[] = [];
    media.setMatches(PIN_QUERY, false);
    const undo = whilePinnable(stage, fake.engine, driver, (m) =>
      modes.push(m)
    );
    expect(stage).not.toHaveAttribute("data-mode");
    expect(modes).toEqual([]);

    media.setMatches(PIN_QUERY, true);
    expect(stage).toHaveAttribute("data-mode", "pin");
    expect(modes).toEqual([true]);

    const refreshes = vi.mocked(fake.engine.ScrollTrigger.refresh).mock.calls
      .length;
    media.setMatches(PIN_QUERY, false);
    expect(stage).not.toHaveAttribute("data-mode");
    expect(modes).toEqual([true, false]);
    expect(transforms(parts).every((t) => t === "")).toBe(true);
    expect(
      vi.mocked(fake.engine.ScrollTrigger.refresh).mock.calls.length
    ).toBeGreaterThan(refreshes);

    media.setMatches(PIN_QUERY, true);
    expect(modes).toEqual([true, false, true]);
    undo();
    expect(modes).toEqual([true, false, true, false]);
    expect(stage).not.toHaveAttribute("data-mode");
    // no listener left: a later change does nothing
    media.setMatches(PIN_QUERY, false);
    media.setMatches(PIN_QUERY, true);
    expect(stage).not.toHaveAttribute("data-mode");
  });
});

describe("bindInput", () => {
  function setup() {
    const { parts } = makeStage();
    const fake = fakeEngine();
    const driver = new RibbonDriver();
    const undo = buildPin(parts, fake.engine, driver);
    return { parts, fake, driver, undo };
  }

  const click = (el: Element, init: MouseEventInit = {}) => {
    const event = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      detail: 1,
      button: 0,
      ...init,
    });
    el.dispatchEvent(event);
    return event;
  };

  it("a neighbour glides to the centre; the centre card opens", () => {
    const { parts, fake, undo } = setup();
    const neighbour = click(parts.cards[2]);
    expect(neighbour.defaultPrevented).toBe(true);
    expect(fake.lenis.scrollTo).toHaveBeenLastCalledWith(
      scrollForIndex(2, N, 1000, 2800)
    );
    fake.lenis.scrollTo.mockClear();
    const centre = click(parts.cards[0]);
    expect(centre.defaultPrevented).toBe(false);
    expect(fake.lenis.scrollTo).not.toHaveBeenCalled();
    undo();
  });

  it("keyboard, modified and middle clicks always follow the link", () => {
    const { parts, undo } = setup();
    expect(click(parts.cards[4], { detail: 0 }).defaultPrevented).toBe(false);
    expect(click(parts.cards[4], { ctrlKey: true }).defaultPrevented).toBe(
      false
    );
    expect(click(parts.cards[4], { metaKey: true }).defaultPrevented).toBe(
      false
    );
    expect(click(parts.cards[4], { button: 1 }).defaultPrevented).toBe(false);
    undo();
  });

  it("Tab focus glides the card to the centre; a pointer's focus does not", () => {
    const { parts, fake, undo } = setup();
    parts.cards[5].focus();
    expect(fake.lenis.scrollTo).toHaveBeenLastCalledWith(
      scrollForIndex(5, N, 1000, 2800)
    );
    fake.lenis.scrollTo.mockClear();
    parts.band.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        pointerId: 1,
        pointerType: "mouse",
        button: 0,
      })
    );
    parts.cards[6].focus();
    expect(fake.lenis.scrollTo).not.toHaveBeenCalled();
    undo();
  });

  /** The browser focusing `el` again as the window comes back (focus is already there). */
  const restoreFocus = (el: Element, timeStamp?: number) => {
    el.dispatchEvent(new FocusEvent("focus"));
    const event = new FocusEvent("focusin", { bubbles: true });
    if (timeStamp !== undefined)
      Object.defineProperty(event, "timeStamp", { value: timeStamp });
    el.dispatchEvent(event);
  };
  /** A Tab keydown, on whatever has focus (as the browser sends it). */
  const tabKey = () => {
    const active = document.activeElement;
    (active?.isConnected ? active : document.body).dispatchEvent(
      new KeyboardEvent("keydown", { key: "Tab", bubbles: true })
    );
  };

  it("the window coming back refocuses the active card without a glide; Tab still glides after", () => {
    const { parts, fake, undo } = setup();
    // a keyboard visitor tabs to card 5 (it glides in), scrolls on past
    // the pin, switches tab and comes back
    tabKey();
    parts.cards[5].focus();
    expect(fake.lenis.scrollTo).toHaveBeenCalledTimes(1);
    fake.lenis.scrollTo.mockClear();
    window.dispatchEvent(new FocusEvent("blur"));
    restoreFocus(parts.cards[5]);
    expect(fake.lenis.scrollTo).not.toHaveBeenCalled();

    // Tab and Shift+Tab move on and glide as before
    tabKey();
    parts.cards[6].focus();
    expect(fake.lenis.scrollTo).toHaveBeenLastCalledWith(
      scrollForIndex(6, N, 1000, 2800)
    );
    tabKey();
    parts.cards[5].focus();
    expect(fake.lenis.scrollTo).toHaveBeenLastCalledWith(
      scrollForIndex(5, N, 1000, 2800)
    );
    undo();
  });

  it("a clicked card that kept focus is not glided back to when the window returns, long after", () => {
    const { parts, fake, undo } = setup();
    // a press on a neighbour: Chrome focuses the link, the click glides it in
    const down = new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
    });
    parts.cards[2].dispatchEvent(down);
    parts.cards[2].focus();
    click(parts.cards[2]);
    expect(fake.lenis.scrollTo).toHaveBeenCalledTimes(1);
    fake.lenis.scrollTo.mockClear();
    // minutes later (well past the pointer's 500ms), another tab and back
    window.dispatchEvent(new FocusEvent("blur"));
    restoreFocus(parts.cards[2], down.timeStamp + 120_000);
    expect(fake.lenis.scrollTo).not.toHaveBeenCalled();
    undo();
  });

  it("a page restored from the back/forward cache does not glide either", () => {
    const { parts, fake, undo } = setup();
    tabKey();
    parts.cards[3].focus();
    fake.lenis.scrollTo.mockClear();
    window.dispatchEvent(new Event("pagehide"));
    restoreFocus(parts.cards[3]);
    expect(fake.lenis.scrollTo).not.toHaveBeenCalled();
    undo();
  });

  it("a key press forgets a restore that never came: Tab back onto that card glides", () => {
    const { parts, fake, undo } = setup();
    tabKey();
    parts.cards[4].focus();
    window.dispatchEvent(new FocusEvent("blur"));
    // no refocus on the way back; the visitor tabs away and back
    parts.cards[4].blur();
    fake.lenis.scrollTo.mockClear();
    tabKey();
    parts.cards[4].focus();
    expect(fake.lenis.scrollTo).toHaveBeenLastCalledWith(
      scrollForIndex(4, N, 1000, 2800)
    );
    undo();
  });

  it("left and right arrows move focus along the cards", () => {
    const { parts, undo } = setup();
    parts.cards[3].focus();
    const right = new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      cancelable: true,
    });
    parts.cards[3].dispatchEvent(right);
    expect(right.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(parts.cards[4]);
    parts.cards[4].dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
    );
    expect(document.activeElement).toBe(parts.cards[3]);
    // the ends stay put
    parts.cards[0].focus();
    const left = new KeyboardEvent("keydown", {
      key: "ArrowLeft",
      bubbles: true,
      cancelable: true,
    });
    parts.cards[0].dispatchEvent(left);
    expect(left.defaultPrevented).toBe(false);
    undo();
  });

  const pointer = (
    el: Element,
    type: string,
    x: number,
    y: number,
    timeStamp?: number
  ) => {
    const event = new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 7,
      pointerType: "touch",
      clientX: x,
      clientY: y,
    });
    if (timeStamp !== undefined)
      Object.defineProperty(event, "timeStamp", { value: timeStamp });
    el.dispatchEvent(event);
    return event;
  };

  it("a sideways drag scrolls the pin; a vertical one is left to the page", () => {
    const { parts, fake, driver, undo } = setup();
    window.scrollY = 1000;
    // vertical: nothing (touch pans the page natively)
    pointer(parts.cards[0], "pointerdown", 500, 300);
    pointer(parts.cards[0], "pointermove", 503, 360);
    pointer(parts.cards[0], "pointermove", 505, 420);
    pointer(parts.cards[0], "pointercancel", 505, 420);
    expect(fake.lenis.scrollTo).not.toHaveBeenCalled();
    expect(parts.band).not.toHaveAttribute("data-dragging");

    // sideways: one pitch to the left is one card on, immediately
    pointer(parts.cards[0], "pointerdown", 900, 300, 0);
    pointer(parts.cards[0], "pointermove", 880, 302, 16);
    expect(parts.band).toHaveAttribute("data-dragging");
    pointer(parts.cards[0], "pointermove", 900 - driver.layout!.pitch, 302, 32);
    const [target, options] = fake.lenis.scrollTo.mock.lastCall!;
    expect(target).toBeCloseTo(1000 + 1800 / 7, 6);
    expect(options).toEqual({ immediate: true });
    undo();
  });

  it("lets go at the nearest card and swallows the click that ends the drag", () => {
    const { parts, fake, driver, undo } = setup();
    window.scrollY = 1000 + 1800 / 7; // card 1 at the centre
    pointer(parts.cards[1], "pointerdown", 900, 300, 0);
    pointer(parts.cards[1], "pointermove", 860, 300, 100);
    pointer(parts.cards[1], "pointermove", 850, 300, 200); // slow
    expect(driver.layout).not.toBeNull();
    pointer(parts.cards[1], "pointerup", 850, 300, 210);
    expect(fake.lenis.scrollTo).toHaveBeenLastCalledWith(
      scrollForIndex(1, N, 1000, 2800)
    );
    expect(parts.band).not.toHaveAttribute("data-dragging");
    expect(click(parts.band).defaultPrevented).toBe(true);
    // only that one click: the next one is the card's own again (the
    // centre card, 0 here, opens; a neighbour glides)
    expect(click(parts.cards[0]).defaultPrevented).toBe(false);
    expect(click(parts.cards[3]).defaultPrevented).toBe(true);
    undo();
  });

  it("takes every listener away, the window's too", () => {
    const { parts } = makeStage();
    const fake = fakeEngine();
    const driver = new RibbonDriver();
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    try {
      const unbind = bindInput(parts, fake.engine, driver, () => fake.trigger);
      const added = add.mock.calls.map((call) => [...call]);
      expect(added.map(([type]) => type).sort()).toEqual([
        "blur",
        "keydown",
        "pagehide",
      ]);
      unbind();
      // each one removed with the same listener and the same capture flag
      const removed = remove.mock.calls.map((call) => [...call]);
      for (const call of added) expect(removed).toContainEqual(call);
    } finally {
      add.mockRestore();
      remove.mockRestore();
    }
    expect(click(parts.cards[3]).defaultPrevented).toBe(false);
    parts.cards[3].focus();
    expect(fake.lenis.scrollTo).not.toHaveBeenCalled();
  });
});

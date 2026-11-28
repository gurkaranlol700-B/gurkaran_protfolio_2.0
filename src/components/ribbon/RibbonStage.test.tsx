import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Engine } from "@/components/motion/engine";
import { installMatchMedia } from "@/components/motion/testing/match-media";

import { PIN_QUERY } from "./ribbon-math";
import type { RibbonItem } from "./ribbon-items";
import { RibbonStage } from "./RibbonStage";

let engine: Engine | null = null;
vi.mock("@/components/motion/engine", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/motion/engine")>()),
  useEngine: () => engine,
}));

let media: ReturnType<typeof installMatchMedia>;
beforeEach(() => {
  media = installMatchMedia();
});
afterEach(() => {
  media.restore();
  engine = null;
});

const ITEMS: RibbonItem[] = Array.from({ length: 4 }, (_, i) => ({
  slug: `p${i}`,
  href: `#p${i}`,
  title: `Project ${i}`,
  summary: `Summary ${i}.`,
  cover: { src: `/media/p${i}/cover-640.webp`, w: 1600, h: 1000 },
  texture: `/media/p${i}/cover-960.webp`,
}));

/** A fake engine whose timeline's onUpdate the test can call. */
function fakeEngine() {
  let vars: Record<string, unknown> = {};
  let proxy: { offset: number } | undefined;
  const timeline = {
    scrollTrigger: { start: 0, end: 1000, isActive: false },
    fromTo(target: { offset: number }) {
      proxy = target;
      return timeline;
    },
  };
  const fake = {
    gsap: {
      timeline: (v: Record<string, unknown>) => {
        vars = v;
        return timeline;
      },
      context: (run: () => void) => {
        run();
        return { revert: vi.fn() };
      },
    },
    lenis: { scrollTo: vi.fn() },
    ScrollTrigger: {
      sort: vi.fn(),
      refresh: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    },
  } as unknown as Engine;
  return {
    fake,
    scrubTo(offset: number) {
      proxy!.offset = offset;
      act(() => (vars.onUpdate as () => void)());
    },
  };
}

function renderStage() {
  render(
    <RibbonStage items={ITEMS} head={<h2>Selected work</h2>}>
      <ol data-ribbon-track="">
        {ITEMS.map((item, i) => (
          <li key={item.slug} data-ribbon-item="">
            <a href={item.href} data-ribbon-card="" data-index={i}>
              {item.title}
            </a>
          </li>
        ))}
      </ol>
    </RibbonStage>
  );
  return document.querySelector<HTMLElement>("[data-ribbon-stage]")!;
}

describe("RibbonStage", () => {
  it("keeps the static row without the engine (reduced motion, ?qa=freeze)", () => {
    media.setMatches(PIN_QUERY, true);
    const stage = renderStage();
    expect(stage).not.toHaveAttribute("data-mode");
    expect(stage).toHaveAttribute("data-gl", "idle");
    expect(stage).not.toHaveAttribute("data-rendering");
    expect(stage.querySelector("[data-ribbon-caption]")).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(4);
  });

  it("keeps the static row on a phone, engine or not", () => {
    engine = fakeEngine().fake;
    media.setMatches(PIN_QUERY, false);
    const stage = renderStage();
    expect(stage).not.toHaveAttribute("data-mode");
    expect(stage.querySelector("[data-ribbon-caption]")).toBeNull();
  });

  it("pins from 768 x 600px: one shared caption under the centre card, following the scrub", () => {
    const { fake, scrubTo } = fakeEngine();
    engine = fake;
    media.setMatches(PIN_QUERY, true);
    const stage = renderStage();
    expect(stage).toHaveAttribute("data-mode", "pin");
    expect(stage).toHaveAttribute("data-active", "0");
    const caption = stage.querySelector("[data-ribbon-caption]")!;
    expect(caption).toHaveAttribute("aria-hidden", "true");
    expect(caption).toHaveTextContent("Project 0 · Summary 0. · 01 / 04");
    expect(screen.getByText("Scroll or drag")).toBeInTheDocument();

    scrubTo(2.4);
    expect(stage).toHaveAttribute("data-active", "2");
    expect(stage).toHaveAttribute("data-offset", "2.40");
    expect(caption).toHaveTextContent("Project 2 · Summary 2. · 03 / 04");

    // no WebGL in jsdom: the DOM ribbon stays, and no canvas mounts
    expect(stage).toHaveAttribute("data-gl", "idle");
    expect(stage.querySelector("canvas")).toBeNull();
  });

  it("drops back to the static row under 768 x 600px", () => {
    const { fake } = fakeEngine();
    engine = fake;
    media.setMatches(PIN_QUERY, true);
    const stage = renderStage();
    expect(stage).toHaveAttribute("data-mode", "pin");
    act(() => media.setMatches(PIN_QUERY, false));
    expect(stage).not.toHaveAttribute("data-mode");
    expect(stage).not.toHaveAttribute("data-active");
    expect(stage.querySelector("[data-ribbon-caption]")).toBeNull();
    for (const item of stage.querySelectorAll<HTMLElement>(
      "[data-ribbon-item]"
    )) {
      expect(item.style.transform).toBe("");
    }
  });
});

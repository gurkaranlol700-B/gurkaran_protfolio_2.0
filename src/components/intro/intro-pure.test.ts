import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  INTRO_END,
  INTRO_REPLAY,
  INTRO_START,
} from "@/components/motion/engine";
import { installMatchMedia } from "@/components/motion/testing/match-media";
import { INTRO_SEEN_KEY as PILL_SEEN_KEY } from "@/components/shell/ReplayIntroPill";
import {
  INTRO_EVENTS,
  INTRO_PATHS,
  INTRO_SEEN_KEY,
  TALL_MEDIA,
  toSrcset,
} from "./constants";
import { findLogoDot, flipDelta, isOnScreen } from "./flip";
import { INTRO_HEAD_SCRIPT, buildIntroHeadScript } from "./head-script";
import { WORDMARK, glyphStack } from "./scramble";
import { INTRO_SHOTS } from "./shots.generated";
import { starLayers } from "./stars";

describe("the contract with the shell", () => {
  it("uses the engine's event names and the REPLAY pill's storage key", () => {
    expect(INTRO_EVENTS).toEqual({
      start: INTRO_START,
      end: INTRO_END,
      replay: INTRO_REPLAY,
    });
    expect(INTRO_SEEN_KEY).toBe(PILL_SEEN_KEY);
  });

  it("plays on the home page only", () => {
    expect(INTRO_PATHS).toEqual(["/"]);
  });
});

describe("glyphStack", () => {
  it("ends on the letter, after 6-8 glyphs that never repeat or spoil it", () => {
    WORDMARK.split("").forEach((letter, i) => {
      const stack = glyphStack(letter, i);
      expect(stack.at(-1)).toBe(letter);
      expect(stack.length).toBeGreaterThanOrEqual(7);
      expect(stack.length).toBeLessThanOrEqual(9);
      const scramble = stack.slice(0, -1);
      expect(scramble).not.toContain(letter);
      scramble.forEach((g, j) => j > 0 && expect(g).not.toBe(scramble[j - 1]));
    });
  });

  it("is deterministic (server and client agree)", () => {
    expect(glyphStack("G", 0)).toEqual(glyphStack("G", 0));
    expect(glyphStack("A", 4)).not.toEqual(glyphStack("A", 6));
  });
});

describe("flipDelta", () => {
  const from = { left: 100, top: 100, width: 20, height: 20 };
  const to = { left: 10, top: 10, width: 6, height: 6 };

  it("moves centre to centre and scales to the target size", () => {
    expect(flipDelta(from, to)).toEqual({ x: -97, y: -97, scale: 0.3 });
  });

  it("divides the move by the ancestors' scale", () => {
    const d = flipDelta(from, to, 2);
    expect(d.x).toBeCloseTo(-48.5);
    expect(d.scale).toBeCloseTo(0.3);
  });

  it("knows when a box is on screen", () => {
    expect(isOnScreen(to, 100, 100)).toBe(true);
    expect(isOnScreen({ ...to, top: -50 }, 100, 100)).toBe(false);
    expect(isOnScreen({ ...to, width: 0 }, 100, 100)).toBe(false);
  });
});

describe("findLogoDot", () => {
  it("takes the marked Dot itself, or the Dot inside a marked wrapper", () => {
    document.body.innerHTML = `<span data-logo-dot data-dot id="a"></span>`;
    expect(findLogoDot(document)?.id).toBe("a");
    document.body.innerHTML = `<span data-logo-dot><b>G</b><span data-dot id="b"></span></span>`;
    expect(findLogoDot(document)?.id).toBe("b");
    document.body.innerHTML = `<span id="c" data-logo-dot></span>`;
    expect(findLogoDot(document)?.id).toBe("c");
    document.body.innerHTML = "";
    expect(findLogoDot(document)).toBeNull();
  });
});

describe("the inline head script", () => {
  let media: ReturnType<typeof installMatchMedia>;
  const html = document.documentElement;
  const run = () => new Function(INTRO_HEAD_SCRIPT)();

  beforeEach(() => {
    media = installMatchMedia();
    sessionStorage.clear();
    html.removeAttribute("data-intro");
    document.head.innerHTML = "";
    window.history.replaceState({}, "", "/");
  });
  afterEach(() => media.restore());

  it("plays on the first home visit: sets the attribute, marks the session, preloads shot 1 only", () => {
    run();
    expect(html.getAttribute("data-intro")).toBe("play");
    expect(sessionStorage.getItem(INTRO_SEEN_KEY)).toBe("1");
    const links = document.head.querySelectorAll('link[rel="preload"]');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("imagesrcset")).toBe(
      toSrcset(INTRO_SHOTS[0].wide.avif)
    );
    expect(links[0].getAttribute("type")).toBe("image/avif");
  });

  it("preloads the tall framing on a portrait screen", () => {
    media.setMatches(TALL_MEDIA, true);
    run();
    expect(
      document.head.querySelector("link")?.getAttribute("imagesrcset")
    ).toBe(toSrcset(INTRO_SHOTS[0].tall.avif));
  });

  it("does not play twice in a session", () => {
    run();
    html.removeAttribute("data-intro");
    run();
    expect(html.hasAttribute("data-intro")).toBe(false);
  });

  it.each([
    [
      "reduced motion",
      () => media.setMatches("(prefers-reduced-motion: reduce)", true),
    ],
    ["?qa=freeze", () => window.history.replaceState({}, "", "/?qa=freeze")],
    ["another page", () => window.history.replaceState({}, "", "/work/")],
    ["a #hash deep link", () => window.history.replaceState({}, "", "/#work")],
  ])("never plays with %s", (_, arrange) => {
    arrange();
    run();
    expect(html.hasAttribute("data-intro")).toBe(false);
    expect(document.head.querySelector("link")).toBeNull();
  });

  it("does not play when storage throws (it could not be remembered)", () => {
    const script = buildIntroHeadScript({ paths: ["/"], key: "k" });
    const original = Object.getOwnPropertyDescriptor(window, "sessionStorage");
    Object.defineProperty(window, "sessionStorage", {
      configurable: true,
      get() {
        throw new Error("blocked");
      },
    });
    try {
      expect(() => new Function(script)()).not.toThrow();
      expect(html.hasAttribute("data-intro")).toBe(false);
    } finally {
      Object.defineProperty(window, "sessionStorage", original!);
    }
  });

  it("cannot be closed early by a '<' in its config", () => {
    const script = buildIntroHeadScript({ paths: ["</script><x>"], key: "k" });
    expect(script).not.toContain("</script>");
  });
});

describe("the generated shots", () => {
  const publicDir = path.join(process.cwd(), "public");

  it("has five captioned shots in reel order", () => {
    expect(INTRO_SHOTS.map((s) => s.n)).toEqual([1, 2, 3, 4, 5]);
    for (const shot of INTRO_SHOTS) {
      expect(shot.verb).toMatch(/^[A-Za-z]+$/);
      expect(shot.line.length).toBeGreaterThan(0);
      expect(shot).not.toHaveProperty("title");
    }
  });

  it("writes every file it lists, 16:9 or 9:16, under its byte cap", () => {
    for (const shot of INTRO_SHOTS) {
      for (const [set, ratio] of [
        [shot.wide, 9 / 16],
        [shot.tall, 16 / 9],
      ] as const) {
        for (const format of ["avif", "webp"] as const) {
          expect(set[format].length).toBeGreaterThan(0);
          for (const f of set[format]) {
            const file = path.join(publicDir, f.src);
            expect(existsSync(file), f.src).toBe(true);
            expect(statSync(file).size).toBe(f.bytes);
            expect(f.height).toBe(Math.round(f.width * ratio));
            expect(f.bytes).toBeLessThanOrEqual(240 * 1024);
          }
        }
      }
    }
  });

  it("keeps shot 1 at 1920w under 160 KB and one visitor's reel under 900 KB", () => {
    const shot1 = INTRO_SHOTS[0].wide.avif.find((f) => f.width === 1920);
    expect(shot1?.bytes).toBeLessThanOrEqual(160 * 1024);
    for (const framing of ["wide", "tall"] as const) {
      for (const format of ["avif", "webp"] as const) {
        const total = INTRO_SHOTS.reduce(
          (sum, s) => sum + s[framing][format].at(-1)!.bytes,
          0
        );
        expect(total, `${framing} ${format}`).toBeLessThanOrEqual(900 * 1024);
      }
    }
  });
});

describe("starLayers", () => {
  it("draws three fixed layers, each one SVG image of tiny circles", () => {
    const layers = starLayers(4);
    expect(layers).toHaveLength(3);
    for (const layer of layers) {
      expect(layer.startsWith('url("data:image/svg+xml,')).toBe(true);
      expect(decodeURIComponent(layer).match(/<circle /g)).toHaveLength(4);
    }
    expect(starLayers(4)).toEqual(layers);
  });
});

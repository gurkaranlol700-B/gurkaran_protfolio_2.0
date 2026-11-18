import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installMatchMedia } from "@/components/motion/testing/match-media";

import {
  focusTarget,
  installAnchorLinks,
  sameDocumentHash,
} from "./anchor-links";

describe("sameDocumentHash", () => {
  const here = "http://localhost:3205/";

  it("is the id for fragment links into this page", () => {
    expect(sameDocumentHash("#about", here)).toBe("about");
    expect(sameDocumentHash("/#work", here)).toBe("work");
    expect(sameDocumentHash("http://localhost:3205/#top", here)).toBe("top");
    expect(sameDocumentHash("/#works%2026", here)).toBe("works 26");
  });

  it("keeps the visitor's query (?qa=freeze) as the same page", () => {
    expect(sameDocumentHash("/#work", `${here}?qa=freeze`)).toBe("work");
    expect(sameDocumentHash("/?qa=freeze#work", `${here}?qa=freeze`)).toBe(
      "work"
    );
    expect(sameDocumentHash("/?x=1#work", `${here}?qa=freeze`)).toBeNull();
  });

  it("is null for other pages, other sites, and bare or empty fragments", () => {
    expect(sameDocumentHash("/specimen/#a", here)).toBeNull();
    expect(sameDocumentHash("https://github.com/#x", here)).toBeNull();
    expect(sameDocumentHash("/", here)).toBeNull();
    expect(sameDocumentHash("#", here)).toBeNull();
    expect(sameDocumentHash("/#%E0%A4%A", here)).toBeNull();
  });
});

describe("installAnchorLinks", () => {
  let media: ReturnType<typeof installMatchMedia>;
  let uninstall: () => void;
  // Read whether our handler took the click, then cancel it either way, so
  // jsdom never tries to navigate (it cannot).
  let taken: boolean | null = null;
  const settle = (event: Event) => {
    taken = event.defaultPrevented;
    event.preventDefault();
  };

  beforeEach(() => {
    media = installMatchMedia();
    window.history.replaceState(null, "", "/");
    document.body.innerHTML = `
      <a id="to-about" href="/#about">About</a>
      <a id="to-github" href="https://github.com/someone">GitHub</a>
      <a id="to-nowhere" href="#missing">Missing</a>
      <a id="new-tab" href="#about" target="_blank">New tab</a>
      <section id="about"><h2>About</h2></section>`;
    document.getElementById("about")!.scrollIntoView =
      vi.fn() as unknown as typeof Element.prototype.scrollIntoView;
    uninstall = installAnchorLinks();
    window.addEventListener("click", settle);
  });

  afterEach(() => {
    window.removeEventListener("click", settle);
    uninstall();
    media.restore();
    document.body.innerHTML = "";
  });

  function click(id: string, init: MouseEventInit = {}) {
    const event = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      button: 0,
      ...init,
    });
    taken = null;
    document.getElementById(id)!.dispatchEvent(event);
    return { defaultPrevented: taken };
  }

  it("scrolls in-page links through the engine, updates the hash and moves focus", () => {
    const event = click("to-about");
    const about = document.getElementById("about")!;
    expect(event.defaultPrevented).toBe(true);
    // no engine (jsdom): scrollIntoView, smooth because motion is allowed
    expect(about.scrollIntoView).toHaveBeenCalledWith({
      behavior: "smooth",
      block: "start",
    });
    expect(window.location.hash).toBe("#about");
    expect(about).toHaveAttribute("tabindex", "-1");
    expect(document.activeElement).toBe(about);
  });

  it("leaves other links, missing targets, new tabs and modified clicks alone", () => {
    expect(click("to-github").defaultPrevented).toBe(false);
    expect(click("to-nowhere").defaultPrevented).toBe(false);
    expect(click("new-tab").defaultPrevented).toBe(false);
    expect(click("to-about", { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(click("to-about", { button: 1 }).defaultPrevented).toBe(false);
  });

  it("respects a handler that already took the click", () => {
    const link = document.getElementById("to-about")!;
    link.addEventListener("click", (e) => e.preventDefault());
    click("to-about");
    expect(
      document.getElementById("about")!.scrollIntoView
    ).not.toHaveBeenCalled();
  });

  it("stops listening when uninstalled", () => {
    uninstall();
    window.removeEventListener("click", settle);
    window.addEventListener("click", settle);
    expect(click("to-about").defaultPrevented).toBe(false);
    uninstall = () => {};
  });
});

describe("focusTarget", () => {
  it("keeps a focusable element's own tabindex", () => {
    document.body.innerHTML = `<main id="main" tabindex="-1"></main><button>b</button>`;
    const button = document.querySelector("button")!;
    focusTarget(button);
    expect(button).not.toHaveAttribute("tabindex");
    expect(document.activeElement).toBe(button);
    focusTarget(document.getElementById("main")!);
    expect(document.activeElement?.id).toBe("main");
  });
});

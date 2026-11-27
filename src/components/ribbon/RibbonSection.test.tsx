import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installMatchMedia } from "@/components/motion/testing/match-media";
import { getFeatured } from "@/lib/content.server";

import { RibbonSection } from "./RibbonSection";

// `server-only` throws outside an RSC build; the real loader then reads the
// real content/ folder, so the cards are checked against what ships.
vi.mock("server-only", () => ({}));

let media: ReturnType<typeof installMatchMedia>;
beforeEach(() => {
  media = installMatchMedia();
});
afterEach(() => media.restore());

function renderSection() {
  render(<RibbonSection />);
  return document.getElementById("work") as HTMLElement;
}

describe("RibbonSection", () => {
  it("is the light #work panel, sliding over the dark timeline, named by its title", () => {
    const section = renderSection();
    expect(section.tagName).toBe("SECTION");
    expect(section).toHaveAttribute("data-scene", "light");
    expect(section).toHaveAttribute("data-panel");
    expect(section).toHaveAttribute("data-panel-slide");
    expect(
      screen.getByRole("heading", { level: 2, name: "Selected work" })
    ).toHaveAttribute("id", "work-title");
    expect(screen.getByRole("region", { name: "Selected work" })).toBe(section);
  });

  it("renders the featured projects, in rank order, as real links", () => {
    const featured = getFeatured();
    expect(featured).toHaveLength(8);
    renderSection();
    const list = screen.getByRole("list");
    const links = within(list).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(
      featured.map((p) => `/projects/${p.slug}/`)
    );
    expect(screen.getByText("8 projects")).toBeInTheDocument();
  });

  it("captions every card: title · summary · 03 / 08", () => {
    const featured = getFeatured();
    renderSection();
    const links = within(screen.getByRole("list")).getAllByRole("link");
    links.forEach((link, i) => {
      const p = featured[i];
      const n = String(i + 1).padStart(2, "0");
      expect(link).toHaveTextContent(`${p.title} · ${p.summary} · ${n} / 08`);
    });
  });

  it("draws each cover from the 640/960 renditions, lazily at low priority (the pin loads them), decoratively", () => {
    renderSection();
    const imgs = Array.from(
      document.querySelectorAll<HTMLImageElement>("#work img")
    );
    expect(imgs).toHaveLength(8);
    for (const img of imgs) {
      expect(img).toHaveAttribute("alt", "");
      expect(img).toHaveAttribute("loading", "lazy");
      expect(img.getAttribute("fetchpriority")).toBe("low");
      expect(img.getAttribute("srcset")).toMatch(
        /-640\.webp 640w, .*-960\.webp 960w$/
      );
      expect(img.getAttribute("srcset")).not.toMatch(/cover\.webp/);
      expect(img).toHaveAttribute("width", "1600");
      expect(img).toHaveAttribute("height", "1000");
    }
  });

  it("starts in the static layout: no pin, no canvas, no shared caption", () => {
    renderSection();
    const stage = document.querySelector("[data-ribbon-stage]")!;
    expect(stage).not.toHaveAttribute("data-mode");
    expect(stage.querySelector("canvas")).toBeNull();
    expect(stage.querySelector("[data-ribbon-caption]")).toBeNull();
  });
});

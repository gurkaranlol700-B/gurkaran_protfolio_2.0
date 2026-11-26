import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installMatchMedia } from "@/components/motion/testing/match-media";
import { getRecentlyShipped, getTimeline } from "@/lib/content.server";

import { NOW_COUNT } from "./timeline-data";
import { Timeline } from "./Timeline";

// `server-only` throws outside an RSC build; the real loader then reads the
// real content/ folder, so the slides are checked against what ships.
vi.mock("server-only", () => ({}));

let media: ReturnType<typeof installMatchMedia>;
beforeEach(() => {
  media = installMatchMedia();
});
afterEach(() => media.restore());

function renderSection() {
  render(<Timeline />);
  return document.getElementById("timeline") as HTMLElement;
}

// the first render loads and parses the real content/ folder: allow for a busy machine
describe("Timeline", { timeout: 30_000 }, () => {
  it("is the dark #timeline panel, named by its title, in the list layout", () => {
    const section = renderSection();
    expect(section.tagName).toBe("SECTION");
    expect(section).toHaveAttribute("data-scene", "dark");
    expect(section).toHaveAttribute("data-panel");
    // dark after dark: no slide-over
    expect(section).not.toHaveAttribute("data-panel-slide");
    expect(
      screen.getByRole("heading", { level: 2, name: "Where I’ve been" })
    ).toHaveAttribute("id", "timeline-title");
    expect(screen.getByRole("region", { name: "Where I’ve been" })).toBe(
      section
    );
    expect(section.querySelector("[data-timeline-stage]")).not.toHaveAttribute(
      "data-mode"
    );
  });

  it("makes one slide per month with work (oldest first), then NOW, from the getters", () => {
    const section = renderSection();
    const months = getTimeline().filter((g) => g.projects.length > 0);
    const slides = Array.from(
      section.querySelectorAll<HTMLElement>("[data-timeline-slide]")
    );
    expect(slides.map((s) => s.id)).toEqual([
      ...months.map((g) => `timeline-${g.month}`),
      "timeline-now",
    ]);
    months.forEach((group, i) => {
      const links = within(slides[i]).getAllByRole("link");
      expect(links.map((a) => a.getAttribute("href"))).toEqual(
        group.projects.map((p) => `/projects/${p.slug}/`)
      );
    });
    const now = within(slides.at(-1)!).getAllByRole("link");
    expect(now.slice(0, NOW_COUNT).map((a) => a.getAttribute("href"))).toEqual(
      getRecentlyShipped(NOW_COUNT).map((p) => `/projects/${p.slug}/`)
    );
  });

  it("hides every colour copy and ghost word from the accessibility tree", () => {
    const section = renderSection();
    const copies = section.querySelectorAll("[data-smear]");
    expect(copies.length).toBeGreaterThan(0);
    copies.forEach((el) => expect(el).toHaveAttribute("aria-hidden", "true"));
    expect(section.querySelector("[data-timeline-ghost]")).toHaveAttribute(
      "aria-hidden",
      "true"
    );
    // each month heading is read once
    expect(
      screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)
    ).not.toContain("");
  });

  it("speaks in the first person singular, with no we/our/ours/us", () => {
    const section = renderSection();
    expect(section.textContent).not.toMatch(/\b(we|our|ours|us)\b/i);
  });

  it("offers a month pill per slide, linking to it", () => {
    const section = renderSection();
    const pills = within(
      screen.getByRole("navigation", { name: "Timeline months" })
    ).getAllByRole("link");
    const slides = section.querySelectorAll("[data-timeline-slide]");
    expect(pills).toHaveLength(slides.length);
    pills.forEach((pill, i) =>
      expect(pill).toHaveAttribute("href", `#${slides[i].id}`)
    );
  });
});

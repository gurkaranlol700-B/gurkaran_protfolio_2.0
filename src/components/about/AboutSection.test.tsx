import { render, screen, within } from "@testing-library/react";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

import { installMatchMedia } from "@/components/motion/testing/match-media";
import { getPublicProjects } from "@/lib/content.server";

import { site } from "../../../content/site";
import { codeCounts } from "./about-facts";
import { AboutSection } from "./AboutSection";

// `server-only` throws outside an RSC build; the real loader then reads the
// real content/ folder, so the counts are checked against what ships.
vi.mock("server-only", () => ({}));

let media: ReturnType<typeof installMatchMedia>;
beforeEach(() => {
  media = installMatchMedia();
});
afterEach(() => media.restore());

function renderSection() {
  render(<AboutSection />);
  return document.getElementById("about") as HTMLElement;
}

describe("AboutSection", () => {
  it("is the dark #about panel, sliding over the hero, named by its title", () => {
    const section = renderSection();
    expect(section.tagName).toBe("SECTION");
    expect(section).toHaveAttribute("data-scene", "dark");
    expect(section).toHaveAttribute("data-panel");
    expect(section).toHaveAttribute("data-panel-slide");
    expect(
      screen.getByRole("heading", { level: 2, name: "About and Studio" })
    ).toHaveAttribute("id", "about-title");
    expect(screen.getByRole("region", { name: "About and Studio" })).toBe(
      section
    );
  });

  it("renders the static card by default: no pin mode on the server", () => {
    const section = renderSection();
    const stage = section.querySelector("[data-about-stage]");
    expect(stage).not.toHaveAttribute("data-mode");
    expect(stage?.querySelector("[data-about-card]")).not.toHaveAttribute(
      "style"
    );
    expect(section.querySelector('[data-about-word="left"]')).toHaveTextContent(
      "About"
    );
    expect(
      section.querySelector('[data-about-word="right"]')
    ).toHaveTextContent("Studio");
  });

  it("the Me column: school and place, and counts from the content layer", () => {
    renderSection();
    const me = screen.getByRole("heading", { level: 3, name: "Me" })
      .parentElement as HTMLElement;
    expect(me).toHaveTextContent(
      "Class 12 · Cambridge International School, Dasuya · Punjab, India"
    );
    const projects = getPublicProjects();
    expect(me).toHaveTextContent(`${projects.length} projects on this site`);

    const codes = within(me).getByRole("list", {
      name: "Projects by discipline",
    });
    const expected = codeCounts(projects).map((c) => `${c.name} ${c.count}`);
    expect(
      within(codes)
        .getAllByRole("listitem")
        .map((li) => li.textContent)
    ).toEqual(expected);
    expect(expected).toHaveLength(6);
    // the counts add up to more than the total, and the page says why
    const sum = codeCounts(projects).reduce((n, c) => n + c.count, 0);
    expect(sum).toBeGreaterThan(projects.length);
    expect(me).toHaveTextContent(
      "A project can count under more than one discipline."
    );
  });

  it("the Studio column: Boost Channel, the services in order, Vaid as client work", () => {
    renderSection();
    const studio = screen.getByRole("heading", { level: 3, name: "Studio" })
      .parentElement as HTMLElement;
    expect(studio).toHaveTextContent(
      "Boost Channel is my studio. This is what I take on."
    );
    const services = within(studio).getByRole("list", {
      name: "What I take on",
    });
    expect(
      within(services)
        .getAllByRole("listitem")
        .map((li) => li.textContent)
    ).toEqual(site.services.map((s) => s.title));
    expect(
      within(studio).getByRole("heading", { level: 4, name: "Client work" })
    ).toBeInTheDocument();
    const vaid = within(studio).getByRole("link", { name: "Vaid Jewellers" });
    expect(vaid).toHaveAttribute("href", "/projects/vaid-jewellers/");
    // the name stands on its own line, then the project's own summary
    expect(vaid.nextElementSibling).toHaveTextContent(/^Four website demos/);
  });

  it("follows the copy rules", () => {
    const text = renderSection().textContent ?? "";
    expect(text).not.toMatch(/\bINC\b/i);
    expect(text).not.toMatch(/by hand|handmade|hand-built/i);
    expect(text).not.toMatch(/\bClaude\b|with AI help|AI-assisted/i);
    // the studio is his: first person singular, never "our", "we" or "us"
    expect(text).not.toMatch(/\b(our|ours|we|us)\b/i);
    expect(site.studio.partner).toBeNull();
  });

  it("links the pills to the work and to contact", () => {
    renderSection();
    expect(screen.getByRole("link", { name: "See the work" })).toHaveAttribute(
      "href",
      "#work"
    );
    expect(
      screen.getByRole("link", { name: "Hire the studio" })
    ).toHaveAttribute("href", "#contact");
  });

  it("serves both images as AVIF with a WebP fallback, sized, eager at low priority", () => {
    const section = renderSection();
    const robot = screen.getByRole("img", { name: /Blender robot film/ });
    expect(robot).toHaveAttribute("src", "/media/about/robot.webp");
    expect(robot.getAttribute("srcset")).toBe(
      "/media/about/robot-640.webp 640w, /media/about/robot-960.webp 960w, /media/about/robot.webp 1600w, /media/about/robot-1920.webp 1920w"
    );
    // drawn object-fit: cover, so it asks for the cropped width
    expect(robot.getAttribute("sizes")).toBe(
      "(max-width: 767px) 160vw, (max-aspect-ratio: 16/9) 178vh, 100vw"
    );
    expect(robot).toHaveAttribute("width", "1600");
    expect(robot).toHaveAttribute("height", "900");
    expect(robot).toHaveAttribute("loading", "eager");
    expect(robot).toHaveAttribute("fetchpriority", "low");
    const avif = robot.parentElement?.querySelector("source");
    expect(avif).toHaveAttribute("type", "image/avif");
    expect(avif?.getAttribute("srcset")).toContain("/media/about/robot.avif");

    // the backdrop is decoration
    const backdrop = section.querySelector('img[src$="backdrop.webp"]');
    expect(backdrop).toHaveAttribute("alt", "");
    expect(backdrop?.closest("[aria-hidden=true]")).not.toBeNull();
  });

  it("numbers every content line for the staggered entrance", () => {
    const section = renderSection();
    const lines = Array.from(
      section.querySelectorAll<HTMLElement>("[data-about-line]")
    );
    expect(lines.length).toBeGreaterThanOrEqual(8);
    for (const line of lines) {
      expect(line.style.getPropertyValue("--line")).toMatch(/^\d$/);
    }
    // everything inside the content box is in a line (so nothing pops in alone)
    const content = section.querySelector("[data-about-content]")!;
    const links = Array.from(content.querySelectorAll("a"));
    expect(links.every((a) => a.closest("[data-about-line]"))).toBe(true);
  });
});

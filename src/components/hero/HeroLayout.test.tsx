import { readFileSync } from "node:fs";
import path from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { HudMeta, Tag, Wordmark } from "@/components/hud";
import { HeroLayout } from "./HeroLayout";

// vitest runs without globals, so RTL cannot register its own cleanup.
afterEach(cleanup);

const LINES = ["Code, games,", "agents, 3D"] as const;

const full = (
  <HeroLayout
    tag={<Tag label="AI//00" />}
    headline={LINES}
    figure={<div role="img" aria-label="Robot" />}
    callout={<span>Drag to inspect</span>}
    meta={<HudMeta items={["Class 12", "Dasuya"]} />}
  />
);

describe("HeroLayout", () => {
  it("renders the headline as the page h1 by default, reading as one sentence", () => {
    render(full);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent(/^Code, games, agents, 3D$/);
    // two block lines; the second ends in the (decorative) coral dot
    const lines = Array.from(h1.children);
    expect(lines.map((l) => l.textContent)).toEqual(LINES);
    expect(lines[1].lastElementChild).toHaveAttribute("data-dot");
    expect(lines[1].lastElementChild).toHaveAttribute("aria-hidden", "true");
  });

  it('renders the headline as a paragraph with headlineAs="p" (mock-ups)', () => {
    const { container } = render(
      <HeroLayout headline={LINES} headlineAs="p" />
    );
    expect(screen.queryByRole("heading")).toBeNull();
    expect(container.querySelector("p")).toHaveTextContent(
      "Code, games, agents, 3D"
    );
  });

  it("puts every slot in its place, in reading order", () => {
    const { container } = render(full);
    const hero = container.querySelector("[data-hero]")!;
    const order = Array.from(
      hero.querySelectorAll(
        "h1, [role=img], [data-hero-callout], [data-meta-item]"
      )
    ).map((el) => el.tagName.toLowerCase() + (el.textContent ?? ""));
    expect(order).toEqual([
      "h1Code, games, agents, 3D",
      "div",
      "spanDrag to inspect",
      "spanClass 12",
      "span· Dasuya",
    ]);
    expect(hero).toHaveTextContent(/^AI\/\/00/);
    // the callout belongs to the figure, the meta to the floor
    const figure = hero.querySelector("[data-hero-figure]")!;
    expect(figure).toContainElement(screen.getByRole("img", { name: "Robot" }));
    expect(figure).toContainElement(
      hero.querySelector("[data-hero-callout]") as HTMLElement
    );
    expect(hero.querySelector("[data-hero-meta]")).toHaveTextContent(
      "Class 12 · Dasuya"
    );
  });

  it("leaves out the wrappers of empty slots (a callout needs a figure)", () => {
    const { container } = render(
      <HeroLayout headline={LINES} callout={<span>Drag</span>} />
    );
    expect(container.querySelector("[data-hero-figure]")).toBeNull();
    expect(container.querySelector("[data-hero-callout]")).toBeNull();
    expect(container.querySelector("[data-hero-meta]")).toBeNull();
    expect(container).not.toHaveTextContent("Drag");
  });

  it("is a server component: renders to a string", () => {
    const html = renderToString(full);
    expect(html).toContain("Code, games,");
    expect(html).toContain("Drag to inspect");
  });

  it("merges a className", () => {
    const { container } = render(
      <HeroLayout headline={LINES} className="home-hero" />
    );
    expect(container.firstElementChild!.classList).toContain("home-hero");
    expect(container.firstElementChild!.classList.length).toBe(2);
  });

  it("the /specimen mock-up renders through it rather than a fork", () => {
    const mock = readFileSync(
      path.join(process.cwd(), "src/app/specimen/_components/HeroMock.tsx"),
      "utf8"
    );
    expect(mock).toMatch(
      /import \{ HeroLayout \} from "@\/components\/hero\/HeroLayout"/
    );
    const css = readFileSync(
      path.join(
        process.cwd(),
        "src/app/specimen/_components/HeroMock.module.css"
      ),
      "utf8"
    );
    for (const forked of [
      ".headline",
      ".lastLine",
      ".robot ",
      ".footer::before",
    ]) {
      expect(css, forked).not.toContain(forked);
    }
  });
});

describe("Wordmark", () => {
  it("reads as the name, with the decorative coral dot", () => {
    const { container } = render(<Wordmark className="nav-mark" />);
    const mark = container.firstElementChild!;
    expect(mark).toHaveTextContent(/^Gurkaran$/);
    expect(mark.querySelector("[data-dot]")).toHaveAttribute(
      "aria-hidden",
      "true"
    );
    expect(mark.classList).toContain("nav-mark");
  });
});

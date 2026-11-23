import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CodeTabs } from "./CodeTabs";
import { countLabel } from "./count-label";
import { workHref } from "./work-routes";

describe("CodeTabs", () => {
  it("links ALL and the six codes, in order, to static pages", () => {
    render(<CodeTabs current="all" />);
    const nav = screen.getByRole("navigation", { name: "Filter by code" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["All", "/work/"],
      ["AI//", "/work/ai/"],
      ["AUTO//", "/work/auto/"],
      ["GAME//", "/work/game/"],
      ["WEB//", "/work/web/"],
      ["DESIGN//", "/work/design/"],
      ["3D//", "/work/3d/"],
    ]);
  });

  it("marks only the current page", () => {
    render(<CodeTabs current="game" />);
    const current = screen
      .getAllByRole("link")
      .filter((a) => a.getAttribute("aria-current") === "page");
    expect(current.map((a) => a.textContent)).toEqual(["GAME//"]);
  });
});

describe("work helpers", () => {
  it("builds folder URLs and counts in words", () => {
    expect(workHref("all")).toBe("/work/");
    expect(workHref("3d")).toBe("/work/3d/");
    expect(countLabel(1)).toBe("1 project");
    expect(countLabel(17)).toBe("17 projects");
  });
});

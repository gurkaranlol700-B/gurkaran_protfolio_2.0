import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { PublicProject } from "@/lib/schema";

import { ListView } from "./ListView";
import { projectHref, toCardData } from "./ProjectCard.data";

const project: PublicProject = {
  slug: "reread",
  title: "ReRead",
  summary: "A school textbook marketplace.",
  date: "2026-07",
  end: "2026-08",
  code: "web",
  kind: "personal",
  status: "live",
  visibility: "public",
  stack: ["Next.js"],
  links: { live: "https://example.com/", repo: "https://github.com/o/r" },
  cover: {
    src: "/media/reread/cover.webp",
    alt: "The ReRead home page",
    w: 1600,
    h: 1000,
  },
  facts: [{ label: "Listings", value: "12", source: "notes.md" }],
  bodyHtml: "<p>Body</p>",
  source: "manual",
};

describe("toCardData", () => {
  it("keeps only what a card shows: no links, body, facts or visibility", () => {
    const card = toCardData(project, "WEB//02");
    expect(card).toEqual({
      slug: "reread",
      tag: "WEB//02",
      title: "ReRead",
      summary: "A school textbook marketplace.",
      year: "2026",
      status: "live",
      statusLabel: "Live",
      cover: project.cover,
    });
    const text = JSON.stringify(card);
    expect(text).not.toContain("example.com");
    expect(text).not.toContain("github.com");
    expect(text).not.toContain("Body");
    expect(text).not.toContain("notes.md");
  });

  it("builds folder URLs for the static export", () => {
    expect(projectHref("reread")).toBe("/projects/reread/");
  });
});

describe("ListView", () => {
  it("renders one row per card, in order, each linking to its page", () => {
    const cards = [
      toCardData(project, "WEB//02"),
      toCardData(
        { ...project, slug: "skybound", title: "Skybound", status: "shipped" },
        "GAME//01"
      ),
    ];
    render(<ListView cards={cards} label="All projects" />);
    const list = screen.getByRole("list", { name: "All projects" });
    const rows = within(list).getAllByRole("article");
    expect(rows).toHaveLength(2);

    const first = rows[0];
    expect(
      within(first).getByRole("heading", { level: 2, name: "ReRead" })
    ).toBeInTheDocument();
    expect(within(first).getByRole("link")).toHaveAttribute(
      "href",
      "/projects/reread/"
    );
    expect(first).toHaveTextContent("WEB//02");
    expect(first).toHaveTextContent("A school textbook marketplace.");
    expect(first).toHaveTextContent("2026");
    expect(first).toHaveTextContent("Live");
    // the row has exactly one link: the title
    expect(within(first).getAllByRole("link")).toHaveLength(1);
    // the thumbnail is decorative (the title says it) and lazy
    const img = first.querySelector("img")!;
    expect(img).toHaveAttribute("alt", "");
    expect(img).toHaveAttribute("src", "/media/reread/cover-640.webp");
    expect(img).toHaveAttribute("loading", "lazy");

    expect(rows[1]).toHaveTextContent("Skybound");
    expect(rows[1]).toHaveTextContent("Shipped");
  });

  it("says so when a filter has nothing", () => {
    render(<ListView cards={[]} label="Empty" />);
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.getByText("Nothing here yet.")).toBeInTheDocument();
  });
});

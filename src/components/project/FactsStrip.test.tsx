import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FactsStrip, type FactsStripProps } from "./FactsStrip";

const base: FactsStripProps["project"] = {
  date: "2026-07",
  end: "2026-08",
  role: "Design and build",
  stack: ["Next.js 16", "React 19"],
  status: "live",
  visibility: "public",
  links: {
    live: "https://example.com/",
    repo: "https://github.com/o/r",
    download: "https://github.com/o/r/releases/x.zip",
  },
};

function facts() {
  return screen.getByRole("region", { name: "Project facts" });
}

describe("FactsStrip", () => {
  it("shows code, year, role, stack and status", () => {
    render(<FactsStrip project={base} tag="WEB//02" />);
    const strip = facts();
    expect(within(strip).getByText("WEB")).toBeInTheDocument();
    expect(strip).toHaveTextContent("WEB//02");
    expect(strip).toHaveTextContent("2026");
    expect(strip).toHaveTextContent("Design and build");
    expect(
      within(strip)
        .getAllByRole("listitem")
        .map((li) => li.textContent)
    ).toEqual(expect.arrayContaining(["Next.js 16", "React 19"]));
    expect(strip).toHaveTextContent("Live");
  });

  it("links Live, Repo and Download for a public project", () => {
    render(<FactsStrip project={base} tag="WEB//02" />);
    const links = within(facts()).getAllByRole("link");
    expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Live", "https://example.com/"],
      ["Repo", "https://github.com/o/r"],
      ["Download", "https://github.com/o/r/releases/x.zip"],
    ]);
  });

  it("draws no link for a no-link project, even if links slipped through", () => {
    render(
      <FactsStrip project={{ ...base, visibility: "no-link" }} tag="WEB//02" />
    );
    expect(within(facts()).queryAllByRole("link")).toEqual([]);
    expect(facts()).not.toHaveTextContent("Links");
    expect(facts()).not.toHaveTextContent("example.com");
  });

  it("omits the role and links cells when there are none", () => {
    render(
      <FactsStrip
        project={{ ...base, role: undefined, links: undefined }}
        tag="GAME//01"
      />
    );
    expect(facts()).not.toHaveTextContent("Role");
    expect(facts()).not.toHaveTextContent("Links");
  });
});

import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installMatchMedia } from "@/components/motion/testing/match-media";

import { site } from "../../../content/site";
import { Services } from "./Services";

// `server-only` throws outside an RSC build; the real content loader then
// reads the real content/ folder.
vi.mock("server-only", () => ({}));

let media: ReturnType<typeof installMatchMedia>;
beforeEach(() => {
  media = installMatchMedia();
});
afterEach(() => media.restore());

describe("Services", () => {
  it("speaks in the first person singular, with no we/our/ours/us", () => {
    render(<Services />);
    const studio = document.getElementById("studio") as HTMLElement;
    expect(studio.textContent).not.toMatch(/\b(we|our|ours|us)\b/i);
    expect(studio.textContent).toContain("I have already shipped");
    for (const service of site.services) {
      expect(service.description).not.toMatch(/\b(we|our|ours|us)\b/i);
    }
  });

  it("names the section 'Services I provide'", () => {
    render(<Services />);
    expect(
      screen.getByRole("heading", { level: 2, name: "Services I provide" })
    ).toBeInTheDocument();
  });
});

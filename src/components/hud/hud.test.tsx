import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { HudMeta, Pill, Tag } from "./index";

// vitest runs without globals, so RTL cannot register its own cleanup.
afterEach(cleanup);

describe("Pill", () => {
  it("renders a span without href and a link with href", () => {
    const { rerender } = render(<Pill variant="outline">Studio</Pill>);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("Studio").closest("span[class]")).not.toBeNull();

    rerender(
      <Pill variant="outline" href="#studio">
        Studio
      </Pill>
    );
    const link = screen.getByRole("link", { name: "Studio" });
    expect(link).toHaveAttribute("href", "#studio");
  });

  it("shows the coral dot only for the active variant", () => {
    const { container, rerender } = render(
      <Pill variant="active">Active</Pill>
    );
    expect(container.querySelector("[data-pill-dot]")).toHaveAttribute(
      "aria-hidden",
      "true"
    );

    rerender(<Pill variant="solid">Active</Pill>);
    expect(container.querySelector("[data-pill-dot]")).toBeNull();

    rerender(<Pill variant="outline">Active</Pill>);
    expect(container.querySelector("[data-pill-dot]")).toBeNull();
  });
});

describe("Tag", () => {
  it("keeps the label text intact while splitting out the separator", () => {
    const { container } = render(<Tag label="AI//01" />);
    expect(container.textContent).toBe("AI//01");
  });

  it("renders labels without a separator unchanged", () => {
    const { container } = render(<Tag label="SPECIMEN" />);
    expect(container.textContent).toBe("SPECIMEN");
  });
});

describe("HudMeta", () => {
  it("reads as the items in order, with visual separators hidden", () => {
    const { container } = render(
      <HudMeta items={["Class 12", "Dasuya", "Punjab, India"]} />
    );
    const meta = container.querySelector("p");
    expect(meta).toHaveTextContent("Class 12 · Dasuya · Punjab, India");

    const separators = container.querySelectorAll('[aria-hidden="true"]');
    expect(separators).toHaveLength(2);
  });

  it("attaches each separator to the item after it, never the one before", () => {
    const { container } = render(
      <HudMeta items={["Class 12", "Dasuya", "Punjab, India"]} />
    );
    const items = Array.from(container.querySelectorAll("[data-meta-item]"));

    expect(items.map((el) => el.textContent)).toEqual([
      "Class 12",
      "· Dasuya",
      "· Punjab, India",
    ]);
    expect(items[0].querySelector('[aria-hidden="true"]')).toBeNull();
  });
});

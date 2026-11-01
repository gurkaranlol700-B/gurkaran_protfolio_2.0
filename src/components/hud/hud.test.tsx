import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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

  it('renders a real button with as="button": type defaults to "button", onClick fires', () => {
    const onClick = vi.fn();
    render(
      <Pill variant="outline" as="button" onClick={onClick}>
        Menu
      </Pill>
    );
    const button = screen.getByRole("button", { name: "Menu" });
    expect(button.tagName).toBe("BUTTON");
    expect(button).toHaveAttribute("type", "button");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("lets a button pill choose its type and be disabled", () => {
    const onClick = vi.fn();
    render(
      <Pill
        variant="solid"
        as="button"
        type="submit"
        disabled
        onClick={onClick}
      >
        Send
      </Pill>
    );
    const button = screen.getByRole("button", { name: "Send" });
    expect(button).toHaveAttribute("type", "submit");
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("gives buttons and links the same interactive class (hover, 44px hit area)", () => {
    const { container, rerender } = render(
      <Pill variant="outline" as="button">
        Menu
      </Pill>
    );
    const buttonClasses = container.firstElementChild!.className;
    rerender(
      <Pill variant="outline" href="#menu">
        Menu
      </Pill>
    );
    expect(container.firstElementChild!.className).toBe(buttonClasses);
    rerender(<Pill variant="outline">Menu</Pill>);
    expect(container.firstElementChild!.className).not.toBe(buttonClasses);
  });

  it("passes aria-* and data-* (and other attributes) through on every element", () => {
    const { rerender } = render(
      <Pill
        variant="outline"
        as="button"
        aria-expanded={false}
        aria-controls="menu"
        data-nav-toggle=""
      >
        Menu
      </Pill>
    );
    const button = screen.getByRole("button", { name: "Menu" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveAttribute("aria-controls", "menu");
    expect(button).toHaveAttribute("data-nav-toggle", "");

    rerender(
      <Pill
        variant="outline"
        href="/work/"
        aria-current="page"
        data-nav-link=""
      >
        Work
      </Pill>
    );
    const link = screen.getByRole("link", { name: "Work" });
    expect(link).toHaveAttribute("aria-current", "page");
    expect(link).toHaveAttribute("data-nav-link", "");

    rerender(
      <Pill variant="active" id="status-pill" data-status-pill="" title="Now">
        Active
      </Pill>
    );
    const span = document.getElementById("status-pill")!;
    expect(span.tagName).toBe("SPAN");
    expect(span).toHaveAttribute("data-status-pill", "");
    expect(span).toHaveAttribute("title", "Now");
  });

  it("rejects a button that is also a link at compile time (checked by tsc)", () => {
    const wrong = (
      // @ts-expect-error a button pill cannot also be a link
      <Pill variant="outline" as="button" href="/work/">
        Work
      </Pill>
    );
    expect(wrong).toBeTruthy();
  });

  it("merges a className with its own classes", () => {
    const { container } = render(
      <Pill variant="outline" as="button" className="menu-pill">
        Menu
      </Pill>
    );
    const el = container.firstElementChild!;
    expect(el.classList).toContain("menu-pill");
    expect(el.classList.length).toBeGreaterThan(1);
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

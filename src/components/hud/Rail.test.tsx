import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Rail } from "./Rail";

// vitest runs without globals, so RTL cannot register its own cleanup.
afterEach(cleanup);

const items = [
  { id: "hero", label: "Hero" },
  { id: "about", label: "About" },
  { id: "timeline", label: "Timeline" },
  { id: "work", label: "Work" },
];

describe("Rail", () => {
  it("renders one labelled button per item inside a named group", () => {
    render(<Rail items={items} activeIndex={0} label="Scenes" />);

    expect(screen.getByRole("group", { name: "Scenes" })).toBeInTheDocument();
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([
      "Hero",
      "About",
      "Timeline",
      "Work",
    ]);
  });

  it("marks only the active button with aria-current=step, and it moves", () => {
    const { rerender } = render(<Rail items={items} activeIndex={0} />);

    expect(screen.getByRole("button", { name: "Hero" })).toHaveAttribute(
      "aria-current",
      "step"
    );
    expect(screen.getByRole("button", { name: "About" })).not.toHaveAttribute(
      "aria-current"
    );

    rerender(<Rail items={items} activeIndex={1} />);

    expect(screen.getByRole("button", { name: "Hero" })).not.toHaveAttribute(
      "aria-current"
    );
    expect(screen.getByRole("button", { name: "About" })).toHaveAttribute(
      "aria-current",
      "step"
    );
  });

  it("shows the active index + 1, zero-padded, as the counter", () => {
    const { container, rerender } = render(
      <Rail items={items} activeIndex={2} />
    );
    const counter = container.querySelector("[data-rail-counter]");
    expect(counter).toHaveTextContent(/^03$/);

    rerender(<Rail items={items} activeIndex={0} />);
    expect(counter).toHaveTextContent(/^01$/);
  });

  it("calls onSelect with the clicked index", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Rail items={items} activeIndex={0} onSelect={onSelect} />);

    await user.click(screen.getByRole("button", { name: "Timeline" }));

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(2);
  });

  it("is keyboard-operable: arrows/Home/End move focus, Enter selects", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Rail items={items} activeIndex={0} onSelect={onSelect} />);

    await user.tab();
    expect(screen.getByRole("button", { name: "Hero" })).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("button", { name: "About" })).toHaveFocus();

    await user.keyboard("{End}");
    expect(screen.getByRole("button", { name: "Work" })).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("button", { name: "Hero" })).toHaveFocus();

    await user.keyboard("{ArrowUp}");
    expect(screen.getByRole("button", { name: "Work" })).toHaveFocus();

    await user.keyboard("{Home}{Enter}");
    expect(onSelect).toHaveBeenCalledWith(0);

    await user.keyboard("{ArrowDown}{ }");
    expect(onSelect).toHaveBeenLastCalledWith(1);
  });

  it("renders without onSelect (static rail) and clicking is a no-op", async () => {
    const user = userEvent.setup();
    render(<Rail items={items} activeIndex={3} />);

    await user.click(screen.getByRole("button", { name: "Hero" }));

    expect(screen.getByRole("button", { name: "Work" })).toHaveAttribute(
      "aria-current",
      "step"
    );
  });
});

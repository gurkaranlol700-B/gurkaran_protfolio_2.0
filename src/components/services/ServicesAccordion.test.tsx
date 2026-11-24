import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ServicesAccordion, type ServiceRow } from "./ServicesAccordion";

const rows: ServiceRow[] = [
  {
    id: "websites",
    title: "Websites & stores",
    description: "We build sites.",
    proof: [{ slug: "vaid", title: "Vaid", href: "/projects/vaid/" }],
  },
  { id: "games", title: "Games", description: "We build games.", proof: [] },
  { id: "3d", title: "3D", description: "We make 3D.", proof: [] },
];
const email = { user: "me", domain: "example.com" };

function row(name: RegExp) {
  return screen.getByRole("button", { name });
}

describe("ServicesAccordion", () => {
  it("starts with the first row open and wires aria-expanded and aria-controls", () => {
    render(<ServicesAccordion rows={rows} email={email} />);
    expect(row(/Websites/)).toHaveAttribute("aria-expanded", "true");
    expect(row(/Games/)).toHaveAttribute("aria-expanded", "false");
    const triggers = document.querySelectorAll("button[aria-expanded]");
    expect(triggers).toHaveLength(rows.length);
    for (const button of triggers) {
      const panel = document.getElementById(
        button.getAttribute("aria-controls")!
      );
      expect(panel).not.toBeNull();
      expect(panel).toHaveAttribute("aria-labelledby", button.id);
    }
  });

  it("opens one row at a time and shuts the open row on a second click", async () => {
    const user = userEvent.setup();
    render(<ServicesAccordion rows={rows} email={email} />);
    await user.click(row(/Games/));
    expect(row(/Games/)).toHaveAttribute("aria-expanded", "true");
    expect(row(/Websites/)).toHaveAttribute("aria-expanded", "false");
    await user.click(row(/Games/));
    expect(row(/Games/)).toHaveAttribute("aria-expanded", "false");
  });

  it("toggles from the keyboard and moves between rows with the arrows", async () => {
    const user = userEvent.setup();
    render(<ServicesAccordion rows={rows} email={email} initialOpen={null} />);
    await user.tab();
    expect(row(/Websites/)).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(row(/Websites/)).toHaveAttribute("aria-expanded", "true");
    await user.keyboard("{ArrowDown}");
    expect(row(/Games/)).toHaveFocus();
    await user.keyboard(" ");
    expect(row(/Games/)).toHaveAttribute("aria-expanded", "true");
    await user.keyboard("{End}");
    expect(row(/3D/)).toHaveFocus();
    await user.keyboard("{Home}");
    expect(row(/Websites/)).toHaveFocus();
  });

  it("shows Proof chips as links to the project pages", () => {
    render(<ServicesAccordion rows={rows} email={email} />);
    const panel = document.getElementById("service-websites-panel")!;
    expect(within(panel).getByText("Proof:")).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: "Vaid" })).toHaveAttribute(
      "href",
      "/projects/vaid/"
    );
    // a service with no proof has no empty "Proof:" label
    const none = document.getElementById("service-games-panel")!;
    expect(within(none).queryByText("Proof:")).toBeNull();
  });

  it("builds the mailto only when Enquire is clicked", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const { container } = render(
      <ServicesAccordion rows={rows} email={email} onOpen={onOpen} />
    );
    expect(container.innerHTML).not.toContain("me@example.com");
    expect(container.innerHTML).not.toContain("mailto:");
    await user.click(screen.getAllByText(/Enquire/)[0]);
    expect(onOpen).toHaveBeenCalledWith(
      "mailto:me@example.com?subject=Enquiry%3A%20Websites%20%26%20stores"
    );
  });
});

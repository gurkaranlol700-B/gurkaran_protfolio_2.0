import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { isScrollStopped, startScroll } from "@/components/motion/engine";

import { site } from "../../../content/site";
import { Nav } from "./Nav";

// jsdom has no modal dialogs: a minimal showModal/close with the real events.
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    if (!this.hasAttribute("open")) return;
    this.removeAttribute("open");
    // the real event is queued; tests that need it fire it themselves
  };
});

afterEach(() => {
  startScroll("menu");
});

describe("Nav", () => {
  it("starts with the skip link to #main", () => {
    const { container } = render(<Nav />);
    const first = container.querySelector("a, button");
    expect(first).toHaveTextContent("Skip to content");
    expect(first).toHaveAttribute("href", "#main");
  });

  it("links the wordmark home, with the intro's landing dot marked", () => {
    render(<Nav />);
    const home = screen.getByRole("link", { name: "Gurkaran" });
    expect(home).toHaveAttribute("href", "/#top");
    const dots = document.querySelectorAll("[data-logo-dot]");
    expect(dots).toHaveLength(1);
    expect(home).toContainElement(dots[0] as HTMLElement);
    expect(dots[0]).toHaveAttribute("data-dot");
    expect(dots[0]).toHaveAttribute("aria-hidden", "true");
  });

  it("links the five sections in nav order", () => {
    render(<Nav />);
    const nav = screen.getByRole("navigation", { name: "Primary" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((a) => `${a.textContent} ${a.getAttribute("href")}`)
    ).toEqual([
      "Work /#work",
      "About /#about",
      "Timeline /#timeline",
      "Studio /#studio",
      "Contact /#contact",
    ]);
  });

  it("links both GitHub profiles from content/site.ts, by name", () => {
    render(<Nav />);
    for (const { handle, url } of site.contact.github) {
      const link = screen.getByRole("link", { name: `GitHub (${handle})` });
      expect(link).toHaveAttribute("href", url);
      expect(link.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    }
    expect(
      screen.getByRole("link", { name: "GitHub (gurkaranlol800-oss)" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "GitHub (gurkaranlol700-B)" })
    ).toBeInTheDocument();
  });

  it("is a transparent header that takes the scene's colours (light at first)", () => {
    render(<Nav />);
    const header = screen.getByRole("banner");
    expect(header).toHaveAttribute("data-scene-colors", "light");
    expect(header).not.toHaveAttribute("data-scene");
  });

  it("has a decorative backdrop, hidden until the page scrolls away from the top", () => {
    render(<Nav />);
    const backdrop = document.querySelector("[data-nav-backdrop]")!;
    expect(screen.getByRole("banner")).toContainElement(
      backdrop as HTMLElement
    );
    expect(backdrop).toHaveAttribute("aria-hidden", "true");
    expect(backdrop).toHaveAttribute("data-shown", "false");

    const scrollTo = (y: number) =>
      act(() => {
        Object.defineProperty(window, "scrollY", {
          value: y,
          configurable: true,
        });
        window.dispatchEvent(new Event("scroll"));
      });
    scrollTo(4);
    expect(backdrop).toHaveAttribute("data-shown", "false");
    scrollTo(300);
    expect(backdrop).toHaveAttribute("data-shown", "true");
    scrollTo(0);
    expect(backdrop).toHaveAttribute("data-shown", "false");
  });

  it("is a server component: renders to a string", () => {
    const html = renderToString(<Nav />);
    expect(html).toContain('href="/#top"');
    expect(html).toContain("data-logo-dot");
  });
});

describe("the phone menu", () => {
  it("opens a modal sheet with the links and holds page scrolling", async () => {
    render(<Nav />);
    const trigger = screen.getByRole("button", { name: "Menu" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");

    await userEvent.click(trigger);

    const sheet = document.getElementById(
      trigger.getAttribute("aria-controls")!
    ) as HTMLDialogElement;
    expect(sheet.tagName).toBe("DIALOG");
    expect(sheet).toHaveAttribute("open");
    expect(sheet).toHaveAttribute("data-scene", "dark");
    expect(sheet).toHaveAttribute("data-lenis-prevent");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(isScrollStopped()).toBe(true);
    expect(
      within(sheet)
        .getAllByRole("link")
        .map((a) => a.getAttribute("href"))
    ).toEqual([
      "/#work",
      "/#about",
      "/#timeline",
      "/#studio",
      "/#contact",
      ...site.contact.github.map((p) => p.url),
    ]);
  });

  it("releases scrolling within the link's own click, before it scrolls", async () => {
    render(<Nav />);
    await userEvent.click(screen.getByRole("button", { name: "Menu" }));
    const sheet = document.querySelector("dialog")!;
    let stoppedWhenTheLinkScrolls: boolean | null = null;
    const probe = (event: Event) => {
      stoppedWhenTheLinkScrolls = isScrollStopped();
      event.preventDefault(); // jsdom cannot navigate
    };
    window.addEventListener("click", probe);
    fireEvent.click(within(sheet).getByRole("link", { name: /About/ }));
    window.removeEventListener("click", probe);
    expect(stoppedWhenTheLinkScrolls).toBe(false);
    expect(sheet).not.toHaveAttribute("open");
  });

  it("closes with CLOSE, the backdrop, or Esc (the dialog's close event)", async () => {
    render(<Nav />);
    const trigger = screen.getByRole("button", { name: "Menu" });
    const sheet = document.querySelector("dialog")!;

    await userEvent.click(trigger);
    await userEvent.click(within(sheet).getByRole("button", { name: "Close" }));
    expect(sheet).not.toHaveAttribute("open");
    expect(isScrollStopped()).toBe(false);

    await userEvent.click(trigger);
    fireEvent.click(sheet); // the dialog itself: its backdrop
    expect(sheet).not.toHaveAttribute("open");
    expect(isScrollStopped()).toBe(false);

    await userEvent.click(trigger);
    sheet.removeAttribute("open"); // Esc: the browser closes it ...
    fireEvent(sheet, new Event("close")); // ... and fires "close"
    expect(isScrollStopped()).toBe(false);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });
});

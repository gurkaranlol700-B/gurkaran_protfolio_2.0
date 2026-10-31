import { act, cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installMatchMedia } from "./testing/match-media";

const TOUCH_FIRST = "(hover: none), (pointer: coarse), (max-width: 1023.98px)";

let media: ReturnType<typeof installMatchMedia>;

/** The gate keeps module state (it opens once per page), so each test loads a fresh copy. */
async function loadGate() {
  vi.resetModules();
  const { useMountGate } = await import("./mount-gate");
  function Probe() {
    return <output>{useMountGate() ? "open" : "closed"}</output>;
  }
  return Probe;
}

function setScrollY(y: number) {
  Object.defineProperty(window, "scrollY", { value: y, configurable: true });
}

beforeEach(() => {
  media = installMatchMedia();
  setScrollY(0);
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  media.restore();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("useMountGate", () => {
  it("is closed on the server", async () => {
    const Probe = await loadGate();
    expect(renderToString(<Probe />)).toContain("closed");
  });

  it("opens on desktop once the page has loaded and gone idle", async () => {
    const Probe = await loadGate();
    render(<Probe />);
    expect(screen.getByRole("status")).toHaveTextContent("closed");
    act(() => {
      window.dispatchEvent(new Event("load"));
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("status")).toHaveTextContent("open");
  });

  describe("on touch screens", () => {
    beforeEach(() => media.setMatches(TOUCH_FIRST, true));

    it("stays closed until the visitor interacts, however long they wait", async () => {
      const Probe = await loadGate();
      render(<Probe />);
      act(() => {
        window.dispatchEvent(new Event("load"));
        vi.advanceTimersByTime(10_000);
      });
      expect(screen.getByRole("status")).toHaveTextContent("closed");
    });

    it("opens after the first real pointerdown", async () => {
      const Probe = await loadGate();
      render(<Probe />);
      act(() => {
        document.body.dispatchEvent(
          new Event("pointerdown", { bubbles: true })
        );
      });
      expect(screen.getByRole("status")).toHaveTextContent("closed");
      act(() => vi.advanceTimersByTime(2000));
      expect(screen.getByRole("status")).toHaveTextContent("open");
    });

    it("ignores a scroll event at the top of the page (a layout refresh, not the visitor)", async () => {
      const Probe = await loadGate();
      render(<Probe />);
      act(() => {
        window.dispatchEvent(new Event("scroll"));
        vi.advanceTimersByTime(2000);
      });
      expect(screen.getByRole("status")).toHaveTextContent("closed");

      setScrollY(120);
      act(() => {
        window.dispatchEvent(new Event("scroll"));
        vi.advanceTimersByTime(2000);
      });
      expect(screen.getByRole("status")).toHaveTextContent("open");
    });

    it("ignores taps and keys inside the intro, e.g. its skip button", async () => {
      const Probe = await loadGate();
      document.body.insertAdjacentHTML(
        "beforeend",
        '<section data-intro><button type="button">Skip</button></section><p id="page">page</p>'
      );
      render(<Probe />);
      const skip = document.querySelector("[data-intro] button")!;
      act(() => {
        skip.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        skip.dispatchEvent(new Event("touchstart", { bubbles: true }));
        skip.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true }));
        vi.advanceTimersByTime(2000);
      });
      expect(screen.getByRole("status")).toHaveTextContent("closed");

      act(() => {
        document
          .getElementById("page")!
          .dispatchEvent(new Event("wheel", { bubbles: true }));
        vi.advanceTimersByTime(2000);
      });
      expect(screen.getByRole("status")).toHaveTextContent("open");
    });
  });
});

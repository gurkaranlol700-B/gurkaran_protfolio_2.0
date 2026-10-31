import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useInView, type UseInViewOptions } from "./use-in-view";

function Probe(options: UseInViewOptions) {
  const { ref, inView, seen } = useInView(options);
  return <div ref={ref}>{`inView=${inView} seen=${seen}`}</div>;
}

type Observed = {
  callback: IntersectionObserverCallback;
  options?: IntersectionObserverInit;
  disconnect: ReturnType<typeof vi.fn>;
};

/** A controllable IntersectionObserver: `fire(true)` reports the element as visible. */
function installObserver() {
  const observers: Observed[] = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      disconnect = vi.fn();
      constructor(
        callback: IntersectionObserverCallback,
        options?: IntersectionObserverInit
      ) {
        observers.push({ callback, options, disconnect: this.disconnect });
      }
      observe() {}
      unobserve() {}
      takeRecords() {
        return [];
      }
    }
  );
  return {
    observers,
    fire(isIntersecting: boolean) {
      const o = observers.at(-1)!;
      o.callback(
        [{ isIntersecting } as IntersectionObserverEntry],
        {} as IntersectionObserver
      );
    },
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("useInView", () => {
  it("counts as always in view without IntersectionObserver (jsdom, old browsers)", () => {
    render(<Probe />);
    expect(screen.getByText("inView=true seen=true")).toBeInTheDocument();
  });

  it("tracks visibility with the given rootMargin and latches `seen`", () => {
    const io = installObserver();
    const { unmount } = render(<Probe rootMargin="50px" />);
    expect(screen.getByText("inView=false seen=false")).toBeInTheDocument();
    expect(io.observers[0].options).toEqual({ rootMargin: "50px" });

    act(() => io.fire(true));
    expect(screen.getByText("inView=true seen=true")).toBeInTheDocument();
    act(() => io.fire(false));
    expect(screen.getByText("inView=false seen=true")).toBeInTheDocument();

    unmount();
    expect(io.observers[0].disconnect).toHaveBeenCalled();
  });

  it("defaults rootMargin to 200px", () => {
    const io = installObserver();
    render(<Probe />);
    expect(io.observers[0].options).toEqual({ rootMargin: "200px" });
  });

  it("does not observe when disabled, and reports in view", () => {
    const io = installObserver();
    render(<Probe enabled={false} />);
    expect(io.observers).toHaveLength(0);
    expect(screen.getByText("inView=true seen=true")).toBeInTheDocument();
  });
});

// Ported from vaid-jewellers src/components/three/use-dispose.test.tsx (V4). Changes: none.

import { cleanup, render } from "@testing-library/react";
import { useMemo } from "react";
import { BoxGeometry, type BufferGeometry } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useDispose } from "./use-dispose";

afterEach(cleanup);

function spyGeometry(): BufferGeometry {
  const g = new BoxGeometry();
  vi.spyOn(g, "dispose");
  return g;
}

/** Holds geometries the way a piece does: memoised by `size`, re-rendered by `metal`. */
function Piece({
  size,
  metal,
  extra,
}: {
  size: number;
  metal: string;
  extra: BufferGeometry;
}) {
  const body = useMemo(() => {
    void size;
    return spyGeometry();
  }, [size]);
  // A fresh array literal on every render: the trap the hook must survive.
  useDispose([body, extra]);
  return <span data-metal={metal} data-body={body.uuid} />;
}

describe("useDispose", () => {
  it("does not dispose geometry that is still in use when the piece re-renders", () => {
    const extra = spyGeometry();
    const { rerender, container } = render(
      <Piece size={1} metal="gold22" extra={extra} />
    );
    const bodyId = container.querySelector("span")!.getAttribute("data-body");
    rerender(<Piece size={1} metal="rose18" extra={extra} />);
    rerender(<Piece size={1} metal="white18" extra={extra} />);
    expect(container.querySelector("span")!.getAttribute("data-body")).toBe(
      bodyId
    );
    expect(extra.dispose).not.toHaveBeenCalled();
  });

  it("disposes a geometry once it has been replaced", () => {
    const first = spyGeometry();
    const second = spyGeometry();
    const { rerender } = render(
      <Piece size={1} metal="gold22" extra={first} />
    );
    rerender(<Piece size={1} metal="gold22" extra={second} />);
    expect(first.dispose).toHaveBeenCalledTimes(1);
    expect(second.dispose).not.toHaveBeenCalled();
  });

  it("disposes everything it still holds on unmount, exactly once", () => {
    const extra = spyGeometry();
    const { unmount } = render(<Piece size={1} metal="gold22" extra={extra} />);
    unmount();
    expect(extra.dispose).toHaveBeenCalledTimes(1);
  });

  it("ignores null entries", () => {
    function Maybe() {
      useDispose(null, [null]);
      return null;
    }
    expect(() => render(<Maybe />).unmount()).not.toThrow();
  });
});

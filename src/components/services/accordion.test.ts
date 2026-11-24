import { describe, expect, it } from "vitest";

import { nextFocus, toggleRow } from "./accordion";

describe("toggleRow", () => {
  it("opens a row when every row is shut", () => {
    expect(toggleRow(null, "games")).toBe("games");
  });

  it("shuts the row that is open", () => {
    expect(toggleRow("games", "games")).toBeNull();
  });

  it("opening another row closes the first (one open at a time)", () => {
    expect(toggleRow("games", "3d")).toBe("3d");
  });
});

describe("nextFocus", () => {
  const ids = ["a", "b", "c"];

  it("moves down and up", () => {
    expect(nextFocus(ids, "a", "ArrowDown")).toBe("b");
    expect(nextFocus(ids, "c", "ArrowUp")).toBe("b");
  });

  it("wraps round at both ends", () => {
    expect(nextFocus(ids, "c", "ArrowDown")).toBe("a");
    expect(nextFocus(ids, "a", "ArrowUp")).toBe("c");
  });

  it("jumps to the ends with Home and End", () => {
    expect(nextFocus(ids, "b", "Home")).toBe("a");
    expect(nextFocus(ids, "b", "End")).toBe("c");
  });

  it("ignores other keys and unknown rows", () => {
    expect(nextFocus(ids, "a", "Enter")).toBeNull();
    expect(nextFocus(ids, "a", " ")).toBeNull();
    expect(nextFocus(ids, "zzz", "ArrowDown")).toBeNull();
    expect(nextFocus([], "a", "ArrowDown")).toBeNull();
  });
});

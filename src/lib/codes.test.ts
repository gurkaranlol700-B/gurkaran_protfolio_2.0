import { describe, expect, it } from "vitest";
import { CODES, CODE_LABEL, CODE_NAME, formatTag } from "./codes";

describe("codes", () => {
  it("has a label and a name for every code", () => {
    for (const c of CODES) {
      expect(CODE_LABEL[c]).toBeTruthy();
      expect(CODE_NAME[c]).toBeTruthy();
    }
    expect(CODE_LABEL["3d"]).toBe("3D");
    expect(CODE_NAME.design).toBe("Graphic & Decks");
  });

  it("formats tags with a two-digit counter", () => {
    expect(formatTag("ai", 1)).toBe("AI//01");
    expect(formatTag("3d", 6)).toBe("3D//06");
    expect(formatTag("game", 0)).toBe("GAME//00");
    expect(formatTag("web", 12)).toBe("WEB//12");
  });

  it("rejects negative or fractional counters", () => {
    expect(() => formatTag("ai", -1)).toThrow(RangeError);
    expect(() => formatTag("ai", 1.5)).toThrow(RangeError);
  });
});
